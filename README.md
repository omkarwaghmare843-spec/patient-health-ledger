# Centralized Patient Health Secured Ledger

A web platform for managing patient health records across hospitals. Patients control access through consent, every access is written to a hash-chained audit ledger, and the analytics dashboards are de-identified.

**Stack:** HTML/CSS/JavaScript (no framework) · Node.js + Express · PostgreSQL (Supabase) · deployable on Vercel.

> Demo data only. Everything in `db/seed.sql` is fictional. Do not load real patient data into a free-tier database.

## Features

| Role | What they can do |
|---|---|
| **Admin** | Network analytics, manage users & roles, hospitals, audit ledger with live integrity check. Sees demographics only, never clinical data. |
| **Doctor** | Dashboard with schedule, results and analytics. Search patients, record visits & diagnoses (ICD-10), prescribe, order lab tests, request consent, emergency "break-glass" access (4 h, always logged). |
| **Nurse/Staff** | Register patients (with treatment consent), record vitals, manage appointments. |
| **Lab Technician** | Priority-sorted worklist: collect sample → in progress → enter result. Results are auto-flagged from reference ranges. |
| **Patient** | View own record, approve, deny, grant or revoke consent (purpose, scope, expiry), and see exactly who viewed their data. |

**Security model**
- **Consent-gated sections.** History, visits, prescriptions, labs and documents are each released only if a valid consent covers them. The consent must be granted to the user or their hospital, have status Granted, and not be expired.
- **Tamper-evident ledger.** `ledger.access_logs` is append-only (UPDATE/DELETE blocked by a trigger). Each row stores the SHA-256 of the previous row, and `ledger.verify_access_logs()` re-hashes the whole chain.
- **Documents.** X-rays, scans and PDF reports (PDF, JPEG, PNG or WebP, up to 3 MB) are stored in `ledger.medical_documents` with a SHA-256 hash. The server checks each file's real type from its bytes. Doctors, nurses and lab staff can upload them when the patient's consent covers documents, and patients can upload to their own record. Every view, download and upload is written to the ledger.
- **Sessions.** Login uses an httpOnly, SameSite=Strict cookie (JWT, 8 h). Passwords are bcrypt-hashed. Repeated failed logins are rate-limited.
- **Database schema is private.** Tables live in a private `ledger` schema that isn't exposed to Supabase's public REST API.

## Run locally

Requires Node.js 20+.

```bash
npm install
cp .env.example .env      # then fill in the values (see below)
npm run db:setup          # creates the 21 tables + demo data (erases the ledger schema!)
npm run db:test           # checks connection, consent logic and ledger
npm run dev               # http://localhost:3000
```

Demo logins (password `Demo@1234`): `admin@demo.test`, `doctor1@demo.test`, `nurse1@demo.test`, `lab1@demo.test`, `patient1@demo.test`, `patient2@demo.test`.

### Environment variables

| Name | Value |
|---|---|
| `DATABASE_URL` | Supabase **Transaction pooler** URI (port 6543). URL-encode special characters in the password (`@` → `%40`). |
| `MIGRATION_DATABASE_URL` | Supabase **Session pooler** URI (port 5432), used by `db:setup` only. |
| `JWT_SECRET` | Long random string: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `DEMO_PASSWORD` | Optional; password for seeded demo users. |

## Deploy to Vercel

1. Push this repo to GitHub (keep it private).
2. On vercel.com, choose **Add New → Project**, import the repo, and leave the framework preset as **Other**. `vercel.json` already configures everything:
   - `public/` is served as static files.
   - `/api/*` goes to the Express function in `api/index.js`.
   - The function region is Mumbai (`bom1`).
3. Under **Settings → Environment Variables**, add `DATABASE_URL` (port 6543) and a **new** `JWT_SECRET`.
4. Deploy, then open `https://<your-app>.vercel.app/api/health`. It should return `"database": "connected"`.

## Project structure

```
api/index.js            Vercel serverless entry (exports the Express app)
src/app.js              Express app: security headers, routes, error handling
src/server.js           Local dev server
src/db.js               PostgreSQL pool (with connect retry)
src/lib/                auth (JWT/roles), access (consent engine), audit (ledger writes), http helpers
src/routes/             auth, patients, lab, appointments, me (patient portal), admin, analytics, lookups
public/                 Frontend: index.html, css/app.css, js/ (core, charts, app shell, pages/)
db/schema.sql           21 tables, triggers, consent function, ledger verification, analytics views
db/seed.sql             Fictional demo data
db/migrate.js           Applies schema + seed
db/test-connection.js   Database smoke test
```

## Database (21 tables, schema `ledger`)

roles · hospitals · departments · users · doctors · staff · patients · allergies · medical_history · appointments · encounters · diagnoses · medications · prescriptions · prescription_items · lab_test_types · lab_orders · lab_results · medical_documents · consents · access_logs

---
Seminar project: *Centralized Patient Health Secured Ledger for Diagnosis and Analytics*, Dept. of E&TC, BVCOEW Pune. Sponsored by Passion Infotech Pvt. Ltd.
