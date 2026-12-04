const fs = require('fs');
const path = require('path');

const DATA_DIR = (process.env.DATA_DIR && process.env.DATA_DIR.trim())
  ? path.resolve(process.env.DATA_DIR.trim())
  : __dirname;

const SQLITE_PATH = path.join(DATA_DIR, 'gv-portal.sqlite');

function readEnvVal(key) {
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

const DATABASE_URL = readEnvVal('DATABASE_URL') || readEnvVal('POSTGRES_URL');

let mode = 'sqlite';
let pgPool = null;
let sqliteDb = null;
let initPromise = null;

function createSqliteDb() {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(SQLITE_PATH), { recursive: true });
  const db = new DatabaseSync(SQLITE_PATH);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
  return db;
}

async function execSql(sql, params = []) {
  if (mode === 'postgres') {
    await pgPool.query(sql, params);
    return;
  }
  const qSql = toSqlitePlaceholders(sql);
  sqliteDb.prepare(qSql).run(...params.map(normalizeParam));
}

async function getOne(sql, params = []) {
  if (mode === 'postgres') {
    const r = await pgPool.query(sql, params);
    return r.rows[0] || null;
  }
  const qSql = toSqlitePlaceholders(sql);
  return sqliteDb.prepare(qSql).get(...params.map(normalizeParam)) || null;
}

async function getAll(sql, params = []) {
  if (mode === 'postgres') {
    const r = await pgPool.query(sql, params);
    return r.rows || [];
  }
  const qSql = toSqlitePlaceholders(sql);
  return sqliteDb.prepare(qSql).all(...params.map(normalizeParam)) || [];
}

function toSqlitePlaceholders(sql) {
  return sql.replace(/\$\d+/g, '?');
}

function normalizeParam(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === undefined) return null;
  return v;
}

