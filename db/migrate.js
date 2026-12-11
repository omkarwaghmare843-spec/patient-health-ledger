// Creates all 21 tables (db/schema.sql) and loads demo data (db/seed.sql).
//   npm run db:setup          -> schema + demo data
//   npm run db:schema         -> schema only (empty tables)
// WARNING: drops and recreates the "ledger" schema. All data in it is erased.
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
      await attachDemoFiles(client);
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

// Seeded documents have no file; give each one a small one-page PDF so "Open" works.
async function attachDemoFiles(client) {
  const { rows } = await client.query(`
    SELECT d.document_id, d.doc_type, d.title, p.full_name, p.patient_code, to_char(d.uploaded_at, 'YYYY-MM-DD') AS day
    FROM ledger.medical_documents d JOIN ledger.patients p ON p.patient_id = d.patient_id
    WHERE d.content IS NULL`);
  for (const d of rows) {
    const pdf = makePdf([
      `${d.title} (${d.doc_type})`,
      `Patient: ${d.full_name}, ${d.patient_code}`,
      `Date: ${d.day}`,
      '',
      'Findings: Lung fields are clear. No active lesion.',
      'Heart size is within normal limits.',
      'Impression: Normal chest radiograph.',
      '',
      'DEMO DOCUMENT. Fictional patient, not a real report.',
    ]);
    await client.query(
      `UPDATE ledger.medical_documents SET content = $2, mime_type = 'application/pdf', size_bytes = $3,
         sha256 = encode(sha256($2), 'hex') WHERE document_id = $1`,
      [d.document_id, pdf, pdf.length]);
  }
}

// Minimal single-page PDF (Helvetica, one line of text per entry).
function makePdf(lines) {
  const esc = (t) => t.replace(/[\\()]/g, (c) => '\\' + c).replace(/[^\x20-\x7e]/g, '');
  const text = ['BT', '/F1 18 Tf', '56 780 Td', `(${esc(lines[0])}) Tj`, '/F1 12 Tf', '0 -14 Td']
    .concat(lines.slice(1).flatMap((l) => ['0 -20 Td', `(${esc(l)}) Tj`]), 'ET').join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => { const at = Buffer.byteLength(out); out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function describe(err) {
  if (err.errors?.length) return err.errors.map((e) => `${e.code || ''} ${e.address || ''} ${e.message}`).join('; ');
  return [err.code, err.message, err.position && `at position ${err.position}`].filter(Boolean).join(' ') || String(err);
}

main().catch((err) => {
  console.error('Migration failed:', describe(err));
  process.exit(1);
});
