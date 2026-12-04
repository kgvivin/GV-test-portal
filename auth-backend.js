const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./central-db');
const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const COOKIE_NAME = 'gvp_sid';
const DEFAULT_SECURITY_WORD_SHA256 = '8ceecc79821e5fd841a1f04e50df3a1ae037cfb4d66a1fb83889e358003687c1';
const rateBuckets = new Map();

function getClientIp(req) {
  const xf = req && req.headers && req.headers['x-forwarded-for'];
  if (xf) return String(xf).split(',')[0].trim();
  return (req && req.socket && req.socket.remoteAddress) || 'local';
}

function checkRateLimit(req, bucketName, maxAttempts, windowMs) {
  const key = `${bucketName}:${getClientIp(req)}`;
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const fresh = prev.filter(ts => now - ts < windowMs);
  if (fresh.length >= maxAttempts) {
    rateBuckets.set(key, fresh);
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - fresh[0])) / 1000)) };
  }
  fresh.push(now);
  rateBuckets.set(key, fresh);
  return { allowed: true };
}

function clearRateLimit(req, bucketName) {
  rateBuckets.delete(`${bucketName}:${getClientIp(req)}`);
}

function verifySecurityWord(word) {
  const clean = String(word || '').trim();
  if (!clean) return false;
  const envHash = readEnvSetting('SECURITY_WORD_HASH').trim().toLowerCase();
  const envPlain = readEnvSetting('SECURITY_WORD').trim();
  const expectedHash = envHash || (envPlain ? crypto.createHash('sha256').update(envPlain).digest('hex') : DEFAULT_SECURITY_WORD_SHA256);
  const actualHash = crypto.createHash('sha256').update(clean).digest('hex');
  return timingSafeTextEqual(actualHash, expectedHash);
}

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

