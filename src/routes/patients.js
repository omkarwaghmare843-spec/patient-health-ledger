// Patient search, registration, full record (consent-gated) and clinical write actions.
const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const { wrap, HttpError, requireUuid, isUuid, str, num, oneOf } = require('../lib/http');
const { requireRole, STAFF, CLINICAL } = require('../lib/auth');
const { SCOPES, getPatient, resolveAccess, requireScope, loadRecord } = require('../lib/access');
const { logAccess } = require('../lib/audit');

const router = express.Router();

// ---- Search (demographics only, no clinical data) --------------------------------
router.get('/', requireRole(...STAFF), wrap(async (req, res) => {
  const q = str(req.query.q, 'Search', { max: 100 });
  const params = [req.user.user_id, req.user.hospital_id];
  let where = '';
  if (q) {
    params.push(`%${q}%`);
    where = `WHERE p.full_name ILIKE $3 OR p.patient_code ILIKE $3 OR p.phone ILIKE $3`;
  }
  const { rows } = await db.query(`
    SELECT p.patient_id, p.patient_code, p.full_name, p.gender, p.blood_group, p.city,
           date_part('year', age(p.date_of_birth))::int AS age,
           h.name AS hospital_name,
           EXISTS (SELECT 1 FROM ledger.consents c
                   WHERE c.patient_id = p.patient_id AND c.status = 'Granted'
                     AND now() BETWEEN c.valid_from AND c.expires_at
                     AND (c.granted_to_user = $1 OR c.granted_to_hospital = $2)) AS has_access,
           (SELECT max(e.started_at) FROM ledger.encounters e WHERE e.patient_id = p.patient_id) AS last_visit
    FROM ledger.patients p
    LEFT JOIN ledger.hospitals h ON h.hospital_id = p.registered_at_hospital
    ${where}
    ORDER BY last_visit DESC NULLS LAST, p.patient_code
    LIMIT 60`, params);
  res.json({ patients: rows });
}));

