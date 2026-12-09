// Aggregate, de-identified analytics for the dashboard.
const express = require('express');
const db = require('../db');
const { wrap } = require('../lib/http');
const { requireRole } = require('../lib/auth');

const router = express.Router();

router.get('/summary', requireRole('Admin', 'Doctor'), wrap(async (_req, res) => {
  const [tiles, diagnoses, ageGender, flags, weekly, abnormal, hospitals] = await Promise.all([
    db.query(`
      SELECT
        (SELECT count(*)::int FROM ledger.patients) AS patients,
        (SELECT count(*)::int FROM ledger.patients WHERE created_at > now() - interval '30 days') AS patients_30d,
        (SELECT count(*)::int FROM ledger.encounters WHERE started_at > now() - interval '30 days') AS visits_30d,
        (SELECT count(*)::int FROM ledger.encounters WHERE started_at BETWEEN now() - interval '60 days' AND now() - interval '30 days') AS visits_prev_30d,
        (SELECT count(*)::int FROM ledger.consents WHERE status = 'Granted' AND now() BETWEEN valid_from AND expires_at) AS active_consents,
        (SELECT count(*)::int FROM ledger.consents WHERE status = 'Pending') AS pending_consents,
        (SELECT count(*)::int FROM ledger.lab_results WHERE flag IN ('High','Low','Critical','Positive') AND resulted_at > now() - interval '30 days') AS abnormal_30d,
        (SELECT count(*)::int FROM ledger.lab_orders WHERE status IN ('Ordered','Sample Collected','In Progress')) AS open_lab_orders`),
    db.query(`SELECT icd10_code, description, cases::int FROM ledger.v_diagnosis_counts LIMIT 8`),
    db.query(`SELECT gender, age_band, patients::int FROM ledger.v_patient_age_gender`),
    db.query(`SELECT flag, count(*)::int AS n FROM ledger.lab_results WHERE flag IS NOT NULL GROUP BY flag`),
    db.query(`
      SELECT to_char(w, 'YYYY-MM-DD') AS week_start,
             (SELECT count(*)::int FROM ledger.encounters e
              WHERE e.started_at >= w AND e.started_at < w + interval '7 days') AS visits
      FROM generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') w
      ORDER BY w`),
    db.query(`
      SELECT p.patient_code, t.name AS test, r.value_numeric, t.unit, t.ref_low, t.ref_high, r.flag, r.resulted_at
      FROM ledger.lab_results r
      JOIN ledger.lab_orders o ON o.lab_order_id = r.lab_order_id
      JOIN ledger.lab_test_types t ON t.test_type_id = o.test_type_id
      JOIN ledger.patients p ON p.patient_id = r.patient_id
      WHERE r.flag IN ('High','Low','Critical','Positive')
      ORDER BY r.resulted_at DESC LIMIT 8`),
    db.query(`
      SELECT h.name, count(DISTINCT p.patient_id)::int AS patients
      FROM ledger.hospitals h LEFT JOIN ledger.patients p ON p.registered_at_hospital = h.hospital_id
      GROUP BY h.name ORDER BY patients DESC`),
  ]);
  res.json({
    tiles: tiles.rows[0],
    top_diagnoses: diagnoses.rows,
    age_gender: ageGender.rows,
    lab_flags: flags.rows,
    weekly_visits: weekly.rows,
    recent_abnormal: abnormal.rows,
    hospitals: hospitals.rows,
  });
}));

module.exports = router;
