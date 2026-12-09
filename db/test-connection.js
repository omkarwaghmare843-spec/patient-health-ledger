// Quick check that the app can reach the database and the data looks right.
//   npm run db:test
const { pool, query } = require('../src/db');

async function main() {
  const v = await query('SELECT version(), now() AS server_time');
  console.log('Connected:', v.rows[0].version.split(',')[0]);
  console.log('Server time:', v.rows[0].server_time.toISOString());

  const counts = await query(`
    SELECT relname AS table, n_live_tup AS approx_rows
    FROM pg_stat_user_tables WHERE schemaname = 'ledger' ORDER BY relname`);
  console.log(`\nTables in "ledger": ${counts.rowCount}`);

  const patients = await query(
    'SELECT patient_code, full_name, gender, blood_group FROM ledger.patients ORDER BY patient_code');
  console.log('\nPatients:');
  console.table(patients.rows);

  // Consent checks: Dr. Mehta (doctor1) on Priya (lab scope only) and on Rahul (hospital-wide)
  const consent = await query(`
    SELECT
      ledger.has_valid_consent('c0000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000001','LAB')       IS NOT NULL AS mehta_priya_lab,
      ledger.has_valid_consent('c0000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000001','DOCUMENTS') IS NOT NULL AS mehta_priya_docs,
      ledger.has_valid_consent('c0000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000002','ALL')       IS NOT NULL AS mehta_rahul_all,
      ledger.has_valid_consent('c0000000-0000-0000-0000-000000000003','f0000000-0000-0000-0000-000000000002','LAB')       IS NOT NULL AS rao_rahul_expired`);
  console.log('Consent checks (expected: true, false, true, true*):');
  console.table(consent.rows);
  console.log('*Dr. Rao works at the same hospital, so the hospital-wide consent applies even though her personal research consent expired.');

  const chain = await query('SELECT log_id, action, left(prev_hash,12) AS prev, left(row_hash,12) AS hash FROM ledger.access_logs ORDER BY log_id');
  console.log('\nAudit hash chain:');
  console.table(chain.rows);
}

main()
  .catch((err) => { console.error('DB test failed:', err.message); process.exitCode = 1; })
  .finally(() => pool.end());
