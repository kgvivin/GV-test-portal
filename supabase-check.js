const { Pool } = require("pg");

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing");
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  try {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = $2 ORDER BY table_name",
      ["public", "BASE TABLE"]
    );

    console.log("SUPABASE TABLES:");
    console.log(result.rows.map(row => row.table_name));
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error("CHECK FAILED:", error.message);
  process.exitCode = 1;
});
