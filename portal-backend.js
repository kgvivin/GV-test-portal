const crypto = require('crypto');
const { getAuthSession } = require('./auth-backend');
const db = require('./central-db');
const Scoring = require('./assets/js/scoring');
const { dispatchToWorker } = require('./lang-runner');
const QuestionBank = require('./question-bank');
const {
  APT_LEVEL_DEFS,
  getLevelDef,
  getPublicLevelData,
  gradeLevelSubmission
} = require('./apt-level-mcq');

const PROG_TRACKS = {
  c1: { sets: 9, lang: 'c', levelName: 'C Level 1', req: null },
  c2: { sets: 32, lang: 'c', levelName: 'C Level 2', req: null },
  c3: { sets: 30, lang: 'c', levelName: 'C Level 3A', req: null },
  c3b: { sets: 5, lang: 'c', levelName: 'C Level 3B', req: null },
  c4: { sets: 7, lang: 'c', levelName: 'C Level 4', req: null },
  c5: { sets: 7, lang: 'c', levelName: 'C Level 5', req: null },
  c6: { sets: 4, lang: 'c', levelName: 'C Level 6', req: null },
  py1: { sets: 8, lang: 'python', family: 'py', level: 1, req: null },
  py2: { sets: 7, lang: 'python', family: 'py', level: 2, req: null },
  py3: { sets: 7, lang: 'python', family: 'py', level: 3, req: null },
  py4: { sets: 7, lang: 'python', family: 'py', level: 4, req: null },
  py5: { sets: 6, lang: 'python', family: 'py', level: 5, req: null },
  py6: { sets: 5, lang: 'python', family: 'py', level: 6, req: null },
  jv1: { sets: 7, lang: 'java', family: 'java', level: 1, req: null },
  jv2: { sets: 7, lang: 'java', family: 'java', level: 2, req: null },
  jv3: { sets: 7, lang: 'java', family: 'java', level: 3, req: null },
  jv4: { sets: 6, lang: 'java', family: 'java', level: 4, req: null },
  jv5: { sets: 5, lang: 'java', family: 'java', level: 5, req: null },
  cpp1: { sets: 7, lang: 'cpp', family: 'cpp', level: 1, req: null },
  cpp2: { sets: 7, lang: 'cpp', family: 'cpp', level: 2, req: null },
  cpp3: { sets: 7, lang: 'cpp', family: 'cpp', level: 3, req: null },
  cpp4: { sets: 6, lang: 'cpp', family: 'cpp', level: 4, req: null },
  cpp5: { sets: 3, lang: 'cpp', family: 'cpp', level: 5, req: null },
  cpp6: { sets: 0, lang: 'cpp', family: 'cpp', level: 6, req: null, blocked: true, blockedReason: 'C++ Level 6 (Classes and Objects) requires native g++ runtime (JSCPP lacks class keyword on Node serverless).' },
  cpp7: { sets: 0, lang: 'cpp', family: 'cpp', level: 7, req: null, blocked: true, blockedReason: 'C++ Level 7 (File Handling) requires native g++ runtime (<fstream> restricted on Node serverless).' },
  cpp8: { sets: 0, lang: 'cpp', family: 'cpp', level: 8, req: null, blocked: true, blockedReason: 'C++ Level 8 (Inheritance and Overriding) requires native g++ runtime (JSCPP lacks virtual classes).' },
  cpp9: { sets: 0, lang: 'cpp', family: 'cpp', level: 9, req: null, blocked: true, blockedReason: 'C++ Level 9 (File Reading and Writing Operations) requires native g++ runtime.' },
  cpp10: { sets: 0, lang: 'cpp', family: 'cpp', level: 10, req: null, blocked: true, blockedReason: 'C++ Level 10 (Exception Handling) requires native g++ runtime (JSCPP lacks try/catch/throw).' }
};

function normalizeMobileUiUx(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const rawCourses = (src.courses && typeof src.courses === 'object') ? src.courses : {};
  const rawLevels = (src.levels && typeof src.levels === 'object') ? src.levels : {};
  const levels = {};
  for (const [k, v] of Object.entries(rawLevels)) {
    if (/^[a-z0-9_]{1,20}$/i.test(k) && typeof v === 'boolean') levels[k] = v;
  }
  return {
    global: src.global !== false,
    allowMobileProgramming: src.allowMobileProgramming === true,
    courses: {
      c: rawCourses.c !== false,
      cpp: rawCourses.cpp !== false,
      python: rawCourses.python !== false,
      java: rawCourses.java !== false,
      sql: rawCourses.sql !== false,
      dsa: rawCourses.dsa !== false
    },
    levels
  };
}

function normalizeEnabledLanguages(raw) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  return {
    c: r.c !== false,
    cpp: r.cpp !== false,
    python: r.python !== false,
    java: r.java !== false,
    sql: r.sql !== false
  };
}

function normalizeExamConfig(raw) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const clamp = (v, min, max, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : def;
  };
  return {
    questionCount: clamp(r.questionCount, 1, 30, 10),
    marksPerQuestion: clamp(r.marksPerQuestion, 1, 100, 10),
    hiddenCasesPerQuestion: clamp(r.hiddenCasesPerQuestion, 1, 10, 2),
    sampleCasesPerQuestion: clamp(r.sampleCasesPerQuestion, 1, 5, 2),
    timeLimitMin: clamp(r.timeLimitMin, 5, 180, 30)
  };
}

function normalizeSettings(raw) {
  const s = (raw && typeof raw === 'object') ? Object.assign({}, raw) : {};
  return {
    unlockPython: !!s.unlockPython,
    unlockJava: !!s.unlockJava,
    unlockCpp: !!s.unlockCpp,
    unlockDsa: !!s.unlockDsa,
    hideGoogleSyncUi: !!s.hideGoogleSyncUi,
    strictPrerequisitesEnabled: s.strictPrerequisitesEnabled === undefined ? true : !!s.strictPrerequisitesEnabled,
    mobileUiUx: normalizeMobileUiUx(s.mobileUiUx),
    enabledLanguages: normalizeEnabledLanguages(s.enabledLanguages),
    examConfig: normalizeExamConfig(s.examConfig)
  };
}

function normalizeManagedContent(raw) {
  const mc = (raw && typeof raw === 'object') ? Object.assign({}, raw) : {};
  if (!Array.isArray(mc.videos)) mc.videos = [];
  if (!Array.isArray(mc.resources)) mc.resources = [];
  if (!mc.courseVideoOverrides || typeof mc.courseVideoOverrides !== 'object') mc.courseVideoOverrides = {};
  return mc;
}

function normalizePortalUserRecord(raw) {
  const u = (raw && typeof raw === 'object') ? Object.assign({}, raw) : {};
  if (!u.prog || typeof u.prog !== 'object') u.prog = {};
  for (const cat of Object.keys(PROG_TRACKS)) {
    if (!u.prog[cat]) u.prog[cat] = { unlocked: 1, done: {}, scores: {}, att: null, hist: [] };
    if (!u.prog[cat].done) u.prog[cat].done = {};
    if (!u.prog[cat].scores) u.prog[cat].scores = {};
    if (!Array.isArray(u.prog[cat].hist)) u.prog[cat].hist = [];
    if (!Number.isFinite(u.prog[cat].unlocked) || u.prog[cat].unlocked < 1) u.prog[cat].unlocked = 1;
  }
  if (!u.aptMcq || typeof u.aptMcq !== 'object') u.aptMcq = {};
  if (!u.aptLevels || typeof u.aptLevels !== 'object') u.aptLevels = { watched: {}, results: {}, activeAttempts: {}, history: {} };
  if (!u.aptLevels.watched || typeof u.aptLevels.watched !== 'object') u.aptLevels.watched = {};
  if (!u.aptLevels.results || typeof u.aptLevels.results !== 'object') u.aptLevels.results = {};
  if (!u.aptLevels.activeAttempts || typeof u.aptLevels.activeAttempts !== 'object') u.aptLevels.activeAttempts = {};
  if (!u.aptLevels.history || typeof u.aptLevels.history !== 'object') u.aptLevels.history = {};
  if (u.trialChallenge !== undefined && u.trialChallenge !== null && typeof u.trialChallenge !== 'object') u.trialChallenge = null;
  if (!u.manualUnlocks || typeof u.manualUnlocks !== 'object') u.manualUnlocks = { py: false, java: false, cpp: false, dsa: false };
  return u;
}

async function loadPortalUser(rawKey) {
  const userKey = db.normalizeStorageKey(rawKey);
  if (!userKey) {
    throw new Error('Student identity key is required.');
  }
  const existing = await db.getPortalUser(userKey);
  const u = normalizePortalUserRecord(existing);
  return { userKey, u, existed: !!existing };
}

async function saveAptMcqResult(email, videoId, setNum, resultObj) {
  if (!email || !videoId) return;
  const { userKey, u } = await loadPortalUser(email);
  if (!u.aptMcq[videoId] || typeof u.aptMcq[videoId] !== 'object') u.aptMcq[videoId] = { results: {} };
  if (!u.aptMcq[videoId].results || typeof u.aptMcq[videoId].results !== 'object') u.aptMcq[videoId].results = {};
  u.aptMcq[videoId].results[String(setNum)] = {
    score: Number(resultObj.score || 0),
    max: Number(resultObj.max || 0),
    pct: Number(resultObj.pct || 0),
    at: Number(resultObj.at || Date.now())
  };
  await db.savePortalUser(userKey, u);
}

