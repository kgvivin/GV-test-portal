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

const IS_VERCEL = !!(process.env.VERCEL || process.env.VERCEL_ENV || process.env.NOW_REGION);

function resolvePostgresUrl() {
  if (process.env.WS_FORCE_SQLITE === '1') return '';
  const keys = [
    'DATABASE_URL',
    'SUPABASE_DATABASE_URL',
    'SUPABASE_POSTGRES_URL',
    'POSTGRES_URL',
    'POSTGRES_PRISMA_URL',
    'POSTGRES_URL_NON_POOLING',
    'STORAGE_DATABASE_URL',
    'STORAGE_POSTGRES_URL',
    'NEON_DATABASE_URL'
  ];
  if (!IS_VERCEL && process.env.DATA_DIR && String(process.env.DATA_DIR).trim()) {
    for (const k of keys) {
      const envOnly = process.env[k] && String(process.env[k]).trim();
      if (envOnly) return envOnly;
    }
    return '';
  }
  for (const k of keys) {
    const val = readEnvVal(k);
    if (val) return val;
  }
  return '';
}

const DATABASE_URL = resolvePostgresUrl();

let mode = DATABASE_URL ? 'postgres' : 'sqlite';
let pgPool = null;
let sqliteDb = null;
let initPromise = null;

