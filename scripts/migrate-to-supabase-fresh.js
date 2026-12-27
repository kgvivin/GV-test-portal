'use strict';

/**
 * Controlled Fresh-Launch Migration to Supabase PostgreSQL.
 *
 * Non-destructive:
 * - Reads ONLY approved config/content tables from local SQLite (or SOURCE_DATABASE_URL):
 *   auth_meta (excluding login_activity & registration_notifications),
 *   portal_meta, apt_mcq_videos, ws_announcements, ws_custom_questions.
 * - Explicitly SKIPS all student accounts, sessions, admin tokens, progress,
 *   Code Library items, feedback, notifications, and access audit logs.
 * - Never deletes or modifies source SQLite or existing Neon records.
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const centralDb = require('../central-db');

const EXCLUDED_AUTH_META_KEYS = new Set(['login_activity', 'registration_notifications']);

async function readSourceTables() {
  const srcUrl = String(process.env.SOURCE_DATABASE_URL || '').trim();
  if (srcUrl) {
    const srcPool = new Pool({
      connectionString: srcUrl,
      ssl: /localhost|127\.0\.0\.1/i.test(srcUrl) ? false : { rejectUnauthorized: false }
    });
    try {
      const q = async (sql) => (await srcPool.query(sql)).rows || [];
      return {
        sourceType: 'postgres',
        authMeta: (await q('SELECT key, payload, updated_at FROM auth_meta')).filter(r => !EXCLUDED_AUTH_META_KEYS.has(r.key)),
        portalMeta: await q('SELECT key, payload, updated_at FROM portal_meta'),
        aptVideos: await q('SELECT video_id, payload, updated_at FROM apt_mcq_videos'),
        announcements: await q('SELECT id, title, message, kind, active, created_at, updated_at FROM ws_announcements'),
        customQuestions: await q('SELECT id, course, level, set_num, payload, created_at, updated_at FROM ws_custom_questions')
      };
    } finally {
      await srcPool.end();
    }
  }

  const sqlitePath = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..'), 'gv-portal.sqlite');
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`Source SQLite database not found at ${sqlitePath}`);
  }
  const { DatabaseSync } = require('node:sqlite');
  const sdb = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const all = (sql) => sdb.prepare(sql).all();
    return {
      sourceType: 'sqlite',
      authMeta: all('SELECT key, payload, updated_at FROM auth_meta').filter(r => !EXCLUDED_AUTH_META_KEYS.has(r.key)),
      portalMeta: all('SELECT key, payload, updated_at FROM portal_meta'),
      aptVideos: all('SELECT video_id, payload, updated_at FROM apt_mcq_videos'),
      announcements: all('SELECT id, title, message, kind, active, created_at, updated_at FROM ws_announcements'),
      customQuestions: all('SELECT id, course, level, set_num, payload, created_at, updated_at FROM ws_custom_questions')
    };
  } finally {
    sdb.close();
  }
}

async function run() {
  const targetUrl = String(process.env.TARGET_DATABASE_URL || process.env.DATABASE_URL || '').trim();
  if (!targetUrl) {
    console.error('Missing TARGET_DATABASE_URL or DATABASE_URL for Supabase PostgreSQL.');
    process.exit(1);
  }

  // Ensure schema exists in target PostgreSQL via central-db.js
  process.env.DATABASE_URL = targetUrl;
  await centralDb.initCentralDb();

  const src = await readSourceTables();
  const targetPool = new Pool({
    connectionString: targetUrl,
    ssl: /localhost|127\.0\.0\.1/i.test(targetUrl) ? false : { rejectUnauthorized: false },
    max: 5
  });

  const client = await targetPool.connect();
  try {
    await client.query('BEGIN');

    for (const r of src.authMeta) {
      await client.query(
        'INSERT INTO auth_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING',
        [r.key, r.payload, Number(r.updated_at || Date.now())]
      );
    }
    for (const r of src.portalMeta) {
      await client.query(
        'INSERT INTO portal_meta (key, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING',
        [r.key, r.payload, Number(r.updated_at || Date.now())]
      );
    }
    for (const r of src.aptVideos) {
      await client.query(
        'INSERT INTO apt_mcq_videos (video_id, payload, updated_at) VALUES ($1, $2, $3) ON CONFLICT (video_id) DO NOTHING',
        [r.video_id, r.payload, Number(r.updated_at || Date.now())]
      );
    }
    for (const r of src.announcements) {
      await client.query(
        'INSERT INTO ws_announcements (id, title, message, kind, active, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING',
        [r.id, r.title, r.message, r.kind || 'announcement', Number(r.active ? 1 : 0), Number(r.created_at || Date.now()), Number(r.updated_at || Date.now())]
      );
    }
    for (const r of src.customQuestions) {
      await client.query(
        'INSERT INTO ws_custom_questions (id, course, level, set_num, payload, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING',
        [r.id, r.course, Number(r.level || 1), Number(r.set_num || 1), r.payload, Number(r.created_at || Date.now()), Number(r.updated_at || Date.now())]
      );
    }

    await client.query('COMMIT');

    const countOf = async (tbl) => Number((await client.query(`SELECT COUNT(*) AS c FROM ${tbl}`)).rows[0].c);
    console.log(JSON.stringify({
      ok: true,
      sourceType: src.sourceType,
      migrated: {
        auth_meta: src.authMeta.length,
        portal_meta: src.portalMeta.length,
        apt_mcq_videos: src.aptVideos.length,
        ws_announcements: src.announcements.length,
        ws_custom_questions: src.customQuestions.length
      },
      targetCounts: {
        auth_meta: await countOf('auth_meta'),
        portal_meta: await countOf('portal_meta'),
        apt_mcq_videos: await countOf('apt_mcq_videos'),
        ws_announcements: await countOf('ws_announcements'),
        ws_custom_questions: await countOf('ws_custom_questions'),
        auth_users: await countOf('auth_users'),
        auth_sessions: await countOf('auth_sessions'),
        auth_admin_tokens: await countOf('auth_admin_tokens'),
        portal_users: await countOf('portal_users'),
        code_library: await countOf('code_library'),
        dsa_progress: await countOf('dsa_progress'),
        linux_users: await countOf('linux_users')
      }
    }, null, 2));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await targetPool.end();
  }
}

run().catch((err) => {
  console.error('Migration failed:', err && err.message ? err.message : err);
  process.exit(1);
});
