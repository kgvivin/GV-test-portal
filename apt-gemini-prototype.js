const fs = require('fs');
const https = require('https');
const path = require('path');

// Experimental prototype guard: free-tier-only Flash models, never paid-only models
const ALLOWED_FREE_MODELS = new Set([
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite'
]);
const DEFAULT_FREE_MODEL = 'gemini-2.5-flash';
const ALLOWED_MODES = new Set(['doubt', 'steps', 'hint', 'shortcuts', 'examples', 'practice']);

function readEnvSetting(name) {
  if (process.env[name] !== undefined && String(process.env[name]).trim() !== '') {
    return String(process.env[name]).trim();
  }
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return '';
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const k = line.slice(0, eq).trim();
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (k === name) return v;
    }
  } catch (_) {
    return '';
  }
  return '';
}

function isPrototypeEnabled() {
  const flag = readEnvSetting('APT_AI_ENABLED').toLowerCase();
  if (flag === '0' || flag === 'false' || flag === 'off' || flag === 'no') return false;
  return true;
}

function getFreeTierModel() {
  const requested = readEnvSetting('GEMINI_MODEL');
  if (requested && ALLOWED_FREE_MODELS.has(requested)) return requested;
  return DEFAULT_FREE_MODEL;
}

function readJsonBody(req, limitBytes = 32768) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error('Invalid JSON request body.'));
      }
    });
    req.on('error', reject);
  });
}

function callGeminiFreeApi(apiKey, model, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const opts = {
      hostname: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      method: 'POST',
      timeout: 20000,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'x-goog-api-key': apiKey
      }
    };
    const apiReq = https.request(opts, (apiRes) => {
      let raw = '';
      apiRes.on('data', (c) => { raw += c; });
      apiRes.on('end', () => {
        let parsed = {};
        try { parsed = JSON.parse(raw || '{}'); } catch (_) { }
        resolve({ status: apiRes.statusCode || 500, data: parsed });
      });
    });
    apiReq.on('timeout', () => {
      apiReq.destroy(new Error('Gemini API request timed out.'));
    });
    apiReq.on('error', reject);
    apiReq.write(body);
    apiReq.end();
  });
}

function buildTutorPrompt(mode, topicName, videoTitle, userQuestion) {
  const topic = String(topicName || 'Number System / Ratio & Proportion').trim();
  const lesson = String(videoTitle || 'Aptitude Level 1A Lesson').trim();
  const q = String(userQuestion || '').trim();

  const instructions = {
    doubt: q
      ? `Answer this student's specific doubt clearly and accurately:\n"${q}"`
      : 'Summarize the most important concept and common pitfall in this Level 1A topic so a beginner can solve problems accurately.',
    steps: q
      ? `Give a clear numbered Step-by-Step Explanation solving:\n"${q}"\nShow formulas and arithmetic clearly.`
      : `Give a clear numbered Step-by-Step Explanation of how to solve a typical placement question from ${topic}, starting from fundamentals.`,
    hint: q
      ? `Give a helpful conceptual Hint and key formula for:\n"${q}"\nIMPORTANT: Do NOT reveal the final numerical answer — guide the student to compute the last step.`
      : `Give 2 concise problem-solving hints (formula + setup cue) for approaching ${topic} problems without jumping straight to the answer.`,
    shortcuts: q
      ? `Show fast competitive-exam Shortcut Methods / mental math tricks for:\n"${q}"`
      : `List the best time-saving Shortcut Methods and tricks for ${topic} (such as divisibility/unitary/ratio scaling tricks) with brief numeric illustrations.`,
    examples: q
      ? `Provide 2 clear solved examples related to ${topic} and "${q}" (1 foundational, 1 exam-level), verifying every calculation carefully.`
      : `Provide 2 worked solved examples for ${topic} (1 foundational, 1 exam-level) with clean step-by-step arithmetic.`,
    practice: `Generate 3 original multiple-choice practice questions for ${topic} tailored to "${lesson}". Label them Q1, Q2, Q3 with options A–D, and put a brief Answer Key with 1-line explanations at the very bottom.`
  };

  return {
    systemInstruction: {
      parts: [{
        text:
          'You are a friendly, mathematically rigorous Quantitative Aptitude Tutor inside GV Skill Portal exclusively assisting Aptitude Level 1A (Topics: Number System, Ratio & Proportion). ' +
          'Keep explanations accurate, double-check all arithmetic before replying, format concisely with short bullet/numbered steps, and keep under ~300 words.'
      }]
    },
    contents: [{
      role: 'user',
      parts: [{
        text: `Topic: ${topic}\nCurrent Lesson: ${lesson}\n\nTask:\n${instructions[mode]}`
      }]
    }],
    generationConfig: {
      temperature: mode === 'practice' || mode === 'examples' ? 0.5 : 0.25,
      maxOutputTokens: 900
    }
  };
}