function createSqliteDb() {
  if (IS_VERCEL) {
    const err = new Error('SQLite local file storage is disabled on Vercel read-only filesystem. Configure DATABASE_URL (PostgreSQL) in Vercel Environment Variables.');
    err.code = 'VERCEL_DB_CONFIG_MISSING';
    throw err;
  }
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
      uid TEXT,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      created_at BIGINT NOT NULL,
      password_updated_at BIGINT,
      payload TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS auth_sessions (
      sid TEXT PRIMARY KEY,
      uid TEXT,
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
    `CREATE TABLE IF NOT EXISTS study_subjects (
      id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'personal',
      created_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_study_subjects_user ON study_subjects (user_email)`,
    `CREATE TABLE IF NOT EXISTS dsa_progress (
      user_email TEXT NOT NULL,
      level_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (user_email, level_id)
    )`,
    `CREATE TABLE IF NOT EXISTS code_library (
      student_key TEXT NOT NULL,
      language TEXT NOT NULL,
      program_key TEXT NOT NULL,
      course_level TEXT NOT NULL,
      program_name TEXT NOT NULL,
      source_code TEXT NOT NULL,
      latest_output TEXT NOT NULL DEFAULT '',
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (student_key, language, program_key)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_code_library_student ON code_library (student_key, language, updated_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ws_announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'announcement',
      active INTEGER NOT NULL DEFAULT 1,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ws_feedback (
      id TEXT PRIMARY KEY,
      student_uid TEXT NOT NULL,
      student_email TEXT NOT NULL,
      student_name TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Bug',
      subject TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      admin_reply TEXT NOT NULL DEFAULT '',
      replied_at BIGINT,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_ws_feedback_uid ON ws_feedback (student_uid, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ws_notifications (
      id TEXT PRIMARY KEY,
      target_uid TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'announcement',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      meta TEXT NOT NULL DEFAULT '{}',
      read_at BIGINT,
      created_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_ws_notifications_target ON ws_notifications (target_uid, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ws_custom_questions (
      id TEXT PRIMARY KEY,
      course TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      set_num INTEGER NOT NULL DEFAULT 1,
      payload TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_ws_custom_q_course ON ws_custom_questions (course, level, set_num)`,
    `CREATE TABLE IF NOT EXISTS ws_personal_access_requests (
      email TEXT PRIMARY KEY,
      uid TEXT DEFAULT '',
      display_name TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      requested_at BIGINT NOT NULL,
      last_attempt_at BIGINT NOT NULL,
      reviewed_at BIGINT,
      reviewed_by TEXT DEFAULT '',
      decision_note TEXT DEFAULT ''
    )`,
    `CREATE INDEX IF NOT EXISTS idx_ws_par_status ON ws_personal_access_requests (status, requested_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ws_access_audit_log (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      target_email TEXT DEFAULT '',
      target_uid TEXT DEFAULT '',
      previous_value TEXT DEFAULT '',
      new_value TEXT DEFAULT '',
      actor_type TEXT NOT NULL DEFAULT 'admin',
      actor_id TEXT NOT NULL DEFAULT '',
      note TEXT DEFAULT '',
      created_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_ws_aal_created ON ws_access_audit_log (created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_auth_sessions_exp ON auth_sessions (exp)`,
    `CREATE INDEX IF NOT EXISTS idx_auth_sessions_email ON auth_sessions (email)`,
    `CREATE INDEX IF NOT EXISTS idx_portal_users_updated ON portal_users (updated_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_portal_users_lower_email ON portal_users (LOWER(TRIM(email)))`,
    `CREATE INDEX IF NOT EXISTS idx_auth_users_lower_email ON auth_users (LOWER(TRIM(email)))`
  ];
  for (const stmt of ddl) {
    if (mode === 'postgres') {
      await pgPool.query(stmt);
    } else {
      sqliteDb.exec(stmt);
    }
  }
  // Deprecated legacy table cleanup only runs when explicitly requested via RUN_LEGACY_TABLE_CLEANUP=1
  if (process.env.RUN_LEGACY_TABLE_CLEANUP === '1') {
    const cleanupStmts = [
      'DROP TABLE IF EXISTS ipr_attempts',
      'DROP TABLE IF EXISTS ipr_meta',
      'DROP TABLE IF EXISTS portal_notifications',
      'DROP TABLE IF EXISTS portal_reminder_prefs',
      'DROP TABLE IF EXISTS study_targets',
      'DROP TABLE IF EXISTS study_roadmap_items',
      'DROP TABLE IF EXISTS trainer_daily_logs',
      'DROP TABLE IF EXISTS trainer_solved_questions'
    ];
    for (const stmt of cleanupStmts) {
      if (mode === 'postgres') {
        await pgPool.query(stmt);
      } else {
        sqliteDb.exec(stmt);
      }
    }
  }
  // Safe additive column migrations for pre-existing auth_users / auth_sessions / code_library tables
  if (mode === 'postgres') {
    await pgPool.query('ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS uid TEXT');
    await pgPool.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_users_uid ON auth_users (uid)');
    await pgPool.query('ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS uid TEXT');
    const clExtraCols = [
      "record_id TEXT DEFAULT ''",
      "student_uid TEXT DEFAULT ''",
      "student_email TEXT DEFAULT ''",
      "course_name TEXT DEFAULT ''",
      'level_number INTEGER DEFAULT 0',
      'set_number INTEGER DEFAULT 0',
      'question_number INTEGER DEFAULT 0',
      "question_text TEXT DEFAULT ''",
      "submission_status TEXT DEFAULT ''",
      "completion_status TEXT DEFAULT ''",
      "test_results_json TEXT DEFAULT ''",
      'created_at BIGINT DEFAULT 0'
    ];
    for (const def of clExtraCols) {
      await pgPool.query(`ALTER TABLE code_library ADD COLUMN IF NOT EXISTS ${def}`);
    }
  } else {
    const auCols = sqliteDb.prepare("PRAGMA table_info('auth_users')").all().map(c => c.name);
    if (!auCols.includes('uid')) sqliteDb.exec('ALTER TABLE auth_users ADD COLUMN uid TEXT');
    sqliteDb.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_users_uid ON auth_users (uid)');
    const asCols = sqliteDb.prepare("PRAGMA table_info('auth_sessions')").all().map(c => c.name);
    if (!asCols.includes('uid')) sqliteDb.exec('ALTER TABLE auth_sessions ADD COLUMN uid TEXT');
    const clCols = sqliteDb.prepare("PRAGMA table_info('code_library')").all().map(c => c.name);
    const clExtraSqlite = [
      ['record_id', "TEXT DEFAULT ''"],
      ['student_uid', "TEXT DEFAULT ''"],
      ['student_email', "TEXT DEFAULT ''"],
      ['course_name', "TEXT DEFAULT ''"],
      ['level_number', 'INTEGER DEFAULT 0'],
      ['set_number', 'INTEGER DEFAULT 0'],
      ['question_number', 'INTEGER DEFAULT 0'],
      ['question_text', "TEXT DEFAULT ''"],
      ['submission_status', "TEXT DEFAULT ''"],
      ['completion_status', "TEXT DEFAULT ''"],
      ['test_results_json', "TEXT DEFAULT ''"],
      ['created_at', 'BIGINT DEFAULT 0']
    ];
    for (const [col, typ] of clExtraSqlite) {
      if (!clCols.includes(col)) {
        sqliteDb.exec(`ALTER TABLE code_library ADD COLUMN ${col} ${typ}`);
      }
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

  // 4. If running PostgreSQL locally (non-Vercel), non-destructively migrate any existing SQLite records (ON CONFLICT DO NOTHING)
  if (mode === 'postgres' && !IS_VERCEL) {
    const sqliteCandidates = [...new Set([path.join(DATA_DIR, 'gv-portal.sqlite'), path.join(__dirname, 'gv-portal.sqlite')])];
    for (const sp of sqliteCandidates) {
      if (!fs.existsSync(sp)) continue;
      let srcDb = null;
      try {
        const { DatabaseSync } = require('node:sqlite');
        srcDb = new DatabaseSync(sp, { readOnly: true });
        const hasTable = (tbl) => !!srcDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(tbl);
        if (hasTable('auth_users')) {
          const auCols = srcDb.prepare("PRAGMA table_info('auth_users')").all().map(c => c.name);
          const hasUidCol = auCols.includes('uid');
          const selSql = hasUidCol
            ? 'SELECT email, uid, name, password_hash, role, created_at, password_updated_at, payload FROM auth_users'
            : 'SELECT email, name, password_hash, role, created_at, password_updated_at, payload FROM auth_users';
          for (const r of srcDb.prepare(selSql).all()) {
            const email = String(r.email || '').trim().toLowerCase();
            if (!email) continue;
            await execSql(
              `INSERT INTO auth_users (email, uid, name, password_hash, role, created_at, password_updated_at, payload)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (email) DO NOTHING`,
              [email, r.uid || null, r.name || email, r.password_hash || '', r.role || 'student', Number(r.created_at || now), r.password_updated_at ? Number(r.password_updated_at) : null, r.payload]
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
            const key = normalizeStorageKey(r.email);
            if (!key) continue;
            await execSql(
              `INSERT INTO portal_users (email, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
              [key, r.payload, Number(r.updated_at || now)]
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
            const key = normalizeStorageKey(r.email);
            if (!key) continue;
            await execSql(
              `INSERT INTO linux_users (email, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
              [key, r.payload, Number(r.updated_at || now)]
            );
          }
        }
        if (hasTable('dsa_progress')) {
          for (const r of srcDb.prepare('SELECT user_email, level_id, payload, updated_at FROM dsa_progress').all()) {
            const key = normalizeStorageKey(r.user_email);
            if (!key || !r.level_id) continue;
            await execSql(
              `INSERT INTO dsa_progress (user_email, level_id, payload, updated_at) VALUES ($1, $2, $3, $4) ON CONFLICT (user_email, level_id) DO NOTHING`,
              [key, String(r.level_id), r.payload, Number(r.updated_at || now)]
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
        if (hasTable('ws_personal_access_requests')) {
          for (const r of srcDb.prepare('SELECT * FROM ws_personal_access_requests').all()) {
            const em = String(r.email || '').trim().toLowerCase();
            if (!em) continue;
            await execSql(
              `INSERT INTO ws_personal_access_requests (email, uid, display_name, status, requested_at, last_attempt_at, reviewed_at, reviewed_by, decision_note)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (email) DO NOTHING`,
              [em, r.uid || '', r.display_name || '', r.status || 'pending', Number(r.requested_at || now), Number(r.last_attempt_at || now), r.reviewed_at ? Number(r.reviewed_at) : null, r.reviewed_by || '', r.decision_note || '']
            );
          }
        }
        if (hasTable('ws_access_audit_log')) {
          for (const r of srcDb.prepare('SELECT * FROM ws_access_audit_log').all()) {
            if (!r.id) continue;
            await execSql(
              `INSERT INTO ws_access_audit_log (id, event_type, target_email, target_uid, previous_value, new_value, actor_type, actor_id, note, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO NOTHING`,
              [r.id, r.event_type || '', r.target_email || '', r.target_uid || '', r.previous_value || '', r.new_value || '', r.actor_type || 'admin', r.actor_id || '', r.note || '', Number(r.created_at || now)]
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
  const pgUrl = mode === 'postgres' ? resolvePostgresUrl() : '';
  const provider = mode === 'postgres'
    ? (/supabase\.(co|com)/i.test(pgUrl) ? 'supabase' : (/neon\.tech/i.test(pgUrl) ? 'neon' : 'postgres'))
    : 'sqlite';
  return {
    driver: mode,
    provider,
    sqlitePath: mode === 'sqlite' ? SQLITE_PATH : null,
    postgresConfigured: mode === 'postgres',
    supabaseConfigured: !!(readEnvVal('SUPABASE_URL') || /supabase\.(co|com)/i.test(pgUrl)),
    persistentReady: mode === 'postgres' || !!(process.env.DATA_DIR && process.env.DATA_DIR.trim()),
    usersCount
  };
}

async function initCentralDb() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const pgUrl = resolvePostgresUrl();
    if (pgUrl) {
      const { Pool } = require('pg');
      const isLocalPg = /localhost|127\.0\.0\.1/i.test(pgUrl);
      pgPool = new Pool({
        connectionString: pgUrl,
        ssl: isLocalPg ? false : { rejectUnauthorized: false },
        max: Number(process.env.PG_POOL_MAX || (IS_VERCEL ? 5 : 20)),
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        allowExitOnIdle: IS_VERCEL
      });
      pgPool.on('error', (err) => {
        console.error('[PG POOL ERROR]', err && err.message ? err.message : err);
      });
      await pgPool.query('SELECT 1');
      mode = 'postgres';
    } else if (IS_VERCEL) {
      const err = new Error('PostgreSQL DATABASE_URL is not configured for this Vercel environment. Add DATABASE_URL to Vercel Project Settings -> Environment Variables (Production & Preview).');
      err.code = 'VERCEL_DB_CONFIG_MISSING';
      throw err;
    } else {
      sqliteDb = createSqliteDb();
      mode = 'sqlite';
    }
    await initSchema();
    if (!IS_VERCEL) {
      await migrateExistingJsonStoresOnce();
    }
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
function normalizeStorageKey(rawKey) {
  const s = String(rawKey || '').trim();
  if (!s) return '';
  return s.includes('@') ? s.toLowerCase() : s;
}

function hydrateAuthUserRow(row, fallbackKey = '') {
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.payload);
    if (parsed && typeof parsed === 'object') {
      if (!parsed.passwordHash && row.password_hash) parsed.passwordHash = row.password_hash;
      if (!parsed.uid && row.uid) parsed.uid = String(row.uid).trim();
      if (!parsed.email) parsed.email = String(row.email || fallbackKey).trim().toLowerCase();
      return parsed;
    }
  } catch (_) { }
  return {
    uid: row.uid ? String(row.uid).trim() : undefined,
    email: String(row.email || fallbackKey).trim().toLowerCase(),
    name: row.name || fallbackKey,
    passwordHash: row.password_hash || '',
    role: row.role || 'student',
    createdAt: Number(row.created_at || Date.now()),
    passwordUpdatedAt: row.password_updated_at ? Number(row.password_updated_at) : undefined
  };
}

async function getAuthUserByUid(uid) {
  await ensureDbReady();
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return null;
  const row = await getOne(
    'SELECT email, uid, name, password_hash, role, created_at, password_updated_at, payload FROM auth_users WHERE uid = $1 LIMIT 1',
    [cleanUid]
  );
  return hydrateAuthUserRow(row, cleanUid);
}

async function getAuthUser(emailOrUid) {
  await ensureDbReady();
  const raw = String(emailOrUid || '').trim();
  if (!raw) return null;
  if (!raw.includes('@')) {
    const byUid = await getAuthUserByUid(raw);
    if (byUid) return byUid;
  }
  const key = raw.toLowerCase();
  const row = await getOne(
    'SELECT email, uid, name, password_hash, role, created_at, password_updated_at, payload FROM auth_users WHERE LOWER(TRIM(email)) = $1 LIMIT 1',
    [key]
  );
  return hydrateAuthUserRow(row, key);
}

async function getAllAuthUsers() {
  await ensureDbReady();
  const rows = await getAll('SELECT email, uid, name, password_hash, role, created_at, password_updated_at, payload FROM auth_users ORDER BY created_at DESC');
  return rows.map(r => hydrateAuthUserRow(r)).filter(Boolean);
}

async function upsertAuthUser(userRec) {
  await ensureDbReady();
  const email = String(userRec.email || '').trim().toLowerCase();
  const uid = userRec.uid ? String(userRec.uid).trim() : null;
  const pwHash = String(userRec.passwordHash || '');
  const createdAt = Number(userRec.createdAt || Date.now());
  const pwUpdAt = userRec.passwordUpdatedAt ? Number(userRec.passwordUpdatedAt) : null;
  const normRec = Object.assign({}, userRec, { email, passwordHash: pwHash, createdAt });
  if (uid) normRec.uid = uid;
  const payloadStr = JSON.stringify(normRec);

  if (uid) {
    const byUid = await getOne('SELECT email FROM auth_users WHERE uid = $1 LIMIT 1', [uid]);
    if (byUid) {
      await execSql(
        `UPDATE auth_users
         SET email = $1, name = $2, password_hash = $3, role = $4, password_updated_at = $5, payload = $6
         WHERE uid = $7`,
        [email, normRec.name || email, pwHash, normRec.role || 'student', pwUpdAt, payloadStr, uid]
      );
      return normRec;
    }
    const byEmail = await getOne('SELECT email, uid FROM auth_users WHERE LOWER(TRIM(email)) = $1 LIMIT 1', [email]);
    if (byEmail && !byEmail.uid) {
      await execSql(
        `UPDATE auth_users
         SET uid = $1, name = $2, password_hash = $3, role = $4, password_updated_at = $5, payload = $6
         WHERE LOWER(TRIM(email)) = $7`,
        [uid, normRec.name || email, pwHash, normRec.role || 'student', pwUpdAt, payloadStr, email]
      );
      return normRec;
    }
  }

  await execSql(
    `INSERT INTO auth_users (email, uid, name, password_hash, role, created_at, password_updated_at, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (email) DO UPDATE SET
       uid = COALESCE(EXCLUDED.uid, auth_users.uid),
       name = EXCLUDED.name,
       password_hash = EXCLUDED.password_hash,
       role = EXCLUDED.role,
       password_updated_at = EXCLUDED.password_updated_at,
       payload = EXCLUDED.payload`,
    [email, uid, normRec.name || email, pwHash, normRec.role || 'student', createdAt, pwUpdAt, payloadStr]
  );
  return normRec;
}

async function deleteAuthUser(email, uid) {
  await ensureDbReady();
  const normEmail = String(email || '').trim().toLowerCase();
  const normUid = uid ? String(uid).trim() : '';
  if (normEmail) {
    await execSql('DELETE FROM auth_users WHERE LOWER(TRIM(email)) = $1', [normEmail]);
  }
  if (normUid) {
    await execSql('DELETE FROM auth_users WHERE uid = $1', [normUid]);
  }
  return true;
}

async function resolveStudentStorageKey(identifier) {
  await ensureDbReady();
  const clean = String(identifier || '').trim();
  if (!clean) return '';
  const user = await getAuthUser(clean);
  if (user && user.uid) return String(user.uid).trim();
  return normalizeStorageKey(clean);
}

function mergePortalPayloadSafe(targetRaw, sourceRaw, legacyEmail, targetUid) {
  const dst = (targetRaw && typeof targetRaw === 'object') ? JSON.parse(JSON.stringify(targetRaw)) : {};
  const src = (sourceRaw && typeof sourceRaw === 'object') ? sourceRaw : {};
  dst.prog = (dst.prog && typeof dst.prog === 'object') ? dst.prog : {};
  if (src.prog && typeof src.prog === 'object') {
    for (const [cat, sTr] of Object.entries(src.prog)) {
      if (!sTr || typeof sTr !== 'object') continue;
      const dTr = dst.prog[cat] || { unlocked: 1, done: {}, scores: {}, att: null, hist: [] };
      dTr.unlocked = Math.max(Number(dTr.unlocked || 1), Number(sTr.unlocked || 1));
      dTr.done = (dTr.done && typeof dTr.done === 'object') ? dTr.done : {};
      if (sTr.done && typeof sTr.done === 'object') {
        for (const [lvl, sc] of Object.entries(sTr.done)) {
          if (dTr.done[lvl] == null || Number(sc) > Number(dTr.done[lvl])) dTr.done[lvl] = sc;
        }
      }
      dTr.scores = Object.assign({}, sTr.scores || {}, dTr.scores || {});
      const existingHist = Array.isArray(dTr.hist) ? dTr.hist : [];
      const seen = new Set(existingHist.map(h => `${h && h.at || 0}_${h && h.level || 0}`));
      const mergedHist = existingHist.slice();
      for (const h of (Array.isArray(sTr.hist) ? sTr.hist : [])) {
        const hk = `${h && h.at || 0}_${h && h.level || 0}`;
        if (!seen.has(hk)) { seen.add(hk); mergedHist.push(h); }
      }
      mergedHist.sort((a, b) => Number(a && a.at || 0) - Number(b && b.at || 0));
      dTr.hist = mergedHist.slice(-25);
      if (!dTr.att && sTr.att) dTr.att = sTr.att;
      dst.prog[cat] = dTr;
    }
  }
  dst.aptMcq = (dst.aptMcq && typeof dst.aptMcq === 'object') ? dst.aptMcq : {};
  if (src.aptMcq && typeof src.aptMcq === 'object') {
    for (const [vid, sObj] of Object.entries(src.aptMcq)) {
      const dObj = dst.aptMcq[vid] || { results: {} };
      dObj.results = (dObj.results && typeof dObj.results === 'object') ? dObj.results : {};
      if (sObj && sObj.results && typeof sObj.results === 'object') {
        for (const [sn, res] of Object.entries(sObj.results)) {
          const prev = dObj.results[sn];
          if (!prev || Number(res && res.score || 0) > Number(prev.score || 0) || Number(res && res.at || 0) > Number(prev.at || 0)) {
            dObj.results[sn] = res;
          }
        }
      }
      dst.aptMcq[vid] = dObj;
    }
  }
  dst.aptLevels = (dst.aptLevels && typeof dst.aptLevels === 'object') ? dst.aptLevels : { watched: {}, results: {} };
  dst.aptLevels.watched = Object.assign({}, (src.aptLevels && src.aptLevels.watched) || {}, dst.aptLevels.watched || {});
  dst.aptLevels.results = (dst.aptLevels.results && typeof dst.aptLevels.results === 'object') ? dst.aptLevels.results : {};
  if (src.aptLevels && src.aptLevels.results && typeof src.aptLevels.results === 'object') {
    for (const [code, sRes] of Object.entries(src.aptLevels.results)) {
      const dRes = dst.aptLevels.results[code];
      if (!dRes || Number(sRes && sRes.bestScore || sRes && sRes.score || 0) > Number(dRes.bestScore || dRes.score || 0)) {
        dst.aptLevels.results[code] = sRes;
      }
    }
  }
  if (src.trialChallenge && (!dst.trialChallenge || (src.trialChallenge.passed && !dst.trialChallenge.passed))) {
    dst.trialChallenge = Object.assign({}, src.trialChallenge);
  }
  const dMan = (dst.manualUnlocks && typeof dst.manualUnlocks === 'object') ? dst.manualUnlocks : {};
  const sMan = (src.manualUnlocks && typeof src.manualUnlocks === 'object') ? src.manualUnlocks : {};
  dst.manualUnlocks = {
    py: !!(dMan.py || sMan.py),
    java: !!(dMan.java || sMan.java),
    cpp: !!(dMan.cpp || sMan.cpp),
    dsa: !!(dMan.dsa || sMan.dsa)
  };
  if (src.sqlLab && typeof src.sqlLab === 'object') {
    dst.sqlLab = Object.assign({}, src.sqlLab, dst.sqlLab || {});
  }
  if (src.uiPrefs && typeof src.uiPrefs === 'object') {
    dst.uiPrefs = Object.assign({}, src.uiPrefs, dst.uiPrefs || {});
  }
  dst.migratedFromEmail = legacyEmail;
  dst.uid = targetUid;
  dst.migratedAt = dst.migratedAt || Date.now();
  return dst;
}

async function migrateStudentRecordsToUid(legacyEmail, uid) {
  await ensureDbReady();
  const legacyKey = String(legacyEmail || '').trim().toLowerCase();
  const targetUid = String(uid || '').trim();
  if (!legacyKey || !targetUid || legacyKey === targetUid) {
    return { migrated: false, portalMigrated: false, linuxMigrated: false, dsaMigrated: 0 };
  }

  let portalMigrated = false;
  let linuxMigrated = false;
  let dsaMigrated = 0;

  // 1. Migrate portal_users non-destructively
  const srcPortal = await getPortalUser(legacyKey);
  if (srcPortal && typeof srcPortal === 'object') {
    const dstPortal = await getPortalUser(targetUid);
    const mergedPortal = mergePortalPayloadSafe(dstPortal, srcPortal, legacyKey, targetUid);
    await savePortalUser(targetUid, mergedPortal);
    if (!srcPortal.migratedToUid) {
      await savePortalUser(legacyKey, Object.assign({}, srcPortal, { migratedToUid: targetUid, migratedAt: Date.now() }));
    }
    portalMigrated = true;
  }

  // 2. Migrate linux_users non-destructively
  const srcLinux = await getLinuxUser(legacyKey);
  if (srcLinux && typeof srcLinux === 'object') {
    const dstLinux = (await getLinuxUser(targetUid)) || {};
    const mergedLinux = Object.assign({}, srcLinux, dstLinux, {
      linuxWatched: Object.assign({}, srcLinux.linuxWatched || {}, dstLinux.linuxWatched || {}),
      linuxResources: Array.isArray(dstLinux.linuxResources) && dstLinux.linuxResources.length ? dstLinux.linuxResources : (srcLinux.linuxResources || []),
      migratedFromEmail: legacyKey,
      uid: targetUid
    });
    await saveLinuxUser(targetUid, mergedLinux);
    linuxMigrated = true;
  }

  // 3. Migrate dsa_progress rows non-destructively
  const srcDsa = await getDsaProgressMap(legacyKey);
  const dstDsa = await getDsaProgressMap(targetUid);
  for (const [levelId, sRec] of Object.entries(srcDsa || {})) {
    const dRec = dstDsa[levelId] || {};
    const mergedProb = Object.assign({}, sRec.problemsPassed || {}, dRec.problemsPassed || {});
    const mergedVid = Object.assign({}, sRec.videosWatched || {}, dRec.videosWatched || {});
    const codingPassed = !!(dRec.codingPassed || sRec.codingPassed);
    let assessment = dRec.assessment || null;
    if (sRec.assessment && (!assessment || (sRec.assessment.passed && !assessment.passed) || Number(sRec.assessment.earned || 0) > Number(assessment.earned || 0))) {
      assessment = sRec.assessment;
    }
    await saveDsaLevelProgress(targetUid, levelId, {
      videosWatched: mergedVid,
      problemsPassed: mergedProb,
      codingPassed,
      assessment
    });
    dsaMigrated++;
  }

  // 4. Migrate code_library rows non-destructively (latest wins on conflict)
  const legacyLibRows = await getAll(
    `SELECT language, program_key, course_level, program_name, source_code, latest_output, updated_at,
      course_name, level_number, set_number, question_number, question_text, submission_status, completion_status, test_results_json, created_at
     FROM code_library WHERE student_key = $1 OR student_uid = $1`,
    [legacyKey]
  );
  for (const r of legacyLibRows) {
    let parsedTr = null;
    if (r.test_results_json) {
      try { parsedTr = JSON.parse(r.test_results_json); } catch (_) { parsedTr = null; }
    }
    await upsertCodeLibraryEntry({
      studentKey: targetUid,
      studentUid: targetUid,
      language: r.language,
      programKey: r.program_key,
      courseName: r.course_name || '',
      courseLevel: r.course_level,
      levelNumber: Number(r.level_number || 0),
      setNumber: Number(r.set_number || 0),
      questionNumber: Number(r.question_number || 0),
      programName: r.program_name,
      questionText: r.question_text || '',
      sourceCode: r.source_code,
      latestOutput: r.latest_output || '',
      submissionStatus: r.submission_status || 'SUBMITTED',
      completionStatus: r.completion_status || '',
      testResults: parsedTr,
      createdAt: Number(r.created_at || r.updated_at || Date.now()),
      updatedAt: Number(r.updated_at || Date.now()),
      onlyIfNewer: true
    });
  }

  return { migrated: portalMigrated || linuxMigrated || dsaMigrated > 0 || legacyLibRows.length > 0, portalMigrated, linuxMigrated, dsaMigrated };
}

async function getRegistrationStatus() {
  await ensureDbReady();
  const cntRow = await getOne("SELECT COUNT(*) AS cnt FROM auth_users WHERE LOWER(role) = 'student'");
  const studentCount = Number((cntRow && cntRow.cnt) || 0);
  return {
    registrationOpen: true,
    locked: false,
    multiUserMode: true,
    singleStudentMode: false,
    studentCount
  };
}

async function registerFirstStudentAtomic() {
  return { ok: false, code: 'GOOGLE_SIGNIN_REQUIRED' };
}

async function clearHistoricalActivityMeta() {
  await ensureDbReady();
  await execSql("DELETE FROM auth_meta WHERE key IN ('login_activity', 'registration_notifications')");
}

async function getSessionRow(sid) {
  await ensureDbReady();
  if (!sid) return null;
  const row = await getOne('SELECT sid, uid, email, name, role, remember, exp FROM auth_sessions WHERE sid = $1', [sid]);
  if (!row) return null;
  return {
    sid: row.sid,
    uid: row.uid ? String(row.uid).trim() : '',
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
    `INSERT INTO auth_sessions (sid, uid, email, name, role, remember, exp)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (sid) DO UPDATE SET uid = EXCLUDED.uid, email = EXCLUDED.email, name = EXCLUDED.name, role = EXCLUDED.role, remember = EXCLUDED.remember, exp = EXCLUDED.exp`,
    [sessObj.sid, sessObj.uid ? String(sessObj.uid).trim() : null, String(sessObj.email).toLowerCase(), sessObj.name, sessObj.role, sessObj.remember ? 1 : 0, Number(sessObj.exp)]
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
  await execSql('DELETE FROM auth_sessions WHERE LOWER(TRIM(email)) = $1', [key]);
}

async function deleteSessionsForUid(uid) {
  await ensureDbReady();
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return;
  await execSql('DELETE FROM auth_sessions WHERE uid = $1', [cleanUid]);
}

async function deleteNonInstitutionalStudentSessions() {
  await ensureDbReady();
  await execSql("DELETE FROM auth_sessions WHERE LOWER(role) = 'student' AND LOWER(TRIM(email)) NOT LIKE '%@bitsathy.ac.in'");
}

function mapPersonalAccessRow(r) {
  if (!r) return null;
  return {
    email: String(r.email || '').trim().toLowerCase(),
    uid: String(r.uid || '').trim(),
    displayName: String(r.display_name || ''),
    status: String(r.status || 'pending'),
    requestedAt: Number(r.requested_at || 0),
    lastAttemptAt: Number(r.last_attempt_at || r.requested_at || 0),
    reviewedAt: r.reviewed_at != null ? Number(r.reviewed_at) : null,
    reviewedBy: String(r.reviewed_by || ''),
    decisionNote: String(r.decision_note || '')
  };
}

async function getPersonalAccessRequest(email) {
  await ensureDbReady();
  const key = String(email || '').trim().toLowerCase();
  if (!key) return null;
  const row = await getOne(
    'SELECT email, uid, display_name, status, requested_at, last_attempt_at, reviewed_at, reviewed_by, decision_note FROM ws_personal_access_requests WHERE LOWER(TRIM(email)) = $1 LIMIT 1',
    [key]
  );
  return mapPersonalAccessRow(row);
}

async function listPersonalAccessRequests() {
  await ensureDbReady();
  const rows = await getAll(
    `SELECT email, uid, display_name, status, requested_at, last_attempt_at, reviewed_at, reviewed_by, decision_note
     FROM ws_personal_access_requests
     ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'revoked' THEN 2 ELSE 3 END, last_attempt_at DESC, requested_at DESC`
  );
  return rows.map(mapPersonalAccessRow).filter(Boolean);
}

async function upsertPersonalAccessRequest(rec) {
  await ensureDbReady();
  const now = Date.now();
  const email = String((rec && rec.email) || '').trim().toLowerCase();
  if (!email) throw new Error('Email is required');
  const allowedStatuses = new Set(['pending', 'approved', 'rejected', 'revoked']);
  const status = allowedStatuses.has(String((rec && rec.status) || '')) ? String(rec.status) : 'pending';
  const existing = await getPersonalAccessRequest(email);
  const uid = String((rec && rec.uid !== undefined ? rec.uid : (existing && existing.uid)) || '').trim().slice(0, 128);
  const displayName = String((rec && rec.displayName !== undefined ? rec.displayName : (existing && existing.displayName)) || '').trim().slice(0, 120);
  const requestedAt = Number((rec && rec.requestedAt) || (existing && existing.requestedAt) || now);
  const lastAttemptAt = Number((rec && rec.lastAttemptAt) || (existing && existing.lastAttemptAt) || now);
  const reviewedAt = rec && rec.reviewedAt !== undefined
    ? (rec.reviewedAt != null ? Number(rec.reviewedAt) : null)
    : (existing ? existing.reviewedAt : null);
  const reviewedBy = String((rec && rec.reviewedBy !== undefined ? rec.reviewedBy : (existing && existing.reviewedBy)) || '').trim().slice(0, 120);
  const decisionNote = String((rec && rec.decisionNote !== undefined ? rec.decisionNote : (existing && existing.decisionNote)) || '').trim().slice(0, 400);

  await execSql(
    `INSERT INTO ws_personal_access_requests (email, uid, display_name, status, requested_at, last_attempt_at, reviewed_at, reviewed_by, decision_note)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (email) DO UPDATE SET
       uid = CASE WHEN EXCLUDED.uid <> '' THEN EXCLUDED.uid ELSE ws_personal_access_requests.uid END,
       display_name = CASE WHEN EXCLUDED.display_name <> '' THEN EXCLUDED.display_name ELSE ws_personal_access_requests.display_name END,
       status = EXCLUDED.status,
       requested_at = ws_personal_access_requests.requested_at,
       last_attempt_at = EXCLUDED.last_attempt_at,
       reviewed_at = EXCLUDED.reviewed_at,
       reviewed_by = EXCLUDED.reviewed_by,
       decision_note = EXCLUDED.decision_note`,
    [email, uid, displayName, status, requestedAt, lastAttemptAt, reviewedAt, reviewedBy, decisionNote]
  );
  return getPersonalAccessRequest(email);
}

async function appendAccessAuditLog(entry) {
  await ensureDbReady();
  const now = Date.now();
  const id = String((entry && entry.id) || ('aal_' + now + '_' + Math.random().toString(36).slice(2, 8)));
  const rec = {
    id,
    eventType: String((entry && entry.eventType) || 'unknown').trim().slice(0, 48),
    targetEmail: String((entry && entry.targetEmail) || '').trim().toLowerCase().slice(0, 200),
    targetUid: String((entry && entry.targetUid) || '').trim().slice(0, 128),
    previousValue: String((entry && entry.previousValue) || '').trim().slice(0, 120),
    newValue: String((entry && entry.newValue) || '').trim().slice(0, 120),
    actorType: String((entry && entry.actorType) || 'admin').trim().slice(0, 32),
    actorId: String((entry && entry.actorId) || '').trim().slice(0, 120),
    note: String((entry && entry.note) || '').trim().slice(0, 400),
    createdAt: Number((entry && entry.createdAt) || now)
  };
  await execSql(
    `INSERT INTO ws_access_audit_log (id, event_type, target_email, target_uid, previous_value, new_value, actor_type, actor_id, note, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [rec.id, rec.eventType, rec.targetEmail, rec.targetUid, rec.previousValue, rec.newValue, rec.actorType, rec.actorId, rec.note, rec.createdAt]
  );
  return rec;
}

async function listAccessAuditLog(limit = 100) {
  await ensureDbReady();
  const lim = Math.max(1, Math.min(300, Math.trunc(Number(limit) || 100)));
  const rows = await getAll(
    `SELECT id, event_type, target_email, target_uid, previous_value, new_value, actor_type, actor_id, note, created_at
     FROM ws_access_audit_log
     ORDER BY created_at DESC
     LIMIT $1`,
    [lim]
  );
  return rows.map(r => ({
    id: r.id,
    eventType: r.event_type,
    targetEmail: r.target_email || '',
    targetUid: r.target_uid || '',
    previousValue: r.previous_value || '',
    newValue: r.new_value || '',
    actorType: r.actor_type || 'admin',
    actorId: r.actor_id || '',
    note: r.note || '',
    createdAt: Number(r.created_at || 0)
  }));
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

async function getPortalUser(userKey) {
  await ensureDbReady();
  const key = normalizeStorageKey(userKey);
  if (!key) return null;
  const row = key.includes('@')
    ? await getOne('SELECT payload FROM portal_users WHERE LOWER(TRIM(email)) = $1 LIMIT 1', [key])
    : await getOne('SELECT payload FROM portal_users WHERE email = $1 LIMIT 1', [key]);
  if (!row) return null;
  try { return JSON.parse(row.payload); } catch (_) { return null; }
}

async function savePortalUser(userKey, payload) {
  await ensureDbReady();
  const key = normalizeStorageKey(userKey);
  if (!key) return;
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
async function getLinuxUser(userKey) {
  await ensureDbReady();
  const key = normalizeStorageKey(userKey);
  if (!key) return null;
  const row = key.includes('@')
    ? await getOne('SELECT payload FROM linux_users WHERE LOWER(TRIM(email)) = $1 LIMIT 1', [key])
    : await getOne('SELECT payload FROM linux_users WHERE email = $1 LIMIT 1', [key]);
  if (!row) return null;
  try { return JSON.parse(row.payload); } catch (_) { return null; }
}

async function saveLinuxUser(userKey, payload) {
  await ensureDbReady();
  const key = normalizeStorageKey(userKey);
  if (!key) return;
  await execSql(
    `INSERT INTO linux_users (email, payload, updated_at) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [key, JSON.stringify(payload), Date.now()]
  );
}

// ===== DSA Progress Repositories =====
async function getDsaProgressMap(userKey) {
  await ensureDbReady();
  const key = normalizeStorageKey(userKey);
  if (!key) return {};
  const rows = key.includes('@')
    ? await getAll('SELECT level_id, payload FROM dsa_progress WHERE LOWER(TRIM(user_email)) = $1', [key])
    : await getAll('SELECT level_id, payload FROM dsa_progress WHERE user_email = $1', [key]);
  const out = {};
  for (const r of rows) {
    try { out[r.level_id] = JSON.parse(r.payload); } catch (_) { }
  }
  return out;
}

async function getAllDsaProgressByUserMap() {
  await ensureDbReady();
  const rows = await getAll('SELECT user_email, level_id, payload FROM dsa_progress');
  const out = {};
  for (const r of rows) {
    const k = normalizeStorageKey(r.user_email);
    if (!k) continue;
    if (!out[k]) out[k] = {};
    try { out[k][r.level_id] = JSON.parse(r.payload); } catch (_) { }
  }
  return out;
}

async function saveDsaLevelProgress(userKey, levelId, payload) {
  await ensureDbReady();
  const key = normalizeStorageKey(userKey);
  if (!key) return;
  await execSql(
    `INSERT INTO dsa_progress (user_email, level_id, payload, updated_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_email, level_id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [key, String(levelId), JSON.stringify(payload), Date.now()]
  );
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

function sanitizeProgramTitle(rawTitle, programKey, language) {
  const firstLine = String(rawTitle == null ? '' : rawTitle)
    .split(/\r?\n/)
    .map(s => s.trim())
    .find(Boolean) || '';
  const looksLikeCode = /^(#include\b|import\s+|from\s+\S+\s+import\b|package\s+|public\s+class\b|class\s+\w+|using\s+namespace\b|int\s+main\s*\(|void\s+main\s*\(|def\s+\w+\s*\(|SELECT\s+|CREATE\s+|INSERT\s+|UPDATE\s+|DELETE\s+|\/\*|\/\/|--\s|\{|\})/i.test(firstLine) || firstLine.length > 140;
  if (firstLine && !looksLikeCode) {
    return firstLine.slice(0, 240);
  }
  const keyClean = String(programKey || '').trim();
  const langLabel = language ? String(language).toUpperCase() : 'Code';
  if (keyClean) {
    const qMatch = keyClean.match(/_q_(\d+)$/i);
    if (qMatch) return `${langLabel} Program #${Number(qMatch[1]) + 1}`;
    return keyClean.replace(/[_-]+/g, ' ').slice(0, 120);
  }
  return `${langLabel} Saved Program`;
}

function normalizeCodeLibraryLang(lang) {
  const clean = String(lang || '').trim().toLowerCase();
  if (clean === 'c' || clean === 'cpp' || clean === 'python' || clean === 'java' || clean === 'sql' || clean === 'javascript' || clean === 'php' || clean === 'linux') {
    return clean;
  }
  if (clean === 'py') return 'python';
  if (clean === 'js') return 'javascript';
  if (clean === 'c++') return 'cpp';
  return '';
}

function mapCodeLibraryRow(r) {
  let testResults = null;
  if (r.test_results_json) {
    try { testResults = JSON.parse(r.test_results_json); } catch (_) { testResults = null; }
  }
  const createdAt = Number(r.created_at || 0) || Number(r.updated_at || 0);
  const updatedAt = Number(r.updated_at || 0) || createdAt;
  return {
    recordId: r.record_id || `${r.student_key}::${r.language}::${r.program_key}`,
    studentUid: r.student_uid || r.student_key || '',
    studentEmail: r.student_email || '',
    language: r.language,
    programKey: r.program_key,
    courseName: r.course_name || (r.language === 'c' ? 'C Programming' : String(r.language || '').toUpperCase()),
    courseLevel: r.course_level || '',
    levelNumber: Number(r.level_number || 0),
    setNumber: Number(r.set_number || 0),
    questionNumber: Number(r.question_number || 0),
    programName: sanitizeProgramTitle(r.program_name, r.program_key, r.language),
    questionText: r.question_text || '',
    sourceCode: r.source_code,
    latestOutput: r.latest_output || '',
    submissionStatus: r.submission_status || 'SUBMITTED',
    completionStatus: r.completion_status || '',
    testResults,
    createdAt,
    updatedAt
  };
}

async function upsertCodeLibraryEntry(entry) {
  await ensureDbReady();
  const studentKey = normalizeStorageKey(entry && entry.studentKey);
  const language = normalizeCodeLibraryLang(entry && entry.language);
  const programKey = String((entry && entry.programKey) || '').trim().slice(0, 160);
  const courseLevel = String((entry && entry.courseLevel) || '').trim().slice(0, 160);
  const programName = sanitizeProgramTitle(entry && entry.programName, programKey, language);
  const sourceCode = String((entry && entry.sourceCode) == null ? '' : entry.sourceCode);
  const latestOutput = String((entry && entry.latestOutput) == null ? '' : entry.latestOutput).slice(0, 16000);
  const updatedAt = Number((entry && entry.updatedAt) || Date.now()) || Date.now();
  const createdAt = Number((entry && entry.createdAt) || updatedAt) || updatedAt;
  const recordId = String((entry && entry.recordId) || `${studentKey}::${language}::${programKey}`).slice(0, 240);
  const studentUid = String((entry && entry.studentUid) || studentKey).trim().slice(0, 160);
  const studentEmail = String((entry && entry.studentEmail) || '').trim().toLowerCase().slice(0, 200);
  const courseName = String((entry && entry.courseName) || (language === 'c' ? 'C Programming' : language.toUpperCase())).trim().slice(0, 120);
  const levelNumber = Math.max(0, Math.trunc(Number(entry && entry.levelNumber) || 0));
  const setNumber = Math.max(0, Math.trunc(Number(entry && entry.setNumber) || 0));
  const questionNumber = Math.max(0, Math.trunc(Number(entry && entry.questionNumber) || 0));
  const questionText = String((entry && entry.questionText) || '').slice(0, 8000);
  const submissionStatus = String((entry && entry.submissionStatus) || 'SUBMITTED').trim().slice(0, 40);
  const completionStatus = String((entry && entry.completionStatus) || '').trim().slice(0, 40);
  let testResultsJson = '';
  if (entry && entry.testResults && typeof entry.testResults === 'object') {
    try { testResultsJson = JSON.stringify(entry.testResults).slice(0, 16000); } catch (_) { testResultsJson = ''; }
  }
  if (!studentKey || !language || !programKey || !programName || !sourceCode.trim()) {
    throw new Error('Valid studentKey, language, programKey, programName, and sourceCode are required.');
  }

  const cols = `student_key, language, program_key, course_level, program_name, source_code, latest_output, updated_at,
    record_id, student_uid, student_email, course_name, level_number, set_number, question_number,
    question_text, submission_status, completion_status, test_results_json, created_at`;
  const params = [
    studentKey, language, programKey, courseLevel, programName, sourceCode, latestOutput, updatedAt,
    recordId, studentUid, studentEmail, courseName, levelNumber, setNumber, questionNumber,
    questionText, submissionStatus, completionStatus, testResultsJson, createdAt
  ];

  if (entry && entry.onlyIfNewer) {
    await execSql(
      `INSERT INTO code_library (${cols})
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       ON CONFLICT (student_key, language, program_key) DO NOTHING`,
      params
    );
  } else {
    await execSql(
      `INSERT INTO code_library (${cols})
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       ON CONFLICT (student_key, language, program_key) DO UPDATE SET
         course_level = EXCLUDED.course_level,
         program_name = EXCLUDED.program_name,
         source_code = EXCLUDED.source_code,
         latest_output = EXCLUDED.latest_output,
         updated_at = EXCLUDED.updated_at,
         record_id = CASE WHEN code_library.record_id IS NOT NULL AND code_library.record_id != '' THEN code_library.record_id ELSE EXCLUDED.record_id END,
         student_uid = CASE WHEN EXCLUDED.student_uid != '' THEN EXCLUDED.student_uid ELSE code_library.student_uid END,
         student_email = CASE WHEN EXCLUDED.student_email != '' THEN EXCLUDED.student_email ELSE code_library.student_email END,
         course_name = CASE WHEN EXCLUDED.course_name != '' THEN EXCLUDED.course_name ELSE code_library.course_name END,
         level_number = CASE WHEN EXCLUDED.level_number > 0 THEN EXCLUDED.level_number ELSE code_library.level_number END,
         set_number = CASE WHEN EXCLUDED.set_number > 0 THEN EXCLUDED.set_number ELSE code_library.set_number END,
         question_number = CASE WHEN EXCLUDED.question_number > 0 THEN EXCLUDED.question_number ELSE code_library.question_number END,
         question_text = CASE WHEN EXCLUDED.question_text != '' THEN EXCLUDED.question_text ELSE code_library.question_text END,
         submission_status = EXCLUDED.submission_status,
         completion_status = EXCLUDED.completion_status,
         test_results_json = CASE WHEN EXCLUDED.test_results_json != '' THEN EXCLUDED.test_results_json ELSE code_library.test_results_json END,
         created_at = CASE WHEN code_library.created_at > 0 THEN code_library.created_at ELSE EXCLUDED.created_at END
       WHERE code_library.updated_at <= EXCLUDED.updated_at`,
      params
    );
  }

  const saved = await getCodeLibraryEntry(studentKey, language, programKey);
  return saved || mapCodeLibraryRow({
    student_key: studentKey, language, program_key: programKey, course_level: courseLevel,
    program_name: programName, source_code: sourceCode, latest_output: latestOutput, updated_at: updatedAt,
    record_id: recordId, student_uid: studentUid, student_email: studentEmail, course_name: courseName,
    level_number: levelNumber, set_number: setNumber, question_number: questionNumber,
    question_text: questionText, submission_status: submissionStatus, completion_status: completionStatus,
    test_results_json: testResultsJson, created_at: createdAt
  });
}

async function getCodeLibraryEntries(rawStudentKey, rawLanguage) {
  await ensureDbReady();
  const studentKey = normalizeStorageKey(rawStudentKey);
  if (!studentKey) return [];
  const langFilter = rawLanguage ? normalizeCodeLibraryLang(rawLanguage) : '';
  const selCols = `student_key, language, program_key, course_level, program_name, source_code, latest_output, updated_at,
    record_id, student_uid, student_email, course_name, level_number, set_number, question_number,
    question_text, submission_status, completion_status, test_results_json, created_at`;
  const rows = langFilter
    ? await getAll(
        `SELECT ${selCols}
         FROM code_library
         WHERE student_key = $1 AND language = $2
         ORDER BY level_number ASC, set_number ASC, question_number ASC, updated_at DESC`,
        [studentKey, langFilter]
      )
    : await getAll(
        `SELECT ${selCols}
         FROM code_library
         WHERE student_key = $1
         ORDER BY updated_at DESC`,
        [studentKey]
      );
  return rows.map(mapCodeLibraryRow);
}

async function getAllCodeLibraryMap() {
  await ensureDbReady();
  const selCols = `student_key, language, program_key, course_level, program_name, source_code, latest_output, updated_at,
    record_id, student_uid, student_email, course_name, level_number, set_number, question_number,
    question_text, submission_status, completion_status, test_results_json, created_at`;
  const rows = await getAll(`SELECT ${selCols} FROM code_library ORDER BY updated_at DESC`);
  const out = {};
  for (const r of rows) {
    const k = normalizeStorageKey(r.student_key);
    if (!k) continue;
    if (!out[k]) out[k] = [];
    out[k].push(mapCodeLibraryRow(r));
  }
  return out;
}

async function getCodeLibraryEntry(rawStudentKey, rawLanguage, rawProgramKey) {
  await ensureDbReady();
  const studentKey = normalizeStorageKey(rawStudentKey);
  const language = normalizeCodeLibraryLang(rawLanguage);
  const programKey = String(rawProgramKey || '').trim().slice(0, 160);
  if (!studentKey || !language || !programKey) return null;
  const r = await getOne(
    `SELECT student_key, language, program_key, course_level, program_name, source_code, latest_output, updated_at,
      record_id, student_uid, student_email, course_name, level_number, set_number, question_number,
      question_text, submission_status, completion_status, test_results_json, created_at
     FROM code_library
     WHERE student_key = $1 AND language = $2 AND program_key = $3`,
    [studentKey, language, programKey]
  );
  return r ? mapCodeLibraryRow(r) : null;
}

async function deleteCodeLibraryEntry(rawStudentKey, rawLanguage, rawProgramKey) {
  await ensureDbReady();
  const studentKey = normalizeStorageKey(rawStudentKey);
  const language = normalizeCodeLibraryLang(rawLanguage);
  const programKey = String(rawProgramKey || '').trim().slice(0, 160);
  if (!studentKey || !language || !programKey) return false;
  const existing = await getCodeLibraryEntry(studentKey, language, programKey);
  if (!existing) return false;
  await execSql(
    `DELETE FROM code_library WHERE student_key = $1 AND language = $2 AND program_key = $3`,
    [studentKey, language, programKey]
  );
  return true;
}

// ===== Announcements, Feedback, Notifications & Custom Questions =====
async function listAnnouncements(onlyActive = false) {
  await ensureDbReady();
  const rows = onlyActive
    ? await getAll('SELECT * FROM ws_announcements WHERE active = 1 ORDER BY created_at DESC LIMIT 50')
    : await getAll('SELECT * FROM ws_announcements ORDER BY created_at DESC LIMIT 100');
  return rows.map(r => ({
    id: r.id,
    title: r.title,
    message: r.message,
    kind: r.kind || 'announcement',
    active: !!r.active,
    createdAt: Number(r.created_at || 0),
    updatedAt: Number(r.updated_at || 0)
  }));
}

async function upsertAnnouncement(rec) {
  await ensureDbReady();
  const now = Date.now();
  const id = String(rec.id || ('ann_' + now + '_' + Math.random().toString(36).slice(2, 7)));
  await execSql(
    `INSERT INTO ws_announcements (id, title, message, kind, active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, message = EXCLUDED.message, kind = EXCLUDED.kind, active = EXCLUDED.active, updated_at = EXCLUDED.updated_at`,
    [id, String(rec.title || '').slice(0, 160), String(rec.message || '').slice(0, 4000), String(rec.kind || 'announcement').slice(0, 40), rec.active === false ? 0 : 1, Number(rec.createdAt || now), now]
  );
  return { id, title: String(rec.title || ''), message: String(rec.message || ''), kind: String(rec.kind || 'announcement'), active: rec.active !== false, createdAt: Number(rec.createdAt || now), updatedAt: now };
}

async function deleteAnnouncement(id) {
  await ensureDbReady();
  await execSql('DELETE FROM ws_announcements WHERE id = $1', [String(id || '')]);
  return true;
}

async function createFeedback(entry) {
  await ensureDbReady();
  const now = Date.now();
  const id = 'fb_' + now + '_' + Math.random().toString(36).slice(2, 7);
  await execSql(
    `INSERT INTO ws_feedback (id, student_uid, student_email, student_name, category, subject, message, status, admin_reply, replied_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      id,
      String(entry.studentUid || ''),
      String(entry.studentEmail || '').toLowerCase(),
      String(entry.studentName || 'Student').slice(0, 120),
      String(entry.category || 'Bug').slice(0, 40),
      String(entry.subject || '').slice(0, 200),
      String(entry.message || '').slice(0, 5000),
      'Open',
      '',
      null,
      now,
      now
    ]
  );
  return {
    id,
    studentUid: String(entry.studentUid || ''),
    studentEmail: String(entry.studentEmail || '').toLowerCase(),
    studentName: String(entry.studentName || 'Student'),
    category: String(entry.category || 'Bug'),
    subject: String(entry.subject || ''),
    message: String(entry.message || ''),
    status: 'Open',
    adminReply: '',
    repliedAt: null,
    createdAt: now,
    updatedAt: now
  };
}

async function listFeedbackForStudent(studentUid, studentEmail) {
  await ensureDbReady();
  const rows = await getAll(
    'SELECT * FROM ws_feedback WHERE student_uid = $1 OR LOWER(student_email) = $2 ORDER BY created_at DESC LIMIT 100',
    [String(studentUid || ''), String(studentEmail || '').trim().toLowerCase()]
  );
  return rows.map(r => ({
    id: r.id,
    studentUid: r.student_uid,
    studentEmail: r.student_email,
    studentName: r.student_name,
    category: r.category,
    subject: r.subject,
    message: r.message,
    status: r.status,
    adminReply: r.admin_reply || '',
    repliedAt: r.replied_at ? Number(r.replied_at) : null,
    createdAt: Number(r.created_at || 0),
    updatedAt: Number(r.updated_at || 0)
  }));
}

async function listAllFeedback() {
  await ensureDbReady();
  const rows = await getAll('SELECT * FROM ws_feedback ORDER BY created_at DESC LIMIT 200');
  return rows.map(r => ({
    id: r.id,
    studentUid: r.student_uid,
    studentEmail: r.student_email,
    studentName: r.student_name,
    category: r.category,
    subject: r.subject,
    message: r.message,
    status: r.status,
    adminReply: r.admin_reply || '',
    repliedAt: r.replied_at ? Number(r.replied_at) : null,
    createdAt: Number(r.created_at || 0),
    updatedAt: Number(r.updated_at || 0)
  }));
}

async function updateFeedbackAdmin(id, updates) {
  await ensureDbReady();
  const row = await getOne('SELECT * FROM ws_feedback WHERE id = $1', [String(id || '')]);
  if (!row) return null;
  const now = Date.now();
  const nextStatus = updates.status ? String(updates.status).slice(0, 40) : row.status;
  const nextReply = updates.adminReply !== undefined ? String(updates.adminReply).slice(0, 4000) : (row.admin_reply || '');
  const repliedAt = updates.adminReply !== undefined ? now : row.replied_at;
  await execSql(
    'UPDATE ws_feedback SET status = $1, admin_reply = $2, replied_at = $3, updated_at = $4 WHERE id = $5',
    [nextStatus, nextReply, repliedAt, now, row.id]
  );
  if (updates.adminReply && String(updates.adminReply).trim()) {
    await createNotification({
      targetUid: row.student_uid,
      kind: 'reply',
      title: `Admin Reply: ${row.subject || row.category}`,
      body: String(updates.adminReply).trim().slice(0, 500),
      meta: { feedbackId: row.id, category: row.category, status: nextStatus }
    });
  }
  return {
    id: row.id,
    studentUid: row.student_uid,
    studentEmail: row.student_email,
    studentName: row.student_name,
    category: row.category,
    subject: row.subject,
    message: row.message,
    status: nextStatus,
    adminReply: nextReply,
    repliedAt: repliedAt ? Number(repliedAt) : null,
    createdAt: Number(row.created_at || 0),
    updatedAt: now
  };
}

async function createNotification(entry) {
  await ensureDbReady();
  const now = Date.now();
  const id = 'ntf_' + now + '_' + Math.random().toString(36).slice(2, 7);
  await execSql(
    `INSERT INTO ws_notifications (id, target_uid, kind, title, body, meta, read_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      String(entry.targetUid || 'all'),
      String(entry.kind || 'announcement').slice(0, 40),
      String(entry.title || '').slice(0, 180),
      String(entry.body || '').slice(0, 2000),
      JSON.stringify(entry.meta || {}),
      null,
      now
    ]
  );
  return id;
}

async function getBroadcastReadMap(uid) {
  const cleanUid = normalizeStorageKey(uid || '');
  if (!cleanUid) return {};
  const rec = await getPortalMeta('notif_read_' + cleanUid, null);
  return (rec && typeof rec === 'object' && !Array.isArray(rec)) ? rec : {};
}

async function setBroadcastReadMap(uid, map) {
  const cleanUid = normalizeStorageKey(uid || '');
  if (!cleanUid) return;
  await setPortalMeta('notif_read_' + cleanUid, map || {});
}

async function listNotificationsForStudent(uid) {
  await ensureDbReady();
  const rows = await getAll(
    "SELECT * FROM ws_notifications WHERE target_uid = $1 OR target_uid = 'all' ORDER BY created_at DESC LIMIT 80",
    [String(uid || '')]
  );
  const broadcastReadMap = await getBroadcastReadMap(uid);
  return rows.map(r => {
    let meta = {};
    try { meta = JSON.parse(r.meta || '{}'); } catch (_) { }
    const isBroadcast = String(r.target_uid || '') === 'all';
    const readAt = isBroadcast
      ? (broadcastReadMap[r.id] ? Number(broadcastReadMap[r.id]) : null)
      : (r.read_at ? Number(r.read_at) : null);
    return {
      id: r.id,
      targetUid: r.target_uid,
      kind: r.kind,
      title: r.title,
      body: r.body,
      meta,
      readAt,
      createdAt: Number(r.created_at || 0)
    };
  });
}

async function markNotificationsRead(uid, notifId) {
  await ensureDbReady();
  const now = Date.now();
  const uidStr = String(uid || '');
  if (notifId) {
    const idStr = String(notifId);
    const row = await getOne('SELECT id, target_uid FROM ws_notifications WHERE id = $1', [idStr]);
    if (!row) return true;
    if (String(row.target_uid || '') === 'all') {
      const readMap = await getBroadcastReadMap(uidStr);
      readMap[idStr] = now;
      await setBroadcastReadMap(uidStr, readMap);
    } else if (String(row.target_uid || '') === uidStr) {
      await execSql(
        'UPDATE ws_notifications SET read_at = $1 WHERE id = $2 AND target_uid = $3',
        [now, idStr, uidStr]
      );
    }
  } else {
    await execSql(
      'UPDATE ws_notifications SET read_at = $1 WHERE target_uid = $2 AND read_at IS NULL',
      [now, uidStr]
    );
    const bRows = await getAll("SELECT id FROM ws_notifications WHERE target_uid = 'all' ORDER BY created_at DESC LIMIT 80");
    if (bRows.length) {
      const readMap = await getBroadcastReadMap(uidStr);
      let changed = false;
      for (const r of bRows) {
        if (!readMap[r.id]) {
          readMap[r.id] = now;
          changed = true;
        }
      }
      if (changed) await setBroadcastReadMap(uidStr, readMap);
    }
  }
  return true;
}

async function listCustomQuestions(course) {
  await ensureDbReady();
  const rows = course
    ? await getAll('SELECT * FROM ws_custom_questions WHERE LOWER(course) = $1 ORDER BY level ASC, set_num ASC, created_at ASC', [String(course).trim().toLowerCase()])
    : await getAll('SELECT * FROM ws_custom_questions ORDER BY course ASC, level ASC, set_num ASC, created_at ASC');
  return rows.map(r => {
    let payload = {};
    try { payload = JSON.parse(r.payload || '{}'); } catch (_) { }
    return Object.assign({}, payload, {
      id: r.id,
      course: r.course,
      level: Number(r.level || 1),
      setNum: Number(r.set_num || 1),
      createdAt: Number(r.created_at || 0),
      updatedAt: Number(r.updated_at || 0)
    });
  });
}

async function upsertCustomQuestion(qObj) {
  await ensureDbReady();
  const now = Date.now();
  const id = String(qObj.id || ('cq_' + now + '_' + Math.random().toString(36).slice(2, 7)));
  const course = String(qObj.course || 'c').trim().toLowerCase();
  const level = Math.max(1, Math.trunc(Number(qObj.level || 1)));
  const setNum = Math.max(1, Math.trunc(Number(qObj.setNum || 1)));
  const cleanPayload = Object.assign({}, qObj, { id, course, level, setNum, custom: true, updatedAt: now });
  await execSql(
    `INSERT INTO ws_custom_questions (id, course, level, set_num, payload, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET course = EXCLUDED.course, level = EXCLUDED.level, set_num = EXCLUDED.set_num, payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
    [id, course, level, setNum, JSON.stringify(cleanPayload), Number(qObj.createdAt || now), now]
  );
  return cleanPayload;
}

async function deleteCustomQuestion(id) {
  await ensureDbReady();
  await execSql('DELETE FROM ws_custom_questions WHERE id = $1', [String(id || '')]);
  return true;
}

module.exports = {
  DATA_DIR,
  SQLITE_PATH,
  initCentralDb,
  getDbInfo,
  normalizeStorageKey,
  getAuthUser,
  getAuthUserByUid,
  getAllAuthUsers,
  upsertAuthUser,
  deleteAuthUser,
  resolveStudentStorageKey,
  migrateStudentRecordsToUid,
  mergePortalPayloadSafe,
  getRegistrationStatus,
  registerFirstStudentAtomic,
  clearHistoricalActivityMeta,
  getSessionRow,
  createSessionRow,
  deleteSessionRow,
  deleteSessionsForEmail,
  deleteSessionsForUid,
  deleteNonInstitutionalStudentSessions,
  getPersonalAccessRequest,
  listPersonalAccessRequests,
  upsertPersonalAccessRequest,
  appendAccessAuditLog,
  listAccessAuditLog,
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
  getAllDsaProgressByUserMap,
  saveDsaLevelProgress,
  getAllAptMcqVideosMap,
  saveAptMcqVideo,
  seedAptMcqVideosIfEmpty,
  getStudySubjectsForUser,
  upsertStudySubject,
  normalizeCodeLibraryLang,
  sanitizeProgramTitle,
  upsertCodeLibraryEntry,
  getCodeLibraryEntries,
  getAllCodeLibraryMap,
  getCodeLibraryEntry,
  deleteCodeLibraryEntry,
  listAnnouncements,
  upsertAnnouncement,
  deleteAnnouncement,
  createFeedback,
  listFeedbackForStudent,
  listAllFeedback,
  updateFeedbackAdmin,
  createNotification,
  listNotificationsForStudent,
  markNotificationsRead,
  listCustomQuestions,
  upsertCustomQuestion,
  deleteCustomQuestion,
  resolvePostgresUrl
};
