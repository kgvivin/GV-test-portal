const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const db = require('./central-db');
const Scoring = require('./assets/js/scoring');
const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const COOKIE_NAME = 'gvp_sid';
const DEFAULT_ADMIN_USERNAME = 'vivin101';
const DEFAULT_FIREBASE_PROJECT_ID = 'gv-skill-portal';
const GOOGLE_SECURE_TOKEN_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const rateBuckets = new Map();
let firebaseCertCache = { certs: null, expiresAt: 0 };
let customFirebaseCertFetcher = null;

function isTrustedProxyEnv() {
  return !!(process.env.VERCEL || process.env.TRUST_PROXY === '1');
}

function getClientIp(req) {
  const xf = req && req.headers && req.headers['x-forwarded-for'];
  if (xf && (isTrustedProxyEnv() || (req.socket && (req.socket.remoteAddress === '127.0.0.1' || req.socket.remoteAddress === '::1')))) {
    const first = String(xf).split(',')[0].trim().slice(0, 64);
    if (first) return first;
  }
  return String((req && req.socket && req.socket.remoteAddress) || 'local').slice(0, 64);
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

async function checkDistributedRateLimit(req, bucketName, maxAttempts, windowMs) {
  const mem = checkRateLimit(req, bucketName, maxAttempts, windowMs);
  if (!mem.allowed) return mem;
  try {
    const key = `${bucketName}:${getClientIp(req)}`;
    const now = Date.now();
    const store = await db.getAuthMeta('rate_limits_v1', {});
    const safeStore = (store && typeof store === 'object' && !Array.isArray(store)) ? store : {};
    const nextStore = {};
    for (const [k, arr] of Object.entries(safeStore)) {
      if (!Array.isArray(arr)) continue;
      const valid = arr.filter(ts => typeof ts === 'number' && now - ts < 30 * 60 * 1000);
      if (valid.length) nextStore[k] = valid;
    }
    const fresh = (nextStore[key] || []).filter(ts => now - ts < windowMs);
    if (fresh.length >= maxAttempts) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - fresh[0])) / 1000)) };
    }
    fresh.push(now);
    nextStore[key] = fresh;
    await db.setAuthMeta('rate_limits_v1', nextStore);
    return { allowed: true };
  } catch (_) {
    return mem;
  }
}

async function clearDistributedRateLimit(req, bucketName) {
  clearRateLimit(req, bucketName);
  try {
    const key = `${bucketName}:${getClientIp(req)}`;
    const store = await db.getAuthMeta('rate_limits_v1', {});
    if (store && typeof store === 'object' && store[key]) {
      delete store[key];
      await db.setAuthMeta('rate_limits_v1', store);
    }
  } catch (_) { }
}

function isSecurityWordConfigured() {
  const envHash = readEnvSetting('SECURITY_WORD_HASH').trim().toLowerCase();
  const envPlain = readEnvSetting('SECURITY_WORD').trim();
  return !!((/^[a-f0-9]{64}$/.test(envHash)) || envPlain);
}

function checkSecurityWord(word) {
  const envHash = readEnvSetting('SECURITY_WORD_HASH').trim().toLowerCase();
  const envPlain = readEnvSetting('SECURITY_WORD').trim();
  const expectedHash = /^[a-f0-9]{64}$/.test(envHash)
    ? envHash
    : (envPlain ? crypto.createHash('sha256').update(envPlain).digest('hex') : '');
  if (!expectedHash) {
    return {
      ok: false,
      configured: false,
      err: 'Security Word is not configured on the server (set SECURITY_WORD_HASH or SECURITY_WORD).'
    };
  }
  const clean = String(word || '').trim();
  if (!clean) return { ok: false, configured: true, err: 'Security Word is required.' };
  const actualHash = crypto.createHash('sha256').update(clean).digest('hex');
  const matched = timingSafeTextEqual(actualHash, expectedHash);
  return { ok: matched, configured: true, err: matched ? '' : 'Incorrect Security Word.' };
}

function verifySecurityWord(word) {
  return checkSecurityWord(word).ok;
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

async function setupOwnerStudentAccount({ email, name, password, passwordHash, force = false } = {}) {
  await db.initCentralDb();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!isValidEmail(cleanEmail) || cleanEmail.length > 120) {
    throw new Error('A valid student email address is required.');
  }
  const existing = await db.getAuthUser(cleanEmail);
  if (existing && !force) {
    return { created: false, preserved: true, email: existing.email, name: existing.name };
  }
  let finalHash = String(passwordHash || '').trim();
  if (!finalHash) {
    const pw = String(password || '');
    if (pw.length < 6 || pw.length > 128) {
      throw new Error('Student password must be between 6 and 128 characters.');
    }
    finalHash = hashPassword(pw);
  }
  const cleanName = String(name || (existing && existing.name) || 'Vivin').trim().slice(0, 80) || 'Vivin';
  const rec = Object.assign({}, existing || {}, {
    email: cleanEmail,
    name: cleanName,
    passwordHash: finalHash,
    role: 'student',
    emailVerificationMode: 'owner_setup',
    createdAt: (existing && existing.createdAt) || Date.now(),
    passwordUpdatedAt: existing ? Date.now() : ((existing && existing.passwordUpdatedAt) || undefined)
  });
  await db.upsertAuthUser(rec);
  return { created: !existing, preserved: false, email: rec.email, name: rec.name };
}

async function initAuthStore() {
  const info = await db.initCentralDb();
  await db.pruneExpiredSessions();

  // Optional one-time initial owner student bootstrap from environment variables (never overwrites existing record)
  const envStudentEmail = readEnvSetting('STUDENT_EMAIL').trim().toLowerCase();
  const envStudentHash = readEnvSetting('STUDENT_PASSWORD_HASH').trim();
  const envStudentPass = readEnvSetting('STUDENT_PASSWORD');
  const envStudentName = readEnvSetting('STUDENT_NAME').trim() || 'Vivin';
  if (envStudentEmail && (envStudentHash || envStudentPass)) {
    const existingOwner = await db.getAuthUser(envStudentEmail);
    if (!existingOwner) {
      await setupOwnerStudentAccount({
        email: envStudentEmail,
        name: envStudentName,
        password: envStudentPass,
        passwordHash: envStudentHash,
        force: false
      });
    }
  }

  const finalInfo = await db.getDbInfo();
  const adminRec = await db.getAuthMeta('admin_account', null);
  const admStatus = getAdminConfigStatus({ admin: adminRec });
  return {
    driver: finalInfo.driver,
    storePath: finalInfo.sqlitePath || 'postgres',
    persistentReady: finalInfo.persistentReady,
    usersCount: finalInfo.usersCount,
    adminConfigured: admStatus.configured,
    hasUsername: admStatus.hasUsername,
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
  const st = storeObj || { admin: null };
  const envUsername = readEnvSetting('ADMIN_USERNAME').trim().toLowerCase();
  const storeUsername = (st.admin && st.admin.username) ? String(st.admin.username).trim().toLowerCase() : '';
  const username = envUsername || storeUsername || DEFAULT_ADMIN_USERNAME;
  const envEmail = readEnvSetting('ADMIN_EMAIL').trim().toLowerCase();
  const storeEmail = (st.admin && st.admin.email) ? String(st.admin.email).trim().toLowerCase() : '';
  const hashEnv = readEnvSetting('ADMIN_PASSWORD_HASH');
  const plainEnv = readEnvSetting('ADMIN_PASSWORD');
  const storeHash = (st.admin && st.admin.passwordHash) ? String(st.admin.passwordHash).trim() : '';
  return {
    configured: !!(storeHash || hashEnv || plainEnv),
    hasUsername: !!username,
    username,
    hasEmail: !!(envEmail || storeEmail),
    email: envEmail || storeEmail || ''
  };
}

function verifyAdminPassword(password, storeObj) {
  const st = storeObj || { admin: null };
  const hashEnv = readEnvSetting('ADMIN_PASSWORD_HASH');
  const plainEnv = readEnvSetting('ADMIN_PASSWORD');
  const storeHash = (st.admin && st.admin.passwordHash) ? String(st.admin.passwordHash).trim() : '';
  if (!storeHash && !hashEnv && !plainEnv) {
    return { configured: false, ok: false };
  }
  const pass = String(password || '');
  if (!pass) return { configured: true, ok: false };
  // Once an admin password hash is stored in the central DB (e.g. via Admin Settings), it is authoritative
  if (storeHash) return { configured: true, ok: verifyScryptHash(pass, storeHash) };
  if (hashEnv && verifyScryptHash(pass, hashEnv)) return { configured: true, ok: true };
  if (plainEnv && timingSafeTextEqual(pass, plainEnv)) return { configured: true, ok: true };
  return { configured: true, ok: false };
}

function verifyAdminCredentials(username, password, opts = {}) {
  const store = opts.store || { admin: null };
  const cfg = getAdminConfigStatus(store);
  if (!cfg.configured) return { ok: false, reason: 'NOT_CONFIGURED' };

  const cleanUsername = String(username || '').trim().toLowerCase();
  if (!cleanUsername || !cfg.username || !timingSafeTextEqual(cleanUsername, cfg.username)) {
    return { ok: false, reason: 'INVALID_CREDENTIALS' };
  }

  const pwCheck = verifyAdminPassword(password, store);
  if (!pwCheck.ok) return { ok: false, reason: 'INVALID_CREDENTIALS' };
  return { ok: true, username: cfg.username };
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
  if (xf && isTrustedProxyEnv() && String(xf).split(',')[0].trim().toLowerCase() === 'https') return true;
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

function getFirebaseProjectId() {
  const fromEnv = readEnvSetting('FIREBASE_PROJECT_ID').trim();
  if (fromEnv) return fromEnv;
  const cfgPath = path.join(__dirname, 'firebase-client-config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed && parsed.projectId) return String(parsed.projectId).trim();
    } catch (_) { }
  }
  return DEFAULT_FIREBASE_PROJECT_ID;
}

function decodeBase64UrlJson(seg) {
  const normalized = String(seg || '').replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

function decodeBase64UrlBuffer(seg) {
  const normalized = String(seg || '').replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

function parseMaxAgeMs(cacheControlHeader) {
  const match = /max-age=(\d+)/i.exec(String(cacheControlHeader || ''));
  const sec = match ? Number(match[1]) : 3600;
  return Math.max(60, Number.isFinite(sec) ? sec : 3600) * 1000;
}

function fetchGoogleCertsFromNetwork() {
  return new Promise((resolve, reject) => {
    const req = https.get(GOOGLE_SECURE_TOKEN_CERTS_URL, { timeout: 10000 }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`Unable to fetch Google public certificates (HTTP ${res.statusCode}).`));
          return;
        }
        try {
          const certs = JSON.parse(body);
          if (!certs || typeof certs !== 'object') throw new Error('Invalid certificate map');
          resolve({ certs, ttlMs: parseMaxAgeMs(res.headers && res.headers['cache-control']) });
        } catch (err) {
          reject(new Error('Invalid Google public certificate payload.'));
        }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('Google public certificate fetch timed out.')); });
    req.on('error', reject);
  });
}

