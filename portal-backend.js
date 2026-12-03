const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getAuthSession } = require('./auth-backend');
const {
  APT_LEVEL_DEFS,
  getLevelDef,
  getPublicLevelData,
  gradeLevelSubmission
} = require('./apt-level-mcq');

const STORE_PATH = path.join(__dirname, 'portal-store.json');

const PROG_TRACKS = {
  c1: { sets: 5, lang: 'c', levelName: 'C Level 1', req: null },
  c2: { sets: 28, lang: 'c', levelName: 'C Level 2', req: null },
  c3: { sets: 26, lang: 'c', levelName: 'C Level 3A', req: null },
  c3b: { sets: 5, lang: 'c', levelName: 'C Level 3B', req: 'c3' },
  c4: { sets: 5, lang: 'c', levelName: 'C Level 4', req: 'c3' },
  c5: { sets: 5, lang: 'c', levelName: 'C Level 5', req: 'c4' },
  c6: { sets: 3, lang: 'c', levelName: 'C Level 6', req: 'c5' },
  py1: { sets: 5, lang: 'python', family: 'py', level: 1, req: 'c3' },
  py2: { sets: 5, lang: 'python', family: 'py', level: 2, req: 'py1' },
  py3: { sets: 5, lang: 'python', family: 'py', level: 3, req: 'py2' },
  py4: { sets: 5, lang: 'python', family: 'py', level: 4, req: 'py3' },
  py5: { sets: 5, lang: 'python', family: 'py', level: 5, req: 'py4' },
  py6: { sets: 5, lang: 'python', family: 'py', level: 6, req: 'py5' },
  jv1: { sets: 5, lang: 'java', family: 'java', level: 1, req: 'c3' },
  jv2: { sets: 5, lang: 'java', family: 'java', level: 2, req: 'jv1' },
  jv3: { sets: 5, lang: 'java', family: 'java', level: 3, req: 'jv2' },
  jv4: { sets: 5, lang: 'java', family: 'java', level: 4, req: 'jv3' },
  jv5: { sets: 5, lang: 'java', family: 'java', level: 5, req: 'jv4' },
  cpp1: { sets: 5, lang: 'cpp', family: 'cpp', level: 1, req: 'c3' },
  cpp2: { sets: 5, lang: 'cpp', family: 'cpp', level: 2, req: 'cpp1' },
  cpp3: { sets: 5, lang: 'cpp', family: 'cpp', level: 3, req: 'cpp2' },
  cpp4: { sets: 5, lang: 'cpp', family: 'cpp', level: 4, req: 'cpp3' },
  cpp5: { sets: 3, lang: 'cpp', family: 'cpp', level: 5, req: 'cpp4' },
  cpp6: { sets: 0, lang: 'cpp', family: 'cpp', level: 6, req: 'cpp5', blocked: true, blockedReason: 'C++ Level 6 (Classes and Objects) is blocked: JSCPP C++ parser does not support the class keyword and g++ is not installed.' },
  cpp7: { sets: 0, lang: 'cpp', family: 'cpp', level: 7, req: 'cpp6', blocked: true, blockedReason: 'C++ Level 7 (File Handling) is blocked: <fstream>/file I/O is restricted in sandbox and g++ is not installed.' },
  cpp8: { sets: 0, lang: 'cpp', family: 'cpp', level: 8, req: 'cpp7', blocked: true, blockedReason: 'C++ Level 8 (Inheritance and Overriding) is blocked: JSCPP C++ parser does not support class inheritance/virtual dispatch and g++ is not installed.' },
  cpp9: { sets: 0, lang: 'cpp', family: 'cpp', level: 9, req: 'cpp8', blocked: true, blockedReason: 'C++ Level 9 (File Reading and Writing Operations) is blocked: <fstream>/file I/O is restricted in sandbox and g++ is not installed.' },
  cpp10: { sets: 0, lang: 'cpp', family: 'cpp', level: 10, req: 'cpp9', blocked: true, blockedReason: 'C++ Level 10 (Exception Handling) is blocked: JSCPP C++ parser does not support try/catch/throw and g++ is not installed.' },
  sql1: { sets: 5, lang: 'sql', family: 'sql', level: 1, levelName: 'Database Programming Level 1', req: 'c3' },
  sql2: { sets: 5, lang: 'sql', family: 'sql', level: 2, levelName: 'Database Programming Level 2', req: 'sql1' },
  sql3: { sets: 5, lang: 'sql', family: 'sql', level: 3, levelName: 'Database Programming Level 3', req: 'sql2' },
  sql4: { sets: 5, lang: 'sql', family: 'sql', level: 4, levelName: 'Database Programming Level 4', req: 'sql3' },
  sql5: { sets: 5, lang: 'sql', family: 'sql', level: 5, levelName: 'Database Programming Level 5', req: 'sql4' },
  sql6: { sets: 5, lang: 'sql', family: 'sql', level: 6, levelName: 'Database Programming Level 6', req: 'sql5' },
  sql7: { sets: 5, lang: 'sql', family: 'sql', level: 7, levelName: 'Database Programming Level 7', req: 'sql6' }
};

