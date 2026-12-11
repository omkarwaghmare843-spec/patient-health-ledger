// Shared PostgreSQL connection pool.
// Works locally and on Vercel serverless functions (one small pool per instance).
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
}

const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase / Neon require TLS; local Postgres usually doesn't have it.
  ssl: isLocal ? false : { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX || 5), // keep small: serverless + pooler
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 12_000,
});

// Idle clients can be dropped by the pooler; don't crash the process.
pool.on('error', (err) => console.error('Idle database client error:', err.message));

// Only failures to *connect* are retried, so a statement never runs twice.
function isConnectError(err) {
  return /connection timeout|timeout expired|Connection terminated|ECONNRESET|ECONNREFUSED|ETIMEDOUT/i.test(
    `${err.message} ${err.code} ${err.cause?.message || ''}`);
}

async function query(text, params) {
  let client;
  for (let attempt = 1; ; attempt++) {
    try {
      client = await pool.connect();
      break;
    } catch (err) {
      if (attempt >= 3 || !isConnectError(err)) throw err;
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
  try {
    return await client.query(text, params);
  } finally {
    client.release();
  }
}

// All tables live in the "ledger" schema, so always write ledger.<table> in queries.
module.exports = { pool, query };
