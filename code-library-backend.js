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
  if (payload && (payload.isPractice === true || String(payload.mode || '').toLowerCase() === 'practice')) {
    const err = new Error('Practice editor code cannot be saved in Code Library.');
    err.statusCode = 403;
    err.code = 'PRACTICE_SAVE_FORBIDDEN';
    throw err;
  }
  const lang = db.normalizeCodeLibraryLang(payload && payload.language);
  const programKey = String((payload && payload.programKey) || '').trim();
  if (programKey.toLowerCase().startsWith('practice_')) {
    const err = new Error('Practice editor code cannot be saved in Code Library.');
    err.statusCode = 403;
    err.code = 'PRACTICE_SAVE_FORBIDDEN';
    throw err;
  }
  const courseLevel = String((payload && payload.courseLevel) || '').trim();
  const programName = String((payload && payload.programName) || '').trim();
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
    courseName: (payload && payload.courseName) || (lang === 'c' ? 'C Programming' : lang.toUpperCase()),
    courseLevel,
    levelNumber: Number(payload && payload.levelNumber) || 0,
    setNumber: Number(payload && payload.setNumber) || 0,
    questionNumber: Number(payload && payload.questionNumber) || 0,
    programName,
    questionText: String((payload && payload.questionText) || ''),
    sourceCode,
    latestOutput,
    submissionStatus: String((payload && payload.submissionStatus) || 'SUBMITTED'),
    completionStatus: String((payload && payload.completionStatus) || ''),
    testResults: (payload && payload.testResults && typeof payload.testResults === 'object') ? payload.testResults : null,
    createdAt: now,
    updatedAt: now
  });
}

async function handleCodeLibraryRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (pathname !== '/api/code-library' && pathname !== '/api/code-library/save' && pathname !== '/api/code-library/item') {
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