// ---- Register a new patient --------------------------------------------------------
router.post('/', requireRole('Admin', 'Doctor', 'Nurse/Staff'), wrap(async (req, res) => {
  const b = req.body || {};
  const dob = str(b.date_of_birth, 'Date of birth', { required: true, max: 10 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || new Date(dob) > new Date()) throw new HttpError(400, 'Invalid date of birth');

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      INSERT INTO ledger.patients (full_name, date_of_birth, gender, blood_group, phone, email, address, city, state,
                                   emergency_contact_name, emergency_contact_phone, registered_at_hospital)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING patient_id, patient_code`, [
      str(b.full_name, 'Full name', { required: true, max: 120 }), dob,
      oneOf(b.gender, 'Gender', ['Male', 'Female', 'Other'], { required: true }),
      oneOf(b.blood_group, 'Blood group', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
      str(b.phone, 'Phone', { max: 20 }), str(b.email, 'Email', { max: 200 }),
      str(b.address, 'Address', { max: 300 }), str(b.city, 'City', { max: 80 }), str(b.state, 'State', { max: 80 }),
      str(b.emergency_contact_name, 'Emergency contact', { max: 120 }),
      str(b.emergency_contact_phone, 'Emergency phone', { max: 20 }),
      req.user.hospital_id,
    ]);
    const patient = rows[0];

    // Registration desk records the patient's treatment consent for this hospital.
    if (b.treatment_consent && req.user.hospital_id) {
      await client.query(`
        INSERT INTO ledger.consents (patient_id, granted_to_hospital, purpose, scope, status, expires_at)
        VALUES ($1, $2, 'Treatment', ARRAY['ALL'], 'Granted', now() + interval '365 days')`,
        [patient.patient_id, req.user.hospital_id]);
    }
    await client.query('COMMIT');
    await logAccess(req, { patientId: patient.patient_id, action: 'CREATE', resource: 'patients', resourceId: patient.patient_code });
    res.status(201).json(patient);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}));

// ---- Full record: demographics + every section the caller's consent allows ------------
router.get('/:id', wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  const [patient, access] = await Promise.all([getPatient(patientId), resolveAccess(req.user, patientId)]);
  const record = await loadRecord(patientId, access.scopes);
  await logAccess(req, {
    patientId, action: 'VIEW', resource: 'patient_record',
    resourceId: patient.patient_code, consentId: access.consentId,
  });
  res.json({
    patient,
    access: { self: access.self, scopes: access.scopes, consents: access.consents, all_scopes: SCOPES },
    record,
  });
}));

// ---- Emergency "break-glass" access (doctor only, 4 hours, always audited) -------------
router.post('/:id/emergency-access', requireRole('Doctor'), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  const reason = str(req.body?.reason, 'Reason', { required: true, max: 300 });
  if (reason.length < 10) throw new HttpError(400, 'Please describe the emergency (at least 10 characters)');
  await getPatient(patientId);
  const { rows } = await db.query(`
    INSERT INTO ledger.consents (patient_id, granted_to_user, purpose, scope, status, expires_at)
    VALUES ($1, $2, 'Emergency', ARRAY['ALL'], 'Granted', now() + interval '4 hours')
    RETURNING consent_id`, [patientId, req.user.user_id]);
  await logAccess(req, {
    patientId, action: 'BREAK_GLASS', resource: 'consents',
    resourceId: reason.slice(0, 120), consentId: rows[0].consent_id,
  });
  res.status(201).json({ consent_id: rows[0].consent_id });
}));

// ---- Ask the patient for consent (they approve it in their portal) ----------------------
router.post('/:id/consent-requests', requireRole(...CLINICAL), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  await getPatient(patientId);
  const purpose = oneOf(req.body?.purpose, 'Purpose', ['Treatment', 'Research', 'Insurance', 'Second Opinion'], { required: true });
  let scope = Array.isArray(req.body?.scope) ? req.body.scope : ['ALL'];
  scope = scope.filter((s) => s === 'ALL' || SCOPES.includes(s));
  if (!scope.length) throw new HttpError(400, 'Choose at least one record type');
  const days = num(req.body?.days, 'Duration', { min: 1, max: 365, int: true }) ?? 30;
  const { rows } = await db.query(`
    INSERT INTO ledger.consents (patient_id, granted_to_user, purpose, scope, status, expires_at)
    VALUES ($1, $2, $3, $4, 'Pending', now() + make_interval(days => $5))
    RETURNING consent_id`, [patientId, req.user.user_id, purpose, scope, days]);
  await logAccess(req, { patientId, action: 'CONSENT_REQUEST', resource: 'consents', resourceId: rows[0].consent_id });
  res.status(201).json(rows[0]);
}));

// ---- New visit with vitals (+ diagnoses when a doctor records it) ------------------------
router.post('/:id/encounters', requireRole('Doctor', 'Nurse/Staff'), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  await requireScope(req.user, patientId, 'ENCOUNTERS');
  const b = req.body || {};
  const diagnoses = Array.isArray(b.diagnoses) ? b.diagnoses.slice(0, 10) : [];
  if (diagnoses.length && req.user.role !== 'Doctor') throw new HttpError(403, 'Only doctors can record diagnoses');

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      INSERT INTO ledger.encounters (patient_id, doctor_id, hospital_id, encounter_type, chief_complaint,
        temperature_c, pulse_bpm, bp_systolic, bp_diastolic, spo2_percent, weight_kg, height_cm, notes, ended_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now())
      RETURNING encounter_id`, [
      patientId, req.user.doctor_id || null, req.user.hospital_id,
      oneOf(b.encounter_type, 'Visit type', ['OPD', 'IPD', 'Emergency', 'Teleconsult'], { fallback: 'OPD' }),
      str(b.chief_complaint, 'Chief complaint', { max: 300 }),
      num(b.temperature_c, 'Temperature', { min: 30, max: 45 }),
      num(b.pulse_bpm, 'Pulse', { min: 20, max: 250, int: true }),
      num(b.bp_systolic, 'BP systolic', { min: 50, max: 260, int: true }),
      num(b.bp_diastolic, 'BP diastolic', { min: 30, max: 160, int: true }),
      num(b.spo2_percent, 'SpO2', { min: 50, max: 100, int: true }),
      num(b.weight_kg, 'Weight', { min: 0.5, max: 400 }),
      num(b.height_cm, 'Height', { min: 30, max: 250 }),
      str(b.notes, 'Notes', { max: 2000 }),
    ]);
    const encounterId = rows[0].encounter_id;
    for (const d of diagnoses) {
      await client.query(`
        INSERT INTO ledger.diagnoses (encounter_id, patient_id, doctor_id, icd10_code, description, diagnosis_type)
        VALUES ($1,$2,$3,$4,$5,$6)`, [
        encounterId, patientId, req.user.doctor_id,
        str(d.icd10_code, 'ICD-10 code', { max: 10 }),
        str(d.description, 'Diagnosis', { required: true, max: 200 }),
        oneOf(d.diagnosis_type, 'Diagnosis type', ['Provisional', 'Confirmed', 'Differential'], { fallback: 'Provisional' }),
      ]);
    }
    await client.query('COMMIT');
    await logAccess(req, { patientId, action: 'CREATE', resource: 'encounters', resourceId: encounterId });
    res.status(201).json({ encounter_id: encounterId });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}));

