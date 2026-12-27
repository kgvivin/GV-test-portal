const { Pool } = require("pg");

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  const names = [
    "ipr_attempts",
    "ipr_meta",
    "portal_notifications",
    "portal_reminder_prefs",
    "study_targets",
    "study_roadmap_items",
    "trainer_daily_logs",
    "trainer_solved_questions"
  ];

  try {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2)",
      ["public", names]
    );

    console.log("DEPRECATED TABLES FOUND:", result.rows);
  } finally {
    await pool.end();
  }
}

main().catch(e => console.error("CHECK FAILED:", e.message));