async function getGoogleSecureTokenCerts(forceRefresh = false, certFetcher = null) {
  if (typeof certFetcher === 'function') {
    const res = await certFetcher();
    return (res && res.certs) ? res.certs : res;
  }
  if (typeof customFirebaseCertFetcher === 'function') {
    const res = await customFirebaseCertFetcher();
    return (res && res.certs) ? res.certs : res;
  }
  const now = Date.now();
  if (!forceRefresh && firebaseCertCache.certs && now < firebaseCertCache.expiresAt) {
    return firebaseCertCache.certs;
  }
  const fetched = await fetchGoogleCertsFromNetwork();
  firebaseCertCache = {
    certs: fetched.certs,
    expiresAt: now + (fetched.ttlMs || 3600000)
  };
  return firebaseCertCache.certs;
}

function setFirebaseCertFetcherForTest(fn) {
  customFirebaseCertFetcher = typeof fn === 'function' ? fn : null;
  firebaseCertCache = { certs: null, expiresAt: 0 };
}

/**
 * Cryptographically verifies a Firebase Authentication ID token (RS256)
 * against Google Secure Token public X.509 certificates and strict claim checks.
 */
async function verifyFirebaseIdToken(idToken, opts = {}) {
  const token = String(idToken || '').trim();
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('Malformed Firebase ID token.');
  }

  let header;
  let payload;
  try {
    header = decodeBase64UrlJson(parts[0]);
    payload = decodeBase64UrlJson(parts[1]);
  } catch (_) {
    throw new Error('Unable to decode Firebase ID token.');
  }

  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid.trim()) {
    throw new Error('Unsupported or missing Firebase token signing header.');
  }

  let certs = await getGoogleSecureTokenCerts(false, opts.certFetcher);
  let certPem = certs && certs[header.kid];
  if (!certPem) {
    certs = await getGoogleSecureTokenCerts(true, opts.certFetcher);
    certPem = certs && certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown Firebase signing key ID.');
  }

  const signingInput = `${parts[0]}.${parts[1]}`;
  const sigBuf = decodeBase64UrlBuffer(parts[2]);
  const verified = crypto.createVerify('RSA-SHA256').update(signingInput).verify(certPem, sigBuf);
  if (!verified) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const projectId = String(opts.expectedProjectId || getFirebaseProjectId()).trim();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const clockSkewSec = 300;

  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid Firebase ID token payload.');
  }
  if (payload.aud !== projectId) {
    throw new Error('Firebase token audience mismatch.');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Firebase token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
    throw new Error('Firebase token subject (UID) is invalid.');
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    throw new Error('Firebase token has expired.');
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > nowSec + clockSkewSec) {
    throw new Error('Firebase token issued-at timestamp is invalid.');
  }
  if (typeof payload.auth_time !== 'number' || !Number.isFinite(payload.auth_time) || payload.auth_time > nowSec + clockSkewSec) {
    throw new Error('Firebase token auth_time timestamp is invalid.');
  }

  const signInProvider = payload.firebase && payload.firebase.sign_in_provider;
  if (signInProvider !== 'google.com') {
    throw new Error('Only Google Sign-In is permitted for student accounts.');
  }

  const cleanEmail = String(payload.email || '').trim().toLowerCase();
  if (payload.email_verified !== true) {
    const err = new Error('Google email address must be verified.');
    err.code = 'EMAIL_NOT_VERIFIED';
    err.httpStatus = 403;
    throw err;
  }
  if (!isValidEmail(cleanEmail)) {
    const err = new Error('A valid verified Google email address is required.');
    err.code = 'INVALID_EMAIL';
    err.httpStatus = 400;
    throw err;
  }
  const isInst = isInstitutionalBitsathyEmail(cleanEmail);
  const isGmail = isPersonalGmailEmail(cleanEmail);
  if (!opts.allowNonGmailForTest && !isGmail) {
    const err = new Error(PERSONAL_GMAIL_ONLY_ERROR);
    err.code = 'PERSONAL_GMAIL_REQUIRED';
    err.httpStatus = 403;
    throw err;
  }

  const uid = payload.sub.trim();
  const cleanName = String(payload.name || '').trim().slice(0, 80);

  return {
    uid,
    email: cleanEmail,
    name: cleanName,
    isInstitutional: isInst,
    isPersonalGmail: isGmail,
    emailVerified: true,
    signInProvider,
    authTime: payload.auth_time
  };
}

async function createSession(userObj, remember) {
  const sid = crypto.randomBytes(32).toString('hex');
  const ttl = remember ? REMEMBER_TTL_MS : SESSION_TTL_MS;
  const sessObj = {
    sid,
    uid: userObj.uid ? String(userObj.uid).trim() : null,
    email: userObj.email,
    name: userObj.name || 'Student',
    role: userObj.role === 'admin' ? 'admin' : 'student',
    remember: !!remember,
    exp: Date.now() + ttl
  };
  await db.createSessionRow(sessObj);
  return sid;
}

async function getCookieStudentSessionOnly(req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME];
  if (!sid) return null;
  const s = await db.getSessionRow(sid);
  if (!s || Date.now() > s.exp || s.role === 'admin') return null;
  return {
    sid,
    uid: s.uid ? String(s.uid).trim() : null,
    email: String(s.email || '').trim().toLowerCase(),
    name: s.name || 'Student',
    role: 'student'
  };
}

async function getAuthSession(req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME];
  const policy = await getLoginAccessPolicy().catch(() => ({ mode: LOGIN_ACCESS_MODES.INSTITUTIONAL_ONLY }));
  if (sid) {
    const s = await db.getSessionRow(sid);
    if (s && Date.now() <= s.exp) {
      const role = s.role === 'admin' ? 'admin' : 'student';
      let uid = s.uid ? String(s.uid).trim() : null;
      if (role === 'student') {
        const uRec = s.email ? await db.getAuthUser(s.email).catch(() => null) : null;
        if (uRec && (uRec.blocked || uRec.deletedAt)) {
          try { await db.deleteSessionRow(sid); } catch (_) { }
          return null;
        }
        if (!uid && uRec && uRec.uid) uid = String(uRec.uid).trim();
        let effectiveEmail = String((uRec && uRec.email) || s.email || '').trim().toLowerCase();
        if (uid) {
          const byUid = await db.getAuthUserByUid(uid).catch(() => null);
          if (byUid && (byUid.blocked || byUid.deletedAt)) {
            try { await db.deleteSessionRow(sid); } catch (_) { }
            return null;
          }
          if (byUid && byUid.email) effectiveEmail = String(byUid.email).trim().toLowerCase();
        }
        const access = await checkEmailPolicyAccess(effectiveEmail, policy);
        if (!access.allowed) {
          try { await db.deleteSessionRow(sid); } catch (_) { }
          return null;
        }
      }
      return {
        sid,
        uid: uid || null,
        email: role === 'admin' ? '' : s.email,
        username: role === 'admin' ? (readEnvSetting('ADMIN_USERNAME').trim().toLowerCase() || s.email || DEFAULT_ADMIN_USERNAME) : undefined,
        name: s.name,
        role,
        remember: !!s.remember
      };
    }
    if (s) {
      try { await db.deleteSessionRow(sid); } catch (_) { }
    }
  }

  const authHeader = (req && req.headers && req.headers.authorization) || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer && bearer.includes('.')) {
      try {
        const verified = await verifyFirebaseIdToken(bearer, { allowPersonal: true });
        const existing = await db.getAuthUserByUid(verified.uid);
        if (existing && (existing.blocked || existing.deletedAt)) {
          return null;
        }
        const effectiveEmail = String((existing && existing.email) || verified.email || '').trim().toLowerCase();
        const access = await checkEmailPolicyAccess(effectiveEmail, policy);
        if (!access.allowed) {
          return null;
        }
        return {
          sid: null,
          uid: verified.uid,
          email: effectiveEmail,
          name: (existing && existing.name) || 'Student',
          role: 'student',
          remember: false
        };
      } catch (_) {
        return null;
      }
    }
  }
  return null;
}

const INSTITUTIONAL_EMAIL_ERROR_MESSAGE = 'Sign in using your verified @bitsathy.ac.in institutional Google account. Personal and external email accounts are currently blocked.';

const LOGIN_ACCESS_MODES = {
  INSTITUTIONAL_ONLY: 'INSTITUTIONAL_ONLY',
  INSTITUTIONAL_AND_PERSONAL_APPROVAL: 'INSTITUTIONAL_AND_PERSONAL_APPROVAL',
  INSTITUTIONAL_AND_PERSONAL: 'INSTITUTIONAL_AND_PERSONAL'
};
const VALID_LOGIN_ACCESS_MODES = new Set(Object.values(LOGIN_ACCESS_MODES));

function normalizeLoginAccessMode(rawMode) {
  const m = String(rawMode || '').trim().toUpperCase();
  return VALID_LOGIN_ACCESS_MODES.has(m) ? m : LOGIN_ACCESS_MODES.INSTITUTIONAL_AND_PERSONAL;
}

async function getLoginAccessPolicy() {
  const stored = await db.getAuthMeta('login_access_policy', null);
  const raw = (stored && typeof stored === 'object') ? stored : {};
  const mode = normalizeLoginAccessMode(raw.mode);
  const updatedAt = Number(raw.updatedAt || 0);
  return {
    mode,
    previousMode: raw.previousMode ? normalizeLoginAccessMode(raw.previousMode) : null,
    updatedAt,
    updatedIst: updatedAt ? formatKolkataTime(updatedAt) : '',
    updatedBy: String(raw.updatedBy || (updatedAt ? DEFAULT_ADMIN_USERNAME : 'system (default)')).trim()
  };
}