async function initAuthStore() {
  const info = await db.initCentralDb();
  await db.pruneExpiredSessions();
  const adminRec = await db.getAuthMeta('admin_account', null);
  const admStatus = getAdminConfigStatus({ admin: adminRec });
  return {
    driver: info.driver,
    storePath: info.sqlitePath || 'postgres',
    renderPersistentReady: info.renderPersistentReady,
    usersCount: info.usersCount,
    adminConfigured: admStatus.configured,
    hasAdminEmail: admStatus.hasEmail
  };
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptHash(plain, stored) {
  if (!plain || !stored) return false;
  let norm = String(stored).trim();
  if (norm.startsWith('scrypt$')) norm = norm.slice(7).replace('$', ':');
  if (!norm.includes(':')) return false;
  const [salt, hexHash] = norm.split(':');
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

function getAdminConfigStatus(storeObj) {
  const st = storeObj || readAuthStore();
  const envEmail = readEnvSetting('ADMIN_EMAIL').trim().toLowerCase();
  const storeEmail = (st.admin && st.admin.email) ? String(st.admin.email).trim().toLowerCase() : '';
  const hashEnv = readEnvSetting('ADMIN_PASSWORD_HASH');
  const plainEnv = readEnvSetting('ADMIN_PASSWORD') || readEnvSetting('IPR_ADMIN_PASSWORD');
  const storeHash = (st.admin && st.admin.passwordHash) ? String(st.admin.passwordHash).trim() : '';
  return {
    configured: !!(storeHash || hashEnv || plainEnv),
    hasEmail: !!(envEmail || storeEmail),
    email: envEmail || storeEmail || ''
  };
}

function verifyAdminPassword(password, storeObj) {
  const st = storeObj || readAuthStore();
  const hashEnv = readEnvSetting('ADMIN_PASSWORD_HASH');
  const plainEnv = readEnvSetting('ADMIN_PASSWORD') || readEnvSetting('IPR_ADMIN_PASSWORD');
  const storeHash = (st.admin && st.admin.passwordHash) ? String(st.admin.passwordHash).trim() : '';
  if (!storeHash && !hashEnv && !plainEnv) {
    return { configured: false, ok: false };
  }
  const pass = String(password || '');
  if (!pass) return { configured: true, ok: false };
  if (storeHash && verifyScryptHash(pass, storeHash)) return { configured: true, ok: true };
  if (hashEnv && verifyScryptHash(pass, hashEnv)) return { configured: true, ok: true };
  if (plainEnv && timingSafeTextEqual(pass, plainEnv)) return { configured: true, ok: true };
  return { configured: true, ok: false };
}

function verifyAdminCredentials(email, password, opts = {}) {
  const store = opts.store || { admin: null };
  const cfg = getAdminConfigStatus(store);
  if (!cfg.configured) return { ok: false, reason: 'NOT_CONFIGURED' };

  const cleanEmail = String(email || '').trim().toLowerCase();
  if (cfg.email) {
    if (!cleanEmail || cleanEmail !== cfg.email) {
      return { ok: false, reason: 'INVALID_CREDENTIALS' };
    }
  } else if (!opts.allowUnsetEmail) {
    // General login form requires configured ADMIN_EMAIL so arbitrary emails cannot probe admin passwords
    return { ok: false, reason: 'INVALID_CREDENTIALS' };
  }

  const pwCheck = verifyAdminPassword(password, store);
  if (!pwCheck.ok) return { ok: false, reason: 'INVALID_CREDENTIALS' };
  return { ok: true, email: cfg.email || cleanEmail || 'admin@gvskillportal.com' };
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
  const xf = req && req.headers && req.headers['x-forwarded-proto'];
  if (xf && String(xf).split(',')[0].trim().toLowerCase() === 'https') return true;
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

async function createSession(userObj, remember) {
  const sid = crypto.randomBytes(32).toString('hex');
  const ttl = remember ? REMEMBER_TTL_MS : SESSION_TTL_MS;
  const sessObj = {
    sid,
    email: userObj.email,
    name: userObj.name,
    role: userObj.role === 'admin' ? 'admin' : 'student',
    remember: !!remember,
    exp: Date.now() + ttl
  };
  await db.createSessionRow(sessObj);
  return sid;
}

async function getAuthSession(req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME];
  if (!sid) return null;
  const s = await db.getSessionRow(sid);
  if (!s || Date.now() > s.exp) {
    if (s) {
      try { await db.deleteSessionRow(sid); } catch (_) { }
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

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

async function setAdminAccount(email, plainPassword) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) throw new Error('A valid admin email address is required.');
  if (!plainPassword || String(plainPassword).length < 6) throw new Error('Admin password must be at least 6 characters.');
  const passwordHash = hashPassword(String(plainPassword));
  await db.setAuthMeta('admin_account', { email: cleanEmail, passwordHash, updatedAt: Date.now() });
  return { email: cleanEmail, passwordHash };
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

  if (req.method === 'GET' && pathname === '/api/auth/health') {
    try {
      const info = await initAuthStore();
      const smtpConfigured = !!(readEnvSetting('SMTP_HOST') && readEnvSetting('SMTP_USER'));
      sendJson(res, 200, {
        ok: true,
        storage: { driver: info.driver, renderPersistentReady: info.renderPersistentReady, writable: true, usersCount: info.usersCount },
        adminConfigured: info.adminConfigured,
        adminEmailConfigured: info.hasAdminEmail,
        emailVerification: {
          configured: smtpConfigured,
          required: false,
          mode: smtpConfigured ? 'smtp_configured' : 'direct_registration'
        }
      });
    } catch (err) {
      console.error('[AUTH HEALTH ERROR]', err.message);
      sendJson(res, 500, { ok: false, err: 'Authentication store is unavailable.' });
    }
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const sess = await getAuthSession(req);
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

      const adminRec = await db.getAuthMeta('admin_account', null);
      const admCfg = getAdminConfigStatus({ admin: adminRec });
      const existingUser = await db.getAuthUser(email);
      if ((admCfg.email && email === admCfg.email) || existingUser) {
        sendJson(res, 409, { ok: false, err: 'An account with this email already exists. Please sign in instead.' });
        return true;
      }

      const rec = {
        email,
        name,
        passwordHash: hashPassword(password),
        role: 'student',
        emailVerificationMode: 'direct_registration',
        createdAt: Date.now()
      };
      await db.upsertAuthUser(rec);
      const regNotes = await db.getAuthMeta('registration_notifications', []);
      regNotes.unshift({
        id: 'reg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: rec.name,
        email: rec.email,
        at: rec.createdAt
      });
      await db.setAuthMeta('registration_notifications', regNotes.slice(0, 200));

      sendJson(res, 201, {
        ok: true,
        emailVerificationMode: 'direct_registration',
        message: 'Account successfully created! Please log in.',
        email: rec.email,
        name: rec.name
      });
      return true;
    } catch (err) {
      console.error('[AUTH REGISTER ERROR]', err.message);
      const status = /Invalid JSON|too large/i.test(err.message) ? 400 : 500;
      sendJson(res, status, { ok: false, err: status === 400 ? err.message : 'Unable to save new account on server.' });
      return true;
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/forgot-password/verify') {
    const rl = checkRateLimit(req, 'forgot', 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, err: `Too many verification attempts. Please try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const securityWord = String(body.securityWord || '');

      if (!isValidEmail(email)) {
        sendJson(res, 400, { ok: false, err: 'Enter a valid registered email address.' });
        return true;
      }
      if (!String(securityWord).trim()) {
        sendJson(res, 400, { ok: false, err: 'Enter the required word in lowercase.' });
        return true;
      }

      const userRec = await db.getAuthUser(email);
      const wordOk = verifySecurityWord(securityWord);
      if (!userRec || !wordOk) {
        // Generic error: never reveal whether the email exists or leak the secret word
        sendJson(res, 400, { ok: false, err: 'Invalid registered email or secret word.' });
        return true;
      }

      const resetToken = crypto.randomBytes(32).toString('hex');
      await db.createFpTokenRow(resetToken, email, Date.now() + 10 * 60 * 1000);
      clearRateLimit(req, 'forgot');
      sendJson(res, 200, { ok: true, verified: true, resetToken, email });
      return true;
    } catch (err) {
      console.error('[FORGOT PASSWORD VERIFY ERROR]', err.message);
      sendJson(res, 400, { ok: false, err: 'Unable to verify recovery details.' });
      return true;
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/forgot-password') {
    const rl = checkRateLimit(req, 'forgot', 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, err: `Too many password reset attempts. Please try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const resetToken = String(body.resetToken || '').trim();
      const securityWord = String(body.securityWord || '');
      const newPassword = String(body.newPassword || '');
      const confirmNewPassword = String(body.confirmNewPassword || '');

      if (!isValidEmail(email)) {
        sendJson(res, 400, { ok: false, err: 'Enter a valid registered email address.' });
        return true;
      }
      if (!resetToken && !String(securityWord).trim()) {
        sendJson(res, 400, { ok: false, err: 'Verify your email and secret word first.' });
        return true;
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        sendJson(res, 400, { ok: false, err: 'New password must be at least 6 characters.' });
        return true;
      }
      if (newPassword !== confirmNewPassword) {
        sendJson(res, 400, { ok: false, err: 'New passwords do not match.' });
        return true;
      }

      const userRec = await db.getAuthUser(email);
      let authorized = false;
      if (userRec) {
        if (resetToken) {
          authorized = await db.consumeFpTokenRow(resetToken, email);
        } else {
          authorized = verifySecurityWord(securityWord);
        }
      }
      if (!userRec || !authorized) {
        // Never reveal whether an email account exists
        sendJson(res, 400, { ok: false, err: 'Invalid or expired password recovery verification.' });
        return true;
      }

      userRec.passwordHash = hashPassword(newPassword);
      userRec.passwordUpdatedAt = Date.now();
      await db.upsertAuthUser(userRec);
      await db.deleteSessionsForEmail(email);
      clearRateLimit(req, 'forgot');

      sendJson(res, 200, { ok: true, message: 'Password reset successful! You can now sign in with your new password.' });
      return true;
    } catch (err) {
      console.error('[FORGOT PASSWORD ERROR]', err.message);
      sendJson(res, 400, { ok: false, err: 'Password reset failed.' });
      return true;
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/admin-login') {
    const rl = checkRateLimit(req, 'admin-login', 15, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, err: `Too many login attempts. Try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const remember = !!body.remember;

      const adminRec = await db.getAuthMeta('admin_account', null);
      const store = { admin: adminRec };
      const cfg = getAdminConfigStatus(store);
      if (!cfg.configured) {
        sendJson(res, 503, {
          ok: false,
          err: 'Admin login is not configured on the server. Set ADMIN_EMAIL and ADMIN_PASSWORD_HASH (or IPR_ADMIN_PASSWORD) or run npm run admin:setup.'
        });
        return true;
      }
      if (cfg.email && !isValidEmail(email)) {
        sendJson(res, 400, { ok: false, err: 'Enter the configured Admin email address.' });
        return true;
      }
      if (!password) {
        sendJson(res, 400, { ok: false, err: 'Enter the Admin password.' });
        return true;
      }

      const check = verifyAdminCredentials(email, password, { store, allowUnsetEmail: !cfg.email });
      if (!check.ok) {
        sendJson(res, 401, { ok: false, err: 'Incorrect Admin Email or Password.' });
        return true;
      }

      clearRateLimit(req, 'admin-login');
      const admUser = { email: check.email, name: 'Portal Admin', role: 'admin' };
      const sid = await createSession(admUser, remember);
      sendJsonWithCookie(
        res,
        200,
        { ok: true, user: { email: admUser.email, name: admUser.name, role: 'admin', remember } },
        buildCookieHeader(sid, remember, req, false)
      );
      return true;
    } catch (err) {
      console.error('[ADMIN LOGIN ERROR]', err.message);
      sendJson(res, 400, { ok: false, err: err.message || 'Admin sign in failed.' });
      return true;
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    const rl = checkRateLimit(req, 'login', 15, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, err: `Too many login attempts. Try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const remember = !!body.remember;

      if (!isValidEmail(email) || !password) {
        sendJson(res, 400, { ok: false, err: 'Enter your email address and password.' });
        return true;
      }

      const adminRec = await db.getAuthMeta('admin_account', null);
      const admCheck = verifyAdminCredentials(email, password, { store: { admin: adminRec }, allowUnsetEmail: false });
      if (admCheck.ok) {
        clearRateLimit(req, 'login');
        const admUser = { email: admCheck.email, name: 'Portal Admin', role: 'admin' };
        const sid = await createSession(admUser, remember);
        sendJsonWithCookie(
          res,
          200,
          { ok: true, user: { email: admUser.email, name: admUser.name, role: 'admin', remember } },
          buildCookieHeader(sid, remember, req, false)
        );
        return true;
      }

      const userRec = await db.getAuthUser(email);
      if (!userRec || !verifyScryptHash(password, userRec.passwordHash)) {
        const dbMeta = await db.getDbInfo().catch(() => ({}));
        console.warn('[AUTH LOGIN DENIED]', {
          reason: !userRec ? 'user_not_found' : 'password_mismatch',
          driver: dbMeta.driver || 'unknown',
          usersCount: Number(dbMeta.usersCount || 0),
          renderPersistentReady: !!dbMeta.renderPersistentReady
        });
        sendJson(res, 401, { ok: false, err: 'Incorrect email or password.' });
        return true;
      }

      clearRateLimit(req, 'login');
      const sid = await createSession(userRec, remember);
      const logs = await db.getAuthMeta('login_activity', []);
      logs.unshift({
        id: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: userRec.name,
        email: userRec.email,
        at: Date.now()
      });
      await db.setAuthMeta('login_activity', logs.slice(0, 200));
      sendJsonWithCookie(
        res,
        200,
        { ok: true, user: { email: userRec.email, name: userRec.name, role: 'student', remember } },
        buildCookieHeader(sid, remember, req, false)
      );
      return true;
    } catch (err) {
      console.error('[AUTH LOGIN ERROR]', err.message);
      sendJson(res, 400, { ok: false, err: err.message || 'Sign In Failed.' });
      return true;
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    const cookies = parseCookies(req);
    const sid = cookies[COOKIE_NAME];
    if (sid) {
      try { await db.deleteSessionRow(sid); } catch (_) { }
    }
    sendJsonWithCookie(res, 200, { ok: true }, buildCookieHeader('', false, req, true));
    return true;
  }

  return false;
}

function formatKolkataTime(ts) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'medium',
      hour12: true
    }).format(new Date(ts));
  } catch (_) {
    return new Date(ts).toISOString();
  }
}

async function handleAdminActivityRoute(req, reqUrl, res, sendJson, isAdminAuthorized, readPortalUsersMapFn) {
  if (req.method === 'GET' && reqUrl.pathname === '/api/admin/activity') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const allUsers = await db.getAllAuthUsers();
    const rawReg = await db.getAuthMeta('registration_notifications', []);
    const rawLogins = await db.getAuthMeta('login_activity', []);
    const pUsers = (typeof readPortalUsersMapFn === 'function' ? await readPortalUsersMapFn() : {}) || {};

    const registrationNotifications = (rawReg || []).map(r => ({
      id: r.id,
      name: r.name,
      email: r.email,
      at: r.at,
      istTime: formatKolkataTime(r.at)
    }));
    const loginActivity = (rawLogins || []).map(l => ({
      id: l.id,
      name: l.name,
      email: l.email,
      at: l.at,
      istTime: formatKolkataTime(l.at)
    }));
    const students = allUsers.map(u => {
      const pu = pUsers[u.email] || {};
      const c2Done = Object.keys((pu.prog && pu.prog.c2 && pu.prog.c2.done) || {}).length;
      const c3Done = Object.keys((pu.prog && pu.prog.c3 && pu.prog.c3.done) || {}).length;
      return {
        email: u.email,
        name: u.name,
        createdAt: u.createdAt,
        createdIst: formatKolkataTime(u.createdAt),
        trialPassed: !!(pu.trialChallenge && pu.trialChallenge.passed),
        c2Done,
        c3Done,
        manualUnlocks: Object.assign({ py: false, java: false, cpp: false, sql: false }, pu.manualUnlocks || {})
      };
    });
    sendJson(res, 200, { ok: true, registrationNotifications, loginActivity, students });
    return true;
  }
  return false;
}

module.exports = {
  handleAuthRoute,
  handleAdminActivityRoute,
  getAuthSession,
  readEnvSetting,
  initAuthStore,
  verifyAdminPassword,
  hashPassword,
  verifyScryptHash,
  setAdminAccount
};
