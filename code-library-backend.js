const { getAuthSession } = require('./auth-backend');
const db = require('./central-db');

const MAX_BODY_BYTES = 128 * 1024;

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let sz = 0;
    req.on('data', (c) => {
      sz += c.length;
      if (sz > maxBytes) {
        reject(new Error('Request too large'));
        req.destroy();
        return;
      }
      raw += c;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

async function saveSubmittedProgram(studentKey, payload, authSess) {
  const isCustomOrPractice = !!(payload && (payload.isPractice === true || payload.isCustom === true || String(payload.mode || '').toLowerCase() === 'practice'));
  const lang = db.normalizeCodeLibraryLang(payload && payload.language);
  const rawProgramKey = String((payload && payload.programKey) || '').trim();
  const programKey = rawProgramKey || (isCustomOrPractice ? `practice_${lang}_${Date.now()}` : '');
  const courseLevel = String((payload && payload.courseLevel) || (isCustomOrPractice ? 'Practice Arena' : '')).trim();
  const programName = String((payload && (payload.programName || payload.title)) || (isCustomOrPractice ? `${String(lang || '').toUpperCase()} Snippet` : '')).trim();
  const sourceCode = String((payload && payload.sourceCode) == null ? '' : payload.sourceCode);
  const latestOutput = String((payload && payload.latestOutput) == null ? '' : payload.latestOutput);
  if (!lang) {
    throw new Error('Unsupported programming language.');
  }
  if (!programKey || !programName) {
    throw new Error('Program identifier and name are required.');
  }
  if (!sourceCode.trim()) {
    throw new Error('Submitted source code cannot be empty.');
  }
  const now = Date.now();
  return db.upsertCodeLibraryEntry({
    studentKey,
    studentUid: (authSess && authSess.uid) || studentKey,
    studentEmail: (authSess && authSess.email) || '',
    language: lang,
    programKey,
    courseName: (payload && payload.courseName) || (isCustomOrPractice ? 'Practice Arena' : (lang === 'c' ? 'C Programming' : lang.toUpperCase())),
    courseLevel,
    levelNumber: Number(payload && payload.levelNumber) || 0,
    setNumber: Number(payload && payload.setNumber) || 0,
    questionNumber: Number(payload && payload.questionNumber) || 0,
    programName,
    questionText: String((payload && payload.questionText) || ''),
    sourceCode,
    latestOutput,
    submissionStatus: String((payload && payload.submissionStatus) || (isCustomOrPractice ? 'SAVED' : 'SUBMITTED')),
    completionStatus: String((payload && payload.completionStatus) || ''),
    testResults: (payload && payload.testResults && typeof payload.testResults === 'object') ? payload.testResults : null,
    createdAt: Number(payload && payload.createdAt) || now,
    updatedAt: now
  });
}

async function getIsolatedSnippets(studentKey) {
  const rec = await db.getPortalMeta('ws_new_snippets_' + studentKey);
  return Array.isArray(rec && rec.entries) ? rec.entries : [];
}

async function saveIsolatedSnippet(studentKey, payload, authSess) {
  const lang = db.normalizeCodeLibraryLang(payload && payload.language);
  const rawProgramKey = String((payload && payload.programKey) || '').trim();
  const programKey = rawProgramKey || `prac_${lang}_${Date.now()}`;
  const programName = String((payload && (payload.programName || payload.title)) || `${String(lang || '').toUpperCase()} Snippet`).trim();
  const sourceCode = String((payload && payload.sourceCode) == null ? '' : payload.sourceCode);
  const latestOutput = String((payload && payload.latestOutput) == null ? '' : payload.latestOutput);
  if (!lang) throw new Error('Unsupported programming language.');
  if (!programKey || !programName) throw new Error('Snippet key and name are required.');
  if (!sourceCode.trim()) throw new Error('Snippet source code cannot be empty.');
  const list = await getIsolatedSnippets(studentKey);
  const now = Date.now();
  const idx = list.findIndex(x => x.programKey === programKey && x.language === lang);
  const entry = {
    studentKey,
    studentUid: (authSess && authSess.uid) || studentKey,
    language: lang,
    programKey,
    programName,
    sourceCode,
    latestOutput,
    isNewSnippetOnly: true,
    createdAt: idx >= 0 ? (list[idx].createdAt || now) : now,
    updatedAt: now
  };
  if (idx >= 0) list[idx] = entry; else list.unshift(entry);
  await db.setPortalMeta('ws_new_snippets_' + studentKey, { entries: list.slice(0, 100), updatedAt: now });
  return entry;
}

async function handleCodeLibraryRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  const isSnippetRoute = (
    pathname === '/api/snippets' ||
    pathname === '/api/snippets/save' ||
    pathname === '/api/snippets/item' ||
    pathname === '/api/snippets/delete'
  );
  if (
    !isSnippetRoute &&
    pathname !== '/api/code-library' &&
    pathname !== '/api/code-library/save' &&
    pathname !== '/api/code-library/item' &&
    pathname !== '/api/code-library/delete'
  ) {
    return false;
  }

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to access your Code Library.' });
    return true;
  }
  const studentKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email);
  if (!studentKey) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Valid account identity required.' });
    return true;
  }

  if (isSnippetRoute) {
    if (req.method === 'GET' && pathname === '/api/snippets') {
      const langParam = reqUrl.searchParams.get('lang') || '';
      let entries = await getIsolatedSnippets(studentKey);
      if (langParam) {
        const nl = db.normalizeCodeLibraryLang(langParam);
        if (!nl) { sendJson(res, 400, { ok: false, err: 'Unsupported language filter.' }); return true; }
        entries = entries.filter(e => e.language === nl);
      }
      sendJson(res, 200, { ok: true, entries });
      return true;
    }
    if (req.method === 'GET' && pathname === '/api/snippets/item') {
      const langParam = db.normalizeCodeLibraryLang(reqUrl.searchParams.get('lang') || '');
      const keyParam = String(reqUrl.searchParams.get('key') || '').trim();
      const entries = await getIsolatedSnippets(studentKey);
      const entry = entries.find(e => e.programKey === keyParam && (!langParam || e.language === langParam));
      if (!entry) { sendJson(res, 404, { ok: false, err: 'Saved snippet not found.' }); return true; }
      sendJson(res, 200, { ok: true, entry });
      return true;
    }
    if (req.method === 'POST' && pathname === '/api/snippets/save') {
      let body;
      try { body = await readJsonBody(req); } catch (e) { sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' }); return true; }
      try {
        const entry = await saveIsolatedSnippet(studentKey, body, sess);
        sendJson(res, 200, { ok: true, entry, message: `Saved "${entry.programName}" to New Snippet History.` });
      } catch (e) {
        sendJson(res, 400, { ok: false, code: 'SAVE_FAILED', err: e.message || 'Unable to save snippet.' });
      }
      return true;
    }
    if (req.method === 'POST' && pathname === '/api/snippets/delete') {
      let body;
      try { body = await readJsonBody(req); } catch (e) { sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' }); return true; }
      const keyParam = String(body.programKey || body.key || '').trim();
      const list = await getIsolatedSnippets(studentKey);
      const next = list.filter(e => e.programKey !== keyParam);
      if (next.length === list.length) { sendJson(res, 404, { ok: false, err: 'Saved snippet not found.' }); return true; }
      await db.setPortalMeta('ws_new_snippets_' + studentKey, { entries: next, updatedAt: Date.now() });
      sendJson(res, 200, { ok: true, deleted: true, programKey: keyParam });
      return true;
    }
  }

  if (req.method === 'GET' && pathname === '/api/code-library') {
    const langParam = reqUrl.searchParams.get('lang') || '';
    if (langParam && !db.normalizeCodeLibraryLang(langParam)) {
      sendJson(res, 400, { ok: false, err: 'Unsupported language filter.' });
      return true;
    }
    const entries = await db.getCodeLibraryEntries(studentKey, langParam);
    sendJson(res, 200, { ok: true, entries });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/code-library/item') {
    const langParam = db.normalizeCodeLibraryLang(reqUrl.searchParams.get('lang') || '');
    const keyParam = String(reqUrl.searchParams.get('key') || '').trim();
    if (!langParam || !keyParam) {
      sendJson(res, 400, { ok: false, err: 'Valid language and program key are required.' });
      return true;
    }
    const entry = await db.getCodeLibraryEntry(studentKey, langParam, keyParam);
    if (!entry) {
      sendJson(res, 404, { ok: false, err: 'Saved program not found.' });
      return true;
    }
    sendJson(res, 200, { ok: true, entry });
    return true;
  }

  if (req.method === 'DELETE' && pathname === '/api/code-library/item') {
    const langParam = db.normalizeCodeLibraryLang(reqUrl.searchParams.get('lang') || '');
    const keyParam = String(reqUrl.searchParams.get('key') || '').trim();
    if (!langParam || !keyParam) {
      sendJson(res, 400, { ok: false, err: 'Valid language and program key are required.' });
      return true;
    }
    const deleted = await db.deleteCodeLibraryEntry(studentKey, langParam, keyParam);
    if (!deleted) {
      sendJson(res, 404, { ok: false, err: 'Saved snippet not found.' });
      return true;
    }
    sendJson(res, 200, { ok: true, deleted: true, language: langParam, programKey: keyParam });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/code-library/delete') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const langParam = db.normalizeCodeLibraryLang(body.language || '');
    const keyParam = String(body.programKey || body.key || '').trim();
    if (!langParam || !keyParam) {
      sendJson(res, 400, { ok: false, err: 'Valid language and programKey are required.' });
      return true;
    }
    const deleted = await db.deleteCodeLibraryEntry(studentKey, langParam, keyParam);
    if (!deleted) {
      sendJson(res, 404, { ok: false, err: 'Saved snippet not found.' });
      return true;
    }
    sendJson(res, 200, { ok: true, deleted: true, language: langParam, programKey: keyParam });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/code-library/save') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    try {
      const entry = await saveSubmittedProgram(studentKey, body, sess);
      sendJson(res, 200, { ok: true, entry, message: `Saved "${entry.programName}" to Code Library.` });
    } catch (e) {
      sendJson(res, e && e.statusCode ? e.statusCode : 400, {
        ok: false,
        code: (e && e.code) || 'SAVE_FAILED',
        err: e.message || 'Unable to save program.'
      });
    }
    return true;
  }

  return false;
}

module.exports = {
  handleCodeLibraryRoute,
  saveSubmittedProgram
};