async function checkEmailPolicyAccess(rawEmail, policyObj) {
  const cleanEmail = String(rawEmail || '').trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    return {
      allowed: false,
      status: 400,
      code: 'INVALID_EMAIL',
      err: 'A valid email address is required.'
    };
  }
  if (!isPersonalGmailEmail(cleanEmail)) {
    return {
      allowed: false,
      isInstitutional: isInstitutionalBitsathyEmail(cleanEmail),
      status: 403,
      code: 'PERSONAL_GMAIL_REQUIRED',
      canRequest: false,
      requestStatus: 'blocked',
      err: PERSONAL_GMAIL_ONLY_ERROR
    };
  }
  return { allowed: true, isInstitutional: false, isPersonalGmail: true, reason: 'personal_gmail' };

  if (mode === LOGIN_ACCESS_MODES.INSTITUTIONAL_AND_PERSONAL_APPROVAL) {
    if (reqRec && reqRec.status === 'approved') {
      return { allowed: true, isInstitutional: false, reason: 'approved_personal', reqRec };
    }
    if (reqRec && reqRec.status === 'pending') {
      return {
        allowed: false,
        isInstitutional: false,
        status: 403,
        code: 'PERSONAL_APPROVAL_PENDING',
        canRequest: false,
        requestStatus: 'pending',
        requestedAt: reqRec.requestedAt,
        err: `Your personal email access request (${cleanEmail}) is pending administrator approval.`
      };
    }
    if (reqRec && reqRec.status === 'rejected') {
      return {
        allowed: false,
        isInstitutional: false,
        status: 403,
        code: 'PERSONAL_ACCESS_REJECTED',
        canRequest: false,
        requestStatus: 'rejected',
        err: `Personal email access for ${cleanEmail} was rejected by an administrator.`
      };
    }
    if (reqRec && reqRec.status === 'revoked') {
      return {
        allowed: false,
        isInstitutional: false,
        status: 403,
        code: 'PERSONAL_ACCESS_REVOKED',
        canRequest: false,
        requestStatus: 'revoked',
        err: `Personal email access for ${cleanEmail} has been revoked by an administrator.`
      };
    }
    return {
      allowed: false,
      isInstitutional: false,
      status: 403,
      code: 'PERSONAL_APPROVAL_REQUIRED',
      canRequest: true,
      requestStatus: 'none',
      err: `Administrator approval is required for personal account ${cleanEmail}. Submit an access request and wait for Admin approval.`
    };
  }

  // INSTITUTIONAL_AND_PERSONAL: allow verified personal accounts unless explicitly revoked
  if (reqRec && reqRec.status === 'revoked') {
    return {
      allowed: false,
      isInstitutional: false,
      status: 403,
      code: 'PERSONAL_ACCESS_REVOKED',
      canRequest: false,
      requestStatus: 'revoked',
      err: `Personal email access for ${cleanEmail} has been revoked by an administrator.`
    };
  }
  return { allowed: true, isInstitutional: false, reason: 'unrestricted_personal', reqRec };
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function isPersonalGmailEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || clean.length > 120) return false;
  const parts = clean.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || domain !== 'gmail.com') return false;
  if (/\s/.test(local)) return false;
  return /^[a-z0-9._%+-]+@gmail\.com$/.test(clean);
}