function readStore() {
  let base = {
    users: {},
    settings: { unlockPython: false, unlockJava: false, unlockCpp: false, unlockSql: false },
    managedContent: {
      videos: [],
      resources: [],
      courseVideoOverrides: {}
    }
  };
  if (fs.existsSync(STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') base = parsed;
    } catch (_) { }
  }
  if (!base.users || typeof base.users !== 'object') base.users = {};
  if (!base.settings || typeof base.settings !== 'object') base.settings = {};
  if (typeof base.settings.unlockPython !== 'boolean') base.settings.unlockPython = false;
  if (typeof base.settings.unlockJava !== 'boolean') base.settings.unlockJava = false;
  if (typeof base.settings.unlockCpp !== 'boolean') base.settings.unlockCpp = false;
  if (typeof base.settings.unlockSql !== 'boolean') base.settings.unlockSql = false;
  delete base.settings.showSchedule;
  if (!base.managedContent || typeof base.managedContent !== 'object') base.managedContent = {};
  if (!Array.isArray(base.managedContent.videos)) base.managedContent.videos = [];
  if (!Array.isArray(base.managedContent.resources)) base.managedContent.resources = [];
  if (!base.managedContent.courseVideoOverrides || typeof base.managedContent.courseVideoOverrides !== 'object') base.managedContent.courseVideoOverrides = {};
  return base;
}

function writeStore(data) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function ensureUserRecord(store, rawUser) {
  const userKey = String(rawUser || 'vivinkg@email.com').trim().toLowerCase() || 'vivinkg@email.com';
  if (!store.users[userKey]) store.users[userKey] = { prog: {}, aptMcq: {} };
  const u = store.users[userKey];
  if (!u.prog || typeof u.prog !== 'object') u.prog = {};
  for (const cat of Object.keys(PROG_TRACKS)) {
    if (!u.prog[cat]) u.prog[cat] = { unlocked: 1, done: {}, scores: {}, att: null };
    if (!u.prog[cat].done) u.prog[cat].done = {};
    if (!u.prog[cat].scores) u.prog[cat].scores = {};
    if (!Number.isFinite(u.prog[cat].unlocked) || u.prog[cat].unlocked < 1) u.prog[cat].unlocked = 1;
  }
  if (!u.aptMcq || typeof u.aptMcq !== 'object') u.aptMcq = {};
  if (!u.aptLevels || typeof u.aptLevels !== 'object') u.aptLevels = { watched: {}, results: {} };
  if (!u.aptLevels.watched || typeof u.aptLevels.watched !== 'object') u.aptLevels.watched = {};
  if (!u.aptLevels.results || typeof u.aptLevels.results !== 'object') u.aptLevels.results = {};
  if (u.trialChallenge !== undefined && u.trialChallenge !== null && typeof u.trialChallenge !== 'object') u.trialChallenge = null;
  if (!u.manualUnlocks || typeof u.manualUnlocks !== 'object') u.manualUnlocks = { py: false, java: false, cpp: false, sql: false };
  if (typeof u.manualUnlocks.sql !== 'boolean') u.manualUnlocks.sql = false;
  return { userKey, u };
}