async function readPortalUsersMap() {
  return db.getAllPortalUsersMap();
}

function computeAptLevelStatus(u, strictPrerequisites = false) {
  const watched = (u && u.aptLevels && u.aptLevels.watched) || {};
  const results = (u && u.aptLevels && u.aptLevels.results) || {};
  const activeAttempts = (u && u.aptLevels && u.aptLevels.activeAttempts) || {};
  const historyMap = (u && u.aptLevels && u.aptLevels.history) || {};
  const now = Date.now();
  const list = APT_LEVEL_DEFS.map((def) => {
    const reqKeys = [...new Set(def.requiredVideos.map(v => v.key))];
    const missingKeys = reqKeys.filter(k => !watched[k]);
    const act = activeAttempts[def.code];
    const hasActive = !!(act && !act.submitted && Number(act.expiresAt || 0) > now);
    const hist = Array.isArray(historyMap[def.code]) ? historyMap[def.code] : [];
    const resObj = results[def.code] || null;
    const passed = !!(resObj && (resObj.everPassed || resObj.passed || Number(resObj.bestScore || resObj.score || 0) >= 30));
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
      prereqLocked: false,
      prereqLevel: '',
      result: resObj,
      passed,
      historyCount: hist.length,
      activeAttempt: hasActive ? {
        attemptId: act.attemptId,
        startedAt: act.startedAt,
        expiresAt: act.expiresAt,
        remainingMs: Math.max(0, Number(act.expiresAt) - now),
        answeredCount: Object.keys(act.answers || {}).filter(k => act.answers[k] !== null && act.answers[k] !== undefined).length
      } : null
    };
  });
  if (strictPrerequisites) {
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const prevDone = !!(prev.passed || (prev.watchedCount >= prev.totalRequired && prev.result));
      if (!prevDone) {
        list[i].prereqLocked = true;
        list[i].prereqLevel = prev.code;
        list[i].assessmentUnlocked = false;
      }
    }
  }
  return list;
}

function isC3Completed(u) {
  if (!u || !u.prog) return false;
  const c3 = u.prog.c3 && u.prog.c3.done;
  if (!c3) return false;
  for (let s = 1; s <= PROG_TRACKS.c3.sets; s++) {
    if (c3[s] == null || !Scoring.isPassingScore(c3[s], 100)) return false;
  }
  return true;
}

function isC2C3FullyCompleted(u) {
  if (!u || !u.prog) return false;
  const c2 = u.prog.c2 && u.prog.c2.done;
  if (!c2) return false;
  for (let s = 1; s <= PROG_TRACKS.c2.sets; s++) {
    if (c2[s] == null || !Scoring.isPassingScore(c2[s], 100)) return false;
  }
  return isC3Completed(u);
}

function isFamilyManuallyUnlocked(family, settings, u = null) {
  const sOk = settings ? (
    (family === 'py' && !!settings.unlockPython) ||
    (family === 'java' && !!settings.unlockJava) ||
    (family === 'cpp' && !!settings.unlockCpp) ||
    (family === 'dsa' && !!settings.unlockDsa)
  ) : false;
  const uOk = !!(u && u.manualUnlocks && u.manualUnlocks[family]);
  return sOk || uOk;
}

function computeLinuxLockStatus(u) {
  return {
    unlocked: true,
    manualUnlock: false,
    c3Completed: isC3Completed(u),
    lockReason: ''
  };
}

