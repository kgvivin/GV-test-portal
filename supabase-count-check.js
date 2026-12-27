const { Pool } = require("pg");

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  const tables = [
    "auth_users",
    "auth_sessions",
    "auth_admin_tokens",
    "auth_fp_tokens",
    "portal_users",
    "linux_users",
    "dsa_progress",
    "code_library",
    "auth_meta",
    "portal_meta",
    "apt_mcq_videos",
    "ws_announcements",
    "ws_custom_questions",
    "ws_feedback",
    "ws_notifications",
    "ws_personal_access_requests",
    "ws_access_audit_log",
    "study_subjects"
  ];

  try {
    for (const table of tables) {
      const result = await pool.query(
        `SELECT COUNT(*)::int AS count FROM public."${table}"`
      );
      console.log(`${table}: ${result.rows[0].count}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error("CHECK FAILED:", error.message);
  process.exitCode = 1;
});