function computeAptLevelStatus(u) {
  const watched = (u && u.aptLevels && u.aptLevels.watched) || {};
  const results = (u && u.aptLevels && u.aptLevels.results) || {};
  return APT_LEVEL_DEFS.map(def => {
    const reqKeys = [...new Set(def.requiredVideos.map(v => v.key))];
    const missingKeys = reqKeys.filter(k => !watched[k]);
    return {
      code: def.code,
      name: def.name,
      topics: def.topics,
      totalQuestions: 50,
      requiredVideos: def.requiredVideos,
      requiredKeys: reqKeys,
      totalRequired: reqKeys.length,
      watchedCount: reqKeys.length - missingKeys.length,
      missingKeys,
      assessmentUnlocked: missingKeys.length === 0,
      result: results[def.code] || null
    };
  });
}

function isC2C3FullyCompleted(u) {
  if (!u || !u.prog) return false;
  const c2 = u.prog.c2 && u.prog.c2.done;
  const c3 = u.prog.c3 && u.prog.c3.done;
  if (!c2 || !c3) return false;
  for (let s = 1; s <= PROG_TRACKS.c2.sets; s++) {
    if (c2[s] == null || Number(c2[s]) < 90) return false;
  }
  for (let s = 1; s <= PROG_TRACKS.c3.sets; s++) {
    if (c3[s] == null || Number(c3[s]) < 90) return false;
  }
  return true;
}

function isFamilyManuallyUnlocked(family, settings) {
  if (!settings) return false;
  if (family === 'py') return !!settings.unlockPython;
  if (family === 'java') return !!settings.unlockJava;
  if (family === 'cpp') return !!settings.unlockCpp;
  if (family === 'sql') return !!settings.unlockSql;
  return false;
}

function isTrackUnlocked(u, cat, settings) {
  const meta = PROG_TRACKS[cat];
  if (!meta) return { ok: false, reason: 'Unknown assessment category.' };
  if (meta.blocked) return { ok: false, reason: meta.blockedReason || 'Blocked by sandbox runtime limitations.' };

  if (meta.family && ['py', 'java', 'cpp', 'sql'].includes(meta.family)) {
    const manual = isFamilyManuallyUnlocked(meta.family, settings) || !!(u.manualUnlocks && u.manualUnlocks[meta.family]);
    const stage2 = isC2C3FullyCompleted(u);
    const fullUnlocked = manual || stage2;
    const trialPassed = !!(u.trialChallenge && u.trialChallenge.passed === true);

    if (meta.level === 1) {
      if (fullUnlocked) {
        return { ok: true, fullUnlocked: true, trialOnly: false, adminOverride: manual };
      }
      if (trialPassed) {
        return { ok: true, fullUnlocked: false, trialOnly: true, allowedSet: 1, allowedQIdx: 0 };
      }
      return {
        ok: false,
        needsTrial: true,
        reason: 'Locked: Pass the 1-question C Level 3 Trial Challenge for Set 1 · Question 1 access, or pass all C Level 2 & Level 3 programs for full course unlock.'
      };
    }

    // Levels 2+ require full course unlock AND previous level completed
    if (!fullUnlocked) {
      return {
        ok: false,
        trialRestricted: trialPassed,
        reason: `Level ${meta.level} requires completing all C Programming Level 2 & Level 3 programs (full course unlock).`
      };
    }
  }

  if (!meta.req) return { ok: true, fullUnlocked: true, trialOnly: false };
  const prevMeta = PROG_TRACKS[meta.req];
  const prev = u.prog[meta.req];
  const reqSets = prevMeta.sets;
  const prevLabel = prevMeta.levelName || (prevMeta.level ? `Level ${prevMeta.level}` : meta.req);
  const curLabel = meta.levelName || (meta.level ? `Level ${meta.level}` : cat);
  for (let s = 1; s <= reqSets; s++) {
    if (prev.done[s] == null) {
      return {
        ok: false,
        reason: `${curLabel} is locked. Complete all ${reqSets} ${(prevMeta.family || prevMeta.lang === 'sql') ? 'sets' : 'levels'} of ${prevLabel} first.`
      };
    }
  }
  return { ok: true, fullUnlocked: true, trialOnly: false };
}