function validateDisplayName(raw) {
  const collapsed = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!collapsed || collapsed.length < 2) {
    return { ok: false, err: 'Display Name must be at least 2 characters.' };
  }
  if (collapsed.length > 40) {
    return { ok: false, err: 'Display Name must be 40 characters or fewer.' };
  }
  if (/[<>`"'\\/\x00-\x1F\x7F]/.test(collapsed)) {
    return { ok: false, err: 'Display Name contains invalid characters.' };
  }
  return { ok: true, value: collapsed };
}

const PERSONAL_GMAIL_ONLY_ERROR = 'Only verified personal @gmail.com Google accounts are permitted. Institutional, college, and company email domains are rejected.';

function isInstitutionalBitsathyEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || clean.length > 120) return false;
  const parts = clean.split('@');
  if (parts.length !== 2) return false;
  const local = parts[0];
  const domain = parts[1];
  if (!local || domain !== 'bitsathy.ac.in') return false;
  if (/\s/.test(local)) return false;
  return /^[a-z0-9._%+-]+@bitsathy\.ac\.in$/.test(clean);
}

function validateAdminPasswordStrength(plainPassword) {
  const s = String(plainPassword || '');
  if (s.length < 10 || s.length > 128) {
    return 'Admin password must be between 10 and 128 characters.';
  }
  const classes = [/[A-Z]/.test(s), /[a-z]/.test(s), /\d/.test(s), /[^A-Za-z0-9]/.test(s)].filter(Boolean).length;
  if (classes < 3) {
    return 'Admin password must include at least 3 of: uppercase letter, lowercase letter, number, and special character.';
  }
  return '';
}

async function setAdminAccount(identifier, plainPassword, opts = {}) {
  const raw = String(identifier || '').trim().toLowerCase();
  const cleanEmail = opts.email !== undefined
    ? String(opts.email || '').trim().toLowerCase()
    : (isValidEmail(raw) ? raw : '');
  const cleanUsername = String(
    opts.username || (!isValidEmail(raw) && raw ? raw : (readEnvSetting('ADMIN_USERNAME').trim() || DEFAULT_ADMIN_USERNAME))
  ).trim().toLowerCase();
  if (!cleanUsername || !/^[a-z0-9._@-]{3,64}$/.test(cleanUsername)) {
    throw new Error('A valid admin username is required.');
  }
  const pwErr = validateAdminPasswordStrength(plainPassword);
  if (pwErr) throw new Error(pwErr);
  const passwordHash = hashPassword(String(plainPassword));
  await db.setAuthMeta('admin_account', { username: cleanUsername, email: cleanEmail, passwordHash, updatedAt: Date.now() });
  return { username: cleanUsername, email: cleanEmail, passwordHash };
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
      const regSt = await db.getRegistrationStatus();
      const policy = await getLoginAccessPolicy();
      const projectId = getFirebaseProjectId();
      sendJson(res, 200, {
        ok: true,
        multiUserMode: true,
        personalMode: false,
        singleStudentMode: false,
        authMode: 'firebase_google',
        loginAccessMode: policy.mode,
        firebaseProjectId: projectId,
        firebaseAuthDomain: `${projectId}.firebaseapp.com`,
        oauthRedirectUri: `https://${projectId}.firebaseapp.com/__/auth/handler`,
        supportedLocalOrigins: ['http://localhost:3001', 'http://127.0.0.1:3001', 'http://localhost:3000'],
        registrationOpen: true,
        registrationLocked: false,
        publicRegistrationEnabled: true,
        storage: { driver: info.driver, persistentReady: info.persistentReady, writable: true, usersCount: info.usersCount },
        studentCount: Number(regSt.studentCount || 0),
        adminConfigured: info.adminConfigured,
        adminUsernameConfigured: info.hasUsername,
        adminEmailConfigured: info.hasEmail,
        emailVerification: {
          configured: true,
          required: true,
          mode: 'firebase_google_verified'
        }
      });
    } catch (err) {
      console.error('[AUTH HEALTH ERROR]', err.message);
      sendJson(res, 500, { ok: false, err: 'Authentication store is unavailable.' });
    }
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/login-policy') {
    try {
      const policy = await getLoginAccessPolicy();
      sendJson(res, 200, {
        ok: true,
        mode: policy.mode,
        institutionalDomain: 'bitsathy.ac.in',
        personalLoginAllowed: policy.mode !== LOGIN_ACCESS_MODES.INSTITUTIONAL_ONLY,
        personalApprovalRequired: policy.mode === LOGIN_ACCESS_MODES.INSTITUTIONAL_AND_PERSONAL_APPROVAL
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, err: 'Unable to read login access policy.' });
    }
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/registration-status') {
    try {
      const regSt = await db.getRegistrationStatus();
      sendJson(res, 200, {
        ok: true,
        multiUserMode: true,
        singleStudentMode: false,
        authMode: 'firebase_google',
        registrationOpen: true,
        registrationLocked: false,
        studentCount: regSt.studentCount,
        studentExists: regSt.studentCount > 0
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, err: 'Unable to check registration availability.' });
    }
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const [sess, policy] = await Promise.all([
      getAuthSession(req),
      getLoginAccessPolicy().catch(() => ({ mode: LOGIN_ACCESS_MODES.INSTITUTIONAL_AND_PERSONAL }))
    ]);
    let dbUser = null;
    if (sess && sess.role !== 'admin') {
      dbUser = (sess.uid ? await db.getAuthUserByUid(sess.uid).catch(() => null) : null) ||
        (sess.email ? await db.getAuthUser(sess.email).catch(() => null) : null);
    }
    const effDisplayName = dbUser && dbUser.displayName ? String(dbUser.displayName) : (dbUser && dbUser.name && dbUser.name !== 'Student' ? String(dbUser.name) : '');
    const effProfileCompleted = dbUser ? (dbUser.profileCompleted === false ? false : !!effDisplayName) : true;
    sendJson(res, 200, {
      ok: true,
      authenticated: !!sess,
      multiUserMode: true,
      registrationOpen: true,
      registrationLocked: false,
      loginAccessMode: policy.mode,
      user: sess
        ? (sess.role === 'admin'
          ? { uid: null, username: sess.username, name: sess.name, role: 'admin', remember: sess.remember }
          : {
              uid: sess.uid || null,
              email: sess.email,
              name: effDisplayName || sess.name || 'Student',
              displayName: effDisplayName,
              profileCompleted: effProfileCompleted,
              profileCreatedAt: (dbUser && (dbUser.profileCreatedAt || dbUser.createdAt)) || null,
              role: sess.role,
              remember: sess.remember
            })
        : null
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/profile') {
    const sess = await getAuthSession(req);
    if (!sess || sess.role === 'admin') {
      sendJson(res, 401, { ok: false, err: 'Student authentication required.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const valid = validateDisplayName(body && body.displayName);
      if (!valid.ok) {
        sendJson(res, 400, { ok: false, err: valid.err });
        return true;
      }
      const existing = (sess.uid ? await db.getAuthUserByUid(sess.uid) : null) || (sess.email ? await db.getAuthUser(sess.email) : null);
      if (!existing) {
        sendJson(res, 404, { ok: false, err: 'Student account not found.' });
        return true;
      }
      const now = Date.now();
      const updated = Object.assign({}, existing, {
        displayName: valid.value,
        name: valid.value,
        profileCompleted: true,
        profileCreatedAt: existing.profileCreatedAt || existing.createdAt || now,
        displayNameUpdatedAt: now
      });
      await db.upsertAuthUser(updated);
      if (sess.sid) {
        await db.createSessionRow({
          sid: sess.sid,
          uid: existing.uid || sess.uid || null,
          email: existing.email || sess.email,
          name: valid.value,
          role: 'student',
          remember: !!sess.remember,
          exp: Date.now() + (sess.remember ? REMEMBER_TTL_MS : SESSION_TTL_MS)
        }).catch(() => {});
      }
      sendJson(res, 200, {
        ok: true,
        user: {
          uid: updated.uid || sess.uid || null,
          email: updated.email,
          name: valid.value,
          displayName: valid.value,
          profileCompleted: true,
          profileCreatedAt: updated.profileCreatedAt,
          role: 'student'
        }
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, err: (err && err.message) || 'Unable to update display name.' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/personal-access-request') {
    const rl = await checkDistributedRateLimit(req, 'personal_access_req', 20, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, err: `Too many access request attempts. Please try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const authHeader = (req && req.headers && req.headers.authorization) || '';
      const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const idToken = String(body.idToken || headerToken || '').trim();
      if (!idToken) {
        sendJson(res, 400, { ok: false, code: 'TOKEN_REQUIRED', err: 'Verified Google Sign-In token is required to submit an access request.' });
        return true;
      }

      let verified;
      try {
        verified = await verifyFirebaseIdToken(idToken, { allowPersonal: true });
      } catch (vErr) {
        const status = Number(vErr && vErr.httpStatus) || 401;
        sendJson(res, status, {
          ok: false,
          code: (vErr && vErr.code) || 'TOKEN_INVALID',
          err: (vErr && vErr.message) || 'Invalid Google authentication token.'
        });
        return true;
      }

      if (!verified.emailVerified) {
        sendJson(res, 403, { ok: false, code: 'EMAIL_NOT_VERIFIED', err: 'Google email address must be verified.' });
        return true;
      }
      if (isInstitutionalBitsathyEmail(verified.email)) {
        sendJson(res, 400, { ok: false, code: 'INSTITUTIONAL_NO_REQUEST_NEEDED', err: 'Institutional @bitsathy.ac.in accounts can sign in directly without approval.' });
        return true;
      }

      const policy = await getLoginAccessPolicy();
      if (policy.mode === LOGIN_ACCESS_MODES.INSTITUTIONAL_ONLY) {
        sendJson(res, 403, { ok: false, code: 'INSTITUTIONAL_EMAIL_REQUIRED', err: INSTITUTIONAL_EMAIL_ERROR_MESSAGE });
        return true;
      }
      if (policy.mode === LOGIN_ACCESS_MODES.INSTITUTIONAL_AND_PERSONAL) {
        sendJson(res, 400, { ok: false, code: 'APPROVAL_NOT_REQUIRED', err: 'Personal Google accounts are currently allowed without submitting a request. Click Continue with Google to sign in.' });
        return true;
      }

      const bodyDisplayName = String(body.displayName || '').trim().slice(0, 80);
      const displayName = verified.name || bodyDisplayName || verified.email.split('@')[0] || 'Student';
      const existingReq = await db.getPersonalAccessRequest(verified.email);
      const now = Date.now();

      if (existingReq && existingReq.status === 'approved') {
        sendJson(res, 200, {
          ok: true,
          status: 'approved',
          alreadyApproved: true,
          email: verified.email,
          request: existingReq,
          message: `Access for ${verified.email} is already approved. Click Continue with Google to sign in.`
        });
        return true;
      }
      if (existingReq && existingReq.status === 'revoked') {
        await db.upsertPersonalAccessRequest({ email: verified.email, uid: verified.uid, displayName, status: 'revoked', lastAttemptAt: now });
        sendJson(res, 403, {
          ok: false,
          code: 'PERSONAL_ACCESS_REVOKED',
          requestStatus: 'revoked',
          email: verified.email,
          err: `Personal email access for ${verified.email} was revoked by an administrator.`
        });
        return true;
      }
      if (existingReq && existingReq.status === 'rejected') {
        await db.upsertPersonalAccessRequest({ email: verified.email, uid: verified.uid, displayName, status: 'rejected', lastAttemptAt: now });
        sendJson(res, 403, {
          ok: false,
          code: 'PERSONAL_ACCESS_REJECTED',
          requestStatus: 'rejected',
          email: verified.email,
          err: `Access request for ${verified.email} was previously rejected by an administrator.`
        });
        return true;
      }
      if (existingReq && existingReq.status === 'pending') {
        const upd = await db.upsertPersonalAccessRequest({
          email: verified.email,
          uid: verified.uid,
          displayName,
          status: 'pending',
          lastAttemptAt: now
        });
        sendJson(res, 200, {
          ok: true,
          status: 'pending',
          alreadyPending: true,
          email: verified.email,
          request: upd,
          message: `Access request for ${verified.email} is already submitted and pending Admin approval.`
        });
        return true;
      }

      const saved = await db.upsertPersonalAccessRequest({
        email: verified.email,
        uid: verified.uid,
        displayName,
        status: 'pending',
        requestedAt: now,
        lastAttemptAt: now
      });
      await db.appendAccessAuditLog({
        eventType: 'request_submitted',
        targetEmail: verified.email,
        targetUid: verified.uid,
        previousValue: 'none',
        newValue: 'pending',
        actorType: 'student',
        actorId: verified.email,
        note: 'Submitted verified Google Sign-In personal access request'
      });
      sendJson(res, 200, {
        ok: true,
        status: 'pending',
        email: verified.email,
        request: saved,
        message: `Access request submitted for ${verified.email}. Access stays blocked until an administrator approves it.`
      });
    } catch (err) {
      const status = /Invalid JSON|too large/i.test(err.message) ? 400 : 500;
      sendJson(res, status, { ok: false, err: status === 400 ? err.message : 'Unable to submit personal email access request.' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/firebase') {
    const rl = await checkDistributedRateLimit(req, 'firebase_login', 30, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, err: `Too many sign-in attempts. Please try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const authHeader = (req && req.headers && req.headers.authorization) || '';
      const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const idToken = String(body.idToken || headerToken || '').trim();
      const remember = body.remember === undefined ? true : !!body.remember;
      if (!idToken) {
        sendJson(res, 400, { ok: false, err: 'Firebase ID token is required.' });
        return true;
      }

      let verified;
      try {
        // Verify Google token signature/claims first without trusting any browser-supplied email field;
        // domain & approval policy is enforced strictly against verified.email below.
        verified = await verifyFirebaseIdToken(idToken, { allowPersonal: true });
      } catch (vErr) {
        console.warn('[FIREBASE AUTH REJECTED]', vErr.code || 'TOKEN_INVALID', vErr.message);
        const status = Number(vErr && vErr.httpStatus) || 401;
        sendJson(res, status, {
          ok: false,
          code: (vErr && vErr.code) || 'TOKEN_INVALID',
          err: (vErr && vErr.message) || 'Invalid Firebase authentication token.'
        });
        return true;
      }

      if (!verified.emailVerified) {
        sendJson(res, 403, { ok: false, code: 'EMAIL_NOT_VERIFIED', err: 'Google email address must be verified.' });
        return true;
      }

      const policy = await getLoginAccessPolicy();
      const policyAccess = await checkEmailPolicyAccess(verified.email, policy);
      if (!policyAccess.allowed) {
        if (policyAccess.reqRec && (policyAccess.reqRec.status === 'pending' || policyAccess.reqRec.status === 'rejected' || policyAccess.reqRec.status === 'revoked')) {
          await db.upsertPersonalAccessRequest({
            email: verified.email,
            uid: verified.uid,
            displayName: verified.name || String(body.displayName || '').trim().slice(0, 80),
            status: policyAccess.reqRec.status,
            lastAttemptAt: Date.now()
          }).catch(() => {});
        }
        sendJson(res, policyAccess.status || 403, {
          ok: false,
          code: policyAccess.code,
          mode: policy.mode,
          email: verified.email,
          canRequest: !!policyAccess.canRequest,
          requestStatus: policyAccess.requestStatus || 'none',
          requestedAt: policyAccess.requestedAt || null,
          err: policyAccess.err
        });
        return true;
      }

      const adminRec = await db.getAuthMeta('admin_account', null);
      const admCfg = getAdminConfigStatus({ admin: adminRec });
      if (admCfg.email && verified.email === admCfg.email) {
        sendJson(res, 409, { ok: false, err: 'Please sign in with your student Google account rather than the Admin email.' });
        return true;
      }

      let userRec = await db.getAuthUserByUid(verified.uid);
      let isFirstTime = false;
      let isReturning = false;
      let migration = { migrated: false, portalMigrated: false, linuxMigrated: false, dsaMigrated: 0 };
      const bodyDisplayName = String(body.displayName || '').trim().slice(0, 80);
      const googleName = verified.name || bodyDisplayName;
      const emailVerifTag = verified.isInstitutional ? 'firebase_bitsathy_verified' : 'firebase_personal_verified';

      if (userRec) {
        if (userRec.blocked || userRec.deletedAt) {
          sendJson(res, 403, { ok: false, code: 'ACCOUNT_BLOCKED', err: 'This student account has been disabled by an administrator.' });
          return true;
        }
        isReturning = true;
        const existingDn = userRec.displayName || (userRec.name && userRec.name !== 'Student' ? userRec.name : '');
        const resolvedName = existingDn || 'Student';
        const cleanRec = {
          uid: verified.uid,
          email: verified.email,
          name: resolvedName,
          displayName: existingDn || '',
          profileCompleted: userRec.profileCompleted === false ? false : !!existingDn,
          profileCreatedAt: userRec.profileCreatedAt || userRec.createdAt || Date.now(),
          passwordHash: userRec.passwordHash || '',
          role: 'student',
          authProvider: 'google.com',
          emailVerificationMode: emailVerifTag,
          createdAt: userRec.createdAt || Date.now(),
          lastLoginAt: Date.now()
        };
        if (userRec.passwordUpdatedAt) cleanRec.passwordUpdatedAt = userRec.passwordUpdatedAt;
        if (userRec.displayNameUpdatedAt) cleanRec.displayNameUpdatedAt = userRec.displayNameUpdatedAt;
        userRec = cleanRec;
        await db.upsertAuthUser(userRec);
        const legacyPortal = await db.getPortalUser(verified.email).catch(() => null);
        if (legacyPortal && !legacyPortal.migratedToUid) {
          migration = await db.migrateStudentRecordsToUid(verified.email, verified.uid);
        }
      } else {
        const byEmail = await db.getAuthUser(verified.email);
        if (byEmail) {
          if (byEmail.blocked || byEmail.deletedAt) {
            sendJson(res, 403, { ok: false, code: 'ACCOUNT_BLOCKED', err: 'This student account has been disabled by an administrator.' });
            return true;
          }
          if (byEmail.uid && byEmail.uid !== verified.uid) {
            sendJson(res, 409, { ok: false, err: 'This email account is already linked to another Google UID.' });
            return true;
          }
          isReturning = true;
          const existingDn = byEmail.displayName || (byEmail.name && byEmail.name !== 'Student' ? byEmail.name : '');
          const resolvedName = existingDn || 'Student';
          const cleanRec = {
            uid: verified.uid,
            email: verified.email,
            name: resolvedName,
            displayName: existingDn || '',
            profileCompleted: byEmail.profileCompleted === false ? false : !!existingDn,
            profileCreatedAt: byEmail.profileCreatedAt || byEmail.createdAt || Date.now(),
            passwordHash: byEmail.passwordHash || '',
            role: 'student',
            authProvider: 'google.com',
            emailVerificationMode: emailVerifTag,
            createdAt: byEmail.createdAt || Date.now(),
            lastLoginAt: Date.now()
          };
          if (byEmail.passwordUpdatedAt) cleanRec.passwordUpdatedAt = byEmail.passwordUpdatedAt;
          if (byEmail.displayNameUpdatedAt) cleanRec.displayNameUpdatedAt = byEmail.displayNameUpdatedAt;
          userRec = cleanRec;
          await db.upsertAuthUser(userRec);
        } else {
          isFirstTime = true;
          const now = Date.now();
          userRec = {
            uid: verified.uid,
            email: verified.email,
            name: 'Student',
            displayName: '',
            profileCompleted: false,
            profileCreatedAt: now,
            passwordHash: '',
            role: 'student',
            authProvider: 'google.com',
            emailVerificationMode: emailVerifTag,
            createdAt: now,
            lastLoginAt: now
          };
          await db.upsertAuthUser(userRec);
        }
        migration = await db.migrateStudentRecordsToUid(verified.email, verified.uid);
      }

      await clearDistributedRateLimit(req, 'firebase_login');
      const sid = await createSession({
        uid: verified.uid,
        email: userRec.email,
        name: userRec.displayName || userRec.name || 'Student',
        role: 'student'
      }, remember);

      sendJsonWithCookie(
        res,
        200,
        {
          ok: true,
          isFirstTime,
          isReturning,
          loginAccessMode: policy.mode,
          migration,
          user: {
            uid: verified.uid,
            email: userRec.email,
            name: userRec.displayName || userRec.name || 'Student',
            displayName: userRec.displayName || '',
            profileCompleted: userRec.profileCompleted !== false,
            profileCreatedAt: userRec.profileCreatedAt || userRec.createdAt,
            role: 'student',
            authProvider: 'google.com',
            remember
          }
        },
        buildCookieHeader(sid, remember, req, false)
      );
    } catch (err) {
      console.error('[FIREBASE AUTH ERROR]', err.message);
      const status = /Invalid JSON|too large/i.test(err.message) ? 400 : 500;
      sendJson(res, status, { ok: false, err: status === 400 ? err.message : 'Unable to complete Google sign-in.' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/register') {
    sendJson(res, 410, {
      ok: false,
      code: 'USE_GOOGLE_SIGN_IN',
      err: 'Email/password registration has been retired. Use Continue with Google instead.'
    });
    return true;
  }

  if (req.method === 'POST' && (pathname === '/api/auth/forgot-password/verify' || pathname === '/api/auth/forgot-password')) {
    sendJson(res, 410, {
      ok: false,
      code: 'USE_GOOGLE_SIGN_IN',
      err: 'Student password reset is no longer required. Sign in securely with Google.'
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/admin-login') {
    const rl = await checkDistributedRateLimit(req, 'admin-login', 15, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, err: `Too many login attempts. Try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const username = String(body.username !== undefined ? body.username : (body.identifier || '')).trim().toLowerCase();
      const password = String(body.password || '');
      const remember = !!body.remember;

      const adminRec = await db.getAuthMeta('admin_account', null);
      const store = { admin: adminRec };
      const cfg = getAdminConfigStatus(store);
      if (!cfg.configured) {
        sendJson(res, 503, {
          ok: false,
          err: 'Admin login is not configured on the server.'
        });
        return true;
      }
      if (!username) {
        sendJson(res, 400, { ok: false, err: 'Enter the Admin username.' });
        return true;
      }
      if (!password) {
        sendJson(res, 400, { ok: false, err: 'Enter the Admin password.' });
        return true;
      }

      const check = verifyAdminCredentials(username, password, { store });
      if (!check.ok) {
        sendJson(res, 401, { ok: false, err: 'Incorrect Admin Username or Password.' });
        return true;
      }

      await clearDistributedRateLimit(req, 'admin-login');
      const admUser = { email: check.username, name: 'Portal Admin', role: 'admin' };
      const sid = await createSession(admUser, remember);
      sendJsonWithCookie(
        res,
        200,
        { ok: true, user: { username: check.username, name: admUser.name, role: 'admin', remember } },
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
    const rl = await checkDistributedRateLimit(req, 'login', 15, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, err: `Too many login attempts. Try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const identifier = String(body.username !== undefined ? body.username : (body.email || '')).trim().toLowerCase();
      const password = String(body.password || '');
      const remember = !!body.remember;

      if (!identifier || !password) {
        sendJson(res, 400, { ok: false, err: 'Enter your username and password.' });
        return true;
      }

      const adminRec = await db.getAuthMeta('admin_account', null);
      const admCheck = verifyAdminCredentials(identifier, password, { store: { admin: adminRec } });
      if (admCheck.ok) {
        await clearDistributedRateLimit(req, 'login');
        const admUser = { email: admCheck.username, name: 'Portal Admin', role: 'admin' };
        const sid = await createSession(admUser, remember);
        sendJsonWithCookie(
          res,
          200,
          { ok: true, user: { username: admCheck.username, name: admUser.name, role: 'admin', remember } },
          buildCookieHeader(sid, remember, req, false)
        );
        return true;
      }

      sendJson(res, 403, {
        ok: false,
        code: 'USE_GOOGLE_SIGN_IN',
        err: 'Student password login has been replaced with Continue with Google.'
      });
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
    const regSt = await db.getRegistrationStatus();
    const stuMeta = await db.getAuthMeta('single_student_meta', null);
    const rawReg = await db.getAuthMeta('registration_notifications', []);
    const rawLogins = await db.getAuthMeta('login_activity', []);
    const pUsers = (typeof readPortalUsersMapFn === 'function' ? await readPortalUsersMapFn() : {}) || {};

    const studentUsers = allUsers.filter(u => (u.role || 'student') === 'student' && !u.deletedAt);
    const countPassedSets = (progMap, catKey) => {
      const done = (progMap && progMap[catKey] && progMap[catKey].done) || {};
      return Object.values(done).filter(v => Scoring.isPassingScore(v, 100)).length;
    };
    const buildRecentAssessments = (progMap) => {
      const items = [];
      for (const [cat, tr] of Object.entries(progMap || {})) {
        const hist = Array.isArray(tr && tr.hist) ? tr.hist : [];
        hist.forEach(h => {
          if (!h || typeof h !== 'object') return;
          const sc = Number(h.score || 0);
          const maxSc = Number(h.maxScore || 100) || 100;
          items.push({
            cat,
            level: Number(h.level || 0),
            score: sc,
            maxScore: maxSc,
            status: Scoring.getResultStatus(sc, maxSc),
            elig: Scoring.isPassingScore(sc, maxSc),
            at: Number(h.at || 0)
          });
        });
      }
      items.sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
      return items.slice(0, 6);
    };
    const students = studentUsers.map((stu) => {
      const pu = (stu.uid && pUsers[stu.uid]) || pUsers[stu.email] || {};
      const c1Done = countPassedSets(pu.prog, 'c1');
      const c2Done = countPassedSets(pu.prog, 'c2');
      const c3Done = countPassedSets(pu.prog, 'c3');
      const recentAssessments = buildRecentAssessments(pu.prog);
      const lastLoginAt = stu.lastLoginAt || ((stuMeta && stuMeta.email === stu.email && stuMeta.lastLoginAt) ? stuMeta.lastLoginAt : null);
      return {
        uid: stu.uid || null,
        storageKey: stu.uid || stu.email,
        email: stu.email,
        name: stu.name || 'Student',
        authProvider: stu.authProvider || (stu.uid ? 'google.com' : 'legacy_password'),
        createdAt: stu.createdAt,
        createdIst: formatKolkataTime(stu.createdAt),
        lastLoginAt,
        lastLoginIst: lastLoginAt ? formatKolkataTime(lastLoginAt) : '',
        blocked: !!stu.blocked,
        blockedAt: stu.blockedAt || null,
        blockedReason: stu.blockedReason || '',
        deletedAt: stu.deletedAt || null,
        trialPassed: !!(pu.trialChallenge && pu.trialChallenge.passed),
        c1Done,
        c2Done,
        c3Done,
        recentAssessments,
        manualUnlocks: Object.assign({ py: false, java: false, cpp: false, dsa: false }, pu.manualUnlocks || {})
      };
    });
    const student = students[0] || null;
    const historicalActivityCount = (Array.isArray(rawReg) ? rawReg.length : 0) + (Array.isArray(rawLogins) ? rawLogins.length : 0);
    const auditLog = await db.getAuthMeta('admin_audit_log', []);
    const actEntries = [
      ...(Array.isArray(rawReg) ? rawReg.map(x => Object.assign({ type: 'registration' }, x)) : []),
      ...(Array.isArray(rawLogins) ? rawLogins.map(x => Object.assign({ type: 'login' }, x)) : [])
    ].sort((a, b) => Number(b.at || b.ts || 0) - Number(a.at || a.ts || 0)).slice(0, 100);
    sendJson(res, 200, {
      ok: true,
      students,
      student,
      studentCount: students.length,
      registrationStatus: regSt,
      historicalActivityCount,
      activityLogs: actEntries,
      adminAuditLog: Array.isArray(auditLog) ? auditLog.slice(-30).reverse() : []
    });
    return true;
  }

  if (req.method === 'POST' && reqUrl.pathname === '/api/admin/students/block') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const blocked = !!body.blocked;
    const reason = String(body.reason || '').trim().slice(0, 200);
    if (!email) {
      sendJson(res, 400, { ok: false, err: 'Student email is required.' });
      return true;
    }
    const stu = await db.getAuthUser(email);
    if (!stu || (stu.role || 'student') !== 'student') {
      sendJson(res, 404, { ok: false, err: 'Student account not found.' });
      return true;
    }
    const updated = Object.assign({}, stu, {
      blocked,
      blockedAt: blocked ? Date.now() : null,
      blockedReason: blocked ? reason : '',
      deletedAt: blocked ? (stu.deletedAt || null) : null
    });
    await db.upsertAuthUser(updated);
    if (blocked) {
      await db.deleteSessionsForEmail(email);
    }
    const audit = await db.getAuthMeta('admin_audit_log', []);
    const nextAudit = Array.isArray(audit) ? audit.slice(-99) : [];
    nextAudit.push({ action: blocked ? 'block_student' : 'unblock_student', targetEmail: email, reason, at: Date.now(), ist: formatKolkataTime(Date.now()) });
    await db.setAuthMeta('admin_audit_log', nextAudit);
    sendJson(res, 200, { ok: true, email, blocked, message: blocked ? `Blocked ${email} and revoked active sessions.` : `Unblocked ${email}.` });
    return true;
  }

  if (req.method === 'POST' && reqUrl.pathname === '/api/admin/students/delete') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) {
      sendJson(res, 400, { ok: false, err: 'Student email is required.' });
      return true;
    }
    const stu = await db.getAuthUser(email);
    if (!stu || (stu.role || 'student') !== 'student') {
      sendJson(res, 404, { ok: false, err: 'Student account not found.' });
      return true;
    }
    await db.deleteSessionsForEmail(email);
    if (stu.uid) await db.deleteSessionsForUid(stu.uid);
    await db.deleteAuthUser(email, stu.uid);
    const audit = await db.getAuthMeta('admin_audit_log', []);
    const nextAudit = Array.isArray(audit) ? audit.slice(-99) : [];
    nextAudit.push({ action: 'hard_delete_student', targetEmail: email, at: Date.now(), ist: formatKolkataTime(Date.now()) });
    await db.setAuthMeta('admin_audit_log', nextAudit);
    sendJson(res, 200, { ok: true, email, deleted: true, hardDeleted: true, message: `Permanently deleted ${email} and revoked all active sessions.` });
    return true;
  }

  if (req.method === 'POST' && reqUrl.pathname === '/api/admin/students/migrate-progress') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const sourceKey = String(body.sourceKey || '').trim();
    const targetUid = String(body.targetUid || '').trim();
    if (!sourceKey || !targetUid) {
      sendJson(res, 400, { ok: false, err: 'Both sourceKey (legacy email or UID) and targetUid are required.' });
      return true;
    }
    if (sourceKey === targetUid) {
      sendJson(res, 400, { ok: false, err: 'Source key and target UID must be different.' });
      return true;
    }
    const targetUser = await db.getAuthUserByUid(targetUid);
    if (!targetUser || (!isPersonalGmailEmail(targetUser.email) && !isInstitutionalBitsathyEmail(targetUser.email))) {
      sendJson(res, 404, { ok: false, err: 'Target student account must be an authenticated @gmail.com or legacy student account.' });
      return true;
    }
    const migration = await db.migrateStudentRecordsToUid(sourceKey, targetUid);
    const audit = await db.getAuthMeta('admin_audit_log', []);
    const nextAudit = Array.isArray(audit) ? audit.slice(-99) : [];
    nextAudit.push({
      action: 'migrate_student_progress',
      sourceKey: sourceKey.includes('@') ? `${sourceKey.slice(0, 2)}***@${sourceKey.split('@')[1] || ''}` : sourceKey,
      targetUid,
      migrated: !!migration.migrated,
      at: Date.now(),
      ist: formatKolkataTime(Date.now())
    });
    await db.setAuthMeta('admin_audit_log', nextAudit);
    sendJson(res, 200, {
      ok: true,
      migration,
      message: migration.migrated
        ? `Non-destructively copied historical progress into ${targetUser.email} (${targetUid}). Original backup rows were preserved.`
        : 'No additional unmigrated progress records were found for the specified source key.'
    });
    return true;
  }

  if (req.method === 'GET' && reqUrl.pathname === '/api/admin/students/export') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const allUsers = await db.getAllAuthUsers();
    const pUsers = (typeof readPortalUsersMapFn === 'function' ? await readPortalUsersMapFn() : {}) || {};
    const csvCell = (val) => {
      let s = String(val == null ? '' : val);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const header = ['Email', 'Name', 'Provider', 'Status', 'Registered (IST)', 'Last Login (IST)', 'C L2 Done', 'C L3 Done'].map(csvCell).join(',');
    const rows = allUsers.filter(u => (u.role || 'student') === 'student' && !u.deletedAt).map(stu => {
      const pu = (stu.uid && pUsers[stu.uid]) || pUsers[stu.email] || {};
      const c2Done = Object.keys((pu.prog && pu.prog.c2 && pu.prog.c2.done) || {}).length;
      const c3Done = Object.keys((pu.prog && pu.prog.c3 && pu.prog.c3.done) || {}).length;
      const status = stu.deletedAt ? 'Soft-Deleted' : (stu.blocked ? 'Blocked' : 'Active');
      return [
        stu.email,
        stu.name || 'Student',
        stu.authProvider || 'google.com',
        status,
        formatKolkataTime(stu.createdAt),
        stu.lastLoginAt ? formatKolkataTime(stu.lastLoginAt) : '',
        c2Done,
        c3Done
      ].map(csvCell).join(',');
    });
    const csv = [header, ...rows].join('\r\n');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="gv-portal-students.csv"',
      'Cache-Control': 'no-store'
    });
    res.end(csv);
    return true;
  }

  const matchesActivityFilter = (item, filterEmail, fromTs, toTs) => {
    if (!item || typeof item !== 'object') return false;
    const em = String(item.email || '').trim().toLowerCase();
    const ts = Number(item.at || item.ts || 0);
    if (filterEmail && em !== filterEmail) return false;
    if (fromTs && ts < fromTs) return false;
    if (toTs && ts > toTs) return false;
    return true;
  };

  if (req.method === 'GET' && reqUrl.pathname === '/api/admin/activity/preview') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const filterEmail = String(reqUrl.searchParams.get('email') || '').trim().toLowerCase();
    const fromTs = Number(reqUrl.searchParams.get('fromTs') || 0) || 0;
    const toTs = Number(reqUrl.searchParams.get('toTs') || 0) || 0;
    const rawReg = await db.getAuthMeta('registration_notifications', []);
    const rawLogins = await db.getAuthMeta('login_activity', []);
    const matched = [
      ...(Array.isArray(rawReg) ? rawReg.map(x => Object.assign({ type: 'registration' }, x)) : []),
      ...(Array.isArray(rawLogins) ? rawLogins.map(x => Object.assign({ type: 'login' }, x)) : [])
    ].filter(item => matchesActivityFilter(item, filterEmail, fromTs, toTs))
      .sort((a, b) => Number(b.at || b.ts || 0) - Number(a.at || a.ts || 0));
    sendJson(res, 200, {
      ok: true,
      totalMatching: matched.length,
      preview: matched.slice(0, 8),
      truncated: matched.length > 8
    });
    return true;
  }

  if (req.method === 'GET' && reqUrl.pathname === '/api/admin/activity/export') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const filterEmail = String(reqUrl.searchParams.get('email') || '').trim().toLowerCase();
    const fromTs = Number(reqUrl.searchParams.get('fromTs') || 0) || 0;
    const toTs = Number(reqUrl.searchParams.get('toTs') || 0) || 0;
    const rawReg = await db.getAuthMeta('registration_notifications', []);
    const rawLogins = await db.getAuthMeta('login_activity', []);
    const allLogs = [
      ...(Array.isArray(rawReg) ? rawReg.map(x => Object.assign({ type: 'registration' }, x)) : []),
      ...(Array.isArray(rawLogins) ? rawLogins.map(x => Object.assign({ type: 'login' }, x)) : [])
    ].filter(item => matchesActivityFilter(item, filterEmail, fromTs, toTs))
      .sort((a, b) => Number(b.at || b.ts || 0) - Number(a.at || a.ts || 0));
    const csvCell = (val) => {
      let s = String(val == null ? '' : val);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const header = ['Type', 'Email', 'Name', 'Time (IST)', 'Timestamp'].map(csvCell).join(',');
    const rows = allLogs.map(item => {
      const ts = Number(item.at || item.ts || 0);
      return [item.type || 'login', item.email || '', item.name || '', ts ? formatKolkataTime(ts) : '', ts || ''].map(csvCell).join(',');
    });
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="gv-portal-activity-logs.csv"',
      'Cache-Control': 'no-store'
    });
    res.end([header, ...rows].join('\r\n'));
    return true;
  }

  if (req.method === 'POST' && reqUrl.pathname === '/api/admin/clear-activity') {
    if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
      sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
      return true;
    }
    const body = await readJsonBody(req).catch(() => ({}));
    const filterEmail = String(body.email || '').trim().toLowerCase();
    const fromTs = Number(body.fromTs || 0) || 0;
    const toTs = Number(body.toTs || 0) || 0;
    const rawReg = await db.getAuthMeta('registration_notifications', []);
    const rawLogins = await db.getAuthMeta('login_activity', []);
    const regArr = Array.isArray(rawReg) ? rawReg : [];
    const loginArr = Array.isArray(rawLogins) ? rawLogins : [];
    let clearedCount = 0;

    const hasFilter = !!(filterEmail || fromTs || toTs);
    if (hasFilter) {
      const keptReg = regArr.filter(x => !matchesActivityFilter(x, filterEmail, fromTs, toTs));
      const keptLogins = loginArr.filter(x => !matchesActivityFilter(x, filterEmail, fromTs, toTs));
      clearedCount = (regArr.length - keptReg.length) + (loginArr.length - keptLogins.length);
      await db.setAuthMeta('registration_notifications', keptReg);
      await db.setAuthMeta('login_activity', keptLogins);
    } else {
      clearedCount = regArr.length + loginArr.length;
      await db.clearHistoricalActivityMeta();
    }

    const audit = await db.getAuthMeta('admin_audit_log', []);
    const nextAudit = Array.isArray(audit) ? audit.slice(-99) : [];
    nextAudit.push({ action: 'clear_activity_logs', clearedCount, filterEmail: filterEmail || 'all', at: Date.now(), ist: formatKolkataTime(Date.now()) });
    await db.setAuthMeta('admin_audit_log', nextAudit);

    // Also clear legacy JSON activity arrays if auth-store.json exists, applying identical filters without touching users/admin
    const authJsonPath = path.join(db.DATA_DIR || __dirname, 'auth-store.json');
    if (fs.existsSync(authJsonPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(authJsonPath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          if (hasFilter) {
            if (Array.isArray(parsed.registrationNotifications)) {
              parsed.registrationNotifications = parsed.registrationNotifications.filter(x => !matchesActivityFilter(x, filterEmail, fromTs, toTs));
            }
            if (Array.isArray(parsed.loginActivity)) {
              parsed.loginActivity = parsed.loginActivity.filter(x => !matchesActivityFilter(x, filterEmail, fromTs, toTs));
            }
          } else {
            parsed.registrationNotifications = [];
            parsed.loginActivity = [];
          }
          fs.writeFileSync(authJsonPath, JSON.stringify(parsed, null, 2), 'utf8');
        }
      } catch (_) { }
    }

    sendJson(res, 200, {
      ok: true,
      clearedCount,
      message: clearedCount > 0
        ? `Cleared ${clearedCount} historical student activity log record(s). Course content, Admin account, and Student account were preserved.`
        : 'No historical activity records remained. Course content, Admin account, and Student account were preserved.'
    });
    return true;
  }
  return false;
}

async function handleAdminPasswordRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  if (req.method !== 'POST' || reqUrl.pathname !== '/api/admin/password') {
    return false;
  }
  if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
    sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
    return true;
  }
  try {
    const body = await readJsonBody(req);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const confirmNewPassword = String(body.confirmNewPassword || '');

    const adminRec = await db.getAuthMeta('admin_account', null);
    const pwCheck = verifyAdminPassword(currentPassword, { admin: adminRec });
    if (!pwCheck.configured) {
      sendJson(res, 503, { ok: false, err: 'Admin password is not configured on the server.' });
      return true;
    }
    if (!pwCheck.ok) {
      sendJson(res, 401, { ok: false, err: 'Current admin password is incorrect.' });
      return true;
    }
    const pwErr = validateAdminPasswordStrength(newPassword);
    if (pwErr) {
      sendJson(res, 400, { ok: false, err: pwErr });
      return true;
    }
    if (newPassword !== confirmNewPassword) {
      sendJson(res, 400, { ok: false, err: 'New admin passwords do not match.' });
      return true;
    }

    const cfg = getAdminConfigStatus({ admin: adminRec });
    // Updates only auth_meta['admin_account'] — never alters student accounts or student passwords
    await setAdminAccount(cfg.username || DEFAULT_ADMIN_USERNAME, newPassword, {
      username: cfg.username || DEFAULT_ADMIN_USERNAME,
      email: cfg.email || ''
    });

    const newToken = crypto.randomBytes(24).toString('hex');
    await db.setAdminTokenRow(newToken, Date.now() + 24 * 60 * 60 * 1000);
    await db.deleteAllAdminTokensExcept(newToken);

    sendJson(res, 200, {
      ok: true,
      token: newToken,
      message: 'Admin password updated securely. Your student account password remains unchanged.'
    });
    return true;
  } catch (err) {
    sendJson(res, 400, { ok: false, err: err.message || 'Unable to update admin password.' });
    return true;
  }
}

