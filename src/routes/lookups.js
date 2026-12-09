// Reference data for forms, plus the public ledger integrity check.
const express = require('express');
const db = require('../db');
const { wrap, str } = require('../lib/http');
const { requireRole } = require('../lib/auth');

const router = express.Router();

router.get('/lookups', wrap(async (_req, res) => {
  const [tests, meds, hospitals, doctors, staff] = await Promise.all([
    db.query(`SELECT test_type_id, code, name, unit, ref_low, ref_high, sample_type FROM ledger.lab_test_types ORDER BY name`),
    db.query(`SELECT medication_id, generic_name, brand_name, form, strength FROM ledger.medications ORDER BY generic_name`),
    db.query(`SELECT h.hospital_id, h.name, h.city,
                     COALESCE((SELECT json_agg(json_build_object('department_id', d.department_id, 'name', d.name) ORDER BY d.name)
                               FROM ledger.departments d WHERE d.hospital_id = h.hospital_id), '[]') AS departments
              FROM ledger.hospitals h WHERE h.is_active ORDER BY h.name`),
    db.query(`SELECT d.doctor_id, u.user_id, u.full_name, d.specialization, h.name AS hospital_name
              FROM ledger.doctors d JOIN ledger.users u ON u.user_id = d.user_id
              LEFT JOIN ledger.hospitals h ON h.hospital_id = u.hospital_id
              WHERE u.is_active ORDER BY u.full_name`),
    db.query(`SELECT u.user_id, u.full_name, r.role_name AS role, h.name AS hospital_name
              FROM ledger.users u JOIN ledger.roles r ON r.role_id = u.role_id
              LEFT JOIN ledger.hospitals h ON h.hospital_id = u.hospital_id
              WHERE u.is_active AND r.role_name IN ('Nurse/Staff','Lab Technician') ORDER BY u.full_name`),
  ]);
  res.json({
    lab_tests: tests.rows, medications: meds.rows, hospitals: hospitals.rows,
    doctors: doctors.rows, clinical_staff: staff.rows,
  });
}));

// Medication catalogue: doctors can add a drug that isn't listed yet.
router.post('/medications', requireRole('Doctor', 'Admin'), wrap(async (req, res) => {
  const { rows } = await db.query(`
    INSERT INTO ledger.medications (generic_name, brand_name, form, strength) VALUES ($1,$2,$3,$4)
    ON CONFLICT (generic_name, form, strength) DO UPDATE SET brand_name = COALESCE(EXCLUDED.brand_name, ledger.medications.brand_name)
    RETURNING medication_id, generic_name, brand_name, form, strength`, [
    str(req.body?.generic_name, 'Generic name', { required: true, max: 100 }),
    str(req.body?.brand_name, 'Brand', { max: 100 }),
    str(req.body?.form, 'Form', { max: 40 }) || 'Tablet',
    str(req.body?.strength, 'Strength', { max: 40 }) || '',
  ]);
  res.status(201).json(rows[0]);
}));

router.get('/ledger/verify', wrap(async (_req, res) => {
  const { rows } = await db.query('SELECT total::int, broken::int, first_broken_id, head_hash FROM ledger.verify_access_logs()');
  res.json({ ...rows[0], intact: rows[0].broken === 0, checked_at: new Date().toISOString() });
}));

module.exports = router;
