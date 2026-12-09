// Creates all 21 tables (db/schema.sql) and loads demo data (db/seed.sql).
//   npm run db:setup          -> schema + demo data
//   npm run db:schema         -> schema only (empty tables)
// WARNING: drops and recreates the "ledger" schema — all data in it is erased.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

async function main() {
  const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('Set MIGRATION_DATABASE_URL or DATABASE_URL in .env');

  const withSeed = !process.argv.includes('--no-seed');
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  // The Supabase pooler sometimes needs a moment on the first connection: retry a few times.
  let client;
  for (let attempt = 1; ; attempt++) {
    client = new Client({ connectionString: url, ssl: isLocal ? false : { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
    try {
      await client.connect();
      break;
    } catch (err) {
      await client.end().catch(() => {});
      if (attempt >= 4) throw err;
      console.log(`   connection attempt ${attempt} failed (${describe(err)}), retrying...`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }

  try {
    console.log('-> Creating schema "ledger" (21 tables)...');
    await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

    if (withSeed) {
      const demoPassword = process.env.DEMO_PASSWORD || 'Demo@1234';
      const hash = await bcrypt.hash(demoPassword, 10);
      const seed = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8')
        .replaceAll('{{DEMO_PASSWORD_HASH}}', hash);
      console.log('-> Loading demo data...');
      await client.query(seed);
      console.log(`   Demo logins use password: ${demoPassword}`);
    }

    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM information_schema.tables
       WHERE table_schema = 'ledger' AND table_type = 'BASE TABLE'`);
    console.log(`Done. Tables in schema "ledger": ${rows[0].n}`);
  } finally {
    await client.end();
  }
}

function describe(err) {
  if (err.errors?.length) return err.errors.map((e) => `${e.code || ''} ${e.address || ''} ${e.message}`).join('; ');
  return [err.code, err.message, err.position && `at position ${err.position}`].filter(Boolean).join(' ') || String(err);
}

main().catch((err) => {
  console.error('Migration failed:', describe(err));
  process.exit(1);
});