async function checkAdminAuth(req) {
  const sess = await getAuthSession(req);
  if (sess && sess.role === 'admin') return true;
  const auth = (req && req.headers && req.headers.authorization) || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return false;
  const info = await db.getAdminTokenRow(token);
  return !!info;
}

async function handleAdminCoreRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (req.method === 'POST' && (pathname === '/api/admin/login' || pathname === '/api/admin-auth')) {
    const rl = await checkDistributedRateLimit(req, 'admin-login', 15, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, message: `Too many attempts. Try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const adminRec = await db.getAuthMeta('admin_account', null);
      const pwCheck = verifyAdminPassword(body.password || '', { admin: adminRec });
      if (!pwCheck.configured) {
        sendJson(res, 503, { error: true, message: 'Admin password is not configured on the server.' });
        return true;
      }
      if (!pwCheck.ok) {
        sendJson(res, 401, { error: true, message: 'Incorrect Admin Password.' });
        return true;
      }
      await clearDistributedRateLimit(req, 'admin-login');
      const token = crypto.randomBytes(24).toString('hex');
      await db.setAdminTokenRow(token, Date.now() + 24 * 60 * 60 * 1000);
      sendJson(res, 200, { ok: true, token });
    } catch (err) {
      sendJson(res, 400, { error: true, message: err.message || 'Bad request' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/recover') {
    if (!isSecurityWordConfigured()) {
      sendJson(res, 503, {
        ok: false,
        code: 'SECURITY_WORD_NOT_CONFIGURED',
        err: 'Security Word is not configured on the server (set SECURITY_WORD_HASH or SECURITY_WORD).'
      });
      return true;
    }
    const rl = await checkDistributedRateLimit(req, 'admin-recover', 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      sendJson(res, 429, { ok: false, code: 'RATE_LIMITED', err: `Too many recovery attempts. Try again in ${rl.retryAfterSec} seconds.` });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const sw = checkSecurityWord(body.securityWord || '');
      if (!sw.configured) {
        sendJson(res, 503, { ok: false, code: 'SECURITY_WORD_NOT_CONFIGURED', err: sw.err });
        return true;
      }
      if (!verifySecurityWord(body.securityWord || '') || !sw.ok) {
        sendJson(res, 401, { ok: false, code: 'INVALID_SECURITY_WORD', err: sw.err || 'Incorrect Security Word.' });
        return true;
      }
      const newPassword = String(body.newPassword || '');
      const confirmNewPassword = String(body.confirmNewPassword !== undefined ? body.confirmNewPassword : newPassword);
      const pwErr = validateAdminPasswordStrength(newPassword);
      if (pwErr) {
        sendJson(res, 400, { ok: false, code: 'WEAK_PASSWORD', err: pwErr });
        return true;
      }
      if (newPassword !== confirmNewPassword) {
        sendJson(res, 400, { ok: false, code: 'PASSWORD_MISMATCH', err: 'New admin passwords do not match.' });
        return true;
      }
      const adminRec = await db.getAuthMeta('admin_account', null);
      const cfg = getAdminConfigStatus({ admin: adminRec });
      await setAdminAccount(cfg.username || DEFAULT_ADMIN_USERNAME, newPassword, {
        username: cfg.username || DEFAULT_ADMIN_USERNAME,
        email: cfg.email || ''
      });
      await clearDistributedRateLimit(req, 'admin-recover');
      const newToken = crypto.randomBytes(24).toString('hex');
      await db.setAdminTokenRow(newToken, Date.now() + 24 * 60 * 60 * 1000);
      await db.deleteAllAdminTokensExcept(newToken);
      sendJson(res, 200, {
        ok: true,
        token: newToken,
        message: 'Admin password recovered securely.'
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, err: err.message || 'Admin recovery failed.' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/logout') {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (token) await db.deleteAdminTokenRow(token);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/admin/overview') {
    if (!(await checkAdminAuth(req))) {
      sendJson(res, 401, { error: true, message: 'Admin authentication required.' });
      return true;
    }
    const [dbInfo, policy, allUsers] = await Promise.all([
      db.getDbInfo().catch(() => ({ driver: 'unknown', persistentReady: false, usersCount: 0 })),
      getLoginAccessPolicy().catch(() => ({ mode: LOGIN_ACCESS_MODES.INSTITUTIONAL_ONLY })),
      db.getAllAuthUsers().catch(() => [])
    ]);
    const adminRec = await db.getAuthMeta('admin_account', null).catch(() => null);
    const admCfg = getAdminConfigStatus({ admin: adminRec });
    const hasEnv = (k) => !!(readEnvSetting(k) && String(readEnvSetting(k)).trim());
    sendJson(res, 200, {
      ok: true,
      adminConfigured: admCfg.configured,
      systemHealth: {
        platform: {
          name: process.env.VERCEL ? 'vercel-serverless' : 'node-local',
          nodeVersion: process.version,
          isVercel: !!process.env.VERCEL
        },
        db: {
          driver: dbInfo.driver,
          postgresConfigured: !!dbInfo.postgresConfigured,
          persistentReady: !!dbInfo.persistentReady,
          usersCount: Number(dbInfo.usersCount || allUsers.length || 0)
        },
        loginAccessMode: policy.mode,
        codeRunner: {
          available: ['c', 'cpp', 'python', 'java', 'sql'],
          unavailable: ['javascript', 'php']
        },
        integrations: {
          databaseUrlConfigured: !!dbInfo.postgresConfigured,
          firebaseProjectId: getFirebaseProjectId(),
          adminConfigured: !!admCfg.configured,
          securityWordConfigured: isSecurityWordConfigured(),
          youtubeConfigured: hasEnv('YOUTUBE_API_KEY'),
          ocrConfigured: hasEnv('OCR_API_KEY'),
          blobConfigured: hasEnv('BLOB_READ_WRITE_TOKEN')
        }
      }
    });
    return true;
  }

  return false;
}

async function resolveAdminActorId(req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME];
  if (sid) {
    const s = await db.getSessionRow(sid).catch(() => null);
    if (s && s.role === 'admin' && Date.now() <= s.exp) {
      const cfg = getAdminConfigStatus({ admin: await db.getAuthMeta('admin_account', null) });
      return `admin:${cfg.username || s.email || DEFAULT_ADMIN_USERNAME}`;
    }
  }
  const adminRec = await db.getAuthMeta('admin_account', null);
  const cfg = getAdminConfigStatus({ admin: adminRec });
  return `admin:${cfg.username || DEFAULT_ADMIN_USERNAME}`;
}

async function handleAdminLoginAccessRoute(req, reqUrl, res, sendJson, isAdminAuthorized) {
  const pathname = reqUrl.pathname;
  if (
    pathname !== '/api/admin/login-access' &&
    pathname !== '/api/admin/login-access/policy' &&
    pathname !== '/api/admin/login-access/decision'
  ) {
    return false;
  }
  if (!isAdminAuthorized || !(await isAdminAuthorized(req))) {
    sendJson(res, 401, { ok: false, err: 'Admin authentication required.' });
    return true;
  }

  const formatReqRow = (r) => ({
    email: r.email,
    uid: r.uid || '',
    displayName: r.displayName || '',
    status: r.status || 'pending',
    requestedAt: Number(r.requestedAt || 0),
    requestedIst: r.requestedAt ? formatKolkataTime(r.requestedAt) : '',
    lastAttemptAt: Number(r.lastAttemptAt || r.requestedAt || 0),
    lastAttemptIst: r.lastAttemptAt ? formatKolkataTime(r.lastAttemptAt) : '',
    reviewedAt: r.reviewedAt ? Number(r.reviewedAt) : null,
    reviewedIst: r.reviewedAt ? formatKolkataTime(r.reviewedAt) : '',
    reviewedBy: r.reviewedBy || '',
    decisionNote: r.decisionNote || ''
  });
  const formatAuditRow = (a) => ({
    id: a.id,
    eventType: a.eventType,
    targetEmail: a.targetEmail || '',
    targetUid: a.targetUid || '',
    previousValue: a.previousValue || '',
    newValue: a.newValue || '',
    actorType: a.actorType || 'admin',
    actorId: a.actorId || '',
    note: a.note || '',
    createdAt: Number(a.createdAt || 0),
    createdIst: a.createdAt ? formatKolkataTime(a.createdAt) : ''
  });

  if (req.method === 'GET' && pathname === '/api/admin/login-access') {
    const [policy, rawReqs, rawAudit] = await Promise.all([
      getLoginAccessPolicy(),
      db.listPersonalAccessRequests(),
      db.listAccessAuditLog(100)
    ]);
    const requests = rawReqs.map(formatReqRow);
    const counts = {
      total: requests.length,
      pending: requests.filter(x => x.status === 'pending').length,
      approved: requests.filter(x => x.status === 'approved').length,
      rejected: requests.filter(x => x.status === 'rejected').length,
      revoked: requests.filter(x => x.status === 'revoked').length
    };
    sendJson(res, 200, {
      ok: true,
      policy,
      requests,
      counts,
      auditLog: rawAudit.map(formatAuditRow)
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/login-access/policy') {
    let body;
    try { body = await readJsonBody(req); } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const rawMode = String(body.mode || '').trim().toUpperCase();
    if (!VALID_LOGIN_ACCESS_MODES.has(rawMode)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_LOGIN_MODE', err: 'Unsupported login access mode.' });
      return true;
    }
    if (body.confirm !== true) {
      sendJson(res, 400, { ok: false, code: 'CONFIRMATION_REQUIRED', err: 'Explicit confirmation is required before changing the Student Login Access policy.' });
      return true;
    }
    if (rawMode === LOGIN_ACCESS_MODES.INSTITUTIONAL_AND_PERSONAL && body.acknowledgeUnrestricted !== true) {
      sendJson(res, 400, {
        ok: false,
        code: 'UNRESTRICTED_WARNING_ACK_REQUIRED',
        err: 'Acknowledge the security warning before enabling unrestricted personal email access.'
      });
      return true;
    }

    const current = await getLoginAccessPolicy();
    const prevMode = current.mode;
    const now = Date.now();
    const actorId = await resolveAdminActorId(req);
    const nextPolicy = {
      mode: rawMode,
      previousMode: prevMode,
      updatedAt: now,
      updatedBy: actorId
    };
    await db.setAuthMeta('login_access_policy', nextPolicy);
    if (rawMode === LOGIN_ACCESS_MODES.INSTITUTIONAL_ONLY) {
      // Immediately end active personal student sessions while preserving all student UIDs, progress, and records.
      await db.deleteNonInstitutionalStudentSessions();
    }
    await db.appendAccessAuditLog({
      eventType: 'policy_changed',
      previousValue: prevMode,
      newValue: rawMode,
      actorType: 'admin',
      actorId,
      note: String(body.note || '').trim().slice(0, 300) || `Login policy set to ${rawMode}`,
      createdAt: now
    });

    const [policy, rawReqs, rawAudit] = await Promise.all([
      getLoginAccessPolicy(),
      db.listPersonalAccessRequests(),
      db.listAccessAuditLog(100)
    ]);
    const requests = rawReqs.map(formatReqRow);
    sendJson(res, 200, {
      ok: true,
      policy,
      requests,
      counts: {
        total: requests.length,
        pending: requests.filter(x => x.status === 'pending').length,
        approved: requests.filter(x => x.status === 'approved').length,
        rejected: requests.filter(x => x.status === 'rejected').length,
        revoked: requests.filter(x => x.status === 'revoked').length
      },
      auditLog: rawAudit.map(formatAuditRow),
      message: `Student Login Access policy updated to ${rawMode} (existing pending requests were not auto-approved).`
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/admin/login-access/decision') {
    let body;
    try { body = await readJsonBody(req); } catch (e) {
      sendJson(res, 400, { ok: false, err: e.message || 'Bad JSON' });
      return true;
    }
    const targetEmail = String(body.email || '').trim().toLowerCase();
    const action = String(body.action || '').trim().toLowerCase();
    const note = String(body.note || '').trim().slice(0, 300);
    if (!isValidEmail(targetEmail)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_EMAIL', err: 'A valid target email address is required.' });
      return true;
    }
    if (isInstitutionalBitsathyEmail(targetEmail)) {
      sendJson(res, 400, { ok: false, code: 'INSTITUTIONAL_ACCOUNT', err: 'Institutional @bitsathy.ac.in accounts do not require personal approval.' });
      return true;
    }
    if (!['approve', 'reject', 'revoke'].includes(action)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_ACTION', err: 'Action must be approve, reject, or revoke.' });
      return true;
    }

    // Prevent self-approval if caller also holds a student session or matches admin email
    const existingReq = await db.getPersonalAccessRequest(targetEmail);
    const existingAuthUser = await db.getAuthUser(targetEmail);
    const callerStuSess = await getCookieStudentSessionOnly(req);
    const adminRec = await db.getAuthMeta('admin_account', null);
    const admCfg = getAdminConfigStatus({ admin: adminRec });
    const targetUid = (existingReq && existingReq.uid) || (existingAuthUser && existingAuthUser.uid) || '';
    if (
      (callerStuSess && (callerStuSess.email === targetEmail || (targetUid && callerStuSess.uid && callerStuSess.uid === targetUid))) ||
      (admCfg.email && admCfg.email === targetEmail)
    ) {
      sendJson(res, 403, { ok: false, code: 'SELF_APPROVAL_FORBIDDEN', err: 'Administrators cannot approve or manage their own student account.' });
      return true;
    }

    if ((action === 'approve' || action === 'reject') && !existingReq) {
      sendJson(res, 404, { ok: false, code: 'REQUEST_NOT_FOUND', err: 'Personal email access request not found.' });
      return true;
    }
    if (action === 'revoke' && !existingReq && !existingAuthUser) {
      sendJson(res, 404, { ok: false, code: 'USER_NOT_FOUND', err: 'No personal email request or account found for revocation.' });
      return true;
    }

    const now = Date.now();
    const actorId = await resolveAdminActorId(req);
    const prevStatus = existingReq ? existingReq.status : 'none';
    const nextStatus = action === 'approve' ? 'approved' : (action === 'reject' ? 'rejected' : 'revoked');

    const updatedReq = await db.upsertPersonalAccessRequest({
      email: targetEmail,
      uid: targetUid,
      displayName: (existingReq && existingReq.displayName) || (existingAuthUser && existingAuthUser.name) || '',
      status: nextStatus,
      requestedAt: (existingReq && existingReq.requestedAt) || now,
      lastAttemptAt: (existingReq && existingReq.lastAttemptAt) || now,
      reviewedAt: now,
      reviewedBy: actorId,
      decisionNote: note
    });

    if (action === 'reject' || action === 'revoke') {
      await db.deleteSessionsForEmail(targetEmail);
      if (targetUid) await db.deleteSessionsForUid(targetUid);
    }

    await db.appendAccessAuditLog({
      eventType: action === 'approve' ? 'approved' : (action === 'reject' ? 'rejected' : 'revoked'),
      targetEmail,
      targetUid,
      previousValue: prevStatus,
      newValue: nextStatus,
      actorType: 'admin',
      actorId,
      note: note || `${nextStatus} by ${actorId}`,
      createdAt: now
    });

    const [rawReqs, rawAudit] = await Promise.all([
      db.listPersonalAccessRequests(),
      db.listAccessAuditLog(100)
    ]);
    const requests = rawReqs.map(formatReqRow);
    sendJson(res, 200, {
      ok: true,
      request: formatReqRow(updatedReq),
      requests,
      counts: {
        total: requests.length,
        pending: requests.filter(x => x.status === 'pending').length,
        approved: requests.filter(x => x.status === 'approved').length,
        rejected: requests.filter(x => x.status === 'rejected').length,
        revoked: requests.filter(x => x.status === 'revoked').length
      },
      auditLog: rawAudit.map(formatAuditRow),
      message: action === 'approve'
        ? `Approved personal access for ${targetEmail}.`
        : (action === 'reject' ? `Rejected personal access request for ${targetEmail}.` : `Revoked personal access for ${targetEmail} and invalidated all active sessions (student progress preserved).`)
    });
    return true;
  }

  return false;
}

module.exports = {
  handleAuthRoute,
  handleAdminActivityRoute,
  handleAdminPasswordRoute,
  handleAdminCoreRoute,
  handleAdminLoginAccessRoute,
  checkAdminAuth,
  getAuthSession,
  getLoginAccessPolicy,
  LOGIN_ACCESS_MODES,
  readEnvSetting,
  initAuthStore,
  setupOwnerStudentAccount,
  verifyAdminPassword,
  hashPassword,
  verifyScryptHash,
  setAdminAccount,
  getFirebaseProjectId,
  verifyFirebaseIdToken,
  setFirebaseCertFetcherForTest,
  isInstitutionalBitsathyEmail,
  isPersonalGmailEmail,
  validateDisplayName,
  INSTITUTIONAL_EMAIL_ERROR_MESSAGE,
  isSecurityWordConfigured,
  checkSecurityWord,
  verifySecurityWord,
  validateAdminPasswordStrength,
  checkDistributedRateLimit,
  clearDistributedRateLimit
};
