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
    `CREATE TABLE IF NOT EXISTS apt_mcq_videos (
      video_id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS portal_notifications (
      id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL,
      category TEXT NOT NULL,
      dedup_key TEXT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      meta TEXT,
      created_at BIGINT NOT NULL,
      due_at BIGINT,
      read_at BIGINT,
      dismissed_at BIGINT
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_user_dedup ON portal_notifications (user_email, dedup_key)`,
    `CREATE INDEX IF NOT EXISTS idx_notif_user_read_created ON portal_notifications (user_email, read_at, created_at)`,
    `CREATE TABLE IF NOT EXISTS portal_reminder_prefs (
      user_email TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS study_targets (
      id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      track_type TEXT NOT NULL DEFAULT 'personal',
      level_topic TEXT NOT NULL DEFAULT '',
      unit_type TEXT NOT NULL DEFAULT 'tasks',
      planned_qty REAL NOT NULL DEFAULT 1,
      completed_qty REAL NOT NULL DEFAULT 0,
      carry_forward_qty REAL NOT NULL DEFAULT 0,
      new_planned_qty REAL NOT NULL DEFAULT 1,
      time_spent_min INTEGER NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      target_date TEXT NOT NULL DEFAULT '',
      original_date TEXT NOT NULL DEFAULT '',
      completed_date TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'not_started',
      remarks TEXT NOT NULL DEFAULT '',
      meta TEXT,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_study_targets_user_date ON study_targets (user_email, target_date)`,
    `CREATE INDEX IF NOT EXISTS idx_study_targets_user_status ON study_targets (user_email, status)`,
    `CREATE TABLE IF NOT EXISTS study_subjects (
      id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'personal',
      created_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_study_subjects_user ON study_subjects (user_email)`,
    `CREATE TABLE IF NOT EXISTS study_roadmap_items (
      id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL,
      section TEXT NOT NULL,
      subject TEXT NOT NULL,
      target_label TEXT NOT NULL,
      official_deadline TEXT NOT NULL,
      personal_deadline TEXT NOT NULL DEFAULT '',
      conflict_note TEXT NOT NULL DEFAULT '',
      applicable INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'not_started',
      progress_pct INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      completed_date TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_study_roadmap_user_sec ON study_roadmap_items (user_email, section, official_deadline)`,
    `CREATE TABLE IF NOT EXISTS dsa_progress (
      user_email TEXT NOT NULL,
      level_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (user_email, level_id)
    )`,
    `CREATE TABLE IF NOT EXISTS trainer_daily_logs (
      id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL,
      date_key TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_trainer_user_date ON trainer_daily_logs (user_email, date_key)`,
    `CREATE TABLE IF NOT EXISTS trainer_solved_questions (
      user_email TEXT NOT NULL,
      topic_key TEXT NOT NULL,
      question_key TEXT NOT NULL,
      correct INTEGER NOT NULL DEFAULT 0,
      attempted_at BIGINT NOT NULL,
      PRIMARY KEY (user_email, topic_key, question_key)
    )`
  ];
  for (const stmt of ddl) {
    if (mode === 'postgres') {
      await pgPool.query(stmt);
    } else {
      sqliteDb.exec(stmt);
    }
  }
  // Remove deprecated IPR database tables after pre-removal backup
  const cleanupStmts = ['DROP TABLE IF EXISTS ipr_attempts', 'DROP TABLE IF EXISTS ipr_meta'];
  for (const stmt of cleanupStmts) {
    if (mode === 'postgres') {
      await pgPool.query(stmt);
    } else {
      sqliteDb.exec(stmt);
    }
  }
  // Safe additive migration on pre-existing portal_notifications tables
  if (mode === 'postgres') {
    await pgPool.query('ALTER TABLE portal_notifications ADD COLUMN IF NOT EXISTS dismissed_at BIGINT');
  } else {
    const cols = sqliteDb.prepare("PRAGMA table_info('portal_notifications')").all().map(c => c.name);
    if (!cols.includes('dismissed_at')) {
      sqliteDb.exec('ALTER TABLE portal_notifications ADD COLUMN dismissed_at BIGINT');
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

  // 4. If running PostgreSQL, non-destructively migrate any existing SQLite records (ON CONFLICT DO NOTHING)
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
  if ((normRec.role || 'student') === 'student') {
    await setAuthMeta('single_student_lock', {
      locked: true,
      email,
      name: normRec.name || email,
      registeredAt: Number(normRec.createdAt || Date.now())
    });
  }
  return normRec;
}

async function getRegistrationStatus() {
  await ensureDbReady();
  const cntRow = await getOne("SELECT COUNT(*) AS cnt FROM auth_users WHERE LOWER(role) = 'student'");
  const firstRow = await getOne("SELECT email, name, created_at FROM auth_users WHERE LOWER(role) = 'student' ORDER BY created_at ASC LIMIT 1");
  const lockMeta = await getAuthMeta('single_student_lock', null);
  const studentCount = Number((cntRow && cntRow.cnt) || 0);
  const locked = !!(lockMeta && lockMeta.locked) || studentCount >= 1;
  return {
    registrationOpen: !locked && studentCount === 0,
    locked,
    studentCount,
    singleStudentEmail: (firstRow && String(firstRow.email).trim().toLowerCase()) || (lockMeta && lockMeta.email) || ''
  };
}

async function registerFirstStudentAtomic(userRec) {
  await ensureDbReady();
  const email = String(userRec.email || '').trim().toLowerCase();
  const createdAt = Number(userRec.createdAt || Date.now());
  const normRec = Object.assign({}, userRec, { email, role: 'student', createdAt });
  const lockPayload = JSON.stringify({ locked: true, email, name: normRec.name || email, registeredAt: createdAt });
  const userPayload = JSON.stringify(normRec);

  if (mode === 'postgres') {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(9172601)');
      const lockRes = await client.query("SELECT payload FROM auth_meta WHERE key = 'single_student_lock'");
      let metaLocked = false;
      if (lockRes.rows[0]) {
        try { metaLocked = !!JSON.parse(lockRes.rows[0].payload).locked; } catch (_) { metaLocked = true; }
      }
      const cntRes = await client.query("SELECT COUNT(*) AS cnt FROM auth_users WHERE LOWER(role) = 'student'");
      const studentCount = Number((cntRes.rows[0] && cntRes.rows[0].cnt) || 0);
      if (metaLocked || studentCount > 0) {
        await client.query('ROLLBACK');
        return { ok: false, code: 'REGISTRATION_CLOSED' };
      }
      await client.query(
        `INSERT INTO auth_users (email, name, password_hash, role, created_at, password_updated_at, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [email, normRec.name || email, normRec.passwordHash, 'student', createdAt, null, userPayload]
      );
      await client.query(
        `INSERT INTO auth_meta (key, payload, updated_at) VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
        ['single_student_lock', lockPayload, createdAt]
      );
      await client.query('COMMIT');
      return { ok: true, user: normRec };
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (_) { }
      if (err && err.code === '23505') return { ok: false, code: 'REGISTRATION_CLOSED' };
      throw err;
    } finally {
      client.release();
    }
  }

  sqliteDb.exec('BEGIN IMMEDIATE');
  try {
    const lockRow = sqliteDb.prepare("SELECT payload FROM auth_meta WHERE key = 'single_student_lock'").get();
    let metaLocked = false;
    if (lockRow) {
      try { metaLocked = !!JSON.parse(lockRow.payload).locked; } catch (_) { metaLocked = true; }
    }
    const cntRow = sqliteDb.prepare("SELECT COUNT(*) AS cnt FROM auth_users WHERE LOWER(role) = 'student'").get();
    const studentCount = Number((cntRow && cntRow.cnt) || 0);
    if (metaLocked || studentCount > 0) {
      sqliteDb.exec('ROLLBACK');
      return { ok: false, code: 'REGISTRATION_CLOSED' };
    }
    sqliteDb.prepare(
      `INSERT INTO auth_users (email, name, password_hash, role, created_at, password_updated_at, payload)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(email, normRec.name || email, normRec.passwordHash, 'student', createdAt, null, userPayload);
    sqliteDb.prepare(
      `INSERT INTO auth_meta (key, payload, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`
    ).run('single_student_lock', lockPayload, createdAt);
    sqliteDb.exec('COMMIT');
    return { ok: true, user: normRec };
  } catch (err) {
    try { sqliteDb.exec('ROLLBACK'); } catch (_) { }
    if (err && /CONSTRAINT|UNIQUE/i.test(String(err.message || ''))) {
      return { ok: false, code: 'REGISTRATION_CLOSED' };
    }
    throw err;
  }
}

async function clearHistoricalActivityMeta() {
  await ensureDbReady();
  await execSql("DELETE FROM auth_meta WHERE key IN ('login_activity', 'registration_notifications')");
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

async function deleteAllAdminTokensExcept(keepToken) {
  await ensureDbReady();
  if (keepToken) {
    await execSql('DELETE FROM auth_admin_tokens WHERE token <> $1', [keepToken]);
  } else {
    await execSql('DELETE FROM auth_admin_tokens');
  }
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

// ===== DSA Progress & Personal AI Teacher Repositories =====
async function getDsaProgressMap(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  if (!key) return {};
  const rows = await getAll('SELECT level_id, payload FROM dsa_progress WHERE LOWER(TRIM(user_email)) = $1', [key]);
  const out = {};
  for (const r of rows) {
    try { out[r.level_id] = JSON.parse(r.payload); } catch (_) { }
  }
  return out;
}

async function saveDsaLevelProgress(email, levelId, payload) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql(
    `INSERT INTO dsa_progress (user_email, level_id, payload, updated_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_email, level_id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [key, String(levelId), JSON.stringify(payload), Date.now()]
  );
}

async function getTrainerDailyLog(email, dateKey) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const row = await getOne('SELECT id, payload FROM trainer_daily_logs WHERE LOWER(TRIM(user_email)) = $1 AND date_key = $2 LIMIT 1', [key, String(dateKey)]);
  if (!row) return null;
  try { return JSON.parse(row.payload); } catch (_) { return null; }
}

async function saveTrainerDailyLog(email, dateKey, payload) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const dk = String(dateKey);
  const id = `trl_${key}_${dk}`;
  await execSql(
    `INSERT INTO trainer_daily_logs (id, user_email, date_key, payload, updated_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_email, date_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [id, key, dk, JSON.stringify(payload), Date.now()]
  );
  return payload;
}

async function getTrainerDailyLogsRange(email, limit = 60) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const rows = await getAll(
    `SELECT date_key, payload FROM trainer_daily_logs WHERE LOWER(TRIM(user_email)) = $1 ORDER BY date_key DESC LIMIT $2`,
    [key, Number(limit || 60)]
  );
  return rows.map(r => { try { return JSON.parse(r.payload); } catch (_) { return null; } }).filter(Boolean);
}

async function getTrainerSolvedQuestions(email, topicKey) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const rows = topicKey
    ? await getAll('SELECT topic_key, question_key, correct, attempted_at FROM trainer_solved_questions WHERE LOWER(TRIM(user_email)) = $1 AND topic_key = $2', [key, String(topicKey)])
    : await getAll('SELECT topic_key, question_key, correct, attempted_at FROM trainer_solved_questions WHERE LOWER(TRIM(user_email)) = $1', [key]);
  return rows.map(r => ({ topicKey: r.topic_key, questionKey: r.question_key, correct: !!r.correct, attemptedAt: Number(r.attempted_at || 0) }));
}

async function markTrainerQuestionsSolved(email, topicKey, entries) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const now = Date.now();
  for (const ent of (entries || [])) {
    if (!ent || !ent.questionKey) continue;
    await execSql(
      `INSERT INTO trainer_solved_questions (user_email, topic_key, question_key, correct, attempted_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_email, topic_key, question_key) DO UPDATE SET correct = EXCLUDED.correct, attempted_at = EXCLUDED.attempted_at`,
      [key, String(topicKey), String(ent.questionKey), ent.correct ? 1 : 0, now]
    );
  }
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

// ===== Notifications & Reminders Repository =====
async function upsertNotificationRow({ id, userEmail, category, dedupKey = null, title, body, meta = null, createdAt = Date.now(), dueAt = null, updateIfPresent = false }) {
  await ensureDbReady();
  const email = String(userEmail || '').trim().toLowerCase();
  if (!email || !title) return null;
  const nid = String(id);
  const metaStr = meta ? JSON.stringify(meta) : null;
  if (dedupKey) {
    if (updateIfPresent) {
      await execSql(
        `INSERT INTO portal_notifications (id, user_email, category, dedup_key, title, body, meta, created_at, due_at, read_at, dismissed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, NULL)
         ON CONFLICT (user_email, dedup_key) DO UPDATE SET
           category = EXCLUDED.category,
           title = EXCLUDED.title,
           body = EXCLUDED.body,
           meta = EXCLUDED.meta,
           due_at = EXCLUDED.due_at
         WHERE portal_notifications.dismissed_at IS NULL`,
        [nid, email, String(category || 'reminder'), String(dedupKey), String(title), String(body || ''), metaStr, Number(createdAt), dueAt ? Number(dueAt) : null]
      );
    } else {
      await execSql(
        `INSERT INTO portal_notifications (id, user_email, category, dedup_key, title, body, meta, created_at, due_at, read_at, dismissed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, NULL)
         ON CONFLICT (user_email, dedup_key) DO NOTHING`,
        [nid, email, String(category || 'reminder'), String(dedupKey), String(title), String(body || ''), metaStr, Number(createdAt), dueAt ? Number(dueAt) : null]
      );
    }
  } else {
    await execSql(
      `INSERT INTO portal_notifications (id, user_email, category, dedup_key, title, body, meta, created_at, due_at, read_at, dismissed_at)
       VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, $8, NULL, NULL)`,
      [nid, email, String(category || 'reminder'), String(title), String(body || ''), metaStr, Number(createdAt), dueAt ? Number(dueAt) : null]
    );
  }
  return nid;
}

async function getNotificationsForUser(email, limit = 100) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  if (!key) return [];
  const rows = await getAll(
    `SELECT id, user_email, category, dedup_key, title, body, meta, created_at, due_at, read_at
     FROM portal_notifications
     WHERE LOWER(TRIM(user_email)) = $1 AND dismissed_at IS NULL
     ORDER BY created_at DESC
     LIMIT $2`,
    [key, Number(limit || 100)]
  );
  return rows.map(r => {
    let parsedMeta = null;
    if (r.meta) { try { parsedMeta = JSON.parse(r.meta); } catch (_) { } }
    return {
      id: r.id,
      userEmail: r.user_email,
      category: r.category,
      dedupKey: r.dedup_key || null,
      title: r.title,
      body: r.body,
      meta: parsedMeta,
      createdAt: Number(r.created_at),
      dueAt: r.due_at ? Number(r.due_at) : null,
      readAt: r.read_at ? Number(r.read_at) : null,
      read: !!r.read_at
    };
  });
}

async function markNotificationRead(email, id) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql(
    `UPDATE portal_notifications SET read_at = $1 WHERE LOWER(TRIM(user_email)) = $2 AND id = $3 AND read_at IS NULL`,
    [Date.now(), key, String(id)]
  );
}

async function markAllNotificationsRead(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql(
    `UPDATE portal_notifications SET read_at = $1 WHERE LOWER(TRIM(user_email)) = $2 AND read_at IS NULL AND dismissed_at IS NULL`,
    [Date.now(), key]
  );
}

async function dismissNotificationById(email, id) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const now = Date.now();
  await execSql(
    `UPDATE portal_notifications SET dismissed_at = $1, read_at = COALESCE(read_at, $2) WHERE LOWER(TRIM(user_email)) = $3 AND id = $4`,
    [now, now, key, String(id)]
  );
}

async function dismissAllNotifications(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const now = Date.now();
  await execSql(
    `UPDATE portal_notifications SET dismissed_at = $1, read_at = COALESCE(read_at, $2) WHERE LOWER(TRIM(user_email)) = $3 AND dismissed_at IS NULL`,
    [now, now, key]
  );
}

async function deleteNotificationsByDedupKeys(email, dedupKeys = []) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  for (const dk of dedupKeys) {
    if (!dk) continue;
    await execSql(
      `DELETE FROM portal_notifications WHERE LOWER(TRIM(user_email)) = $1 AND dedup_key = $2`,
      [key, String(dk)]
    );
  }
}

async function deleteNotificationById(id) {
  await ensureDbReady();
  await execSql('DELETE FROM portal_notifications WHERE id = $1', [String(id)]);
}

// ===== Study Process Tracker, Calendar & Roadmap Repository =====
function mapStudyTargetRow(r) {
  if (!r) return null;
  let parsedMeta = {};
  if (r.meta) { try { parsedMeta = JSON.parse(r.meta) || {}; } catch (_) { parsedMeta = {}; } }
  return {
    id: r.id,
    userEmail: r.user_email,
    title: r.title,
    subject: r.subject,
    trackType: r.track_type || 'personal',
    levelTopic: r.level_topic || '',
    unitType: r.unit_type || 'tasks',
    plannedQty: Number(r.planned_qty || 0),
    completedQty: Number(r.completed_qty || 0),
    carryForwardQty: Number(r.carry_forward_qty || 0),
    newPlannedQty: Number(r.new_planned_qty || 0),
    timeSpentMin: Number(r.time_spent_min || 0),
    startDate: r.start_date || '',
    endDate: r.end_date || '',
    targetDate: r.target_date || '',
    originalDate: r.original_date || '',
    completedDate: r.completed_date || '',
    priority: r.priority || 'medium',
    status: r.status || 'not_started',
    remarks: r.remarks || '',
    meta: parsedMeta,
    createdAt: Number(r.created_at || 0),
    updatedAt: Number(r.updated_at || 0)
  };
}

async function getStudyTargetsForUser(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  if (!key) return [];
  const rows = await getAll(
    `SELECT * FROM study_targets WHERE LOWER(TRIM(user_email)) = $1 ORDER BY target_date ASC, created_at ASC`,
    [key]
  );
  return rows.map(mapStudyTargetRow);
}

async function getStudyTargetById(email, id) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const row = await getOne(
    `SELECT * FROM study_targets WHERE LOWER(TRIM(user_email)) = $1 AND id = $2 LIMIT 1`,
    [key, String(id)]
  );
  return mapStudyTargetRow(row);
}

async function upsertStudyTarget(t) {
  await ensureDbReady();
  const now = Date.now();
  await execSql(
    `INSERT INTO study_targets (
       id, user_email, title, subject, track_type, level_topic, unit_type,
       planned_qty, completed_qty, carry_forward_qty, new_planned_qty, time_spent_min,
       start_date, end_date, target_date, original_date, completed_date,
       priority, status, remarks, meta, created_at, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
     ON CONFLICT (id) DO UPDATE SET
       title = EXCLUDED.title,
       subject = EXCLUDED.subject,
       track_type = EXCLUDED.track_type,
       level_topic = EXCLUDED.level_topic,
       unit_type = EXCLUDED.unit_type,
       planned_qty = EXCLUDED.planned_qty,
       completed_qty = EXCLUDED.completed_qty,
       carry_forward_qty = EXCLUDED.carry_forward_qty,
       new_planned_qty = EXCLUDED.new_planned_qty,
       time_spent_min = EXCLUDED.time_spent_min,
       start_date = EXCLUDED.start_date,
       end_date = EXCLUDED.end_date,
       target_date = EXCLUDED.target_date,
       original_date = EXCLUDED.original_date,
       completed_date = EXCLUDED.completed_date,
       priority = EXCLUDED.priority,
       status = EXCLUDED.status,
       remarks = EXCLUDED.remarks,
       meta = EXCLUDED.meta,
       updated_at = EXCLUDED.updated_at`,
    [
      String(t.id),
      String(t.userEmail || '').trim().toLowerCase(),
      String(t.title || ''),
      String(t.subject || 'General'),
      String(t.trackType || 'personal'),
      String(t.levelTopic || ''),
      String(t.unitType || 'tasks'),
      Number(t.plannedQty || 0),
      Number(t.completedQty || 0),
      Number(t.carryForwardQty || 0),
      Number(t.newPlannedQty || 0),
      Math.max(0, Math.round(Number(t.timeSpentMin || 0))),
      String(t.startDate || ''),
      String(t.endDate || ''),
      String(t.targetDate || ''),
      String(t.originalDate || t.targetDate || ''),
      String(t.completedDate || ''),
      String(t.priority || 'medium'),
      String(t.status || 'not_started'),
      String(t.remarks || ''),
      JSON.stringify(t.meta || {}),
      Number(t.createdAt || now),
      now
    ]
  );
  return getStudyTargetById(t.userEmail, t.id);
}

async function deleteStudyTarget(email, id) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql('DELETE FROM study_targets WHERE LOWER(TRIM(user_email)) = $1 AND id = $2', [key, String(id)]);
}

async function getStudySubjectsForUser(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const rows = await getAll(
    `SELECT id, user_email, name, category, created_at FROM study_subjects WHERE LOWER(TRIM(user_email)) = $1 ORDER BY created_at ASC`,
    [key]
  );
  return rows.map(r => ({ id: r.id, name: r.name, category: r.category || 'personal', createdAt: Number(r.created_at || 0) }));
}

async function upsertStudySubject(email, subj) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql(
    `INSERT INTO study_subjects (id, user_email, name, category, created_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category`,
    [String(subj.id), key, String(subj.name).trim(), String(subj.category || 'personal'), Number(subj.createdAt || Date.now())]
  );
}

async function getStudyRoadmapForUser(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const rows = await getAll(
    `SELECT * FROM study_roadmap_items WHERE LOWER(TRIM(user_email)) = $1 ORDER BY sort_order ASC, official_deadline ASC`,
    [key]
  );
  return rows.map(r => ({
    id: r.id,
    userEmail: r.user_email,
    section: r.section,
    subject: r.subject,
    targetLabel: r.target_label,
    officialDeadline: r.official_deadline,
    personalDeadline: r.personal_deadline || '',
    conflictNote: r.conflict_note || '',
    applicable: !!r.applicable,
    status: r.status || 'not_started',
    progressPct: Number(r.progress_pct || 0),
    notes: r.notes || '',
    completedDate: r.completed_date || '',
    sortOrder: Number(r.sort_order || 0),
    updatedAt: Number(r.updated_at || 0)
  }));
}

async function seedStudyRoadmapRows(rows) {
  await ensureDbReady();
  const now = Date.now();
  for (const r of rows) {
    await execSql(
      `INSERT INTO study_roadmap_items (
         id, user_email, section, subject, target_label, official_deadline, personal_deadline,
         conflict_note, applicable, status, progress_pct, notes, completed_date, sort_order, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (id) DO NOTHING`,
      [
        String(r.id),
        String(r.userEmail).trim().toLowerCase(),
        String(r.section),
        String(r.subject),
        String(r.targetLabel),
        String(r.officialDeadline),
        String(r.personalDeadline || ''),
        String(r.conflictNote || ''),
        r.applicable ? 1 : 0,
        String(r.status || 'not_started'),
        Number(r.progressPct || 0),
        String(r.notes || ''),
        String(r.completedDate || ''),
        Number(r.sortOrder || 0),
        now
      ]
    );
  }
}

async function updateStudyRoadmapItem(email, id, patch) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  const cur = await getOne(
    `SELECT * FROM study_roadmap_items WHERE LOWER(TRIM(user_email)) = $1 AND id = $2 LIMIT 1`,
    [key, String(id)]
  );
  if (!cur) return null;
  const nextStatus = patch.status != null ? String(patch.status) : cur.status;
  const nextPct = patch.progressPct != null ? Math.max(0, Math.min(100, Number(patch.progressPct) || 0)) : Number(cur.progress_pct || 0);
  const nextPersonalDeadline = patch.personalDeadline != null ? String(patch.personalDeadline) : (cur.personal_deadline || '');
  const nextApplicable = typeof patch.applicable === 'boolean' ? (patch.applicable ? 1 : 0) : Number(cur.applicable);
  const nextNotes = patch.notes != null ? String(patch.notes) : (cur.notes || '');
  const nextCompletedDate = patch.completedDate != null
    ? String(patch.completedDate)
    : (nextStatus === 'completed' && !cur.completed_date ? new Date().toISOString().slice(0, 10) : (nextStatus !== 'completed' ? '' : (cur.completed_date || '')));

  await execSql(
    `UPDATE study_roadmap_items
     SET personal_deadline = $1, applicable = $2, status = $3, progress_pct = $4, notes = $5, completed_date = $6, updated_at = $7
     WHERE LOWER(TRIM(user_email)) = $8 AND id = $9`,
    [nextPersonalDeadline, nextApplicable, nextStatus, nextPct, nextNotes, nextCompletedDate, Date.now(), key, String(id)]
  );
  const rows = await getStudyRoadmapForUser(key);
  return rows.find(x => x.id === String(id)) || null;
}

async function getReminderPrefs(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  if (!key) return null;
  const row = await getOne('SELECT payload FROM portal_reminder_prefs WHERE LOWER(TRIM(user_email)) = $1 LIMIT 1', [key]);
  if (!row) return null;
  try { return JSON.parse(row.payload); } catch (_) { return null; }
}

async function saveReminderPrefs(email, prefs) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  await execSql(
    `INSERT INTO portal_reminder_prefs (user_email, payload, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT (user_email) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [key, JSON.stringify(prefs), Date.now()]
  );
}

module.exports = {
  DATA_DIR,
  SQLITE_PATH,
  initCentralDb,
  getDbInfo,
  getAuthUser,
  getAllAuthUsers,
  upsertAuthUser,
  getRegistrationStatus,
  registerFirstStudentAtomic,
  clearHistoricalActivityMeta,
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
  deleteAllAdminTokensExcept,
  createFpTokenRow,
  consumeFpTokenRow,
  getPortalMeta,
  setPortalMeta,
  getPortalUser,
  savePortalUser,
  getAllPortalUsersMap,
  getLinuxUser,
  saveLinuxUser,
  getDsaProgressMap,
  saveDsaLevelProgress,
  getTrainerDailyLog,
  saveTrainerDailyLog,
  getTrainerDailyLogsRange,
  getTrainerSolvedQuestions,
  markTrainerQuestionsSolved,
  getAllAptMcqVideosMap,
  saveAptMcqVideo,
  seedAptMcqVideosIfEmpty,
  upsertNotificationRow,
  getNotificationsForUser,
  markNotificationRead,
  markAllNotificationsRead,
  dismissNotificationById,
  dismissAllNotifications,
  deleteNotificationsByDedupKeys,
  deleteNotificationById,
  getReminderPrefs,
  saveReminderPrefs,
  getStudyTargetsForUser,
  getStudyTargetById,
  upsertStudyTarget,
  deleteStudyTarget,
  getStudySubjectsForUser,
  upsertStudySubject,
  getStudyRoadmapForUser,
  seedStudyRoadmapRows,
  updateStudyRoadmapItem
};