async function initSchema() {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS auth_users (
      email TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      created_at BIGINT NOT NULL,
      password_updated_at BIGINT,
      payload TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS auth_sessions (
      sid TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      remember INTEGER NOT NULL DEFAULT 0,
      exp BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS auth_admin_tokens (
      token TEXT PRIMARY KEY,
      exp BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS auth_fp_tokens (
      token TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      exp BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS auth_meta (
      key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS portal_users (
      email TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS portal_meta (
      key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS linux_users (
      email TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ipr_meta (
      key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ipr_attempts (
      id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      payload TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS apt_mcq_videos (
      video_id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`
  ];
  for (const stmt of ddl) {
    if (mode === 'postgres') {
      await pgPool.query(stmt);
    } else {
      sqliteDb.exec(stmt);
    }
  }
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return (parsed && typeof parsed === 'object') ? parsed : null;
  } catch (_) {
    return null;
  }
}

async function migrateExistingJsonStoresOnce() {
  const now = Date.now();

  // 1. Auth Store (DATA_DIR first, fallback __dirname)
  const authPaths = [...new Set([path.join(DATA_DIR, 'auth-store.json'), path.join(__dirname, 'auth-store.json')])];
  for (const ap of authPaths) {
    const authData = readJsonSafe(ap);
    if (!authData) continue;

    if (authData.users && typeof authData.users === 'object') {
      for (const [k, u] of Object.entries(authData.users)) {
        if (!u || typeof u !== 'object') continue;
        const email = String(u.email || k).trim().toLowerCase();
        const passwordHash = String(u.passwordHash || '').trim();
        if (!email || !passwordHash) continue;
        const normU = Object.assign({}, u, { email, passwordHash });
        await execSql(
          `INSERT INTO auth_users (email, name, password_hash, role, created_at, password_updated_at, payload)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (email) DO NOTHING`,
          [email, normU.name || email, passwordHash, normU.role || 'student', Number(normU.createdAt || now), normU.passwordUpdatedAt ? Number(normU.passwordUpdatedAt) : null, JSON.stringify(normU)]
        );
      }
    }
    if (authData.sessions && typeof authData.sessions === 'object') {
      for (const [sid, s] of Object.entries(authData.sessions)) {
        if (!s || !s.email || !Number.isFinite(s.exp) || s.exp < now) continue;
        await execSql(
          `INSERT INTO auth_sessions (sid, email, name, role, remember, exp)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (sid) DO NOTHING`,
          [sid, String(s.email).toLowerCase(), s.name || s.email, s.role || 'student', s.remember ? 1 : 0, Number(s.exp)]
        );
      }
    }
    if (authData.admin && typeof authData.admin === 'object' && authData.admin.passwordHash) {
      await execSql(
        `INSERT INTO auth_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
        ['admin_account', JSON.stringify(authData.admin), now]
      );
    }
    if (Array.isArray(authData.registrationNotifications) && authData.registrationNotifications.length) {
      await execSql(
        `INSERT INTO auth_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
        ['registration_notifications', JSON.stringify(authData.registrationNotifications.slice(0, 200)), now]
      );
    }
    if (Array.isArray(authData.loginActivity) && authData.loginActivity.length) {
      await execSql(
        `INSERT INTO auth_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
        ['login_activity', JSON.stringify(authData.loginActivity.slice(0, 200)), now]
      );
    }
  }

  // 2. Portal Store
  const portalPaths = [...new Set([path.join(DATA_DIR, 'portal-store.json'), path.join(__dirname, 'portal-store.json')])];
  for (const pp of portalPaths) {
    const pData = readJsonSafe(pp);
    if (!pData) continue;

    if (pData.users && typeof pData.users === 'object') {
      for (const [rawKey, u] of Object.entries(pData.users)) {
        if (!u || typeof u !== 'object') continue;
        const email = String(rawKey).trim().toLowerCase();
        await execSql(
          `INSERT INTO portal_users (email, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
          [email, JSON.stringify(u), now]
        );
      }
    }
    if (pData.settings && typeof pData.settings === 'object') {
      await execSql(
        `INSERT INTO portal_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
        ['settings', JSON.stringify(pData.settings), now]
      );
    }
    if (pData.managedContent && typeof pData.managedContent === 'object') {
      await execSql(
        `INSERT INTO portal_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
        ['managed_content', JSON.stringify(pData.managedContent), now]
      );
    }
  }

  // 3. Planner / Linux Store
  const plannerPaths = [...new Set([path.join(DATA_DIR, 'planner-store.json'), path.join(__dirname, 'planner-store.json')])];
  for (const plp of plannerPaths) {
    const plData = readJsonSafe(plp);
    if (!plData || !plData.users || typeof plData.users !== 'object') continue;
    for (const [rawKey, rec] of Object.entries(plData.users)) {
      if (!rec || typeof rec !== 'object') continue;
      const email = String(rawKey).trim().toLowerCase();
      await execSql(
        `INSERT INTO linux_users (email, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
        [email, JSON.stringify(rec), now]
      );
    }
  }

  // 4. IPR Store
  const iprPaths = [...new Set([path.join(DATA_DIR, 'ipr-store.json'), path.join(__dirname, 'ipr-store.json')])];
  for (const ip of iprPaths) {
    const iprData = readJsonSafe(ip);
    if (!iprData) continue;
    if (iprData.answerKey && typeof iprData.answerKey === 'object') {
      await execSql(
        `INSERT INTO ipr_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
        ['answer_key', JSON.stringify({ version: iprData.version || 2, answerKey: iprData.answerKey }), now]
      );
    }
    if (Array.isArray(iprData.attempts)) {
      for (const att of iprData.attempts) {
        if (!att || !att.id) continue;
        await execSql(
          `INSERT INTO ipr_attempts (id, user_email, created_at, payload) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
          [String(att.id), String(att.user || 'student').trim().toLowerCase(), Number(att.at || now), JSON.stringify(att)]
        );
      }
    }
  }

  // 5. If running PostgreSQL, non-destructively migrate any existing SQLite records (ON CONFLICT DO NOTHING)
  if (mode === 'postgres') {
    const sqliteCandidates = [...new Set([path.join(DATA_DIR, 'gv-portal.sqlite'), path.join(__dirname, 'gv-portal.sqlite')])];
    for (const sp of sqliteCandidates) {
      if (!fs.existsSync(sp)) continue;
      let srcDb = null;
      try {
        const { DatabaseSync } = require('node:sqlite');
        srcDb = new DatabaseSync(sp, { readOnly: true });
        const hasTable = (tbl) => !!srcDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(tbl);
        if (hasTable('auth_users')) {
          for (const r of srcDb.prepare('SELECT email, name, password_hash, role, created_at, password_updated_at, payload FROM auth_users').all()) {
            const email = String(r.email || '').trim().toLowerCase();
            if (!email || !r.password_hash) continue;
            await execSql(
              `INSERT INTO auth_users (email, name, password_hash, role, created_at, password_updated_at, payload)
               VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (email) DO NOTHING`,
              [email, r.name || email, r.password_hash, r.role || 'student', Number(r.created_at || now), r.password_updated_at ? Number(r.password_updated_at) : null, r.payload]
            );
          }
        }
        if (hasTable('auth_meta')) {
          for (const r of srcDb.prepare('SELECT key, payload, updated_at FROM auth_meta').all()) {
            await execSql(
              `INSERT INTO auth_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
              [r.key, r.payload, Number(r.updated_at || now)]
            );
          }
        }
        if (hasTable('portal_users')) {
          for (const r of srcDb.prepare('SELECT email, payload, updated_at FROM portal_users').all()) {
            const email = String(r.email || '').trim().toLowerCase();
            if (!email) continue;
            await execSql(
              `INSERT INTO portal_users (email, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
              [email, r.payload, Number(r.updated_at || now)]
            );
          }
        }
        if (hasTable('portal_meta')) {
          for (const r of srcDb.prepare('SELECT key, payload, updated_at FROM portal_meta').all()) {
            await execSql(
              `INSERT INTO portal_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
              [r.key, r.payload, Number(r.updated_at || now)]
            );
          }
        }
        if (hasTable('linux_users')) {
          for (const r of srcDb.prepare('SELECT email, payload, updated_at FROM linux_users').all()) {
            const email = String(r.email || '').trim().toLowerCase();
            if (!email) continue;
            await execSql(
              `INSERT INTO linux_users (email, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
              [email, r.payload, Number(r.updated_at || now)]
            );
          }
        }
        if (hasTable('ipr_meta')) {
          for (const r of srcDb.prepare('SELECT key, payload, updated_at FROM ipr_meta').all()) {
            await execSql(
              `INSERT INTO ipr_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING`,
              [r.key, r.payload, Number(r.updated_at || now)]
            );
          }
        }
        if (hasTable('ipr_attempts')) {
          for (const r of srcDb.prepare('SELECT id, user_email, created_at, payload FROM ipr_attempts').all()) {
            await execSql(
              `INSERT INTO ipr_attempts (id, user_email, created_at, payload) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
              [r.id, String(r.user_email || 'student').trim().toLowerCase(), Number(r.created_at || now), r.payload]
            );
          }
        }
        if (hasTable('apt_mcq_videos')) {
          for (const r of srcDb.prepare('SELECT video_id, payload, updated_at FROM apt_mcq_videos').all()) {
            await execSql(
              `INSERT INTO apt_mcq_videos (video_id, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (video_id) DO NOTHING`,
              [r.video_id, r.payload, Number(r.updated_at || now)]
            );
          }
        }
      } catch (err) {
        console.error('[DB MIGRATION WARN] SQLite->Postgres migration error:', err.message);
      } finally {
        if (srcDb) { try { srcDb.close(); } catch (_) { } }
      }
    }
  }
}

async function getDbInfoRaw() {
  const row = await getOne('SELECT COUNT(*) AS cnt FROM auth_users');
  const usersCount = Number((row && row.cnt) || 0);
  return {
    driver: mode,
    sqlitePath: mode === 'sqlite' ? SQLITE_PATH : null,
    postgresConfigured: mode === 'postgres',
    renderPersistentReady: mode === 'postgres' || !!(process.env.DATA_DIR && process.env.DATA_DIR.trim()),
    usersCount
  };
}

async function initCentralDb() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (DATABASE_URL) {
      const { Pool } = require('pg');
      const isLocalPg = /localhost|127\.0\.0\.1/i.test(DATABASE_URL);
      pgPool = new Pool({
        connectionString: DATABASE_URL,
        ssl: isLocalPg ? false : { rejectUnauthorized: false }
      });
      await pgPool.query('SELECT 1');
      mode = 'postgres';
    } else {
      sqliteDb = createSqliteDb();
      mode = 'sqlite';
    }
    await initSchema();
    await migrateExistingJsonStoresOnce();
    return getDbInfoRaw();
  })().catch((err) => {
    initPromise = null;
    throw err;
  });
  return initPromise;
}

async function ensureDbReady() {
  if (!initPromise) await initCentralDb();
  else await initPromise;
}

async function getDbInfo() {
  await ensureDbReady();
  return getDbInfoRaw();
}

// ===== Auth Repository =====
async function getAuthUser(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  if (!key) return null;
  const row = await getOne('SELECT email, name, password_hash, role, created_at, password_updated_at, payload FROM auth_users WHERE LOWER(TRIM(email)) = $1 LIMIT 1', [key]);
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.payload);
    if (parsed && typeof parsed === 'object') {
      if (!parsed.passwordHash && row.password_hash) parsed.passwordHash = row.password_hash;
      if (!parsed.email) parsed.email = String(row.email || key).trim().toLowerCase();
      return parsed;
    }
  } catch (_) { }
  if (row.password_hash) {
    return {
      email: String(row.email || key).trim().toLowerCase(),
      name: row.name || key,
      passwordHash: row.password_hash,
      role: row.role || 'student',
      createdAt: Number(row.created_at || Date.now()),
      passwordUpdatedAt: row.password_updated_at ? Number(row.password_updated_at) : undefined
    };
  }
  return null;
}

async function getAllAuthUsers() {
  await ensureDbReady();
  const rows = await getAll('SELECT payload FROM auth_users ORDER BY created_at DESC');
  return rows.map(r => { try { return JSON.parse(r.payload); } catch (_) { return null; } }).filter(Boolean);
}

async function upsertAuthUser(userRec) {
  await ensureDbReady();
  const email = String(userRec.email || '').trim().toLowerCase();
  const normRec = Object.assign({}, userRec, { email });
  await execSql(
    `INSERT INTO auth_users (email, name, password_hash, role, created_at, password_updated_at, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (email) DO UPDATE SET
       name = EXCLUDED.name,
       password_hash = EXCLUDED.password_hash,
       role = EXCLUDED.role,
       password_updated_at = EXCLUDED.password_updated_at,
       payload = EXCLUDED.payload`,
    [email, normRec.name || email, normRec.passwordHash, normRec.role || 'student', Number(normRec.createdAt || Date.now()), normRec.passwordUpdatedAt ? Number(normRec.passwordUpdatedAt) : null, JSON.stringify(normRec)]
  );
  return normRec;
}

async function getSessionRow(sid) {
  await ensureDbReady();
  if (!sid) return null;
  const row = await getOne('SELECT sid, email, name, role, remember, exp FROM auth_sessions WHERE sid = $1', [sid]);
  if (!row) return null;
  return {
    sid: row.sid,
    email: row.email,
    name: row.name,
    role: row.role,
    remember: !!row.remember,
    exp: Number(row.exp)
  };
}

async function createSessionRow(sessObj) {
  await ensureDbReady();
  await execSql(
    `INSERT INTO auth_sessions (sid, email, name, role, remember, exp)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (sid) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, role = EXCLUDED.role, remember = EXCLUDED.remember, exp = EXCLUDED.exp`,
    [sessObj.sid, String(sessObj.email).toLowerCase(), sessObj.name, sessObj.role, sessObj.remember ? 1 : 0, Number(sessObj.exp)]
  );
}

async function deleteSessionRow(sid) {
  await ensureDbReady();
  if (!sid) return;
  await execSql('DELETE FROM auth_sessions WHERE sid = $1', [sid]);
}

async function deleteSessionsForEmail(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql('DELETE FROM auth_sessions WHERE email = $1', [key]);
}

async function pruneExpiredSessions() {
  await ensureDbReady();
  await execSql('DELETE FROM auth_sessions WHERE exp < $1', [Date.now()]);
}

async function getAuthMeta(key, defaultVal) {
  await ensureDbReady();
  const row = await getOne('SELECT payload FROM auth_meta WHERE key = $1', [key]);
  if (!row) return defaultVal;
  try { return JSON.parse(row.payload); } catch (_) { return defaultVal; }
}

async function setAuthMeta(key, val) {
  await ensureDbReady();
  await execSql(
    `INSERT INTO auth_meta (key, payload, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [key, JSON.stringify(val), Date.now()]
  );
}

// ===== Admin Token Repository =====
async function setAdminTokenRow(token, exp) {
  await ensureDbReady();
  await execSql('DELETE FROM auth_admin_tokens WHERE exp < $1', [Date.now()]);
  await execSql(
    `INSERT INTO auth_admin_tokens (token, exp) VALUES ($1, $2)
     ON CONFLICT (token) DO UPDATE SET exp = EXCLUDED.exp`,
    [token, Number(exp)]
  );
}

async function getAdminTokenRow(token) {
  await ensureDbReady();
  if (!token) return null;
  const row = await getOne('SELECT token, exp FROM auth_admin_tokens WHERE token = $1', [token]);
  if (!row) return null;
  if (Date.now() > Number(row.exp)) {
    await execSql('DELETE FROM auth_admin_tokens WHERE token = $1', [token]);
    return null;
  }
  return { token: row.token, exp: Number(row.exp) };
}

async function deleteAdminTokenRow(token) {
  await ensureDbReady();
  if (!token) return;
  await execSql('DELETE FROM auth_admin_tokens WHERE token = $1', [token]);
}

async function createFpTokenRow(token, email, exp) {
  await ensureDbReady();
  await execSql('DELETE FROM auth_fp_tokens WHERE exp < $1', [Date.now()]);
  await execSql(
    `INSERT INTO auth_fp_tokens (token, email, exp) VALUES ($1, $2, $3)
     ON CONFLICT (token) DO UPDATE SET email = EXCLUDED.email, exp = EXCLUDED.exp`,
    [token, String(email || '').trim().toLowerCase(), Number(exp)]
  );
}

async function consumeFpTokenRow(token, email) {
  await ensureDbReady();
  if (!token || !email) return false;
  const key = String(email).trim().toLowerCase();
  const row = await getOne('SELECT token, email, exp FROM auth_fp_tokens WHERE token = $1', [token]);
  if (!row) return false;
  await execSql('DELETE FROM auth_fp_tokens WHERE token = $1', [token]);
  if (Date.now() > Number(row.exp)) return false;
  return String(row.email).trim().toLowerCase() === key;
}

// ===== Portal Repository =====
async function getPortalMeta(key, defaultVal) {
  await ensureDbReady();
  const row = await getOne('SELECT payload FROM portal_meta WHERE key = $1', [key]);
  if (!row) return defaultVal;
  try { return JSON.parse(row.payload); } catch (_) { return defaultVal; }
}

async function setPortalMeta(key, val) {
  await ensureDbReady();
  await execSql(
    `INSERT INTO portal_meta (key, payload, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [key, JSON.stringify(val), Date.now()]
  );
}

async function getPortalUser(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const row = await getOne('SELECT payload FROM portal_users WHERE LOWER(TRIM(email)) = $1 LIMIT 1', [key]);
  if (!row) return null;
  try { return JSON.parse(row.payload); } catch (_) { return null; }
}

async function savePortalUser(email, payload) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql(
    `INSERT INTO portal_users (email, payload, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [key, JSON.stringify(payload), Date.now()]
  );
}

async function getAllPortalUsersMap() {
  await ensureDbReady();
  const rows = await getAll('SELECT email, payload FROM portal_users');
  const out = {};
  for (const r of rows) {
    try { out[r.email] = JSON.parse(r.payload); } catch (_) { }
  }
  return out;
}

// ===== Linux / Planner Repository =====
async function getLinuxUser(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const row = await getOne('SELECT payload FROM linux_users WHERE LOWER(TRIM(email)) = $1 LIMIT 1', [key]);
  if (!row) return null;
  try { return JSON.parse(row.payload); } catch (_) { return null; }
}

async function saveLinuxUser(email, payload) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql(
    `INSERT INTO linux_users (email, payload, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [key, JSON.stringify(payload), Date.now()]
  );
}

// ===== IPR Repository =====
async function getIprAnswerKeyRecord() {
  await ensureDbReady();
  const row = await getOne('SELECT payload FROM ipr_meta WHERE key = $1', ['answer_key']);
  if (!row) return null;
  try { return JSON.parse(row.payload); } catch (_) { return null; }
}

async function saveIprAnswerKeyRecord(obj) {
  await ensureDbReady();
  await execSql(
    `INSERT INTO ipr_meta (key, payload, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    ['answer_key', JSON.stringify(obj), Date.now()]
  );
}

async function insertIprAttempt(att) {
  await ensureDbReady();
  await execSql(
    `INSERT INTO ipr_attempts (id, user_email, created_at, payload) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload`,
    [String(att.id), String(att.user || 'student').trim().toLowerCase(), Number(att.at || Date.now()), JSON.stringify(att)]
  );
}

async function getAllIprAttempts() {
  await ensureDbReady();
  const rows = await getAll('SELECT payload FROM ipr_attempts ORDER BY created_at ASC');
  return rows.map(r => { try { return JSON.parse(r.payload); } catch (_) { return null; } }).filter(Boolean);
}

async function getIprAttemptsForUser(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const rows = await getAll('SELECT payload FROM ipr_attempts WHERE user_email = $1 ORDER BY created_at DESC', [key]);
  return rows.map(r => { try { return JSON.parse(r.payload); } catch (_) { return null; } }).filter(Boolean);
}

// ===== Aptitude Video MCQ Repository =====
async function getAllAptMcqVideosMap() {
  await ensureDbReady();
  const rows = await getAll('SELECT video_id, payload FROM apt_mcq_videos');
  const out = {};
  for (const r of rows) {
    try { out[r.video_id] = JSON.parse(r.payload); } catch (_) { }
  }
  return out;
}

async function saveAptMcqVideo(videoId, rec) {
  await ensureDbReady();
  await execSql(
    `INSERT INTO apt_mcq_videos (video_id, payload, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT (video_id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [String(videoId), JSON.stringify(rec), Date.now()]
  );
}

async function seedAptMcqVideosIfEmpty(videosObj) {
  await ensureDbReady();
  const cntRow = await getOne('SELECT COUNT(*) AS cnt FROM apt_mcq_videos');
  if (Number((cntRow && cntRow.cnt) || 0) > 0) return;
  const now = Date.now();
  for (const [vid, rec] of Object.entries(videosObj || {})) {
    await execSql(
      `INSERT INTO apt_mcq_videos (video_id, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (video_id) DO NOTHING`,
      [String(vid), JSON.stringify(rec), now]
    );
  }
}

module.exports = {
  DATA_DIR,
  SQLITE_PATH,
  initCentralDb,
  getDbInfo,
  getAuthUser,
  getAllAuthUsers,
  upsertAuthUser,
  getSessionRow,
  createSessionRow,
  deleteSessionRow,
  deleteSessionsForEmail,
  pruneExpiredSessions,
  getAuthMeta,
  setAuthMeta,
  setAdminTokenRow,
  getAdminTokenRow,
  deleteAdminTokenRow,
  createFpTokenRow,
  consumeFpTokenRow,
  getPortalMeta,
  setPortalMeta,
  getPortalUser,
  savePortalUser,
  getAllPortalUsersMap,
  getLinuxUser,
  saveLinuxUser,
  getIprAnswerKeyRecord,
  saveIprAnswerKeyRecord,
  insertIprAttempt,
  getAllIprAttempts,
  getIprAttemptsForUser,
  getAllAptMcqVideosMap,
  saveAptMcqVideo,
  seedAptMcqVideosIfEmpty
};
