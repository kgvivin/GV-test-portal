const fs = require('fs');
const path = require('path');

const STORE_PATH = path.join(__dirname, 'portal-store.json');

const PROG_TRACKS = {
  c2: { sets: 28, lang: 'c' },
  c3: { sets: 26, lang: 'c' },
  py1: { sets: 5, lang: 'python', family: 'py', level: 1, req: null },
  py2: { sets: 5, lang: 'python', family: 'py', level: 2, req: 'py1' },
  py3: { sets: 5, lang: 'python', family: 'py', level: 3, req: 'py2' },
  jv1: { sets: 5, lang: 'java', family: 'java', level: 1, req: null },
  jv2: { sets: 5, lang: 'java', family: 'java', level: 2, req: 'jv1' },
  jv3: { sets: 5, lang: 'java', family: 'java', level: 3, req: 'jv2' },
  cpp1: { sets: 5, lang: 'cpp', family: 'cpp', level: 1, req: null },
  cpp2: { sets: 5, lang: 'cpp', family: 'cpp', level: 2, req: 'cpp1' },
  cpp3: { sets: 5, lang: 'cpp', family: 'cpp', level: 3, req: 'cpp2' }
};

function readStore() {
  let base = { users: {} };
  if (fs.existsSync(STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') base = parsed;
    } catch (_) { }
  }
  if (!base.users || typeof base.users !== 'object') base.users = {};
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
  return { userKey, u };
}

function isTrackUnlocked(u, cat) {
  const meta = PROG_TRACKS[cat];
  if (!meta) return { ok: false, reason: 'Unknown assessment category.' };
  if (!meta.req) return { ok: true };
  const prev = u.prog[meta.req];
  const reqSets = PROG_TRACKS[meta.req].sets;
  for (let s = 1; s <= reqSets; s++) {
    if (prev.done[s] == null) {
      return {
        ok: false,
        reason: `Level ${meta.level} is locked. Complete all ${reqSets} sets of Level ${meta.level - 1} first.`
      };
    }
  }
  return { ok: true };
}

function checkSetAccess(u, cat, setNum) {
  const lvCheck = isTrackUnlocked(u, cat);
  if (!lvCheck.ok) return lvCheck;
  const meta = PROG_TRACKS[cat];
  const l = Number(setNum);
  if (!Number.isInteger(l) || l < 1 || l > meta.sets) {
    return { ok: false, reason: 'Invalid level/set number.' };
  }
  const rec = u.prog[cat];
  if (l > rec.unlocked && rec.done[l] == null) {
    const unit = meta.family ? 'Set' : 'Level';
    return {
      ok: false,
      reason: `${unit} ${l} is locked. Complete ${unit} ${rec.unlocked} first.`
    };
  }
  return { ok: true };
}

function computeLockMap(u) {
  const out = {};
  for (const cat of Object.keys(PROG_TRACKS)) {
    const meta = PROG_TRACKS[cat];
    const tr = u.prog[cat];
    const lvCheck = isTrackUnlocked(u, cat);
    const doneCount = Object.keys(tr.done).length;
    out[cat] = {
      unlocked: tr.unlocked,
      done: tr.done,
      levelUnlocked: lvCheck.ok,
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

  // ===== Progress & Sequential Level Lock APIs =====
  if (req.method === 'GET' && pathname === '/api/progress') {
    const { u } = ensureUserRecord(store, reqUrl.searchParams.get('user'));
    writeStore(store);
    sendJson(res, 200, { ok: true, locks: computeLockMap(u), aptMcq: u.aptMcq });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/progress/sync') {
    const body = await readJsonBody(req);
    const { u } = ensureUserRecord(store, body.user);
    // Preserve existing C2/C3 completions safely without allowing illegitimate jumps above verified completions
    if (body.cProg && typeof body.cProg === 'object') {
      for (const cat of ['c2', 'c3']) {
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
    sendJson(res, 200, { ok: true, locks: computeLockMap(u), aptMcq: u.aptMcq });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/start') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const { u } = ensureUserRecord(store, body.user);
    const access = checkSetAccess(u, cat, setNum);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason, locks: computeLockMap(u) });
      return true;
    }
    u.prog[cat].att = { setNum, startedAt: Date.now(), qScores: {} };
    writeStore(store);
    sendJson(res, 200, { ok: true, cat, setNum, locks: computeLockMap(u) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assess/submit') {
    const body = await readJsonBody(req);
    const cat = String(body.cat || '');
    const setNum = Number(body.setNum || body.level || 1);
    const qIdx = Number(body.qIdx);
    const { u } = ensureUserRecord(store, body.user);
    const access = checkSetAccess(u, cat, setNum);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason });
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
    const { u } = ensureUserRecord(store, body.user);
    const access = checkSetAccess(u, cat, setNum);
    if (!access.ok) {
      sendJson(res, 403, { ok: false, code: 'LEVEL_LOCKED', err: access.reason, locks: computeLockMap(u) });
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
    if (elig) {
      u.prog[cat].done[setNum] = Math.max(u.prog[cat].done[setNum] || 0, avgScore);
      u.prog[cat].unlocked = Math.max(u.prog[cat].unlocked, Math.min(meta.sets, setNum + 1));
    }
    u.prog[cat].att = null;
    writeStore(store);
    sendJson(res, 200, { ok: true, score: avgScore, elig, locks: computeLockMap(u) });
    return true;
  }

  return false;
}

module.exports = {
  handlePortalRoute,
  PROG_TRACKS
};
