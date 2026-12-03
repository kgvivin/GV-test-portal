const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const AUTH_STORE_PATH = path.join(__dirname, 'auth-store.json');
const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const COOKIE_NAME = 'gvp_sid';

function readEnvSetting(key) {
  if (process.env[key] && String(process.env[key]).trim()) {
    return String(process.env[key]).trim();
  }
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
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
        if (k === key && v) return v;
      }
    } catch (_) {
      return '';
    }
  }
  return '';
}

function readAuthStore() {
  let data = { users: {}, sessions: {} };
  if (fs.existsSync(AUTH_STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(AUTH_STORE_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') data = parsed;
    } catch (_) { }
  }
  if (!data.users || typeof data.users !== 'object') data.users = {};
  if (!data.sessions || typeof data.sessions !== 'object') data.sessions = {};
  // Prune expired sessions opportunistically
  const now = Date.now();
  for (const [sid, s] of Object.entries(data.sessions)) {
    if (!s || !Number.isFinite(s.exp) || s.exp < now) delete data.sessions[sid];
  }
  return data;
}

function writeAuthStore(data) {
  fs.writeFileSync(AUTH_STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptHash(plain, stored) {
  if (!plain || !stored || !String(stored).includes(':')) return false;
  const [salt, hexHash] = String(stored).split(':');
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(String(plain), salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (_) {
    return false;
  }
}

function timingSafeTextEqual(aStr, bStr) {
  if (!aStr || !bStr) return false;
  const a = Buffer.from(String(aStr), 'utf8');
  const b = Buffer.from(String(bStr), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseCookies(req) {
  const raw = (req && req.headers && req.headers.cookie) || '';
  const out = {};
  raw.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try { out[k] = decodeURIComponent(v); } catch (_) { out[k] = v; }
    }
  });
  return out;
}

function isSecureReq(req) {
  if (req && req.headers && String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https') return true;
  return !!(req && req.socket && req.socket.encrypted);
}

function buildCookieHeader(sid, remember, req, clear = false) {
  const parts = [
    `${COOKIE_NAME}=${clear ? '' : encodeURIComponent(sid)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax'
  ];
  if (isSecureReq(req)) parts.push('Secure');
  if (clear) {
    parts.push('Max-Age=0');
  } else if (remember) {
    parts.push(`Max-Age=${Math.floor(REMEMBER_TTL_MS / 1000)}`);
  }
  return parts.join('; ');
}

function createSession(store, userObj, remember) {
  const sid = crypto.randomBytes(32).toString('hex');
  const ttl = remember ? REMEMBER_TTL_MS : SESSION_TTL_MS;
  store.sessions[sid] = {
    email: userObj.email,
    name: userObj.name,
    role: userObj.role === 'admin' ? 'admin' : 'student',
    remember: !!remember,
    exp: Date.now() + ttl
  };
  return sid;
}

function getAuthSession(req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME];
  if (!sid) return null;
  const store = readAuthStore();
  const s = store.sessions[sid];
  if (!s || Date.now() > s.exp) {
    if (s) {
      delete store.sessions[sid];
      writeAuthStore(store);
    }
    return null;
  }
  return {
    sid,
    email: s.email,
    name: s.name,
    role: s.role === 'admin' ? 'admin' : 'student',
    remember: !!s.remember
  };
}

function verifyAdminCredentials(email, password) {
  const expectedEmail = readEnvSetting('ADMIN_EMAIL').toLowerCase();
  const hashEnv = readEnvSetting('ADMIN_PASSWORD_HASH');
  const plainEnv = readEnvSetting('ADMIN_PASSWORD') || readEnvSetting('IPR_ADMIN_PASSWORD');
  if (!expectedEmail || (!hashEnv && !plainEnv)) return false;
  if (String(email || '').trim().toLowerCase() !== expectedEmail) return false;
  if (hashEnv) return verifyScryptHash(password, hashEnv);
  return timingSafeTextEqual(password, plainEnv);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let sz = 0;
    req.on('data', c => {
      sz += c.length;
      if (sz > maxBytes) { reject(new Error('Request too large')); req.destroy(); return; }
      raw += c;
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function sendJsonWithCookie(res, status, data, cookieVal) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };
  if (cookieVal) headers['Set-Cookie'] = cookieVal;
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

async function handleAuthRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const sess = getAuthSession(req);
    sendJson(res, 200, {
      ok: true,
      authenticated: !!sess,
      user: sess ? { email: sess.email, name: sess.name, role: sess.role, remember: sess.remember } : null
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/register') {
    try {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const confirmPassword = String(body.confirmPassword || '');
      const remember = !!body.remember;

      if (name.length < 2 || name.length > 80) {
        sendJson(res, 400, { ok: false, err: 'Enter your full name (at least 2 characters).' });
        return true;
      }
      if (!isValidEmail(email) || email.length > 120) {
        sendJson(res, 400, { ok: false, err: 'Enter a valid student email address.' });
        return true;
      }
      if (password.length < 6 || password.length > 128) {
        sendJson(res, 400, { ok: false, err: 'Password must be at least 6 characters.' });
        return true;
      }
      if (password !== confirmPassword) {
        sendJson(res, 400, { ok: false, err: 'Passwords do not match.' });
        return true;
      }

      const adminEmail = readEnvSetting('ADMIN_EMAIL').toLowerCase();
      const store = readAuthStore();
      if ((adminEmail && email === adminEmail) || store.users[email]) {
        sendJson(res, 409, { ok: false, err: 'An account with this email already exists. Please sign in instead.' });
        return true;
      }

      const rec = {
        email,
        name,
        passwordHash: hashPassword(password),
        role: 'student',
        createdAt: Date.now()
      };
      store.users[email] = rec;
      const sid = createSession(store, rec, remember);
      writeAuthStore(store);

      sendJsonWithCookie(
        res,
        201,
        { ok: true, user: { email: rec.email, name: rec.name, role: 'student', remember } },
        buildCookieHeader(sid, remember, req, false)
      );
      return true;
    } catch (err) {
      sendJson(res, 400, { ok: false, err: err.message || 'Registration failed' });
      return true;
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    try {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const remember = !!body.remember;

      if (!isValidEmail(email) || !password) {
        sendJson(res, 400, { ok: false, err: 'Enter your email address and password.' });
        return true;
      }

      const store = readAuthStore();
      if (verifyAdminCredentials(email, password)) {
        const admUser = { email, name: 'Portal Admin', role: 'admin' };
        const sid = createSession(store, admUser, remember);
        writeAuthStore(store);
        sendJsonWithCookie(
          res,
          200,
          { ok: true, user: { email: admUser.email, name: admUser.name, role: 'admin', remember } },
          buildCookieHeader(sid, remember, req, false)
        );
        return true;
      }

      const userRec = store.users[email];
      if (!userRec || !verifyScryptHash(password, userRec.passwordHash)) {
        sendJson(res, 401, { ok: false, err: 'Incorrect email or password.' });
        return true;
      }

      const sid = createSession(store, userRec, remember);
      writeAuthStore(store);
      sendJsonWithCookie(
        res,
        200,
        { ok: true, user: { email: userRec.email, name: userRec.name, role: 'student', remember } },
        buildCookieHeader(sid, remember, req, false)
      );
      return true;
    } catch (err) {
      sendJson(res, 400, { ok: false, err: err.message || 'Login failed' });
      return true;
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    const cookies = parseCookies(req);
    const sid = cookies[COOKIE_NAME];
    if (sid) {
      const store = readAuthStore();
      if (store.sessions[sid]) {
        delete store.sessions[sid];
        writeAuthStore(store);
      }
    }
    sendJsonWithCookie(res, 200, { ok: true }, buildCookieHeader('', false, req, true));
    return true;
  }

  return false;
}

module.exports = {
  handleAuthRoute,
  getAuthSession,
  readEnvSetting
};
