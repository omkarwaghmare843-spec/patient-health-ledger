-- =====================================================================
-- Centralized Patient Health Secured Ledger: PostgreSQL schema
-- 21 tables. Safe to re-run: drops and recreates everything.
-- =====================================================================

DROP SCHEMA IF EXISTS ledger CASCADE;
CREATE SCHEMA ledger;
SET search_path TO ledger, public;

-- Unique, human-readable patient ID: PHL-000001, PHL-000002, ...
CREATE SEQUENCE patient_code_seq START 1;

-- Keeps updated_at current on every UPDATE
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------
-- A. ORGANISATION & USERS
-- ---------------------------------------------------------------------

-- 1. roles: Admin, Doctor, Lab Technician, Nurse/Staff, Patient
CREATE TABLE roles (
  role_id      SMALLINT PRIMARY KEY,
  role_name    TEXT NOT NULL UNIQUE,
  description  TEXT
);

-- 2. hospitals: medical institutions A, B, C ... connected to the ledger
CREATE TABLE hospitals (
  hospital_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  registration_no TEXT UNIQUE,
  address        TEXT,
  city           TEXT,
  state          TEXT,
  phone          TEXT,
  email          TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. departments inside a hospital (Cardiology, Radiology, Pathology ...)
CREATE TABLE departments (
  department_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id    UUID NOT NULL REFERENCES hospitals(hospital_id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  UNIQUE (hospital_id, name)
);

-- 4. users: every login account (all 5 roles)
CREATE TABLE users (
  user_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id        SMALLINT NOT NULL REFERENCES roles(role_id),
  hospital_id    UUID REFERENCES hospitals(hospital_id),   -- NULL for patients / super admin
  full_name      TEXT NOT NULL,
  email          TEXT NOT NULL UNIQUE,
  phone          TEXT,
  password_hash  TEXT NOT NULL,                            -- bcrypt hash, never plain text
  is_active      BOOLEAN NOT NULL DEFAULT true,
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. doctors: professional profile for users with role Doctor
CREATE TABLE doctors (
  doctor_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL UNIQUE REFERENCES users(user_id) ON DELETE CASCADE,
  department_id     UUID REFERENCES departments(department_id),
  specialization    TEXT NOT NULL,
  license_no        TEXT NOT NULL UNIQUE,
  qualification     TEXT,
  experience_years  SMALLINT CHECK (experience_years >= 0)
);

-- 6. staff: profile for Lab Technicians and Nurses/Staff
CREATE TABLE staff (
  staff_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL UNIQUE REFERENCES users(user_id) ON DELETE CASCADE,
  department_id  UUID REFERENCES departments(department_id),
  designation    TEXT NOT NULL,          -- e.g. 'Lab Technician', 'Staff Nurse'
  employee_code  TEXT UNIQUE
);

-- ---------------------------------------------------------------------
-- B. PATIENTS
-- ---------------------------------------------------------------------

-- 7. patients: one row per person, with a unique patient code
CREATE TABLE patients (
  patient_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_code    TEXT NOT NULL UNIQUE
                  DEFAULT ('PHL-' || lpad(nextval('ledger.patient_code_seq')::text, 6, '0')),
  user_id         UUID UNIQUE REFERENCES users(user_id) ON DELETE SET NULL, -- patient's own login (optional)
  full_name       TEXT NOT NULL,
  date_of_birth   DATE NOT NULL,
  gender          TEXT NOT NULL CHECK (gender IN ('Male','Female','Other')),
  blood_group     TEXT CHECK (blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  phone           TEXT,
  email           TEXT,
  address         TEXT,
  city            TEXT,
  state           TEXT,
  emergency_contact_name   TEXT,
  emergency_contact_phone  TEXT,
  registered_at_hospital   UUID REFERENCES hospitals(hospital_id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_patients_updated BEFORE UPDATE ON patients
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. allergies
CREATE TABLE allergies (
  allergy_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id   UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  allergen     TEXT NOT NULL,
  reaction     TEXT,
  severity     TEXT CHECK (severity IN ('Mild','Moderate','Severe')),
  noted_on     DATE DEFAULT CURRENT_DATE
);

-- 9. medical_history: chronic conditions, past surgeries, family history
CREATE TABLE medical_history (
  history_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id     UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  history_type   TEXT NOT NULL CHECK (history_type IN ('Chronic','Surgery','Family','Lifestyle','Other')),
  condition_name TEXT NOT NULL,
  since_date     DATE,
  notes          TEXT,
  recorded_by    UUID REFERENCES users(user_id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- C. CLINICAL CARE
-- ---------------------------------------------------------------------

-- 10. appointments
CREATE TABLE appointments (
  appointment_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  doctor_id       UUID NOT NULL REFERENCES doctors(doctor_id),
  hospital_id     UUID NOT NULL REFERENCES hospitals(hospital_id),
  scheduled_at    TIMESTAMPTZ NOT NULL,
  status          TEXT NOT NULL DEFAULT 'Scheduled'
                  CHECK (status IN ('Scheduled','Completed','Cancelled','No-show')),
  reason          TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. encounters: an actual visit / admission, with vitals
CREATE TABLE encounters (
  encounter_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  doctor_id       UUID REFERENCES doctors(doctor_id),
  hospital_id     UUID NOT NULL REFERENCES hospitals(hospital_id),
  appointment_id  UUID REFERENCES appointments(appointment_id),
  encounter_type  TEXT NOT NULL CHECK (encounter_type IN ('OPD','IPD','Emergency','Teleconsult')),
  chief_complaint TEXT,
  -- vitals (recorded by nurse/doctor)
  temperature_c   NUMERIC(4,1),
  pulse_bpm       SMALLINT,
  bp_systolic     SMALLINT,
  bp_diastolic    SMALLINT,
  spo2_percent    SMALLINT CHECK (spo2_percent BETWEEN 0 AND 100),
  weight_kg       NUMERIC(5,1),
  height_cm       NUMERIC(5,1),
  notes           TEXT,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at        TIMESTAMPTZ
);

-- 12. diagnoses (ICD-10 code optional)
CREATE TABLE diagnoses (
  diagnosis_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id    UUID NOT NULL REFERENCES encounters(encounter_id) ON DELETE CASCADE,
  patient_id      UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  doctor_id       UUID REFERENCES doctors(doctor_id),
  icd10_code      TEXT,
  description     TEXT NOT NULL,
  diagnosis_type  TEXT NOT NULL DEFAULT 'Provisional'
                  CHECK (diagnosis_type IN ('Provisional','Confirmed','Differential')),
  diagnosed_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. medications: drug catalogue
CREATE TABLE medications (
  medication_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  generic_name   TEXT NOT NULL,
  brand_name     TEXT,
  form           TEXT,          -- Tablet, Syrup, Injection ...
  strength       TEXT,          -- 500 mg
  UNIQUE (generic_name, form, strength)
);

-- 14. prescriptions (header)
CREATE TABLE prescriptions (
  prescription_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id    UUID NOT NULL REFERENCES encounters(encounter_id) ON DELETE CASCADE,
  patient_id      UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  doctor_id       UUID NOT NULL REFERENCES doctors(doctor_id),
  advice          TEXT,
  issued_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. prescription_items (lines)
CREATE TABLE prescription_items (
  item_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id  UUID NOT NULL REFERENCES prescriptions(prescription_id) ON DELETE CASCADE,
  medication_id    UUID NOT NULL REFERENCES medications(medication_id),
  dosage           TEXT NOT NULL,      -- 1 tablet
  frequency        TEXT NOT NULL,      -- 1-0-1
  duration_days    SMALLINT CHECK (duration_days > 0),
  instructions     TEXT                -- after food
);

-- ---------------------------------------------------------------------
-- D. LABORATORY & DOCUMENTS
-- ---------------------------------------------------------------------

-- 16. lab_test_types: catalogue with reference ranges
CREATE TABLE lab_test_types (
  test_type_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code           TEXT NOT NULL UNIQUE,     -- HB, FBS, COVID-RTPCR
  name           TEXT NOT NULL,
  unit           TEXT,
  ref_low        NUMERIC,
  ref_high       NUMERIC,
  sample_type    TEXT                      -- Blood, Urine, Swab
);

-- 17. lab_orders: doctor orders a test
CREATE TABLE lab_orders (
  lab_order_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id     UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  encounter_id   UUID REFERENCES encounters(encounter_id),
  test_type_id   UUID NOT NULL REFERENCES lab_test_types(test_type_id),
  ordered_by     UUID NOT NULL REFERENCES doctors(doctor_id),
  hospital_id    UUID NOT NULL REFERENCES hospitals(hospital_id),
  priority       TEXT NOT NULL DEFAULT 'Routine' CHECK (priority IN ('Routine','Urgent','STAT')),
  status         TEXT NOT NULL DEFAULT 'Ordered'
                 CHECK (status IN ('Ordered','Sample Collected','In Progress','Completed','Cancelled')),
  ordered_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 18. lab_results: entered by lab technician
CREATE TABLE lab_results (
  lab_result_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_order_id   UUID NOT NULL UNIQUE REFERENCES lab_orders(lab_order_id) ON DELETE CASCADE,
  patient_id     UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  value_numeric  NUMERIC,
  value_text     TEXT,                     -- e.g. 'Negative'
  flag           TEXT CHECK (flag IN ('Normal','Low','High','Critical','Positive','Negative')),
  remarks        TEXT,
  entered_by     UUID REFERENCES staff(staff_id),
  verified_by    UUID REFERENCES doctors(doctor_id),
  resulted_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 19. medical_documents: X-ray, MRI, CT, PDF reports
CREATE TABLE medical_documents (
  document_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id     UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  encounter_id   UUID REFERENCES encounters(encounter_id),
  lab_order_id   UUID REFERENCES lab_orders(lab_order_id),
  doc_type       TEXT NOT NULL CHECK (doc_type IN ('X-Ray','MRI','CT','Ultrasound','Lab Report','Discharge Summary','Prescription','Other')),
  title          TEXT NOT NULL,
  content        BYTEA CHECK (octet_length(content) <= 3145728),  -- the file itself (max 3 MB)
  storage_path   TEXT,                     -- for a future move to object storage; unused while files live in content
  mime_type      TEXT CHECK (mime_type IN ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes     BIGINT,
  sha256         TEXT,                     -- integrity check of the file
  uploaded_by    UUID REFERENCES users(user_id),
  uploaded_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- E. CONSENT & AUDIT (the "secured ledger" part)
-- ---------------------------------------------------------------------

-- 20. consents: patient grants access for a purpose, until an expiry
CREATE TABLE consents (
  consent_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id          UUID NOT NULL REFERENCES patients(patient_id) ON DELETE CASCADE,
  -- who receives access: a specific user OR a whole hospital
  granted_to_user     UUID REFERENCES users(user_id),
  granted_to_hospital UUID REFERENCES hospitals(hospital_id),
  purpose             TEXT NOT NULL CHECK (purpose IN ('Treatment','Emergency','Research','Insurance','Second Opinion')),
  scope               TEXT[] NOT NULL DEFAULT ARRAY['ALL'],  -- e.g. {LAB,DOCUMENTS,PRESCRIPTIONS}
  status              TEXT NOT NULL DEFAULT 'Granted' CHECK (status IN ('Pending','Granted','Revoked','Denied')),
  valid_from          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (granted_to_user IS NOT NULL OR granted_to_hospital IS NOT NULL),
  CHECK (expires_at > valid_from)
);

-- 21. access_logs: append-only, hash-chained audit trail
--     Each row stores the hash of the previous row, so editing or deleting
--     any old row breaks the chain and can be detected (the "ledger").
CREATE TABLE access_logs (
  log_id        BIGINT PRIMARY KEY,       -- assigned by the chain trigger (strictly sequential)
  user_id       UUID REFERENCES users(user_id),
  patient_id    UUID REFERENCES patients(patient_id),
  action        TEXT NOT NULL,            -- VIEW, CREATE, UPDATE, DELETE, LOGIN, CONSENT_GRANT ...
  resource      TEXT NOT NULL,            -- table / endpoint touched
  resource_id   TEXT,
  consent_id    UUID REFERENCES consents(consent_id),
  ip_address    INET,
  success       BOOLEAN NOT NULL DEFAULT true,
  logged_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  prev_hash     TEXT,
  row_hash      TEXT
);

-- SHA-256 of one log row, chained to the previous row's hash.
-- Timestamp is formatted in UTC so the result never depends on session timezone.
CREATE OR REPLACE FUNCTION access_log_hash(
  p_prev TEXT, p_user UUID, p_patient UUID, p_action TEXT, p_resource TEXT,
  p_resource_id TEXT, p_success BOOLEAN, p_at TIMESTAMPTZ) RETURNS TEXT AS $$
  SELECT encode(sha256(convert_to(concat_ws('|',
    p_prev, COALESCE(p_user::text,''), COALESCE(p_patient::text,''), p_action, p_resource,
    COALESCE(p_resource_id,''), p_success::text,
    to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')), 'UTF8')), 'hex');
$$ LANGUAGE sql STABLE;

-- Compute the hash chain automatically on insert
CREATE OR REPLACE FUNCTION access_logs_chain() RETURNS trigger AS $$
DECLARE last_id BIGINT; last_hash TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(424242);   -- serialise inserts so the chain stays linear
  SELECT log_id, row_hash INTO last_id, last_hash FROM ledger.access_logs ORDER BY log_id DESC LIMIT 1;
  NEW.log_id    := COALESCE(last_id, 0) + 1;
  NEW.prev_hash := COALESCE(last_hash, 'GENESIS');
  NEW.row_hash  := ledger.access_log_hash(NEW.prev_hash, NEW.user_id, NEW.patient_id, NEW.action,
                                          NEW.resource, NEW.resource_id, NEW.success, NEW.logged_at);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Re-check every row: its own hash and its link to the previous row.
CREATE OR REPLACE FUNCTION verify_access_logs()
RETURNS TABLE (total BIGINT, broken BIGINT, first_broken_id BIGINT, head_hash TEXT) AS $$
  WITH c AS (
    SELECT log_id, row_hash,
           row_hash = ledger.access_log_hash(prev_hash, user_id, patient_id, action, resource,
                                             resource_id, success, logged_at)
           AND prev_hash = COALESCE(lag(row_hash) OVER (ORDER BY log_id), 'GENESIS')
           AND log_id = row_number() OVER (ORDER BY log_id) AS ok
    FROM ledger.access_logs)
  SELECT count(*),
         count(*) FILTER (WHERE NOT ok),
         min(log_id) FILTER (WHERE NOT ok),
         (SELECT row_hash FROM c ORDER BY log_id DESC LIMIT 1)
  FROM c;
$$ LANGUAGE sql STABLE;

CREATE TRIGGER trg_access_logs_chain BEFORE INSERT ON access_logs
  FOR EACH ROW EXECUTE FUNCTION access_logs_chain();

-- Block UPDATE / DELETE on the audit log
CREATE OR REPLACE FUNCTION access_logs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'access_logs is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_access_logs_no_update BEFORE UPDATE OR DELETE ON access_logs
  FOR EACH ROW EXECUTE FUNCTION access_logs_immutable();

-- ---------------------------------------------------------------------
-- INDEXES (speed up the common lookups)
-- ---------------------------------------------------------------------
CREATE INDEX idx_users_role            ON users(role_id);
CREATE INDEX idx_appointments_patient  ON appointments(patient_id, scheduled_at);
CREATE INDEX idx_appointments_doctor   ON appointments(doctor_id, scheduled_at);
CREATE INDEX idx_encounters_patient    ON encounters(patient_id, started_at DESC);
CREATE INDEX idx_diagnoses_patient     ON diagnoses(patient_id);
CREATE INDEX idx_diagnoses_icd         ON diagnoses(icd10_code);
CREATE INDEX idx_prescriptions_patient ON prescriptions(patient_id);
CREATE INDEX idx_lab_orders_patient    ON lab_orders(patient_id, ordered_at DESC);
CREATE INDEX idx_lab_orders_status     ON lab_orders(status);
CREATE INDEX idx_documents_patient     ON medical_documents(patient_id);
CREATE INDEX idx_consents_patient      ON consents(patient_id, status, expires_at);
CREATE INDEX idx_consents_user         ON consents(granted_to_user, status, expires_at);
CREATE INDEX idx_access_logs_patient   ON access_logs(patient_id, logged_at DESC);

-- ---------------------------------------------------------------------
-- HELPER: does a user currently have valid consent for a patient?
-- Used by the backend before returning any patient record.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION has_valid_consent(p_user UUID, p_patient UUID, p_scope TEXT DEFAULT 'ALL')
RETURNS UUID AS $$
  SELECT c.consent_id
  FROM ledger.consents c
  LEFT JOIN ledger.users u ON u.user_id = p_user
  WHERE c.patient_id = p_patient
    AND c.status = 'Granted'
    AND now() BETWEEN c.valid_from AND c.expires_at
    AND (c.granted_to_user = p_user
         OR (c.granted_to_hospital IS NOT NULL AND c.granted_to_hospital = u.hospital_id))
    AND ('ALL' = ANY(c.scope) OR p_scope = ANY(c.scope))
  ORDER BY c.expires_at DESC
  LIMIT 1;
$$ LANGUAGE sql STABLE;

-- ---------------------------------------------------------------------
-- ANALYTICS VIEWS (starting point for the dashboard)
-- ---------------------------------------------------------------------
CREATE VIEW v_diagnosis_counts AS
  SELECT COALESCE(icd10_code,'-') AS icd10_code, min(description) AS description, count(*) AS cases
  FROM diagnoses GROUP BY 1 ORDER BY cases DESC;

CREATE VIEW v_patient_age_gender AS
  SELECT gender,
         CASE WHEN age < 18 THEN '0-17' WHEN age < 40 THEN '18-39'
              WHEN age < 60 THEN '40-59' ELSE '60+' END AS age_band,
         count(*) AS patients
  FROM (SELECT gender, date_part('year', age(date_of_birth))::int AS age FROM patients) t
  GROUP BY 1, 2;

-- ---------------------------------------------------------------------
-- On Supabase: keep this schema away from the public REST API roles.
-- Only our Express backend (connecting as postgres) may touch it.
-- ---------------------------------------------------------------------
DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA ledger FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA ledger FROM %I', r);
    END IF;
  END LOOP;
END $$;

CREATE VIEW v_abnormal_lab_results AS
  SELECT p.patient_code, p.full_name, t.name AS test, r.value_numeric, t.unit, r.flag, r.resulted_at
  FROM lab_results r
  JOIN lab_orders o     ON o.lab_order_id = r.lab_order_id
  JOIN lab_test_types t ON t.test_type_id = o.test_type_id
  JOIN patients p       ON p.patient_id   = r.patient_id
  WHERE r.flag IN ('Low','High','Critical','Positive');