// ---- Prescription ----------------------------------------------------------------------
router.post('/:id/prescriptions', requireRole('Doctor'), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  await requireScope(req.user, patientId, 'PRESCRIPTIONS');
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items.slice(0, 20) : [];
  if (!items.length) throw new HttpError(400, 'Add at least one medicine');

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    // Attach to the given visit, or today's visit by this doctor, or start a new OPD visit.
    let encounterId = isUuid(b.encounter_id) ? b.encounter_id : null;
    if (!encounterId) {
      const recent = await client.query(`
        SELECT encounter_id FROM ledger.encounters
        WHERE patient_id = $1 AND doctor_id = $2 AND started_at > now() - interval '12 hours'
        ORDER BY started_at DESC LIMIT 1`, [patientId, req.user.doctor_id]);
      encounterId = recent.rows[0]?.encounter_id;
    }
    if (!encounterId) {
      const created = await client.query(`
        INSERT INTO ledger.encounters (patient_id, doctor_id, hospital_id, encounter_type, chief_complaint, ended_at)
        VALUES ($1,$2,$3,'OPD','Prescription visit', now()) RETURNING encounter_id`,
        [patientId, req.user.doctor_id, req.user.hospital_id]);
      encounterId = created.rows[0].encounter_id;
    }
    const pr = await client.query(`
      INSERT INTO ledger.prescriptions (encounter_id, patient_id, doctor_id, advice)
      VALUES ($1,$2,$3,$4) RETURNING prescription_id`,
      [encounterId, patientId, req.user.doctor_id, str(b.advice, 'Advice', { max: 1000 })]);
    for (const it of items) {
      await client.query(`
        INSERT INTO ledger.prescription_items (prescription_id, medication_id, dosage, frequency, duration_days, instructions)
        VALUES ($1,$2,$3,$4,$5,$6)`, [
        pr.rows[0].prescription_id, requireUuid(it.medication_id, 'medicine'),
        str(it.dosage, 'Dosage', { required: true, max: 50 }),
        str(it.frequency, 'Frequency', { required: true, max: 50 }),
        num(it.duration_days, 'Days', { min: 1, max: 365, int: true }),
        str(it.instructions, 'Instructions', { max: 200 }),
      ]);
    }
    await client.query('COMMIT');
    await logAccess(req, { patientId, action: 'CREATE', resource: 'prescriptions', resourceId: pr.rows[0].prescription_id });
    res.status(201).json(pr.rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}));

// ---- Order a lab test --------------------------------------------------------------------
router.post('/:id/lab-orders', requireRole('Doctor'), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  await requireScope(req.user, patientId, 'LAB');
  const testIds = (Array.isArray(req.body?.test_type_ids) ? req.body.test_type_ids : [req.body?.test_type_id])
    .filter(Boolean).slice(0, 10).map((t) => requireUuid(t, 'test'));
  if (!testIds.length) throw new HttpError(400, 'Choose at least one test');
  const priority = oneOf(req.body?.priority, 'Priority', ['Routine', 'Urgent', 'STAT'], { fallback: 'Routine' });
  const { rows } = await db.query(`
    INSERT INTO ledger.lab_orders (patient_id, test_type_id, ordered_by, hospital_id, priority)
    SELECT $1, t, $2, $3, $4 FROM unnest($5::uuid[]) t
    RETURNING lab_order_id`, [patientId, req.user.doctor_id, req.user.hospital_id, priority, testIds]);
  await logAccess(req, { patientId, action: 'CREATE', resource: 'lab_orders', resourceId: rows.map((r) => r.lab_order_id).join(',').slice(0, 200) });
  res.status(201).json({ orders: rows });
}));

// ---- Allergy & history (safety information) ---------------------------------------------
router.post('/:id/allergies', requireRole('Doctor', 'Nurse/Staff'), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  await requireScope(req.user, patientId, 'HISTORY');
  const { rows } = await db.query(`
    INSERT INTO ledger.allergies (patient_id, allergen, reaction, severity) VALUES ($1,$2,$3,$4) RETURNING allergy_id`, [
    patientId, str(req.body?.allergen, 'Allergen', { required: true, max: 100 }),
    str(req.body?.reaction, 'Reaction', { max: 200 }),
    oneOf(req.body?.severity, 'Severity', ['Mild', 'Moderate', 'Severe'], { fallback: 'Moderate' }),
  ]);
  await logAccess(req, { patientId, action: 'CREATE', resource: 'allergies', resourceId: rows[0].allergy_id });
  res.status(201).json(rows[0]);
}));

