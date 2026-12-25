(function (root) {
  'use strict';

  const FIREBASE_SDK_VERSION = '11.6.0';
  const FIREBASE_CDN_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const INSTITUTIONAL_EMAIL_ERROR_MESSAGE = 'Sign in using your verified @bitsathy.ac.in institutional Google account. Personal @gmail.com and external domains are not permitted.';
  const PROG_TRACK_CAPS = {
    c1: 5, c2: 28, c3: 26, c3b: 5, c4: 5, c5: 5, c6: 3,
    py1: 5, py2: 5, py3: 5, py4: 5, py5: 5, py6: 5,
    jv1: 5, jv2: 5, jv3: 5, jv4: 5, jv5: 5,
    cpp1: 5, cpp2: 5, cpp3: 5, cpp4: 5, cpp5: 3
  };

  function isPersonalGmailEmail(rawEmail) {
    const clean = String(rawEmail || '').trim().toLowerCase();
    if (!clean || clean.length > 120) return false;
    const parts = clean.split('@');
    if (parts.length !== 2) return false;
    const [local, domain] = parts;
    if (!local || domain !== 'gmail.com') return false;
    if (/\s/.test(local)) return false;
    return /^[a-z0-9._%+-]+@gmail\.com$/.test(clean);
  }

  function isInstitutionalBitsathyEmail(rawEmail) {
    const clean = String(rawEmail || '').trim().toLowerCase();
    if (!clean || clean.length > 120) return false;
    const parts = clean.split('@');
    if (parts.length !== 2) return false;
    const [local, domain] = parts;
    if (!local || domain !== 'bitsathy.ac.in') return false;
    if (/\s/.test(local)) return false;
    return /^[a-z0-9._%+-]+@bitsathy\.ac\.in$/.test(clean);
  }

  let initPromise = null;
  let sdk = null;
  let app = null;
  let auth = null;
  let fsDb = null;
  let googleProvider = null;
  let activeUnsubscribe = null;
  let retryTimer = null;
  let currentUid = null;
  let lastCloudDoc = null;
  let onlineListenerBound = false;
  let authListenerBound = false;
  let flushInFlight = null;
  let loginAccessMode = 'INSTITUTIONAL_AND_PERSONAL';
  const VALID_LOGIN_ACCESS_MODES = new Set([
    'INSTITUTIONAL_ONLY',
    'INSTITUTIONAL_AND_PERSONAL_APPROVAL',
    'INSTITUTIONAL_AND_PERSONAL'
  ]);

  function normalizeLoginAccessMode(m) {
    const clean = String(m || '').trim().toUpperCase();
    return VALID_LOGIN_ACCESS_MODES.has(clean) ? clean : 'INSTITUTIONAL_AND_PERSONAL';
  }

  function applyGoogleProviderParams() {
    if (!googleProvider) return;
    googleProvider.setCustomParameters({ prompt: 'select_account' });
  }

  function setLoginAccessMode(mode) {
    loginAccessMode = normalizeLoginAccessMode(mode);
    applyGoogleProviderParams();
    return loginAccessMode;
  }

  function getLoginAccessMode() {
    return loginAccessMode;
  }

  async function refreshLoginAccessPolicyFromBackend() {
    try {
      const resp = await fetch('/api/auth/login-policy', { credentials: 'same-origin', cache: 'no-store' });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data && data.ok && data.mode) {
        setLoginAccessMode(data.mode);
      }
    } catch (_) { }
    return loginAccessMode;
  }

  function clonePlain(obj, fallback) {
    try {
      if (obj === undefined || obj === null) return fallback;
      return JSON.parse(JSON.stringify(obj));
    } catch (_) {
      return fallback;
    }
  }

  function getDeviceId() {
    try {
      if (typeof localStorage === 'undefined') return 'node_test';
      let id = localStorage.getItem('gvp_device_id');
      if (!id) {
        id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem('gvp_device_id', id);
      }
      return id.slice(0, 64);
    } catch (_) {
      return 'web_' + Math.random().toString(36).slice(2, 10);
    }
  }

  function sanitizeTimestampMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [k, v] of Object.entries(raw)) {
      if (!k || v == null || v === false) continue;
      out[String(k)] = typeof v === 'number' && Number.isFinite(v) ? v : (Number(v) || Date.now());
    }
    return out;
  }

  function mergeTimestampMaps(a, b) {
    const mA = sanitizeTimestampMap(a);
    const mB = sanitizeTimestampMap(b);
    const out = Object.assign({}, mA);
    for (const [k, v] of Object.entries(mB)) {
      if (out[k] == null || v < out[k]) {
        out[k] = v;
      }
    }
    return out;
  }

  function sanitizeAtt(rawAtt, maxSets) {
    if (!rawAtt || typeof rawAtt !== 'object') return null;
    const l = Number(rawAtt.l || rawAtt.setNum || 0);
    if (!Number.isInteger(l) || l < 1 || l > maxSets) return null;
    const qs = Array.isArray(rawAtt.qs) ? rawAtt.qs.map(Number).filter(n => Number.isInteger(n) && n >= 0).slice(0, 10) : [];
    const cur = Math.max(0, Math.min(Math.max(0, qs.length - 1), Number(rawAtt.cur || 0) || 0));
    const resOut = {};
    if (rawAtt.res && typeof rawAtt.res === 'object') {
      for (const [qk, r] of Object.entries(rawAtt.res)) {
        if (!r || typeof r !== 'object') continue;
        resOut[String(qk)] = {
          score: Number(r.score || 0),
          maxScore: Number(r.maxScore || 50),
          completed: !!r.completed,
          hp: Number(r.hp || 0),
          totalHd: Number(r.totalHd || 5)
        };
      }
    }
    return {
      l,
      qs,
      cur,
      res: resOut,
      end: Number(rawAtt.end || 0) || (Date.now() + 30 * 60000),
      updatedAt: Number(rawAtt.updatedAt || rawAtt.startedAt || 0) || Date.now()
    };
  }

  function mergeAtt(attA, attB, mergedDone) {
    const a = attA && (!mergedDone || mergedDone[String(attA.l)] == null) ? attA : null;
    const b = attB && (!mergedDone || mergedDone[String(attB.l)] == null) ? attB : null;
    if (!a) return b;
    if (!b) return a;
    if (b.l > a.l) return b;
    if (a.l > b.l) return a;
    return Number(b.updatedAt || 0) >= Number(a.updatedAt || 0) ? b : a;
  }

  function sanitizeCodeLib(rawLib) {
    const out = {};
    if (!rawLib || typeof rawLib !== 'object' || Array.isArray(rawLib)) return out;
    let count = 0;
    for (const [k, item] of Object.entries(rawLib)) {
      if (count >= 120) break;
      if (!k || !item || typeof item !== 'object') continue;
      let lang = String(item.language || '').trim().toLowerCase();
      if (lang === 'py') lang = 'python';
      else if (lang === 'c++') lang = 'cpp';
      const pKey = String(item.programKey || '').trim().slice(0, 120);
      const src = String(item.sourceCode == null ? '' : item.sourceCode);
      if (!lang || !pKey || !src.trim() || src.length > 16000) continue;
      const mapKey = `${lang}:${pKey}`;
      out[mapKey] = {
        language: lang,
        programKey: pKey,
        courseName: String(item.courseName || '').slice(0, 80),
        courseLevel: String(item.courseLevel || '').slice(0, 80),
        levelNumber: Math.max(0, Math.trunc(Number(item.levelNumber) || 0)),
        setNumber: Math.max(0, Math.trunc(Number(item.setNumber) || 0)),
        questionNumber: Math.max(0, Math.trunc(Number(item.questionNumber) || 0)),
        programName: String(item.programName || pKey).slice(0, 180),
        questionText: String(item.questionText || '').slice(0, 1200),
        sourceCode: src,
        latestOutput: String(item.latestOutput || '').slice(0, 2000),
        submissionStatus: String(item.submissionStatus || 'SUBMITTED').slice(0, 40),
        completionStatus: String(item.completionStatus || '').slice(0, 40),
        createdAt: Number(item.createdAt || item.updatedAt || 0) || Date.now(),
        updatedAt: Number(item.updatedAt || 0) || Date.now()
      };
      count++;
    }
    return out;
  }

  function mergeCodeLib(aRaw, bRaw) {
    const a = sanitizeCodeLib(aRaw);
    const b = sanitizeCodeLib(bRaw);
    const out = Object.assign({}, a);
    for (const [k, itemB] of Object.entries(b)) {
      const itemA = out[k];
      if (!itemA || Number(itemB.updatedAt || 0) >= Number(itemA.updatedAt || 0)) {
        out[k] = Object.assign({}, itemB, {
          createdAt: itemA ? Math.min(Number(itemA.createdAt || itemB.createdAt), Number(itemB.createdAt || itemA.createdAt)) : itemB.createdAt
        });
      }
    }
    return out;
  }

  function sanitizeProgMap(rawProg) {
    const out = {};
    const src = (rawProg && typeof rawProg === 'object') ? rawProg : {};
    for (const [cat, maxSets] of Object.entries(PROG_TRACK_CAPS)) {
      const tr = (src[cat] && typeof src[cat] === 'object') ? src[cat] : {};
      const done = {};
      if (tr.done && typeof tr.done === 'object') {
        for (const [k, rawSc] of Object.entries(tr.done)) {
          const lvl = Number(k);
          const sc = Number(rawSc);
          if (Number.isInteger(lvl) && lvl >= 1 && lvl <= maxSets && Number.isFinite(sc) && sc >= 0 && sc <= 100) {
            done[String(lvl)] = sc;
          }
        }
      }
      const scores = {};
      if (tr.scores && typeof tr.scores === 'object') {
        for (const [qk, rawQ] of Object.entries(tr.scores)) {
          const qsc = Number(rawQ);
          if (qk && Number.isFinite(qsc) && qsc >= 0 && qsc <= 100) {
            scores[String(qk)] = qsc;
          }
        }
      }
      const hist = Array.isArray(tr.hist)
        ? tr.hist.filter(h => h && typeof h === 'object').slice(-25).map(h => {
            const sc = Math.max(0, Math.min(100, Number(h.score || 0)));
            const hMax = Number(h.maxScore || 100) || 100;
            const Scorer = root.GvpScoring || (typeof globalThis !== 'undefined' ? globalThis.GvpScoring : null);
            const passed = Scorer ? Scorer.isPassingScore(sc, hMax) : (sc >= 90);
            return {
              level: Number(h.level || 0),
              score: sc,
              maxScore: hMax,
              passedCases: h.passedCases != null ? Number(h.passedCases) : Math.floor(sc / 10),
              totalCases: h.totalCases != null ? Number(h.totalCases) : Math.round(hMax / 10),
              elig: passed,
              status: Scorer ? Scorer.getResultStatus(sc, hMax) : (passed ? 'PASS' : 'NOT PASS'),
              trialOnly: !!h.trialOnly,
              at: Number(h.at || 0) || Date.now()
            };
          })
        : [];
      let maxSeq = 1;
      while (maxSeq < maxSets && done[String(maxSeq)] != null) maxSeq++;
      const unlocked = Math.min(maxSets, Math.max(1, Number(tr.unlocked || 1) || 1, maxSeq));
      const att = sanitizeAtt(tr.att, maxSets);
      out[cat] = { unlocked, done, scores, hist, att: (att && done[String(att.l)] == null) ? att : null };
    }
    out._codeLib = sanitizeCodeLib(src._codeLib);
    return out;
  }

  function mergeProgMaps(aRaw, bRaw) {
    const a = sanitizeProgMap(aRaw);
    const b = sanitizeProgMap(bRaw);
    const out = {};
    for (const [cat, maxSets] of Object.entries(PROG_TRACK_CAPS)) {
      const tA = a[cat];
      const tB = b[cat];
      const done = Object.assign({}, tA.done);
      for (const [k, sc] of Object.entries(tB.done)) {
        if (done[k] == null || sc > done[k]) done[k] = sc;
      }
      const scores = Object.assign({}, tA.scores);
      for (const [qk, sc] of Object.entries(tB.scores)) {
        if (scores[qk] == null || sc > scores[qk]) scores[qk] = sc;
      }
      const seen = new Set();
      const hist = [];
      for (const item of [...tA.hist, ...tB.hist]) {
        const hk = `${Number(item.at || 0)}_${Number(item.level || 0)}`;
        if (seen.has(hk)) continue;
        seen.add(hk);
        hist.push(item);
      }
      hist.sort((x, y) => Number(x.at || 0) - Number(y.at || 0));
      let maxSeq = 1;
      while (maxSeq < maxSets && done[String(maxSeq)] != null) maxSeq++;
      const unlocked = Math.min(maxSets, Math.max(1, tA.unlocked || 1, tB.unlocked || 1, maxSeq));
      const att = mergeAtt(tA.att, tB.att, done);
      out[cat] = { unlocked, done, scores, hist: hist.slice(-25), att };
    }
    out._codeLib = mergeCodeLib(a._codeLib, b._codeLib);
    return out;
  }

  function sanitizeAptLevels(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const watched = sanitizeTimestampMap(src.watched);
    const results = {};
    if (src.results && typeof src.results === 'object') {
      for (const [code, r] of Object.entries(src.results)) {
        if (!code || !r || typeof r !== 'object') continue;
        results[String(code)] = {
          score: Number(r.score || 0),
          max: Number(r.max || 50),
          pct: Number(r.pct || 0),
          bestScore: Math.max(Number(r.score || 0), Number(r.bestScore || 0)),
          topicBreakdown: clonePlain(r.topicBreakdown, {}),
          at: Number(r.at || 0) || Date.now()
        };
      }
    }
    return { watched, results };
  }

  function mergeAptLevels(aRaw, bRaw) {
    const a = sanitizeAptLevels(aRaw);
    const b = sanitizeAptLevels(bRaw);
    const watched = mergeTimestampMaps(a.watched, b.watched);
    const results = Object.assign({}, a.results);
    for (const [code, rB] of Object.entries(b.results)) {
      const rA = results[code];
      const bestA = rA ? Math.max(Number(rA.bestScore || 0), Number(rA.score || 0)) : -1;
      const bestB = Math.max(Number(rB.bestScore || 0), Number(rB.score || 0));
      if (!rA || bestB > bestA || (bestB === bestA && Number(rB.at || 0) > Number(rA.at || 0))) {
        results[code] = Object.assign({}, rB, { bestScore: Math.max(bestA, bestB) });
      }
    }
    return { watched, results };
  }

  function sanitizeAptMcq(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [vid, obj] of Object.entries(raw)) {
      if (!vid || !obj || typeof obj !== 'object') continue;
      const resMap = {};
      if (obj.results && typeof obj.results === 'object') {
        for (const [sn, r] of Object.entries(obj.results)) {
          if (!r || typeof r !== 'object') continue;
          resMap[String(sn)] = {
            score: Number(r.score || 0),
            max: Number(r.max || 0),
            pct: Number(r.pct || 0),
            at: Number(r.at || 0) || Date.now()
          };
        }
      }
      out[String(vid)] = { results: resMap };
    }
    return out;
  }

  function mergeAptMcq(aRaw, bRaw) {
    const a = sanitizeAptMcq(aRaw);
    const b = sanitizeAptMcq(bRaw);
    const out = clonePlain(a, {});
    for (const [vid, objB] of Object.entries(b)) {
      if (!out[vid]) out[vid] = { results: {} };
      for (const [sn, rB] of Object.entries(objB.results || {})) {
        const rA = out[vid].results[sn];
        if (!rA || Number(rB.score || 0) > Number(rA.score || 0) || (Number(rB.score || 0) === Number(rA.score || 0) && Number(rB.at || 0) > Number(rA.at || 0))) {
          out[vid].results[sn] = rB;
        }
      }
    }
    return out;
  }

  function sanitizeDsaMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [lid, rec] of Object.entries(raw)) {
      if (!lid || !rec || typeof rec !== 'object') continue;
      const problemsPassed = {};
      if (rec.problemsPassed && typeof rec.problemsPassed === 'object') {
        for (const [pid, ok] of Object.entries(rec.problemsPassed)) {
          if (ok) problemsPassed[String(pid)] = true;
        }
      }
      let assessment = null;
      if (rec.assessment && typeof rec.assessment === 'object') {
        assessment = {
          earned: Number(rec.assessment.earned || 0),
          total: Number(rec.assessment.total || 0),
          pct: Number(rec.assessment.pct || 0),
          passed: !!rec.assessment.passed,
          at: Number(rec.assessment.at || 0) || Date.now()
        };
      }
      out[String(lid)] = {
        videosWatched: sanitizeTimestampMap(rec.videosWatched),
        problemsPassed,
        codingPassed: !!rec.codingPassed,
        assessment
      };
    }
    return out;
  }

  function mergeDsaMaps(aRaw, bRaw) {
    const a = sanitizeDsaMap(aRaw);
    const b = sanitizeDsaMap(bRaw);
    const out = clonePlain(a, {});
    for (const [lid, dB] of Object.entries(b)) {
      const dA = out[lid];
      if (!dA) {
        out[lid] = dB;
        continue;
      }
      const videosWatched = mergeTimestampMaps(dA.videosWatched, dB.videosWatched);
      const problemsPassed = Object.assign({}, dA.problemsPassed, dB.problemsPassed);
      const codingPassed = !!(dA.codingPassed || dB.codingPassed);
      let assessment = dA.assessment || null;
      if (dB.assessment) {
        if (!assessment ||
          (dB.assessment.passed && !assessment.passed) ||
          Number(dB.assessment.earned || 0) > Number(assessment.earned || 0) ||
          (Number(dB.assessment.earned || 0) === Number(assessment.earned || 0) && Number(dB.assessment.at || 0) > Number(assessment.at || 0))) {
          assessment = dB.assessment;
        }
      }
      out[lid] = { videosWatched, problemsPassed, codingPassed, assessment };
    }
    return out;
  }

  /**
   * Deterministically merges two student progress snapshots without allowing
   * stale devices to overwrite higher or newer completions.
   */
  function sanitizeSqlLab(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    try {
      const cloned = JSON.parse(JSON.stringify(raw));
      return (cloned && typeof cloned === 'object' && !Array.isArray(cloned)) ? cloned : null;
    } catch (_) { return null; }
  }

  function mergeSqlLab(aRaw, bRaw) {
    const a = sanitizeSqlLab(aRaw) || {};
    const b = sanitizeSqlLab(bRaw) || {};
    const out = Object.assign({}, a);
    for (const [lk, lvB] of Object.entries(b)) {
      if (!lvB || typeof lvB !== 'object') continue;
      const lvA = (out[lk] && typeof out[lk] === 'object') ? out[lk] : {};
      const nextLv = Object.assign({}, lvA);
      for (const [sk, setB] of Object.entries(lvB)) {
        if (!setB || typeof setB !== 'object') continue;
        const setA = (nextLv[sk] && typeof nextLv[sk] === 'object') ? nextLv[sk] : {};
        const qsA = (setA.questions && typeof setA.questions === 'object') ? setA.questions : {};
        const qsB = (setB.questions && typeof setB.questions === 'object') ? setB.questions : {};
        const qsOut = Object.assign({}, qsA);
        for (const [qid, qb] of Object.entries(qsB)) {
          const qa = qsOut[qid];
          if (!qa || (qb && qb.passed && !qa.passed) || Number((qb && qb.submittedAt) || 0) >= Number((qa && qa.submittedAt) || 0)) {
            qsOut[qid] = qb;
          }
        }
        nextLv[sk] = Object.assign({}, setA, setB, { questions: qsOut });
      }
      out[lk] = nextLv;
    }
    return Object.keys(out).length ? out : null;
  }

  function sanitizeUiPrefs(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    if (raw.theme === 'light' || raw.theme === 'dark') out.theme = raw.theme;
    if (raw.eyeComfort === 'off' || raw.eyeComfort === 'soft' || raw.eyeComfort === 'auto') out.eyeComfort = raw.eyeComfort;
    if (typeof raw.soundEnabled === 'boolean') out.soundEnabled = raw.soundEnabled;
    if (Number.isFinite(Number(raw.updatedAt))) out.updatedAt = Number(raw.updatedAt);
    return Object.keys(out).length ? out : null;
  }

  function mergeUiPrefs(aRaw, bRaw) {
    const a = sanitizeUiPrefs(aRaw);
    const b = sanitizeUiPrefs(bRaw);
    if (!a) return b;
    if (!b) return a;
    return Number(b.updatedAt || 0) >= Number(a.updatedAt || 0) ? b : a;
  }

  function mergeProgressSnapshots(localSnap, cloudSnap) {
    const a = (localSnap && typeof localSnap === 'object') ? localSnap : {};
    const b = (cloudSnap && typeof cloudSnap === 'object') ? cloudSnap : {};
    const lastA = (a.last && typeof a.last === 'object') ? a.last : null;
    const lastB = (b.last && typeof b.last === 'object') ? b.last : null;
    let last = lastA;
    if (lastB && (!lastA || Number(lastB.at || 0) >= Number(lastA.at || 0))) {
      last = clonePlain(lastB, null);
    } else if (lastA) {
      last = clonePlain(lastA, null);
    }
    return {
      prog: mergeProgMaps(a.prog, b.prog),
      aptLevels: mergeAptLevels(a.aptLevels, b.aptLevels),
      aptMcq: mergeAptMcq(a.aptMcq, b.aptMcq),
      linuxWatched: mergeTimestampMaps(a.linuxWatched, b.linuxWatched),
      dsa: mergeDsaMaps(a.dsa, b.dsa),
      sqlLab: mergeSqlLab(a.sqlLab, b.sqlLab),
      codeLib: mergeCodeLib(a.codeLib, b.codeLib),
      uiPrefs: mergeUiPrefs(a.uiPrefs, b.uiPrefs),
      last,
      updatedAt: Math.max(Number(a.updatedAt || 0), Number(b.updatedAt || 0), Date.now())
    };
  }

  /**
   * Builds a strict privacy-minimized Firestore document for `students/{uid}`.
   * Intentionally excludes email, displayName, photoURL, phone, DOB, address,
   * and admin-controlled fields such as `manualUnlocks` or `adminSettings`.
   */
  function buildStudentCloudDoc(profile, snapshot, existingCreatedAt) {
    const uid = String((profile && profile.uid) || '').trim();
    const merged = mergeProgressSnapshots(snapshot, lastCloudDoc);
    const createdAt = Number(existingCreatedAt || (lastCloudDoc && lastCloudDoc.createdAt) || Date.now());
    const doc = {
      uid,
      role: 'student',
      authProvider: 'google.com',
      prog: merged.prog,
      aptLevels: merged.aptLevels,
      aptMcq: merged.aptMcq,
      linuxWatched: merged.linuxWatched,
      dsa: merged.dsa,
      last: merged.last || null,
      deviceId: getDeviceId(),
      createdAt,
      updatedAt: Date.now()
    };
    if (merged.sqlLab) doc.sqlLab = merged.sqlLab;
    if (merged.codeLib && Object.keys(merged.codeLib).length) doc.codeLib = merged.codeLib;
    if (merged.uiPrefs) doc.uiPrefs = merged.uiPrefs;
    return doc;
  }

  function retryStorageKey(uid) {
    return 'gvp_fs_retry_' + String(uid || '');
  }

  function saveRetryItem(uid, docData, attempt) {
    try {
      if (typeof localStorage === 'undefined' || !uid) return;
      localStorage.setItem(retryStorageKey(uid), JSON.stringify({
        uid,
        docData,
        attempt: Number(attempt || 1),
        savedAt: Date.now()
      }));
    } catch (_) { }
  }

  function loadRetryItem(uid) {
    try {
      if (typeof localStorage === 'undefined' || !uid) return null;
      const raw = localStorage.getItem(retryStorageKey(uid));
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function clearRetryItem(uid) {
    try {
      if (typeof localStorage === 'undefined' || !uid) return;
      localStorage.removeItem(retryStorageKey(uid));
    } catch (_) { }
  }

  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      let cfgResp;
      try {
        cfgResp = await fetch('/api/auth/firebase-config', { credentials: 'same-origin', cache: 'no-store' });
      } catch (netErr) {
        throw new Error('Cannot reach WS Portal backend server at ' + (typeof location !== 'undefined' ? location.origin : 'localhost:3001') + ' (' + ((netErr && netErr.message) || 'network error') + '). Ensure npm start is running.');
      }
      const cfgData = await cfgResp.json().catch(() => ({}));
      if (!cfgResp.ok || !cfgData.ok || !cfgData.config) {
        throw new Error(cfgData.err || ('Firebase configuration endpoint returned HTTP ' + cfgResp.status + '.'));
      }
      const config = cfgData.config;

      let appMod, authMod, fsMod;
      try {
        [appMod, authMod, fsMod] = await Promise.all([
          import(`${FIREBASE_CDN_BASE}/firebase-app.js`),
          import(`${FIREBASE_CDN_BASE}/firebase-auth.js`),
          import(`${FIREBASE_CDN_BASE}/firebase-firestore.js`)
        ]);
      } catch (cdnErr) {
        throw new Error('Failed to load Firebase Auth SDK from gstatic.com (' + ((cdnErr && cdnErr.message) || 'module import failed') + '). Check your internet connection.');
      }

      sdk = { appMod, authMod, fsMod };
      const existingApps = appMod.getApps();
      app = existingApps.length ? existingApps[0] : appMod.initializeApp(config);
      auth = authMod.getAuth(app);
      try {
        await authMod.setPersistence(auth, authMod.browserLocalPersistence);
      } catch (_) { }

      googleProvider = new authMod.GoogleAuthProvider();
      // Request minimal OpenID email + profile displayName only; no Gmail inbox/Contacts/Drive/Calendar scopes
      googleProvider.addScope('email');
      googleProvider.addScope('profile');
      applyGoogleProviderParams();

      try {
        fsDb = fsMod.initializeFirestore(app, {
          localCache: fsMod.persistentLocalCache({
            tabManager: fsMod.persistentMultipleTabManager()
          })
        });
      } catch (_) {
        fsDb = fsMod.getFirestore(app);
      }

      if (typeof window !== 'undefined' && !onlineListenerBound) {
        onlineListenerBound = true;
        window.addEventListener('online', () => {
          if (currentUid) flushRetryQueue(currentUid).catch(() => {});
        });
      }
      if (!authListenerBound && auth && sdk && sdk.authMod && typeof sdk.authMod.onAuthStateChanged === 'function') {
        authListenerBound = true;
        sdk.authMod.onAuthStateChanged(auth, (fbUser) => {
          if (fbUser && fbUser.uid) {
            const targetUid = currentUid || fbUser.uid;
            if (targetUid === fbUser.uid && loadRetryItem(fbUser.uid)) {
              flushRetryQueue(fbUser.uid).catch(() => {});
            }
          }
        });
      }

      return { app, auth, db: fsDb, config };
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
    return initPromise;
  }

  function mapAuthError(err) {
    const code = (err && err.code) || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') {
      return { ok: false, cancelled: true, code, err: 'Google Sign-In was cancelled before completion.' };
    }
    if (code === 'auth/popup-blocked') {
      return { ok: false, code, err: 'Google Sign-In popup was blocked by your browser. Please allow popups for this site and try again.' };
    }
    if (code === 'auth/unauthorized-domain') {
      const host = (typeof window !== 'undefined' && window.location && window.location.hostname) || 'this domain';
      const origin = (typeof window !== 'undefined' && window.location && window.location.origin) || host;
      return {
        ok: false,
        code,
        err: `Google Sign-In is not authorized for "${origin}". Add "${host}" under Firebase Console -> Authentication -> Settings -> Authorized domains (e.g., localhost and your Vercel domain).`
      };
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return { ok: false, code, err: 'An account already exists with this email address under a different sign-in provider.' };
    }
    if (code === 'auth/user-disabled') {
      return { ok: false, code, err: 'This Google account has been disabled in Firebase Authentication.' };
    }
    if (code === 'auth/too-many-requests') {
      return { ok: false, code, err: 'Too many sign-in attempts. Please wait a moment and try again.' };
    }
    if (code === 'auth/network-request-failed') {
      return { ok: false, code, err: 'Network error connecting to Google Sign-In. Check your internet connection and retry.' };
    }
    return { ok: false, code, err: (err && err.message) || 'Google Sign-In failed.' };
  }

  function shouldFallbackToRedirect(err) {
    const code = (err && err.code) || '';
    return code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment';
  }

  async function validateAndExtractFirebaseUser(fbUser, opts = {}) {
    if (!fbUser) {
      return { ok: false, err: 'No Google user returned.' };
    }
    const cleanEmail = String(fbUser.email || '').trim().toLowerCase();
    if (!fbUser.emailVerified) {
      try { await sdk.authMod.signOut(auth); } catch (_) { }
      stopCloudSync();
      return { ok: false, code: 'EMAIL_NOT_VERIFIED', err: 'Please verify your Google email address before signing in.' };
    }
    const isInst = isInstitutionalBitsathyEmail(cleanEmail);
    const isGmail = isPersonalGmailEmail(cleanEmail);
    if (!isGmail) {
      try { await sdk.authMod.signOut(auth); } catch (_) { }
      stopCloudSync();
      return { ok: false, code: 'PERSONAL_GMAIL_REQUIRED', err: 'Only verified personal @gmail.com Google accounts are permitted. Institutional, college, and company emails are not allowed.' };
    }
    const idToken = await fbUser.getIdToken(true);
    const cleanName = String(fbUser.displayName || '').trim().slice(0, 80);
    return {
      ok: true,
      idToken,
      user: {
        uid: fbUser.uid,
        email: cleanEmail,
        name: cleanName,
        isInstitutional: isInst
      }
    };
  }

  async function signInWithGoogle() {
    try {
      await init();
      await refreshLoginAccessPolicyFromBackend();
      const cred = await sdk.authMod.signInWithPopup(auth, googleProvider);
      return await validateAndExtractFirebaseUser(cred && cred.user, { accessMode: loginAccessMode });
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[GvpFirebase] signInWithGoogle error:', err);
      }
      if (shouldFallbackToRedirect(err)) {
        try {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem('gvp_google_redirect_pending', '1');
          }
          await sdk.authMod.signInWithRedirect(auth, googleProvider);
          return { ok: false, redirected: true };
        } catch (redErr) {
          return mapAuthError(redErr);
        }
      }
      return mapAuthError(err);
    }
  }

  async function consumeRedirectResult() {
    let pending = false;
    try {
      pending = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('gvp_google_redirect_pending') === '1';
      if (pending) sessionStorage.removeItem('gvp_google_redirect_pending');
    } catch (_) { }
    try {
      await init();
      const cred = await sdk.authMod.getRedirectResult(auth);
      if (!cred || !cred.user) {
        return { ok: false, none: true, pending };
      }
      return await validateAndExtractFirebaseUser(cred.user);
    } catch (err) {
      if (!pending) return { ok: false, none: true };
      return mapAuthError(err);
    }
  }

  async function waitForAuthCurrentUser(timeoutMs = 2000) {
    await init();
    if (auth.currentUser) return auth.currentUser;
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) { done = true; try { unsub(); } catch (_) { } resolve(auth.currentUser || null); }
      }, timeoutMs);
      const unsub = sdk.authMod.onAuthStateChanged(auth, (u) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          try { unsub(); } catch (_) { }
          resolve(u || null);
        }
      });
    });
  }

  async function getCurrentIdToken(forceRefresh = false, opts = {}) {
    try {
      const user = await waitForAuthCurrentUser();
      if (!user) return null;
      const mode = normalizeLoginAccessMode((opts && opts.accessMode) || loginAccessMode);
      if (!user.emailVerified || (mode === 'INSTITUTIONAL_ONLY' && !isInstitutionalBitsathyEmail(user.email))) {
        try { await sdk.authMod.signOut(auth); } catch (_) { }
        stopCloudSync();
        return null;
      }
      return await user.getIdToken(!!forceRefresh);
    } catch (_) {
      return null;
    }
  }

  function stopCloudSync() {
    if (activeUnsubscribe) {
      try { activeUnsubscribe(); } catch (_) { }
      activeUnsubscribe = null;
    }
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    currentUid = null;
    lastCloudDoc = null;
  }

  async function signOutGoogle() {
    stopCloudSync();
    try {
      await init();
      await sdk.authMod.signOut(auth);
    } catch (_) { }
  }

  function createdStorageKey(uid) {
    return 'gvp_fs_created_' + String(uid || '');
  }

  function getCachedCreatedAt(uid) {
    try {
      if (typeof localStorage === 'undefined' || !uid) return 0;
      const v = Number(localStorage.getItem(createdStorageKey(uid)) || 0);
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch (_) {
      return 0;
    }
  }

  function setCachedCreatedAt(uid, ts) {
    try {
      const n = Number(ts || 0);
      if (typeof localStorage === 'undefined' || !uid || !Number.isFinite(n) || n <= 0) return;
      localStorage.setItem(createdStorageKey(uid), String(n));
    } catch (_) { }
  }

  function scheduleRetry(uid, nextAttempt) {
    if (retryTimer) clearTimeout(retryTimer);
    const delayMs = Math.min(60000, 2000 * Math.pow(2, Math.max(0, nextAttempt - 1)));
    retryTimer = setTimeout(() => {
      flushRetryQueue(uid).catch(() => {});
    }, delayMs);
  }

  async function flushRetryQueue(uid) {
    if (flushInFlight) return flushInFlight;
    const item = loadRetryItem(uid);
    if (!item || !item.docData) return { ok: true, empty: true };
    flushInFlight = (async () => {
      try {
        await init();
        if (!auth || !auth.currentUser || auth.currentUser.uid !== uid) {
          return { ok: false, unauthenticated: true };
        }
        const ref = sdk.fsMod.doc(fsDb, 'students', uid);
        let payload = item.docData;
        try {
          const curSnap = await sdk.fsMod.getDoc(ref);
          if (curSnap.exists()) {
            const curData = curSnap.data();
            lastCloudDoc = curData;
            if (curData && curData.createdAt) {
              setCachedCreatedAt(uid, curData.createdAt);
              payload = Object.assign({}, payload, mergeProgressSnapshots(payload, curData), {
                uid,
                createdAt: curData.createdAt,
                updatedAt: Date.now()
              });
            }
          }
        } catch (_) { }
        await sdk.fsMod.setDoc(ref, payload, { merge: true });
        lastCloudDoc = Object.assign({}, lastCloudDoc || {}, payload);
        setCachedCreatedAt(uid, payload.createdAt);
        clearRetryItem(uid);
        if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
          try { window.dispatchEvent(new CustomEvent('gvp-cloud-sync-ok', { detail: { uid } })); } catch (_) { }
        }
        return { ok: true };
      } catch (err) {
        const nextAttempt = Number(item.attempt || 1) + 1;
        saveRetryItem(uid, item.docData, nextAttempt);
        if (nextAttempt <= 6) scheduleRetry(uid, nextAttempt);
        return { ok: false, err: err && err.message };
      } finally {
        flushInFlight = null;
      }
    })();
    return flushInFlight;
  }

  async function loadStudentProgress(uid) {
    if (!uid) return { ok: false, data: null };
    try {
      await init();
      if (auth && typeof auth.authStateReady === 'function') {
        await auth.authStateReady();
      }
      if (!auth || !auth.currentUser || auth.currentUser.uid !== uid) {
        return { ok: false, unauthenticated: true, data: null };
      }
      const ref = sdk.fsMod.doc(fsDb, 'students', uid);
      let snap;
      let serverReadFailed = false;
      if (typeof sdk.fsMod.getDocFromServer === 'function') {
        try {
          snap = await sdk.fsMod.getDocFromServer(ref);
        } catch (_) {
          serverReadFailed = true;
          snap = await sdk.fsMod.getDoc(ref);
        }
      } else {
        snap = await sdk.fsMod.getDoc(ref);
      }
      if (snap.exists()) {
        const data = snap.data();
        lastCloudDoc = data;
        if (data && data.createdAt) setCachedCreatedAt(uid, data.createdAt);
        return { ok: true, exists: true, data, fromCache: serverReadFailed };
      }
      if (serverReadFailed) {
        return { ok: false, offline: true, err: 'Unable to verify cloud record while offline.', data: null };
      }
      return { ok: true, exists: false, data: null };
    } catch (err) {
      const msg = (err && err.message) || '';
      const permDenied = (err && err.code === 'permission-denied') || /Missing or insufficient permissions/i.test(msg);
      return { ok: false, permissionDenied: permDenied, err: msg, data: null };
    }
  }

  async function saveStudentProgress(profile, localSnap) {
    const uid = String((profile && profile.uid) || '').trim();
    if (!uid) return { ok: false, err: 'UID required for cloud save.' };
    try {
      await init();
      if (auth && typeof auth.authStateReady === 'function') {
        await auth.authStateReady();
      }
    } catch (_) { }
    if (!lastCloudDoc && typeof sdk !== 'undefined' && sdk) {
      const preLoad = await loadStudentProgress(uid).catch(() => null);
      if (preLoad && !preLoad.ok && preLoad.offline) {
        const queuedDoc = buildStudentCloudDoc(profile, localSnap, getCachedCreatedAt(uid) || undefined);
        saveRetryItem(uid, queuedDoc, 1);
        scheduleRetry(uid, 1);
        return { ok: false, queued: true, offline: true, err: preLoad.err || 'Offline: cloud save queued.' };
      }
    }
    const mergedSnap = lastCloudDoc ? mergeProgressSnapshots(localSnap, lastCloudDoc) : localSnap;
    const existingCreated = (lastCloudDoc && lastCloudDoc.createdAt) || getCachedCreatedAt(uid) || undefined;
    const docData = buildStudentCloudDoc(profile, mergedSnap, existingCreated);
    try {
      await init();
      if (!auth || !auth.currentUser || auth.currentUser.uid !== uid) {
        saveRetryItem(uid, docData, 1);
        scheduleRetry(uid, 1);
        return { ok: false, queued: true, unauthenticated: true, err: 'Google cloud sync requires an active Google sign-in session.' };
      }
      const ref = sdk.fsMod.doc(fsDb, 'students', uid);
      await sdk.fsMod.setDoc(ref, docData, { merge: true });
      lastCloudDoc = docData;
      setCachedCreatedAt(uid, docData.createdAt);
      clearRetryItem(uid);
      return { ok: true, updatedAt: docData.updatedAt };
    } catch (err) {
      const msg = (err && err.message) || '';
      const permDenied = (err && err.code === 'permission-denied') || /Missing or insufficient permissions/i.test(msg);
      if (permDenied) {
        return { ok: false, permissionDenied: true, err: msg };
      }
      let retryDoc = docData;
      try {
        const fresh = await loadStudentProgress(uid);
        if (fresh && fresh.ok && fresh.exists && fresh.data) {
          retryDoc = buildStudentCloudDoc(profile, mergeProgressSnapshots(localSnap, fresh.data), fresh.data.createdAt);
        }
      } catch (_) { }
      saveRetryItem(uid, retryDoc, 1);
      scheduleRetry(uid, 1);
      return { ok: false, queued: true, err: msg };
    }
  }

  async function startCloudSync(uid, onCloudSnapshot) {
    stopCloudSync();
    if (!uid) return { ok: false };
    currentUid = uid;
    try {
      await init();
      if (auth && typeof auth.authStateReady === 'function') {
        await auth.authStateReady();
      }
      if (!auth || !auth.currentUser || auth.currentUser.uid !== uid) {
        return { ok: false, unauthenticated: true };
      }
      await flushRetryQueue(uid);
      const ref = sdk.fsMod.doc(fsDb, 'students', uid);
      const myDev = getDeviceId();
      activeUnsubscribe = sdk.fsMod.onSnapshot(ref, { includeMetadataChanges: false }, (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (!data || typeof data !== 'object') return;
        lastCloudDoc = data;
        if (data.createdAt) setCachedCreatedAt(uid, data.createdAt);
        const fromSameDevice = data.deviceId === myDev;
        if (typeof onCloudSnapshot === 'function') {
          onCloudSnapshot(data, { fromSameDevice });
        }
      }, () => {});
      return { ok: true };
    } catch (err) {
      return { ok: false, err: err && err.message };
    }
  }

  const api = {
    FIREBASE_SDK_VERSION,
    INSTITUTIONAL_EMAIL_ERROR_MESSAGE,
    PROG_TRACK_CAPS,
    isPersonalGmailEmail,
    isInstitutionalBitsathyEmail,
    setLoginAccessMode,
    getLoginAccessMode,
    refreshLoginAccessPolicyFromBackend,
    init,
    signInWithGoogle,
    consumeRedirectResult,
    getCurrentIdToken,
    signOutGoogle,
    stopCloudSync,
    loadStudentProgress,
    saveStudentProgress,
    flushRetryQueue,
    startCloudSync,
    mergeProgressSnapshots,
    buildStudentCloudDoc,
    getDeviceId
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.GvpFirebase = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