function isTrackUnlocked(u, cat, settings) {
  const meta = PROG_TRACKS[cat];
  if (!meta) return { ok: false, reason: 'Unknown assessment category.' };
  if (meta.blocked) return { ok: false, reason: meta.blockedReason || 'Blocked by sandbox runtime limitations.' };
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
      unlocked: meta.sets > 0 ? meta.sets : 1,
      done: tr.done,
      hist: Array.isArray(tr.hist) ? tr.hist : [],
      levelUnlocked: lvCheck.ok,
      fullUnlocked: !!lvCheck.fullUnlocked,
      trialOnly: false,
      needsTrial: false,
      levelCompleted: meta.sets > 0 && doneCount >= meta.sets,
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
  const settings = normalizeSettings(await db.getPortalMeta('settings', {}));
  const managedContent = normalizeManagedContent(await db.getPortalMeta('managed_content', {}));

  // ===== Admin Settings (Protected strictly for Admin role) =====
  if (pathname === '/api/admin/settings') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    if (req.method === 'GET') {
      sendJson(res, 200, { ok: true, settings });
      return true;
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      if (typeof body.unlockPython === 'boolean') settings.unlockPython = body.unlockPython;
      if (typeof body.unlockJava === 'boolean') settings.unlockJava = body.unlockJava;
      if (typeof body.unlockCpp === 'boolean') settings.unlockCpp = body.unlockCpp;
      if (typeof body.unlockDsa === 'boolean') settings.unlockDsa = body.unlockDsa;
      if (typeof body.hideGoogleSyncUi === 'boolean') settings.hideGoogleSyncUi = body.hideGoogleSyncUi;
      if (typeof body.strictPrerequisitesEnabled === 'boolean') settings.strictPrerequisitesEnabled = body.strictPrerequisitesEnabled;
      if (body.mobileUiUx !== undefined) {
        if (!body.mobileUiUx || typeof body.mobileUiUx !== 'object' || Array.isArray(body.mobileUiUx)) {
          sendJson(res, 400, { ok: false, code: 'INVALID_MOBILE_SETTINGS', err: 'mobileUiUx must be an object.' });
          return true;
        }
        settings.mobileUiUx = normalizeMobileUiUx(body.mobileUiUx);
      }
      if (body.enabledLanguages && typeof body.enabledLanguages === 'object') {
        settings.enabledLanguages = normalizeEnabledLanguages(body.enabledLanguages);
      }
      if (body.examConfig && typeof body.examConfig === 'object') {
        settings.examConfig = normalizeExamConfig(body.examConfig);
      }
      await db.setPortalMeta('settings', settings);
      const sessOpt = await getAuthSession(req);
      let locks = null;
      let linuxStatus = { unlocked: true, manualUnlock: false, c3Completed: false, lockReason: '' };
      if (sessOpt) {
        const studentKey = sessOpt.uid || sessOpt.username || sessOpt.email;
        if (studentKey) {
          const { u } = await loadPortalUser(studentKey);
          locks = computeLockMap(u, settings);
          linuxStatus = computeLinuxLockStatus(u);
        }
      }
      sendJson(res, 200, { ok: true, settings, locks, linuxStatus });
      return true;
    }
  }

  if (req.method === 'GET' && pathname === '/api/admin/submissions') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const pUsers = await db.getAllPortalUsersMap();
    const authUsers = await db.getAllAuthUsers();
    const byKey = new Map();
    authUsers.forEach(u => {
      if (u && u.uid) byKey.set(u.uid, u);
      if (u && u.email) byKey.set(u.email, u);
    });
    const submissions = [];
    for (const [stuKey, pu] of Object.entries(pUsers || {})) {
      const au = byKey.get(stuKey) || {};
      const prog = (pu && pu.prog) || {};
      for (const [cat, tr] of Object.entries(prog)) {
        const hist = Array.isArray(tr && tr.hist) ? tr.hist : [];
        hist.forEach(h => {
          if (!h || typeof h !== 'object') return;
          submissions.push({
            studentKey: stuKey,
            studentEmail: au.email || stuKey,
            studentName: au.name || 'Student',
            course: cat,
            level: Number(h.level || 0),
            score: Number(h.score || 0),
            maxScore: Number(h.maxScore || 100),
            status: h.status || (h.elig ? 'PASS' : 'NOT PASS'),
            passedCases: Number(h.passedCases || 0),
            totalCases: Number(h.totalCases || 0),
            at: Number(h.at || 0)
          });
        });
      }
    }
    submissions.sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
    sendJson(res, 200, { ok: true, submissions: submissions.slice(0, 100) });
    return true;
  }

  // ===== Isolated Admin Aptitude Test Demo (Clock and Directions - Level 1I ONLY) =====
  if (pathname.startsWith('/api/admin/aptitude/demo')) {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const DEMO_LEVEL = '1I';
    const DEMO_LEVEL_NAME = 'Level 1I – Clock and Directions';
    const rawDemo = await db.getPortalMeta('admin_apt_demo', {});
    const demoState = {
      level: DEMO_LEVEL,
      levelName: DEMO_LEVEL_NAME,
      durationMinutes: Number.isFinite(Number(rawDemo && rawDemo.durationMinutes))
        ? Math.max(20, Math.min(30, Math.round(Number(rawDemo.durationMinutes))))
        : 25,
      activeAttempt: (rawDemo && rawDemo.activeAttempt && typeof rawDemo.activeAttempt === 'object') ? rawDemo.activeAttempt : null,
      lastResult: (rawDemo && rawDemo.lastResult && typeof rawDemo.lastResult === 'object') ? rawDemo.lastResult : null,
      updatedAt: Number((rawDemo && rawDemo.updatedAt) || 0)
    };

    if (req.method === 'GET' && pathname === '/api/admin/aptitude/demo') {
      const now = Date.now();
      const att = demoState.activeAttempt;
      let activePayload = null;
      if (att && !att.submitted) {
        const pubData = getPublicLevelData(DEMO_LEVEL, false, att.questionOrder);
        const remainingMs = Math.max(0, Number(att.expiresAt || 0) - now);
        activePayload = {
          attemptId: att.attemptId,
          level: DEMO_LEVEL,
          name: DEMO_LEVEL_NAME,
          demo: true,
          durationMinutes: att.durationMinutes || demoState.durationMinutes,
          startedAt: att.startedAt,
          expiresAt: att.expiresAt,
          remainingMs,
          expired: remainingMs <= 0,
          answers: att.answers || {},
          questions: pubData ? pubData.questions : [],
          topics: pubData ? pubData.topics : []
        };
      }
      sendJson(res, 200, {
        ok: true,
        demo: true,
        isolated: true,
        level: DEMO_LEVEL,
        levelName: DEMO_LEVEL_NAME,
        totalQuestions: 50,
        passMark: 30,
        durationMinutes: demoState.durationMinutes,
        serverNow: now,
        activeAttempt: activePayload,
        lastResult: demoState.lastResult
      });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/demo/config') {
      const body = await readJsonBody(req);
      const reqDur = Number(body.durationMinutes);
      if (Number.isFinite(reqDur)) {
        demoState.durationMinutes = Math.max(20, Math.min(30, Math.round(reqDur)));
      }
      demoState.updatedAt = Date.now();
      await db.setPortalMeta('admin_apt_demo', demoState);
      sendJson(res, 200, {
        ok: true,
        demo: true,
        isolated: true,
        level: DEMO_LEVEL,
        levelName: DEMO_LEVEL_NAME,
        durationMinutes: demoState.durationMinutes
      });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/demo/start') {
      const body = await readJsonBody(req);
      const now = Date.now();
      const forceNew = !!body.forceNew;
      const existing = demoState.activeAttempt;
      if (!forceNew && existing && !existing.submitted && Number(existing.expiresAt || 0) > now) {
        const pubData = getPublicLevelData(DEMO_LEVEL, false, existing.questionOrder);
        sendJson(res, 200, {
          ok: true,
          demo: true,
          isolated: true,
          resumed: true,
          serverNow: now,
          attempt: {
            attemptId: existing.attemptId,
            level: DEMO_LEVEL,
            name: DEMO_LEVEL_NAME,
            demo: true,
            durationMinutes: existing.durationMinutes || demoState.durationMinutes,
            startedAt: existing.startedAt,
            expiresAt: existing.expiresAt,
            remainingMs: Math.max(0, Number(existing.expiresAt) - now),
            answers: existing.answers || {}
          },
          questions: pubData ? pubData.questions : [],
          topics: pubData ? pubData.topics : []
        });
        return true;
      }
      const reqDur = Number(body.durationMinutes);
      const durationMinutes = Number.isFinite(reqDur)
        ? Math.max(20, Math.min(30, Math.round(reqDur)))
        : demoState.durationMinutes;
      demoState.durationMinutes = durationMinutes;
      const pubData = getPublicLevelData(DEMO_LEVEL, true);
      const attemptId = 'demo_' + (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(12).toString('hex'));
      const startedAt = now;
      const expiresAt = startedAt + durationMinutes * 60 * 1000;
      demoState.activeAttempt = {
        attemptId,
        level: DEMO_LEVEL,
        durationMinutes,
        startedAt,
        expiresAt,
        questionOrder: pubData.questions.map(q => q.id),
        answers: {},
        submitted: false
      };
      demoState.updatedAt = now;
      await db.setPortalMeta('admin_apt_demo', demoState);
      sendJson(res, 200, {
        ok: true,
        demo: true,
        isolated: true,
        resumed: false,
        serverNow: now,
        attempt: {
          attemptId,
          level: DEMO_LEVEL,
          name: DEMO_LEVEL_NAME,
          demo: true,
          durationMinutes,
          startedAt,
          expiresAt,
          remainingMs: expiresAt - startedAt,
          answers: {}
        },
        questions: pubData.questions,
        topics: pubData.topics
      });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/demo/answer') {
      const body = await readJsonBody(req);
      const attemptId = String(body.attemptId || '').trim();
      const qId = String(body.questionId || '').trim();
      const att = demoState.activeAttempt;
      if (!att || att.submitted || (attemptId && att.attemptId !== attemptId)) {
        sendJson(res, 409, { ok: false, err: 'No active Admin Demo attempt found.' });
        return true;
      }
      const now = Date.now();
      if (now > Number(att.expiresAt || 0) + 5000) {
        sendJson(res, 409, { ok: false, code: 'EXAM_EXPIRED', err: 'Demo examination time has expired.' });
        return true;
      }
      if (!att.answers || typeof att.answers !== 'object') att.answers = {};
      if (body.selectedIndex === null || body.selectedIndex === undefined || body.selectedIndex === '') {
        delete att.answers[qId];
      } else {
        const idx = Number(body.selectedIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
          sendJson(res, 400, { ok: false, err: 'Invalid option index.' });
          return true;
        }
        att.answers[qId] = idx;
      }
      demoState.updatedAt = now;
      await db.setPortalMeta('admin_apt_demo', demoState);
      const answeredCount = Object.keys(att.answers).filter(k => att.answers[k] !== null && att.answers[k] !== undefined).length;
      sendJson(res, 200, {
        ok: true,
        demo: true,
        isolated: true,
        answeredCount,
        remainingMs: Math.max(0, Number(att.expiresAt || 0) - now)
      });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/demo/submit') {
      const body = await readJsonBody(req);
      const attemptId = String(body.attemptId || '').trim();
      const att = demoState.activeAttempt;
      if (att && att.submitted && demoState.lastResult && (!attemptId || demoState.lastResult.attemptId === attemptId)) {
        sendJson(res, 200, {
          ok: true,
          demo: true,
          isolated: true,
          alreadySubmitted: true,
          result: demoState.lastResult,
          review: demoState.lastResult.review || []
        });
        return true;
      }
      if (!att || att.submitted || (attemptId && att.attemptId !== attemptId)) {
        sendJson(res, 409, { ok: false, err: 'Active Admin Demo attempt not found or already submitted.' });
        return true;
      }
      const mergedAnswers = Object.assign({}, att.answers || {}, (body.answers && typeof body.answers === 'object') ? body.answers : {});
      const graded = gradeLevelSubmission(DEMO_LEVEL, mergedAnswers);
      const submittedAt = Date.now();
      const resultRecord = {
        attemptId: att.attemptId,
        level: DEMO_LEVEL,
        name: DEMO_LEVEL_NAME,
        studentName: 'Admin Demo Preview (Isolated)',
        demo: true,
        isolated: true,
        score: graded.score,
        max: graded.max,
        passMark: 30,
        passed: graded.passed,
        status: graded.status,
        totalQuestions: graded.totalQuestions,
        attemptedCount: graded.attemptedCount,
        unansweredCount: graded.unansweredCount,
        correctCount: graded.correctCount,
        incorrectCount: graded.incorrectCount,
        pct: graded.pct,
        topicBreakdown: graded.topicBreakdown,
        review: graded.review,
        startedAt: att.startedAt,
        submittedAt
      };
      att.submitted = true;
      att.submittedAt = submittedAt;
      demoState.lastResult = resultRecord;
      demoState.updatedAt = submittedAt;
      await db.setPortalMeta('admin_apt_demo', demoState);
      sendJson(res, 200, {
        ok: true,
        demo: true,
        isolated: true,
        result: resultRecord,
        review: graded.review
      });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/aptitude/demo/reset') {
      const body = await readJsonBody(req);
      demoState.activeAttempt = null;
      if (body.clearResult) demoState.lastResult = null;
      demoState.updatedAt = Date.now();
      await db.setPortalMeta('admin_apt_demo', demoState);
      sendJson(res, 200, { ok: true, demo: true, isolated: true });
      return true;
    }

    sendJson(res, 404, { ok: false, err: 'Unknown Admin Aptitude Demo route.' });
    return true;
  }

  if (pathname === '/api/admin/student-access' && req.method === 'POST') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const identifier = String(body.uid || body.storageKey || body.email || '').trim();
    if (!identifier) {
      sendJson(res, 400, { ok: false, err: 'Student UID or email is required.' });
      return true;
    }
    const resolvedKey = await db.resolveStudentStorageKey(identifier);
    const { userKey, u } = await loadPortalUser(resolvedKey || identifier);
    if (typeof body.py === 'boolean') u.manualUnlocks.py = body.py;
    if (typeof body.java === 'boolean') u.manualUnlocks.java = body.java;
    if (typeof body.cpp === 'boolean') u.manualUnlocks.cpp = body.cpp;
    if (typeof body.dsa === 'boolean') u.manualUnlocks.dsa = body.dsa;
    if (body.grantTrial === true) {
      u.trialChallenge = Object.assign({ qIdx: 0, assignedAt: Date.now() }, u.trialChallenge || {}, { passed: true, passedAt: Date.now() });
    }
    await db.savePortalUser(userKey, u);
    const authUser = await db.getAuthUser(userKey).catch(() => null);
    sendJson(res, 200, {
      ok: true,
      uid: (authUser && authUser.uid) || (userKey.includes('@') ? null : userKey),
      storageKey: userKey,
      email: (authUser && authUser.email) || (userKey.includes('@') ? userKey : ''),
      manualUnlocks: u.manualUnlocks,
      trialPassed: !!(u.trialChallenge && u.trialChallenge.passed)
    });
    return true;
  }

  if (pathname === '/api/admin/content' && req.method === 'POST') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const action = String(body.action || '');
    if (action === 'override-course-video') {
      const courseKey = String(body.courseKey || body.course || '').trim().toLowerCase();
      const title = String(body.title || '').trim().slice(0, 160);
      const url = String(body.url || '').trim().slice(0, 240);
      if (!courseKey) { sendJson(res, 400, { ok: false, err: 'courseKey is required.' }); return true; }
      if (!title && !url) {
        delete managedContent.courseVideoOverrides[courseKey];
      } else {
        managedContent.courseVideoOverrides[courseKey] = { title, url, updatedAt: Date.now() };
      }
    } else if (action === 'add-video') {
      const course = String(body.course || 'General').trim().slice(0, 60);
      const title = String(body.title || '').trim().slice(0, 160);
      const url = String(body.url || '').trim().slice(0, 240);
      const isValidVid = /^https?:\/\//i.test(url) || /^[A-Za-z0-9_-]{11}$/.test(url);
      if (!title || !isValidVid) { sendJson(res, 400, { ok: false, err: 'Video title and valid YouTube URL/ID are required.' }); return true; }
      managedContent.videos.unshift({ id: 'vid_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), course, title, url, addedAt: Date.now() });
    } else if (action === 'remove-video') {
      managedContent.videos = managedContent.videos.filter(v => v.id !== body.id);
    } else if (action === 'add-resource') {
      const course = String(body.course || 'General').trim().slice(0, 60);
      const title = String(body.title || '').trim().slice(0, 160);
      const url = String(body.url || '').trim().slice(0, 240);
      if (!title || !/^https?:\/\//i.test(url)) { sendJson(res, 400, { ok: false, err: 'Resource title and valid http(s) URL required.' }); return true; }
      managedContent.resources.unshift({ id: 'res_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), course, title, url, addedAt: Date.now() });
    } else if (action === 'remove-resource') {
      managedContent.resources = managedContent.resources.filter(r => r.id !== body.id);
    } else {
      sendJson(res, 400, { ok: false, err: 'Unsupported content action.' });
      return true;
    }
    await db.setPortalMeta('managed_content', managedContent);
    sendJson(res, 200, { ok: true, managedContent });
    return true;
  }

  if (pathname === '/api/content' && req.method === 'GET') {
    const sessOpt = await getAuthSession(req);
    if (!sessOpt && (!isAdminAuthorized || !(await isAdminAuthorized(req)))) {
      sendJson(res, 401, { ok: false, err: 'Authentication required.' });
      return true;
    }
    sendJson(res, 200, { ok: true, managedContent });
    return true;
  }

  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please sign in to access your portal data.' });
    return true;
  }
  const sessionEmail = sess.uid || sess.username || sess.email;

  // ===== Aptitude 14-Level Video Gate & 50-MCQ Assessment APIs =====
  if (req.method === 'GET' && pathname === '/api/aptitude/level/status') {
    const { userKey, u, existed } = await loadPortalUser(sessionEmail);
    if (!existed) await db.savePortalUser(userKey, u);
    const strictPre = settings.strictPrerequisitesEnabled !== false;
    sendJson(res, 200, {
      ok: true,
      strictPrerequisitesEnabled: strictPre,
      watched: u.aptLevels.watched,
      levels: computeAptLevelStatus(u, strictPre)
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/aptitude/level/video-complete') {
    const body = await readJsonBody(req);
    const { userKey, u } = await loadPortalUser(sessionEmail);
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
    await db.savePortalUser(userKey, u);
    const strictPre = settings.strictPrerequisitesEnabled !== false;
    sendJson(res, 200, {
      ok: true,
      strictPrerequisitesEnabled: strictPre,
      watched: u.aptLevels.watched,
      levels: computeAptLevelStatus(u, strictPre)
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/aptitude/level/mcq') {
    const levelCode = String(reqUrl.searchParams.get('level') || '').trim().toUpperCase();
    const { u } = await loadPortalUser(sessionEmail);
    const strictPre = settings.strictPrerequisitesEnabled !== false;
    const statusList = computeAptLevelStatus(u, strictPre);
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
    const { userKey, u } = await loadPortalUser(sessionEmail);
    const strictPre = settings.strictPrerequisitesEnabled !== false;
    const statusList = computeAptLevelStatus(u, strictPre);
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
    const everPassed = !!(prev && (prev.everPassed || prev.passed)) || graded.passed;
    u.aptLevels.results[levelCode] = {
      score: graded.score,
      max: graded.max,
      pct: graded.pct,
      passed: graded.passed,
      everPassed,
      status: graded.status,
      passMark: 30,
      attemptedCount: graded.attemptedCount,
      unansweredCount: graded.unansweredCount,
      correctCount: graded.correctCount,
      incorrectCount: graded.incorrectCount,
      bestScore: Math.max(graded.score, (prev && prev.bestScore) || 0),
      topicBreakdown: graded.topicBreakdown,
      at: Date.now()
    };
    await db.savePortalUser(userKey, u);
    sendJson(res, 200, {
      ok: true,
      ...graded,
      savedResult: u.aptLevels.results[levelCode],
      levels: computeAptLevelStatus(u)
    });
    return true;
  }

  // ===== Dedicated Aptitude 50-MCQ Examination Engine (Persistent Timer, Attempt & History) =====
  if (req.method === 'GET' && pathname === '/api/aptitude/level/exam/active') {
    const levelCode = String(reqUrl.searchParams.get('level') || '').trim().toUpperCase();
    const { u } = await loadPortalUser(sessionEmail);
    const statusList = computeAptLevelStatus(u);
    const lvStatus = statusList.find(x => x.code === levelCode);
    if (!lvStatus) {
      sendJson(res, 404, { ok: false, err: 'Unknown Aptitude level: ' + levelCode });
      return true;
    }
    const att = u.aptLevels.activeAttempts[levelCode];
    const hist = Array.isArray(u.aptLevels.history[levelCode]) ? u.aptLevels.history[levelCode] : [];
    const now = Date.now();
    if (!att || att.submitted) {
      sendJson(res, 200, { ok: true, active: null, history: hist, levelStatus: lvStatus, serverNow: now });
      return true;
    }
    const pubData = getPublicLevelData(levelCode, false, att.questionOrder);
    const remainingMs = Math.max(0, Number(att.expiresAt || 0) - now);
    sendJson(res, 200, {
      ok: true,
      serverNow: now,
      history: hist,
      levelStatus: lvStatus,
      active: {
        attemptId: att.attemptId,
        level: levelCode,
        name: lvStatus.name,
        durationMinutes: att.durationMinutes || 25,
        startedAt: att.startedAt,
        expiresAt: att.expiresAt,
        remainingMs,
        expired: remainingMs <= 0,
        answers: att.answers || {},
        questions: pubData ? pubData.questions : [],
        topics: pubData ? pubData.topics : []
      }
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/aptitude/level/exam/start') {
    const body = await readJsonBody(req);
    const levelCode = String(body.level || '').trim().toUpperCase();
    const { userKey, u } = await loadPortalUser(sessionEmail);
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
        err: `Complete all ${lvStatus.totalRequired} required video lessons in ${lvStatus.name} before starting the examination.`,
        levelStatus: lvStatus
      });
      return true;
    }
    const now = Date.now();
    const existing = u.aptLevels.activeAttempts[levelCode];
    if (existing && !existing.submitted && Number(existing.expiresAt || 0) > now) {
      const pubData = getPublicLevelData(levelCode, false, existing.questionOrder);
      sendJson(res, 200, {
        ok: true,
        resumed: true,
        serverNow: now,
        attempt: {
          attemptId: existing.attemptId,
          level: levelCode,
          name: lvStatus.name,
          durationMinutes: existing.durationMinutes || 25,
          startedAt: existing.startedAt,
          expiresAt: existing.expiresAt,
          remainingMs: Math.max(0, Number(existing.expiresAt) - now),
          answers: existing.answers || {}
        },
        questions: pubData ? pubData.questions : [],
        topics: pubData ? pubData.topics : []
      });
      return true;
    }
    const reqDur = Number(body.durationMinutes);
    const durationMinutes = Number.isFinite(reqDur) ? Math.max(20, Math.min(30, Math.round(reqDur))) : 25;
    const pubData = getPublicLevelData(levelCode, true);
    const attemptId = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
    const startedAt = now;
    const expiresAt = startedAt + durationMinutes * 60 * 1000;
    const newAtt = {
      attemptId,
      level: levelCode,
      durationMinutes,
      startedAt,
      expiresAt,
      questionOrder: pubData.questions.map(q => q.id),
      answers: {},
      submitted: false
    };
    u.aptLevels.activeAttempts[levelCode] = newAtt;
    await db.savePortalUser(userKey, u);
    sendJson(res, 200, {
      ok: true,
      resumed: false,
      serverNow: now,
      attempt: {
        attemptId,
        level: levelCode,
        name: lvStatus.name,
        durationMinutes,
        startedAt,
        expiresAt,
        remainingMs: expiresAt - startedAt,
        answers: {}
      },
      questions: pubData.questions,
      topics: pubData.topics
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/aptitude/level/exam/answer') {
    const body = await readJsonBody(req);
    const levelCode = String(body.level || '').trim().toUpperCase();
    const attemptId = String(body.attemptId || '').trim();
    const qId = String(body.questionId || '').trim();
    const { userKey, u } = await loadPortalUser(sessionEmail);
    const att = u.aptLevels.activeAttempts[levelCode];
    if (!att || att.submitted || (attemptId && att.attemptId !== attemptId)) {
      sendJson(res, 409, { ok: false, err: 'No active examination attempt found for this level.' });
      return true;
    }
    const now = Date.now();
    if (now > Number(att.expiresAt || 0) + 5000) {
      sendJson(res, 409, { ok: false, code: 'EXAM_EXPIRED', err: 'Examination time has expired.' });
      return true;
    }
    if (!att.answers || typeof att.answers !== 'object') att.answers = {};
    if (body.selectedIndex === null || body.selectedIndex === undefined || body.selectedIndex === '') {
      delete att.answers[qId];
    } else {
      const idx = Number(body.selectedIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
        sendJson(res, 400, { ok: false, err: 'Invalid option index.' });
        return true;
      }
      att.answers[qId] = idx;
    }
    await db.savePortalUser(userKey, u);
    const answeredCount = Object.keys(att.answers).filter(k => att.answers[k] !== null && att.answers[k] !== undefined).length;
    sendJson(res, 200, {
      ok: true,
      answeredCount,
      remainingMs: Math.max(0, Number(att.expiresAt || 0) - now)
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/aptitude/level/exam/submit') {
    const body = await readJsonBody(req);
    const levelCode = String(body.level || '').trim().toUpperCase();
    const attemptId = String(body.attemptId || '').trim();
    const { userKey, u } = await loadPortalUser(sessionEmail);
    const statusList = computeAptLevelStatus(u);
    const lvStatus = statusList.find(x => x.code === levelCode);
    if (!lvStatus) {
      sendJson(res, 404, { ok: false, err: 'Unknown Aptitude level.' });
      return true;
    }
    const hist = Array.isArray(u.aptLevels.history[levelCode]) ? u.aptLevels.history[levelCode] : [];
    const existingSubmitted = attemptId ? hist.find(h => h.attemptId === attemptId) : null;
    if (existingSubmitted) {
      sendJson(res, 200, {
        ok: true,
        alreadySubmitted: true,
        result: existingSubmitted,
        review: existingSubmitted.review || [],
        levels: statusList,
        history: hist
      });
      return true;
    }
    const att = u.aptLevels.activeAttempts[levelCode];
    if (!att || att.submitted || (attemptId && att.attemptId !== attemptId)) {
      sendJson(res, 409, { ok: false, err: 'Active examination attempt not found or already submitted.' });
      return true;
    }
    if (!lvStatus.assessmentUnlocked) {
      sendJson(res, 403, { ok: false, code: 'VIDEOS_REQUIRED', err: `Complete required videos in ${lvStatus.name} first.` });
      return true;
    }
    const mergedAnswers = Object.assign({}, att.answers || {}, (body.answers && typeof body.answers === 'object') ? body.answers : {});
    const graded = gradeLevelSubmission(levelCode, mergedAnswers);
    const submittedAt = Date.now();
    const prev = u.aptLevels.results[levelCode];
    const everPassed = !!(prev && (prev.everPassed || prev.passed)) || graded.passed;
    const studentDisplayName = (sess && sess.name) || u.name || sess.email || 'Student';
    const resultRecord = {
      attemptId: att.attemptId,
      level: levelCode,
      name: lvStatus.name,
      studentName: studentDisplayName,
      score: graded.score,
      max: graded.max,
      passMark: 30,
      passed: graded.passed,
      everPassed,
      status: graded.status,
      totalQuestions: graded.totalQuestions,
      attemptedCount: graded.attemptedCount,
      unansweredCount: graded.unansweredCount,
      correctCount: graded.correctCount,
      incorrectCount: graded.incorrectCount,
      pct: graded.pct,
      startedAt: att.startedAt,
      submittedAt,
      at: submittedAt,
      autoSubmitted: !!body.autoSubmitted,
      topicBreakdown: graded.topicBreakdown,
      review: graded.review
    };
    att.submitted = true;
    delete u.aptLevels.activeAttempts[levelCode];
    hist.unshift(resultRecord);
    u.aptLevels.history[levelCode] = hist.slice(0, 20);
    u.aptLevels.results[levelCode] = {
      score: graded.score,
      max: graded.max,
      pct: graded.pct,
      passed: graded.passed,
      everPassed,
      status: graded.status,
      passMark: 30,
      attemptedCount: graded.attemptedCount,
      unansweredCount: graded.unansweredCount,
      correctCount: graded.correctCount,
      incorrectCount: graded.incorrectCount,
      bestScore: Math.max(graded.score, (prev && prev.bestScore) || 0),
      submittedAt,
      at: submittedAt,
      topicBreakdown: graded.topicBreakdown
    };
    await db.savePortalUser(userKey, u);
    sendJson(res, 200, {
      ok: true,
      alreadySubmitted: false,
      result: resultRecord,
      review: graded.review,
      levels: computeAptLevelStatus(u),
      history: u.aptLevels.history[levelCode]
    });
    return true;
  }

  // ===== Stage 1 Trial Challenge (Random C Level 3 question) =====
  if (req.method === 'GET' && pathname === '/api/trial/challenge') {
    const { userKey, u, existed } = await loadPortalUser(sessionEmail);
    if (!u.trialChallenge || !Number.isInteger(u.trialChallenge.qIdx)) {
      const qIdx = crypto.randomInt(0, PROG_TRACKS.c3.sets * 2); // 0..51 across C3
      u.trialChallenge = { qIdx, assignedAt: Date.now(), passed: false, passedAt: null };
      await db.savePortalUser(userKey, u);
    } else if (!existed) {
      await db.savePortalUser(userKey, u);
    }
    sendJson(res, 200, {
      ok: true,
      trialChallenge: u.trialChallenge,
      c2c3Completed: isC2C3FullyCompleted(u),
      locks: computeLockMap(u, settings)
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/trial/submit') {
    const body = await readJsonBody(req);
    const { userKey, u } = await loadPortalUser(sessionEmail);
    if (!u.trialChallenge || !Number.isInteger(u.trialChallenge.qIdx)) {
      sendJson(res, 400, { ok: false, err: 'No trial challenge assigned yet. Open the Trial Challenge first.' });
      return true;
    }
    if (u.trialChallenge.passed) {
      sendJson(res, 200, {
        ok: true,
        alreadyPassed: true,
        trialChallenge: u.trialChallenge,
        locks: computeLockMap(u, settings)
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
      await db.savePortalUser(userKey, u);
      sendJson(res, 200, {
        ok: true,
        passed: false,
        trialChallenge: u.trialChallenge,
        locks: computeLockMap(u, settings),
        err: `All ${totalCases || 'required'} test cases must pass to unlock Trial Access (passed ${passedCases}/${totalCases}).`
      });
      return true;
    }
    u.trialChallenge.passed = true;
    u.trialChallenge.passedAt = Date.now();
    u.trialChallenge.lastPassedCases = passedCases;
    u.trialChallenge.lastTotalCases = totalCases;
    await db.savePortalUser(userKey, u);
    sendJson(res, 200, {
      ok: true,
      passed: true,
      trialChallenge: u.trialChallenge,
      locks: computeLockMap(u, settings)
    });
    return true;
  }

  // ===== Progress & Sequential Level Lock APIs =====
  if (req.method === 'GET' && pathname === '/api/progress') {
    const { userKey, u, existed } = await loadPortalUser(sessionEmail);
    if (!existed) await db.savePortalUser(userKey, u);
    const existingLinux = await db.getLinuxUser(userKey);
    const linuxWatched = (existingLinux && existingLinux.linuxWatched && typeof existingLinux.linuxWatched === 'object') ? existingLinux.linuxWatched : {};
    const dsa = await db.getDsaProgressMap(userKey);
    const studentClKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email || userKey);
    const clEntries = await db.getCodeLibraryEntries(studentClKey);
    const codeLib = {};
    for (const item of clEntries) {
      if (item && item.language && item.programKey) {
        codeLib[`${item.language}:${item.programKey}`] = item;
      }
    }
    sendJson(res, 200, {
      ok: true,
      uid: sess.uid || null,
      email: sess.email,
      settings,
      c3Completed: isC3Completed(u),
      linuxStatus: computeLinuxLockStatus(u, settings),
      locks: computeLockMap(u, settings),
      prog: u.prog,
      aptLevels: u.aptLevels,
      aptMcq: u.aptMcq,
      linuxWatched,
      dsa,
      sqlLab: u.sqlLab || null,
      codeLib,
      manualUnlocks: u.manualUnlocks
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/progress/sync') {
    const body = await readJsonBody(req);
    const { userKey, u } = await loadPortalUser(sessionEmail);
    // Preserve existing track completions safely without allowing illegitimate jumps above verified completions
    if (body.cProg && typeof body.cProg === 'object') {
      for (const [cat, meta] of Object.entries(PROG_TRACKS)) {
        if (!meta || meta.blocked || meta.sets <= 0) continue;
        const inc = body.cProg[cat];
        if (!inc || typeof inc !== 'object') continue;
        // Server-authoritative assessment integrity: never accept client-submitted done completions, scores, or unlocked jumps.
        // Existing server-verified u.prog[cat].done and u.prog[cat].scores are preserved untouched.
        // Recompute sequential unlocked from lowest incomplete level (server-authoritative)
        let maxSeq = 1;
        while (maxSeq < meta.sets && u.prog[cat].done[maxSeq] != null) maxSeq++;
        u.prog[cat].unlocked = Math.max(u.prog[cat].unlocked, maxSeq);
        if (inc.att && typeof inc.att === 'object') {
          const attL = Number(inc.att.l || inc.att.setNum || 0);
          if (Number.isInteger(attL) && attL >= 1 && attL <= meta.sets && u.prog[cat].done[attL] == null) {
            const curAtt = u.prog[cat].att;
            const curL = curAtt ? Number(curAtt.l || curAtt.setNum || 0) : 0;
            if (!curAtt || attL > curL || Number(inc.att.updatedAt || 0) >= Number(curAtt.updatedAt || 0)) {
              u.prog[cat].att = Object.assign({ l: attL, setNum: attL }, inc.att);
            }
          }
        }
      }
    }
    await db.savePortalUser(userKey, u);
    sendJson(res, 200, {
      ok: true,
      uid: sess.uid || null,
      email: sess.email,
      settings,
      c3Completed: isC3Completed(u),
      linuxStatus: computeLinuxLockStatus(u, settings),
      locks: computeLockMap(u, settings),
      prog: u.prog,
      aptLevels: u.aptLevels,
      aptMcq: u.aptMcq,
      manualUnlocks: u.manualUnlocks
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/progress/cloud-merge') {
    const body = await readJsonBody(req, 512 * 1024);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_CLOUD_PAYLOAD', err: 'Cloud progress payload must be a JSON object.' });
      return true;
    }

    // Parity with firestore.rules: enforce UID ownership, immutable identity fields, allow-listed keys, and map bounds
    const ALLOWED_CLOUD_KEYS = new Set([
      'uid', 'role', 'authProvider', 'prog', 'aptLevels', 'aptMcq',
      'linuxWatched', 'dsa', 'sqlLab', 'codeLib', 'uiPrefs', 'last', 'deviceId', 'createdAt', 'updatedAt'
    ]);
    for (const k of Object.keys(body)) {
      if (!ALLOWED_CLOUD_KEYS.has(k)) {
        sendJson(res, 403, { ok: false, code: 'DISALLOWED_FIELD', err: `Disallowed or personal field in cloud payload: ${k}` });
        return true;
      }
    }
    if (body.uid !== undefined) {
      if (typeof body.uid !== 'string' || !body.uid.trim() || body.uid.length > 128 || !sess.uid || body.uid.trim() !== sess.uid) {
        sendJson(res, 403, { ok: false, code: 'UID_MISMATCH', err: 'Cloud payload UID does not match authenticated Firebase UID.' });
        return true;
      }
    }
    if (body.role !== undefined && body.role !== 'student') {
      sendJson(res, 403, { ok: false, code: 'ROLE_FORBIDDEN', err: 'Student role cannot be escalated.' });
      return true;
    }
    if (body.authProvider !== undefined && body.authProvider !== 'google.com') {
      sendJson(res, 403, { ok: false, code: 'PROVIDER_FORBIDDEN', err: 'Only verified Google Sign-In provider is permitted.' });
      return true;
    }
    if (body.prog !== undefined && (typeof body.prog !== 'object' || Array.isArray(body.prog) || Object.keys(body.prog).length > 30)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_BOUNDS', err: 'Invalid or oversized prog map.' });
      return true;
    }
    if (body.aptLevels !== undefined) {
      if (!body.aptLevels || typeof body.aptLevels !== 'object' || Array.isArray(body.aptLevels)) {
        sendJson(res, 400, { ok: false, code: 'INVALID_BOUNDS', err: 'Invalid aptLevels map.' });
        return true;
      }
      for (const ak of Object.keys(body.aptLevels)) {
        if (ak !== 'watched' && ak !== 'results') {
          sendJson(res, 403, { ok: false, code: 'DISALLOWED_FIELD', err: `Unexpected key in aptLevels: ${ak}` });
          return true;
        }
      }
      if (body.aptLevels.watched && Object.keys(body.aptLevels.watched).length > 200) {
        sendJson(res, 400, { ok: false, code: 'INVALID_BOUNDS', err: 'aptLevels.watched exceeds 200 entries.' });
        return true;
      }
      if (body.aptLevels.results && Object.keys(body.aptLevels.results).length > 50) {
        sendJson(res, 400, { ok: false, code: 'INVALID_BOUNDS', err: 'aptLevels.results exceeds 50 entries.' });
        return true;
      }
    }
    if (body.aptMcq !== undefined && (typeof body.aptMcq !== 'object' || Array.isArray(body.aptMcq) || Object.keys(body.aptMcq).length > 200)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_BOUNDS', err: 'aptMcq exceeds 200 entries.' });
      return true;
    }
    if (body.linuxWatched !== undefined && (typeof body.linuxWatched !== 'object' || Array.isArray(body.linuxWatched) || Object.keys(body.linuxWatched).length > 200)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_BOUNDS', err: 'linuxWatched exceeds 200 entries.' });
      return true;
    }
    if (body.dsa !== undefined && (typeof body.dsa !== 'object' || Array.isArray(body.dsa) || Object.keys(body.dsa).length > 50)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_BOUNDS', err: 'dsa exceeds 50 entries.' });
      return true;
    }

    const { userKey, u } = await loadPortalUser(sessionEmail);

    // 1. Merge programming track completions safely (never overwrite higher progress, never trust manualUnlocks)
    if (body.prog && typeof body.prog === 'object') {
      for (const [cat, meta] of Object.entries(PROG_TRACKS)) {
        if (!meta || meta.blocked || meta.sets <= 0) continue;
        const inc = body.prog[cat];
        if (!inc || typeof inc !== 'object') continue;
        // Server-authoritative assessment integrity: preserve existing server-verified done/scores,
        // never grant new level completions, scores, or unlocks from client cloud-merge payloads.
        if (Array.isArray(inc.hist) && inc.hist.length) {
          const curHist = Array.isArray(u.prog[cat].hist) ? u.prog[cat].hist : [];
          const seen = new Set(curHist.map(h => `${Number(h && h.at || 0)}_${Number(h && h.level || 0)}`));
          const combined = curHist.slice();
          for (const h of inc.hist) {
            if (!h || typeof h !== 'object') continue;
            const at = Number(h.at || 0);
            const level = Number(h.level || 0);
            const hk = `${at}_${level}`;
            if (seen.has(hk)) continue;
            seen.add(hk);
            const sc = Math.max(0, Math.min(100, Number(h.score || 0)));
            const hMax = Number(h.maxScore || 100) || 100;
            combined.push({
              level,
              score: sc,
              maxScore: hMax,
              passedCases: h.passedCases != null ? Number(h.passedCases) : Math.floor(sc / Scoring.MARKS_PER_TEST_CASE),
              totalCases: h.totalCases != null ? Number(h.totalCases) : Math.round(hMax / Scoring.MARKS_PER_TEST_CASE),
              elig: Scoring.isPassingScore(sc, hMax),
              status: Scoring.getResultStatus(sc, hMax),
              trialOnly: !!h.trialOnly,
              at: at || Date.now()
            });
          }
          combined.sort((a, b) => Number(a.at || 0) - Number(b.at || 0));
          u.prog[cat].hist = combined.slice(-25);
        }
        let maxSeq = 1;
        while (maxSeq < meta.sets && u.prog[cat].done[maxSeq] != null) maxSeq++;
        u.prog[cat].unlocked = Math.max(Number(u.prog[cat].unlocked || 1), maxSeq);
        if (inc.att && typeof inc.att === 'object') {
          const attL = Number(inc.att.l || inc.att.setNum || 0);
          if (Number.isInteger(attL) && attL >= 1 && attL <= meta.sets && u.prog[cat].done[attL] == null) {
            const curAtt = u.prog[cat].att;
            const curL = curAtt ? Number(curAtt.l || curAtt.setNum || 0) : 0;
            if (!curAtt || attL > curL || Number(inc.att.updatedAt || 0) >= Number(curAtt.updatedAt || 0)) {
              u.prog[cat].att = Object.assign({ l: attL, setNum: attL }, inc.att);
            }
          }
        }
      }
      if (body.prog._codeLib && typeof body.prog._codeLib === 'object' && !Array.isArray(body.prog._codeLib)) {
        const studentClKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email || userKey);
        const entries = Object.values(body.prog._codeLib).slice(0, 120);
        for (const item of entries) {
          if (!item || typeof item !== 'object') continue;
          try {
            await db.upsertCodeLibraryEntry({
              studentKey: studentClKey,
              studentUid: sess.uid || studentClKey,
              studentEmail: sess.email || '',
              language: item.language,
              programKey: item.programKey,
              courseName: item.courseName || '',
              courseLevel: item.courseLevel || '',
              levelNumber: item.levelNumber || 0,
              setNumber: item.setNumber || 0,
              questionNumber: item.questionNumber || 0,
              programName: item.programName || item.programKey,
              questionText: item.questionText || '',
              sourceCode: item.sourceCode,
              latestOutput: item.latestOutput || '',
              submissionStatus: item.submissionStatus || 'SUBMITTED',
              completionStatus: item.completionStatus || '',
              createdAt: Number(item.createdAt || item.updatedAt || Date.now()),
              updatedAt: Number(item.updatedAt || Date.now())
            });
          } catch (_) { }
        }
      }
    }
    if (body.codeLib && typeof body.codeLib === 'object' && !Array.isArray(body.codeLib)) {
      const studentClKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email || userKey);
      for (const item of Object.values(body.codeLib).slice(0, 150)) {
        if (!item || typeof item !== 'object') continue;
        try {
          await db.upsertCodeLibraryEntry({
            studentKey: studentClKey,
            studentUid: sess.uid || studentClKey,
            studentEmail: sess.email || '',
            language: item.language,
            programKey: item.programKey,
            courseName: item.courseName || 'Practice Arena',
            courseLevel: item.courseLevel || 'Custom Snippet',
            levelNumber: item.levelNumber || 0,
            setNumber: item.setNumber || 0,
            questionNumber: item.questionNumber || 0,
            programName: item.programName || item.programKey,
            questionText: item.questionText || '',
            sourceCode: item.sourceCode,
            latestOutput: item.latestOutput || '',
            submissionStatus: item.submissionStatus || 'SAVED',
            completionStatus: item.completionStatus || '',
            createdAt: Number(item.createdAt || item.updatedAt || Date.now()),
            updatedAt: Number(item.updatedAt || Date.now())
          });
        } catch (_) { }
      }
    }
    if (body.uiPrefs && typeof body.uiPrefs === 'object' && !Array.isArray(body.uiPrefs)) {
      u.uiPrefs = Object.assign({}, u.uiPrefs || {}, body.uiPrefs);
    }

    // 2. Merge Aptitude watched videos and level MCQ assessment scores
    if (body.aptLevels && typeof body.aptLevels === 'object') {
      const validKeySet = new Set();
      APT_LEVEL_DEFS.forEach(d => d.requiredVideos.forEach(v => validKeySet.add(v.key)));
      if (body.aptLevels.watched && typeof body.aptLevels.watched === 'object') {
        for (const [k, rawTs] of Object.entries(body.aptLevels.watched)) {
          if (validKeySet.has(k) && rawTs) {
            const ts = Number(rawTs) || Date.now();
            if (!u.aptLevels.watched[k] || ts < Number(u.aptLevels.watched[k])) {
              u.aptLevels.watched[k] = ts;
            }
          }
        }
      }
      if (body.aptLevels.results && typeof body.aptLevels.results === 'object') {
        for (const [code, sRes] of Object.entries(body.aptLevels.results)) {
          if (!getLevelDef(code) || !sRes || typeof sRes !== 'object') continue;
          const prev = u.aptLevels.results[code];
          const prevBest = Number((prev && (prev.bestScore || prev.score)) || 0);
          const incBest = Number(sRes.bestScore || sRes.score || 0);
          if (!prev || incBest > prevBest || Number(sRes.at || 0) > Number(prev.at || 0)) {
            u.aptLevels.results[code] = {
              score: Number(sRes.score || 0),
              max: Number(sRes.max || 50),
              pct: Number(sRes.pct || 0),
              bestScore: Math.max(prevBest, incBest),
              topicBreakdown: sRes.topicBreakdown || (prev && prev.topicBreakdown) || {},
              at: Number(sRes.at || Date.now())
            };
          }
        }
      }
    }

    // 3. Merge per-video Aptitude MCQs
    if (body.aptMcq && typeof body.aptMcq === 'object') {
      for (const [vid, sObj] of Object.entries(body.aptMcq)) {
        if (!vid || !sObj || !sObj.results || typeof sObj.results !== 'object') continue;
        if (!u.aptMcq[vid] || typeof u.aptMcq[vid] !== 'object') u.aptMcq[vid] = { results: {} };
        if (!u.aptMcq[vid].results || typeof u.aptMcq[vid].results !== 'object') u.aptMcq[vid].results = {};
        for (const [sn, sRes] of Object.entries(sObj.results)) {
          if (!sRes || typeof sRes !== 'object') continue;
          const prev = u.aptMcq[vid].results[sn];
          if (!prev || Number(sRes.score || 0) > Number(prev.score || 0) || Number(sRes.at || 0) > Number(prev.at || 0)) {
            u.aptMcq[vid].results[String(sn)] = {
              score: Number(sRes.score || 0),
              max: Number(sRes.max || 0),
              pct: Number(sRes.pct || 0),
              at: Number(sRes.at || Date.now())
            };
          }
        }
      }
    }

    await db.savePortalUser(userKey, u);

    // 4. Merge Linux watched videos non-destructively
    const existingLinux = await db.getLinuxUser(userKey);
    const linuxRec = (existingLinux && typeof existingLinux === 'object') ? Object.assign({}, existingLinux) : { linuxWatched: {}, linuxResources: [] };
    if (!linuxRec.linuxWatched || typeof linuxRec.linuxWatched !== 'object') linuxRec.linuxWatched = {};
    if (body.linuxWatched && typeof body.linuxWatched === 'object') {
      for (const [vid, rawTs] of Object.entries(body.linuxWatched)) {
        if (vid && rawTs && !linuxRec.linuxWatched[vid]) {
          linuxRec.linuxWatched[String(vid)] = Number(rawTs) || Date.now();
        }
      }
      await db.saveLinuxUser(userKey, linuxRec);
    }

    // 5. Merge DSA progress per level non-destructively
    if (body.dsa && typeof body.dsa === 'object') {
      const curDsa = await db.getDsaProgressMap(userKey);
      for (const [lid, sDsa] of Object.entries(body.dsa)) {
        if (!lid || !sDsa || typeof sDsa !== 'object') continue;
        const dRec = curDsa[lid] || { videosWatched: {}, problemsPassed: {}, codingPassed: false, assessment: null };
        const mergedVid = Object.assign({}, sDsa.videosWatched || {}, dRec.videosWatched || {});
        const mergedProb = Object.assign({}, sDsa.problemsPassed || {}, dRec.problemsPassed || {});
        const codingPassed = !!(dRec.codingPassed || sDsa.codingPassed);
        let assessment = dRec.assessment || null;
        if (sDsa.assessment && typeof sDsa.assessment === 'object') {
          if (!assessment || (sDsa.assessment.passed && !assessment.passed) || Number(sDsa.assessment.earned || 0) > Number(assessment.earned || 0)) {
            assessment = sDsa.assessment;
          }
        }
        await db.saveDsaLevelProgress(userKey, lid, {
          videosWatched: mergedVid,
          problemsPassed: mergedProb,
          codingPassed,
          assessment
        });
      }
    }
    if (body.last && typeof body.last === 'object' && !Array.isArray(body.last)) {
      const incAt = Number(body.last.at || 0);
      const curAt = Number((u.last && u.last.at) || 0);
      if (!u.last || incAt >= curAt) {
        u.last = {
          v: String(body.last.v || '').slice(0, 40),
          cur: String(body.last.cur || '').slice(0, 40),
          label: String(body.last.label || '').slice(0, 120),
          action: String(body.last.action || '').slice(0, 80),
          at: incAt || Date.now()
        };
        await db.savePortalUser(userKey, u);
      }
    }
    const finalDsa = await db.getDsaProgressMap(userKey);
    const studentClKey = db.normalizeStorageKey(sess.uid || sess.username || sess.email || userKey);
    const clEntries = await db.getCodeLibraryEntries(studentClKey);
    const codeLib = {};
    for (const item of clEntries) {
      if (item && item.language && item.programKey) {
        codeLib[`${item.language}:${item.programKey}`] = item;
      }
    }

    sendJson(res, 200, {
      ok: true,
      uid: sess.uid || null,
      email: sess.email,
      settings,
      c3Completed: isC3Completed(u),
      linuxStatus: computeLinuxLockStatus(u, settings),
      locks: computeLockMap(u, settings),
      prog: u.prog,
      aptLevels: u.aptLevels,
      aptMcq: u.aptMcq,
      linuxWatched: linuxRec.linuxWatched,
      dsa: finalDsa,
      codeLib,
      last: u.last || null,
      manualUnlocks: u.manualUnlocks
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/start') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const { userKey, u } = await loadPortalUser(sessionEmail);
    const access = checkSetAccess(u, cat, setNum, settings);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason, locks: computeLockMap(u, settings) });
      return true;
    }
    u.prog[cat].att = { setNum, startedAt: Date.now(), qScores: {} };
    await db.savePortalUser(userKey, u);
    sendJson(res, 200, { ok: true, cat, setNum, locks: computeLockMap(u, settings) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/submit') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const qIdx = Number(body.qIdx);
    const { userKey, u } = await loadPortalUser(sessionEmail);
    const access = checkSetAccess(u, cat, setNum, settings, qIdx);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: access.code || 'LEVEL_LOCKED', err: access.reason });
      return true;
    }
    const att = u.prog[cat] && u.prog[cat].att;
    if (!att || Number(att.setNum) !== setNum) {
      sendJson(res, 400, { ok: false, code: 'NO_ACTIVE_ATTEMPT', err: 'No active server-side assessment attempt for this level.' });
      return true;
    }
    if (body.attemptStartedAt != null && Number(body.attemptStartedAt) !== Number(att.startedAt)) {
      sendJson(res, 409, { ok: false, code: 'STALE_ATTEMPT', err: 'Stale assessment attempt token.' });
      return true;
    }
    const sourceCode = typeof body.sourceCode === 'string'
      ? body.sourceCode
      : (typeof body.code === 'string' ? body.code : '');
    if (!sourceCode.trim() || Buffer.byteLength(sourceCode, 'utf8') > 32 * 1024) {
      sendJson(res, 400, { ok: false, code: 'INVALID_SOURCE_CODE', err: 'Valid non-empty sourceCode (<= 32 KB) is required for server-side verification.' });
      return true;
    }
    const codeHash = crypto.createHash('sha256').update(sourceCode, 'utf8').digest('hex');
    const lastSub = att.lastSubmit;
    if (lastSub && Number(lastSub.qIdx) === qIdx && lastSub.codeHash === codeHash && (Date.now() - Number(lastSub.at || 0)) < 2000) {
      sendJson(res, 409, { ok: false, code: 'DUPLICATE_SUBMISSION', err: 'Duplicate submission within 2 seconds.' });
      return true;
    }
    const qEntry = QuestionBank.getQuestion(cat, qIdx);
    if (!qEntry || !qEntry.q || qEntry.q.pending) {
      sendJson(res, 400, { ok: false, code: 'INVALID_QUESTION', err: 'Authoritative question not found or unavailable.' });
      return true;
    }
    const q = qEntry.q;
    const execLang = qEntry.lang;
    const execCode = execLang === 'c' ? qEntry.prep(sourceCode) : sourceCode;
    const openInput = String(q.s == null ? '' : q.s);
    const hiddenInputs = Array.isArray(q.h) ? q.h.map(x => String(x == null ? '' : x)) : [];
    const allInputs = [openInput, ...hiddenInputs];
    const execOut = await dispatchToWorker(execLang, execCode, allInputs, 10000);
    if (!execOut || execOut.error || !Array.isArray(execOut.results)) {
      sendJson(res, 503, { ok: false, code: 'EXECUTION_UNAVAILABLE', err: (execOut && execOut.error) || 'Server execution unavailable.' });
      return true;
    }
    const results = execOut.results;
    const normOut = (val) => (typeof qEntry.normAns === 'function' ? qEntry.normAns(q, val) : qEntry.norm(val));
    const opExpected = normOut(qEntry.ex(q, openInput));
    const opActual = results[0] && results[0].ok ? String(results[0].out || '') : String((results[0] && results[0].err) || '(error)');
    const opOk = !!(results[0] && results[0].ok && normOut(results[0].out) === opExpected);
    const hd = hiddenInputs.map((tc, i) => {
      const r = results[i + 1];
      return !!(r && r.ok && normOut(r.out) === normOut(qEntry.ex(q, tc)));
    });
    const openTests = [{
      name: 'Open Test Case 1',
      input: openInput,
      expected: String(qEntry.ex(q, openInput)),
      actual: opActual,
      passed: opOk
    }];
    const hiddenTests = hd.map((passed, i) => ({
      name: `Hidden Case ${i + 1}`,
      passed: !!passed,
      status: passed ? 'Passed ✓' : 'Failed ✗'
    }));
    const qEval = Scoring.evaluateQuestionSubmission({
      hd,
      totalCount: hiddenInputs.length || Scoring.DEFAULT_CASES_PER_QUESTION,
      opOk
    });
    att.lastSubmit = { qIdx, codeHash, at: Date.now() };
    att.qScores = att.qScores || {};
    const prev = att.qScores[qIdx];
    const prevPassed = prev ? (prev.passedCount != null ? Number(prev.passedCount) : Math.floor(Number(prev.score || 0) / Scoring.MARKS_PER_TEST_CASE)) : -1;
    if (!prev || qEval.passedCases >= prevPassed) {
      att.qScores[qIdx] = {
        passedCount: qEval.passedCases,
        hp: qEval.passedCases,
        totalCount: qEval.totalCases,
        score: qEval.score,
        maxScore: qEval.maxScore,
        completed: qEval.completed || !!(prev && prev.completed),
        opOk: qEval.opOk,
        status: qEval.status
      };
    }
    u.prog[cat].scores[String(qIdx)] = Math.max(Number(u.prog[cat].scores[String(qIdx)] || 0), att.qScores[qIdx].score);
    await db.savePortalUser(userKey, u);
    sendJson(res, 200, {
      ok: true,
      recorded: att.qScores[qIdx],
      eval: qEval,
      openTests,
      hiddenTests,
      verifiedServerSide: true,
      runner: execLang === 'java' ? 'js-subset' : 'sandboxed'
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/finish') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const { userKey, u } = await loadPortalUser(sessionEmail);
    const access = checkSetAccess(u, cat, setNum, settings);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason, locks: computeLockMap(u, settings) });
      return true;
    }
    const meta = PROG_TRACKS[cat];
    const att = u.prog[cat].att;
    u.prog[cat].hist = Array.isArray(u.prog[cat].hist) ? u.prog[cat].hist : [];
    const lastHist = u.prog[cat].hist[0];
    const isDuplicateFinish = (!att || Number(att.setNum) !== setNum) && lastHist && Number(lastHist.level) === setNum && (Date.now() - Number(lastHist.at || 0)) < 5000;
    const bankCats = QuestionBank.loadQuestionBank().CATS;
    const totalQsInTrack = (bankCats && bankCats[cat] && Array.isArray(bankCats[cat].qs)) ? bankCats[cat].qs.length : (meta.sets * 2);
    const expectedQIds = [2 * setNum - 2, 2 * setNum - 1].filter(id => id >= 0 && id < totalQsInTrack);
    if (body.qIndices !== undefined) {
      if (!Array.isArray(body.qIndices) || body.qIndices.length !== expectedQIds.length) {
        sendJson(res, 400, { ok: false, code: 'INVALID_QUESTION_IDS', err: 'Expected exact question IDs for this level.' });
        return true;
      }
      const parsedQIds = body.qIndices.map(Number);
      const uniqueQIds = new Set(parsedQIds);
      const validExact = parsedQIds.every(Number.isInteger)
        && uniqueQIds.size === expectedQIds.length
        && expectedQIds.every(id => uniqueQIds.has(id));
      if (!validExact) {
        sendJson(res, 400, { ok: false, code: 'INVALID_QUESTION_IDS', err: 'Invalid, duplicate, or missing question IDs.' });
        return true;
      }
    }
    if (!isDuplicateFinish && (!att || Number(att.setNum) !== setNum)) {
      sendJson(res, 400, { ok: false, code: 'NO_ACTIVE_ATTEMPT', err: 'No active server-side assessment attempt for this level.' });
      return true;
    }
    if (isDuplicateFinish) {
      sendJson(res, 200, {
        ok: true,
        duplicate: true,
        score: Number(lastHist.score || 0),
        maxScore: Number(lastHist.maxScore || 100),
        passedCases: Number(lastHist.passedCases || 0),
        totalCases: Number(lastHist.totalCases || 10),
        status: lastHist.status || 'NOT PASS',
        elig: !!lastHist.elig,
        trialOnly: !!access.trialOnly,
        prog: u.prog[cat],
        c3Completed: isC3Completed(u),
        linuxStatus: computeLinuxLockStatus(u, settings),
        locks: computeLockMap(u, settings)
      });
      return true;
    }
    // Evaluate strictly from server-verified att.qScores; never trust client body.qResults
    const questionResults = expectedQIds.map(qi => {
      const srv = att && att.qScores && att.qScores[qi];
      if (srv) return srv;
      return { passedCount: 0, totalCount: Scoring.DEFAULT_CASES_PER_QUESTION, score: 0, completed: false };
    });
    const setEval = Scoring.evaluateAssessment(questionResults);
    const elig = setEval.elig;
    if (elig && !access.trialOnly) {
      u.prog[cat].done[setNum] = Math.max(Number(u.prog[cat].done[setNum] || 0), setEval.score);
      u.prog[cat].unlocked = Math.max(u.prog[cat].unlocked, Math.min(meta.sets, setNum + 1));
    }
    u.prog[cat].hist.unshift({
      level: setNum,
      score: setEval.score,
      maxScore: setEval.maxScore,
      passedCases: setEval.passedCases,
      totalCases: setEval.totalCases,
      elig,
      status: setEval.status,
      trialOnly: !!access.trialOnly,
      at: Date.now()
    });
    u.prog[cat].hist = u.prog[cat].hist.slice(0, 25);
    u.prog[cat].att = null;
    await db.savePortalUser(userKey, u);
    sendJson(res, 200, {
      ok: true,
      score: setEval.score,
      maxScore: setEval.maxScore,
      passedCases: setEval.passedCases,
      totalCases: setEval.totalCases,
      status: setEval.status,
      elig,
      trialOnly: !!access.trialOnly,
      prog: u.prog[cat],
      c3Completed: isC3Completed(u),
      linuxStatus: computeLinuxLockStatus(u, settings),
      locks: computeLockMap(u, settings)
    });
    return true;
  }

  return false;
}

module.exports = {
  handlePortalRoute,
  PROG_TRACKS,
  readPortalUsersMap,
  saveAptMcqResult,
  loadPortalUser,
  computeLockMap,
  computeLinuxLockStatus,
  isC3Completed,
  isFamilyManuallyUnlocked,
  normalizeSettings
};