router.post('/:id/history', requireRole('Doctor'), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  await requireScope(req.user, patientId, 'HISTORY');
  const since = str(req.body?.since_date, 'Since', { max: 10 });
  if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new HttpError(400, 'Invalid date');
  const { rows } = await db.query(`
    INSERT INTO ledger.medical_history (patient_id, history_type, condition_name, since_date, notes, recorded_by)
    VALUES ($1,$2,$3,$4,$5,$6) RETURNING history_id`, [
    patientId, oneOf(req.body?.history_type, 'Type', ['Chronic', 'Surgery', 'Family', 'Lifestyle', 'Other'], { required: true }),
    str(req.body?.condition_name, 'Condition', { required: true, max: 200 }), since,
    str(req.body?.notes, 'Notes', { max: 1000 }), req.user.user_id,
  ]);
  await logAccess(req, { patientId, action: 'CREATE', resource: 'medical_history', resourceId: rows[0].history_id });
  res.status(201).json(rows[0]);
}));

// ---- Documents: X-ray, MRI, CT, PDF reports (file bytes stored in the database) --------
const DOC_TYPES = ['X-Ray', 'MRI', 'CT', 'Ultrasound', 'Lab Report', 'Discharge Summary', 'Prescription', 'Other'];
const MAX_FILE = 3 * 1024 * 1024;
const FILE_KINDS = [
  { mime: 'application/pdf', ext: 'pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
];

// Upload: clinical staff with DOCUMENTS consent, or the patient on their own record.
router.post('/:id/documents', requireRole(...CLINICAL, 'Patient'), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  await requireScope(req.user, patientId, 'DOCUMENTS');
  const b = req.body || {};
  const title = str(b.title, 'Title', { required: true, max: 150 });
  const docType = oneOf(b.doc_type, 'Type', DOC_TYPES, { required: true });
  if (typeof b.file_base64 !== 'string' || !b.file_base64) throw new HttpError(400, 'Choose a file to upload');
  const file = Buffer.from(b.file_base64, 'base64');
  if (!file.length) throw new HttpError(400, 'The file is empty');
  if (file.length > MAX_FILE) throw new HttpError(413, 'File is too large (max 3 MB)');
  // Trust the file's own bytes, not the name or the browser's type.
  const kind = FILE_KINDS.find((k) => k.test(file));
  if (!kind) throw new HttpError(415, 'Only PDF, JPEG, PNG or WebP files are allowed');
  const sha256 = crypto.createHash('sha256').update(file).digest('hex');

  const { rows } = await db.query(`
    INSERT INTO ledger.medical_documents (patient_id, doc_type, title, content, mime_type, size_bytes, sha256, uploaded_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING document_id`,
    [patientId, docType, title, file, kind.mime, file.length, sha256, req.user.user_id]);
  await logAccess(req, { patientId, action: 'CREATE', resource: 'medical_documents', resourceId: rows[0].document_id });
  res.status(201).json({ document_id: rows[0].document_id, sha256 });
}));

// Open or download one file. Every access is written to the ledger.
router.get('/:id/documents/:docId', requireRole(...CLINICAL, 'Patient'), wrap(async (req, res) => {
  const patientId = requireUuid(req.params.id, 'patient id');
  const docId = requireUuid(req.params.docId, 'document id');
  const access = await requireScope(req.user, patientId, 'DOCUMENTS');
  const { rows } = await db.query(`
    SELECT title, content, mime_type, sha256 FROM ledger.medical_documents
    WHERE document_id = $1 AND patient_id = $2`, [docId, patientId]);
  const doc = rows[0];
  if (!doc) throw new HttpError(404, 'Document not found');
  if (!doc.content) throw new HttpError(404, 'No file is stored for this document');
  const kind = FILE_KINDS.find((k) => k.mime === doc.mime_type);
  if (!kind) throw new HttpError(415, 'Unsupported file type');

  const download = req.query.download === '1';
  await logAccess(req, {
    patientId, action: download ? 'DOWNLOAD' : 'VIEW', resource: 'medical_documents',
    resourceId: docId, consentId: access.consentId,
  });
  const name = (doc.title.replace(/[^A-Za-z0-9 _.-]/g, '').trim().replace(/\s+/g, '-') || 'document') + '.' + kind.ext;
  res.setHeader('Content-Type', kind.mime);
  res.setHeader('Content-Length', doc.content.length);
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${name}"`);
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'none'");
  if (doc.sha256) res.setHeader('X-Content-SHA256', doc.sha256);
  res.end(doc.content);
}));

module.exports = router;
