// Consent-based access control for patient records.
//
//  - Patient:            always sees their own record, nobody else's.
//  - Doctor/Nurse/Lab:   sees a section only if a valid consent covers it
//                        (granted to them personally or to their hospital,
//                        status Granted, not expired, scope includes it).
//  - Admin:              demographics only; never clinical data.
const db = require('../db');
const { HttpError } = require('./http');

const SCOPES = ['HISTORY', 'ENCOUNTERS', 'PRESCRIPTIONS', 'LAB', 'DOCUMENTS'];

async function getPatient(patientId) {
  const { rows } = await db.query(`
    SELECT p.*, h.name AS hospital_name,
           date_part('year', age(p.date_of_birth))::int AS age
    FROM ledger.patients p
    LEFT JOIN ledger.hospitals h ON h.hospital_id = p.registered_at_hospital
    WHERE p.patient_id = $1`, [patientId]);
  if (!rows[0]) throw new HttpError(404, 'Patient not found');
  return rows[0];
}

// Returns { self, scopes: string[], consentId, consents: [...] }
async function resolveAccess(user, patientId) {
  if (user.role === 'Patient') {
    if (user.patient_id !== patientId) throw new HttpError(403, 'You can only view your own record');
    return { self: true, scopes: [...SCOPES], consentId: null, consents: [] };
  }
  if (user.role === 'Admin') return { self: false, scopes: [], consentId: null, consents: [] };

  const { rows } = await db.query(`
    SELECT consent_id, purpose, scope, expires_at,
           CASE WHEN granted_to_user = $1 THEN 'you' ELSE 'your hospital' END AS granted_to
    FROM ledger.consents
    WHERE patient_id = $2 AND status = 'Granted'
      AND now() BETWEEN valid_from AND expires_at
      AND (granted_to_user = $1 OR (granted_to_hospital IS NOT NULL AND granted_to_hospital = $3))
    ORDER BY expires_at DESC`, [user.user_id, patientId, user.hospital_id]);

  const scopes = new Set();
  for (const c of rows) {
    for (const s of c.scope) {
      if (s === 'ALL') SCOPES.forEach((x) => scopes.add(x));
      else if (SCOPES.includes(s)) scopes.add(s);
    }
  }
  return { self: false, scopes: [...scopes], consentId: rows[0]?.consent_id ?? null, consents: rows };
}

async function requireScope(user, patientId, scope) {
  const access = await resolveAccess(user, patientId);
  if (!access.self && !access.scopes.includes(scope)) {
    throw new HttpError(403, `No valid patient consent covers ${scope.toLowerCase()} for this patient`);
  }
  return access;
}

// Loads every section the caller is allowed to see.
async function loadRecord(patientId, scopes) {
  const has = (s) => scopes.includes(s);
  const q = (sql) => db.query(sql, [patientId]).then((r) => r.rows);
  const none = Promise.resolve(null);

  // Each section is fetched only when consent allows it; all run in parallel.
  const [allergies, history, encounters, prescriptions, labs, documents] = await Promise.all([
    // Allergies are safety-critical: visible with any clinical consent.
    scopes.length
      ? q(`SELECT allergy_id, allergen, reaction, severity, noted_on FROM ledger.allergies WHERE patient_id = $1 ORDER BY severity DESC NULLS LAST`)
      : none,
    has('HISTORY')
      ? q(`SELECT history_id, history_type, condition_name, since_date, notes FROM ledger.medical_history WHERE patient_id = $1 ORDER BY since_date NULLS LAST`)
      : none,
    !has('ENCOUNTERS') ? none : q(`
      SELECT e.encounter_id, e.encounter_type, e.chief_complaint, e.temperature_c, e.pulse_bpm,
             e.bp_systolic, e.bp_diastolic, e.spo2_percent, e.weight_kg, e.height_cm, e.notes,
             e.started_at, h.name AS hospital_name, u.full_name AS doctor_name,
             COALESCE((SELECT json_agg(json_build_object('icd10_code', d.icd10_code, 'description', d.description,
                                                          'diagnosis_type', d.diagnosis_type) ORDER BY d.diagnosed_at)
                       FROM ledger.diagnoses d WHERE d.encounter_id = e.encounter_id), '[]') AS diagnoses
      FROM ledger.encounters e
      JOIN ledger.hospitals h ON h.hospital_id = e.hospital_id
      LEFT JOIN ledger.doctors dr ON dr.doctor_id = e.doctor_id
      LEFT JOIN ledger.users u ON u.user_id = dr.user_id
      WHERE e.patient_id = $1 ORDER BY e.started_at DESC`),
    !has('PRESCRIPTIONS') ? none : q(`
      SELECT pr.prescription_id, pr.advice, pr.issued_at, u.full_name AS doctor_name,
             COALESCE(json_agg(json_build_object('medication', m.generic_name, 'brand', m.brand_name, 'form', m.form,
                     'strength', m.strength, 'dosage', i.dosage, 'frequency', i.frequency,
                     'duration_days', i.duration_days, 'instructions', i.instructions)) FILTER (WHERE i.item_id IS NOT NULL), '[]') AS items
      FROM ledger.prescriptions pr
      JOIN ledger.doctors dr ON dr.doctor_id = pr.doctor_id
      JOIN ledger.users u ON u.user_id = dr.user_id
      LEFT JOIN ledger.prescription_items i ON i.prescription_id = pr.prescription_id
      LEFT JOIN ledger.medications m ON m.medication_id = i.medication_id
      WHERE pr.patient_id = $1
      GROUP BY pr.prescription_id, u.full_name ORDER BY pr.issued_at DESC`),
    !has('LAB') ? none : q(`
      SELECT o.lab_order_id, o.status, o.priority, o.ordered_at, t.code, t.name AS test_name, t.unit,
             t.ref_low, t.ref_high, r.value_numeric, r.value_text, r.flag, r.remarks, r.resulted_at
      FROM ledger.lab_orders o
      JOIN ledger.lab_test_types t ON t.test_type_id = o.test_type_id
      LEFT JOIN ledger.lab_results r ON r.lab_order_id = o.lab_order_id
      WHERE o.patient_id = $1 ORDER BY o.ordered_at DESC`),
    !has('DOCUMENTS') ? none : q(`
      SELECT d.document_id, d.doc_type, d.title, d.mime_type, d.size_bytes, d.sha256, d.uploaded_at,
             (d.content IS NOT NULL) AS has_file, u.full_name AS uploaded_by
      FROM ledger.medical_documents d LEFT JOIN ledger.users u ON u.user_id = d.uploaded_by
      WHERE d.patient_id = $1 ORDER BY d.uploaded_at DESC`),
  ]);

  return { allergies, history, encounters, prescriptions, labs, documents };
}

module.exports = { SCOPES, getPatient, resolveAccess, requireScope, loadRecord };