async function handleAptAiRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  const enabled = isPrototypeEnabled();
  const apiKey = readEnvSetting('GEMINI_API_KEY');
  const model = getFreeTierModel();

  if (req.method === 'GET' && pathname === '/api/aptitude/ai/status') {
    sendJson(res, 200, {
      enabled,
      configured: !!apiKey,
      model,
      scope: '1A',
      freeTierOnly: true
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/aptitude/ai/ask') {
    if (!enabled) {
      sendJson(res, 403, { error: true, code: 'DISABLED', message: 'Aptitude Level 1 AI Assistant prototype is disabled on the server.' });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { error: true, message: err.message || 'Bad request' });
      return;
    }

    const levelCode = String(body.levelCode || '').trim().toUpperCase();
    if (levelCode !== '1A') {
      sendJson(res, 403, { error: true, code: 'LEVEL_RESTRICTED', message: 'Gemini AI Assistant prototype is restricted strictly to Aptitude Level 1 (1A).' });
      return;
    }

    const mode = ALLOWED_MODES.has(body.mode) ? body.mode : 'doubt';
    if (!apiKey) {
      sendJson(res, 503, {
        error: true,
        code: 'NO_API_KEY',
        configured: false,
        message: 'GEMINI_API_KEY is not configured in .env on the server. Add your free Google AI Studio key in .env and restart with npm start.'
      });
      return;
    }

    const promptPayload = buildTutorPrompt(mode, body.topicName, body.videoTitle || body.lessonTitle, body.question);

    try {
      const upstream = await callGeminiFreeApi(apiKey, model, promptPayload);
      if (upstream.status === 429) {
        sendJson(res, 429, {
          error: true,
          code: 'QUOTA_EXCEEDED',
          message: 'Free-tier Gemini rate limit/quota reached. Please wait a few seconds before asking again (no paid fallback is used).'
        });
        return;
      }
      if (upstream.status === 401 || upstream.status === 403) {
        sendJson(res, upstream.status, {
          error: true,
          code: 'AUTH_ERROR',
          message: 'Gemini API key was rejected or does not have access to this free-tier model.'
        });
        return;
      }
      if (upstream.status < 200 || upstream.status >= 300) {
        const rawMsg = (upstream.data && upstream.data.error && upstream.data.error.message) || `Gemini API returned HTTP ${upstream.status}`;
        sendJson(res, 502, {
          error: true,
          code: 'UPSTREAM_ERROR',
          message: String(rawMsg).replace(apiKey, '[REDACTED]')
        });
        return;
      }

      const cand = upstream.data && Array.isArray(upstream.data.candidates) && upstream.data.candidates[0];
      const parts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
      const reply = parts.map((p) => p.text || '').join('\n').trim();
      if (!reply) {
        sendJson(res, 502, { error: true, code: 'EMPTY_REPLY', message: 'Gemini returned an empty response. Try rephrasing your question.' });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        model,
        mode,
        levelCode: '1A',
        reply
      });
    } catch (err) {
      const safeErr = String(err && err.message ? err.message : 'Unable to reach Gemini API.').replace(apiKey, '[REDACTED]');
      sendJson(res, 502, { error: true, code: 'NETWORK_ERROR', message: safeErr });
    }
    return;
  }

  sendJson(res, 404, { error: true, message: 'Unknown Aptitude AI endpoint.' });
}

module.exports = { handleAptAiRoute, ALLOWED_FREE_MODELS, ALLOWED_MODES, buildTutorPrompt };