function checkSetAccess(u, cat, setNum, settings, qIdx = null) {
  const lvCheck = isTrackUnlocked(u, cat, settings);
  if (!lvCheck.ok) return lvCheck;
  const meta = PROG_TRACKS[cat];
  const l = Number(setNum);
  if (!Number.isInteger(l) || l < 1 || l > meta.sets) {
    return { ok: false, reason: 'Invalid level/set number.' };
  }
  if (lvCheck.trialOnly) {
    if (l !== 1 || (qIdx !== null && Number(qIdx) !== 0)) {
      return {
        ok: false,
        code: 'TRIAL_RESTRICTED',
        reason: 'Trial access unlocks only Level 1 – Set 1 – Question 1. Complete all C Programming Level 2 & Level 3 programs for full course unlock.'
      };
    }
    return { ok: true, trialOnly: true };
  }
  const rec = u.prog[cat];
  if (l > rec.unlocked && rec.done[l] == null) {
    const unit = meta.family ? 'Set' : 'Level';
    return {
      ok: false,
      reason: `${unit} ${l} is locked. Complete ${unit} ${rec.unlocked} first.`
    };
  }
  return { ok: true, trialOnly: false };
}

function computeLockMap(u, settings) {
  const out = {};
  for (const cat of Object.keys(PROG_TRACKS)) {
    const meta = PROG_TRACKS[cat];
    const tr = u.prog[cat];
    const lvCheck = isTrackUnlocked(u, cat, settings);
    const doneCount = Object.keys(tr.done).length;
    out[cat] = {
      unlocked: tr.unlocked,
      done: tr.done,
      levelUnlocked: lvCheck.ok,
      fullUnlocked: !!lvCheck.fullUnlocked,
      trialOnly: !!lvCheck.trialOnly,
      needsTrial: !!lvCheck.needsTrial,
      levelCompleted: doneCount >= meta.sets,
      lockReason: lvCheck.ok ? '' : lvCheck.reason
    };
  }
  return out;
}

function readJsonBody(req, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let sz = 0;
    req.on('data', c => {
      sz += c.length;
      if (sz > maxBytes) { reject(new Error('Request too large')); req.destroy(); return; }
      raw += c;
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

async function handlePortalRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  const pathname = reqUrl.pathname;
  const store = readStore();

  // ===== Admin Settings (Protected strictly for Admin role) =====
  if (pathname === '/api/admin/settings') {
    if (!isAdminAuthorized || !isAdminAuthorized(req)) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    if (req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        settings: {
          unlockPython: !!store.settings.unlockPython,
          unlockJava: !!store.settings.unlockJava,
          unlockCpp: !!store.settings.unlockCpp,
          unlockSql: !!store.settings.unlockSql
        }
      });
      return true;
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      if (typeof body.unlockPython === 'boolean') store.settings.unlockPython = body.unlockPython;
      if (typeof body.unlockJava === 'boolean') store.settings.unlockJava = body.unlockJava;
      if (typeof body.unlockCpp === 'boolean') store.settings.unlockCpp = body.unlockCpp;
      if (typeof body.unlockSql === 'boolean') store.settings.unlockSql = body.unlockSql;
      writeStore(store);
      const sessOpt = getAuthSession(req);
      let locks = null;
      if (sessOpt) {
        const { u } = ensureUserRecord(store, sessOpt.email);
        locks = computeLockMap(u, store.settings);
      }
      sendJson(res, 200, {
        ok: true,
        settings: {
          unlockPython: !!store.settings.unlockPython,
          unlockJava: !!store.settings.unlockJava,
          unlockCpp: !!store.settings.unlockCpp,
          unlockSql: !!store.settings.unlockSql
        },
        locks
      });
      return true;
    }
  }

  if (pathname === '/api/admin/student-access' && req.method === 'POST') {
    if (!isAdminAuthorized || !isAdminAuthorized(req)) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) {
      sendJson(res, 400, { ok: false, err: 'Student email is required.' });
      return true;
    }
    const { u } = ensureUserRecord(store, email);
    if (typeof body.py === 'boolean') u.manualUnlocks.py = body.py;
    if (typeof body.java === 'boolean') u.manualUnlocks.java = body.java;
    if (typeof body.cpp === 'boolean') u.manualUnlocks.cpp = body.cpp;
    if (typeof body.sql === 'boolean') u.manualUnlocks.sql = body.sql;
    if (body.grantTrial === true) {
      u.trialChallenge = Object.assign({ qIdx: 0, assignedAt: Date.now() }, u.trialChallenge || {}, { passed: true, passedAt: Date.now() });
    }
    writeStore(store);
    sendJson(res, 200, { ok: true, email, manualUnlocks: u.manualUnlocks, trialPassed: !!(u.trialChallenge && u.trialChallenge.passed) });
    return true;
  }

  if (pathname === '/api/admin/content' && req.method === 'POST') {
    if (!isAdminAuthorized || !isAdminAuthorized(req)) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const action = String(body.action || '');
    if (action === 'override-course-video') {
      const courseKey = String(body.courseKey || '').trim().toLowerCase();
      const title = String(body.title || '').trim().slice(0, 160);
      const url = String(body.url || '').trim().slice(0, 240);
      if (!courseKey) { sendJson(res, 400, { ok: false, err: 'courseKey is required.' }); return true; }
      store.managedContent.courseVideoOverrides[courseKey] = { title, url, updatedAt: Date.now() };
    } else if (action === 'add-video') {
      const course = String(body.course || 'General').trim().slice(0, 60);
      const title = String(body.title || '').trim().slice(0, 160);
      const url = String(body.url || '').trim().slice(0, 240);
      if (!title || !url) { sendJson(res, 400, { ok: false, err: 'Video title and URL are required.' }); return true; }
      store.managedContent.videos.unshift({ id: 'vid_' + Date.now(), course, title, url, addedAt: Date.now() });
    } else if (action === 'remove-video') {
      store.managedContent.videos = store.managedContent.videos.filter(v => v.id !== body.id);
    } else if (action === 'add-resource') {
      const course = String(body.course || 'General').trim().slice(0, 60);
      const title = String(body.title || '').trim().slice(0, 160);
      const url = String(body.url || '').trim().slice(0, 240);
      if (!title || !/^https?:\/\//i.test(url)) { sendJson(res, 400, { ok: false, err: 'Resource title and valid http(s) URL required.' }); return true; }
      store.managedContent.resources.unshift({ id: 'res_' + Date.now(), course, title, url, addedAt: Date.now() });
    } else if (action === 'remove-resource') {
      store.managedContent.resources = store.managedContent.resources.filter(r => r.id !== body.id);
    }
    writeStore(store);
    sendJson(res, 200, { ok: true, managedContent: store.managedContent });
    return true;
  }

  if (pathname === '/api/content' && req.method === 'GET') {
    const sessOpt = getAuthSession(req);
    if (!sessOpt && (!isAdminAuthorized || !isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Authentication required.' });
      return true;
    }
    sendJson(res, 200, { ok: true, managedContent: store.managedContent });
    return true;
  }

  const sess = getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to access your portal data.' });
    return true;
  }
  const sessionEmail = sess.email;

  // ===== Aptitude 14-Level Video Gate & 50-MCQ Assessment APIs =====
  if (req.method === 'GET' && pathname === '/api/aptitude/level/status') {
    const { u } = ensureUserRecord(store, sessionEmail);
    writeStore(store);
    sendJson(res, 200, {
      ok: true,
      watched: u.aptLevels.watched,
      levels: computeAptLevelStatus(u)
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/aptitude/level/video-complete') {
    const body = await readJsonBody(req);
    const { u } = ensureUserRecord(store, sessionEmail);
    const rawKeys = Array.isArray(body.keys) ? body.keys : (body.key ? [body.key] : []);
    const validKeySet = new Set();
    APT_LEVEL_DEFS.forEach(d => d.requiredVideos.forEach(v => validKeySet.add(v.key)));
    const now = Date.now();
    rawKeys.forEach(rk => {
      const k = String(rk || '').trim();
      if (validKeySet.has(k) && !u.aptLevels.watched[k]) {
        u.aptLevels.watched[k] = now;
      }
    });
    writeStore(store);
    sendJson(res, 200, {
      ok: true,
      watched: u.aptLevels.watched,
      levels: computeAptLevelStatus(u)
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/aptitude/level/mcq') {
    const levelCode = String(reqUrl.searchParams.get('level') || '').trim().toUpperCase();
    const { u } = ensureUserRecord(store, sessionEmail);
    const statusList = computeAptLevelStatus(u);
    const lvStatus = statusList.find(x => x.code === levelCode);
    if (!lvStatus) {
      sendJson(res, 404, { ok: false, err: 'Unknown Aptitude level: ' + levelCode });
      return true;
    }
    if (!lvStatus.assessmentUnlocked) {
      sendJson(res, 403, {
        ok: false,
        code: 'VIDEOS_REQUIRED',
        err: `Complete all ${lvStatus.totalRequired} required video lessons in ${lvStatus.name} before starting the 50-MCQ assessment.`,
        levelStatus: lvStatus
      });
      return true;
    }
    const data = getPublicLevelData(levelCode);
    sendJson(res, 200, { ok: true, ...data, levelStatus: lvStatus });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/aptitude/level/submit') {
    const body = await readJsonBody(req);
    const levelCode = String(body.level || '').trim().toUpperCase();
    const { u } = ensureUserRecord(store, sessionEmail);
    const statusList = computeAptLevelStatus(u);
    const lvStatus = statusList.find(x => x.code === levelCode);
    if (!lvStatus) {
      sendJson(res, 404, { ok: false, err: 'Unknown Aptitude level.' });
      return true;
    }
    if (!lvStatus.assessmentUnlocked) {
      sendJson(res, 403, {
        ok: false,
        code: 'VIDEOS_REQUIRED',
        err: `Complete all required video lessons in ${lvStatus.name} before submitting the assessment.`,
        levelStatus: lvStatus
      });
      return true;
    }
    const graded = gradeLevelSubmission(levelCode, body.answers);
    const prev = u.aptLevels.results[levelCode];
    u.aptLevels.results[levelCode] = {
      score: graded.score,
      max: graded.max,
      pct: graded.pct,
      bestScore: Math.max(graded.score, (prev && prev.bestScore) || 0),
      topicBreakdown: graded.topicBreakdown,
      at: Date.now()
    };
    writeStore(store);
    sendJson(res, 200, {
      ok: true,
      ...graded,
      savedResult: u.aptLevels.results[levelCode],
      levels: computeAptLevelStatus(u)
    });
    return true;
  }

  // ===== Stage 1 Trial Challenge (Random C Level 3 question) =====
  if (req.method === 'GET' && pathname === '/api/trial/challenge') {
    const { u } = ensureUserRecord(store, sessionEmail);
    if (!u.trialChallenge || !Number.isInteger(u.trialChallenge.qIdx)) {
      const qIdx = crypto.randomInt(0, PROG_TRACKS.c3.sets * 2); // 0..51 across C3
      u.trialChallenge = { qIdx, assignedAt: Date.now(), passed: false, passedAt: null };
      writeStore(store);
    }
    sendJson(res, 200, {
      ok: true,
      trialChallenge: u.trialChallenge,
      c2c3Completed: isC2C3FullyCompleted(u),
      locks: computeLockMap(u, store.settings)
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/trial/submit') {
    const body = await readJsonBody(req);
    const { u } = ensureUserRecord(store, sessionEmail);
    if (!u.trialChallenge || !Number.isInteger(u.trialChallenge.qIdx)) {
      sendJson(res, 400, { ok: false, err: 'No trial challenge assigned yet. Open the Trial Challenge first.' });
      return true;
    }
    if (u.trialChallenge.passed) {
      sendJson(res, 200, {
        ok: true,
        alreadyPassed: true,
        trialChallenge: u.trialChallenge,
        locks: computeLockMap(u, store.settings)
      });
      return true;
    }
    const totalCases = Number(body.totalCases || 0);
    const passedCases = Number(body.passedCases || 0);
    const allPassed = body.passed === true && totalCases >= 2 && passedCases === totalCases;
    if (!allPassed) {
      u.trialChallenge.lastAttemptAt = Date.now();
      u.trialChallenge.lastPassedCases = passedCases;
      u.trialChallenge.lastTotalCases = totalCases;
      writeStore(store);
      sendJson(res, 200, {
        ok: true,
        passed: false,
        trialChallenge: u.trialChallenge,
        locks: computeLockMap(u, store.settings),
        err: `All ${totalCases || 'required'} test cases must pass to unlock Trial Access (passed ${passedCases}/${totalCases}).`
      });
      return true;
    }
    u.trialChallenge.passed = true;
    u.trialChallenge.passedAt = Date.now();
    u.trialChallenge.lastPassedCases = passedCases;
    u.trialChallenge.lastTotalCases = totalCases;
    writeStore(store);
    sendJson(res, 200, {
      ok: true,
      passed: true,
      trialChallenge: u.trialChallenge,
      locks: computeLockMap(u, store.settings)
    });
    return true;
  }

  // ===== Progress & Sequential Level Lock APIs =====
  if (req.method === 'GET' && pathname === '/api/progress') {
    const { u } = ensureUserRecord(store, sessionEmail);
    writeStore(store);
    sendJson(res, 200, {
      ok: true,
      settings: {
        unlockPython: !!store.settings.unlockPython,
        unlockJava: !!store.settings.unlockJava,
        unlockCpp: !!store.settings.unlockCpp,
        unlockSql: !!store.settings.unlockSql
      },
      trialChallenge: u.trialChallenge || null,
      c2c3Completed: isC2C3FullyCompleted(u),
      locks: computeLockMap(u, store.settings),
      aptMcq: u.aptMcq
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/progress/sync') {
    const body = await readJsonBody(req);
    const { u } = ensureUserRecord(store, sessionEmail);
    // Preserve existing C2/C3 completions safely without allowing illegitimate jumps above verified completions
    if (body.cProg && typeof body.cProg === 'object') {
      for (const cat of ['c1', 'c2', 'c3', 'c3b', 'c4', 'c5', 'c6']) {
        const inc = body.cProg[cat];
        if (!inc || typeof inc !== 'object') continue;
        if (inc.done && typeof inc.done === 'object') {
          for (const [k, sc] of Object.entries(inc.done)) {
            const lvl = Number(k);
            if (Number.isInteger(lvl) && lvl >= 1 && lvl <= PROG_TRACKS[cat].sets && typeof sc === 'number') {
              u.prog[cat].done[lvl] = Math.max(u.prog[cat].done[lvl] || 0, sc);
            }
          }
        }
        // Recompute sequential unlocked from lowest incomplete level
        let maxSeq = 1;
        while (maxSeq < PROG_TRACKS[cat].sets && u.prog[cat].done[maxSeq] != null) maxSeq++;
        if (typeof inc.unlocked === 'number' && u.prog[cat].done[1] == null && inc.unlocked > 1 && Object.keys(u.prog[cat].done).length === 0) {
          // If migrating legacy unlocked count safely when existing progress used older rules
          u.prog[cat].unlocked = Math.min(PROG_TRACKS[cat].sets, Math.max(u.prog[cat].unlocked, inc.unlocked));
        } else {
          u.prog[cat].unlocked = Math.max(u.prog[cat].unlocked, maxSeq);
        }
      }
    }
    writeStore(store);
    sendJson(res, 200, {
      ok: true,
      settings: {
        unlockPython: !!store.settings.unlockPython,
        unlockJava: !!store.settings.unlockJava,
        unlockCpp: !!store.settings.unlockCpp,
        unlockSql: !!store.settings.unlockSql
      },
      trialChallenge: u.trialChallenge || null,
      c2c3Completed: isC2C3FullyCompleted(u),
      locks: computeLockMap(u, store.settings),
      aptMcq: u.aptMcq
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/start') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const { u } = ensureUserRecord(store, sessionEmail);
    const access = checkSetAccess(u, cat, setNum, store.settings);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason, locks: computeLockMap(u, store.settings) });
      return true;
    }
    u.prog[cat].att = { setNum, startedAt: Date.now(), qScores: {} };
    writeStore(store);
    sendJson(res, 200, { ok: true, cat, setNum, locks: computeLockMap(u, store.settings) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/submit') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const qIdx = Number(body.qIdx);
    const { u } = ensureUserRecord(store, sessionEmail);
    const access = checkSetAccess(u, cat, setNum, store.settings, qIdx);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: access.code || 'LEVEL_LOCKED', err: access.reason });
      return true;
    }
    if (!u.prog[cat].att || u.prog[cat].att.setNum !== setNum) {
      u.prog[cat].att = { setNum, startedAt: Date.now(), qScores: {} };
    }
    const score = Math.max(0, Math.min(100, Number(body.score || 0)));
    const completed = !!body.completed;
    const prev = u.prog[cat].att.qScores[qIdx];
    if (!prev || score >= prev.score) {
      u.prog[cat].att.qScores[qIdx] = { score, completed: completed || !!(prev && prev.completed) };
    }
    writeStore(store);
    sendJson(res, 200, { ok: true, recorded: u.prog[cat].att.qScores[qIdx] });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/finish') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const { u } = ensureUserRecord(store, sessionEmail);
    const access = checkSetAccess(u, cat, setNum, store.settings);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason, locks: computeLockMap(u, store.settings) });
      return true;
    }
    const meta = PROG_TRACKS[cat];
    const att = u.prog[cat].att;
    const qIds = Array.isArray(body.qIndices) ? body.qIndices : [2 * setNum - 2, 2 * setNum - 1];
    // Use server-recorded submission scores if present, or verify payload consistency
    const scores = qIds.map(qi => {
      const srv = att && att.qScores && att.qScores[qi];
      return srv ? srv : { score: 0, completed: false };
    });
    const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b.score, 0) / scores.length) : 0;
    const allCompleted = scores.length > 0 && scores.every(x => x.completed);
    const elig = allCompleted && avgScore >= 90;
    if (elig && !access.trialOnly) {
      u.prog[cat].done[setNum] = Math.max(u.prog[cat].done[setNum] || 0, avgScore);
      u.prog[cat].unlocked = Math.max(u.prog[cat].unlocked, Math.min(meta.sets, setNum + 1));
    }
    u.prog[cat].att = null;
    writeStore(store);
    sendJson(res, 200, { ok: true, score: avgScore, elig, trialOnly: !!access.trialOnly, c2c3Completed: isC2C3FullyCompleted(u), locks: computeLockMap(u, store.settings) });
    return true;
  }

  return false;
}

module.exports = {
  handlePortalRoute,
  PROG_TRACKS,
  readStore
};
