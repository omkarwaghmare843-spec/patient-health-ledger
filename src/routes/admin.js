// Administration: users, hospitals and the audit ledger.
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { wrap, HttpError, requireUuid, str, num, oneOf } = require('../lib/http');
const { requireRole } = require('../lib/auth');
const { logAccess } = require('../lib/audit');

const router = express.Router();
router.use(requireRole('Admin'));

const ROLE_IDS = { Admin: 1, Doctor: 2, 'Lab Technician': 3, 'Nurse/Staff': 4, Patient: 5 };

router.get('/users', wrap(async (_req, res) => {
  const { rows } = await db.query(`
    SELECT u.user_id, u.full_name, u.email, u.phone, u.is_active, u.last_login_at, u.created_at,
           r.role_name AS role, h.name AS hospital_name,
           COALESCE(d.specialization, s.designation) AS title, p.patient_code
    FROM ledger.users u
    JOIN ledger.roles r ON r.role_id = u.role_id
    LEFT JOIN ledger.hospitals h ON h.hospital_id = u.hospital_id
    LEFT JOIN ledger.doctors d ON d.user_id = u.user_id
    LEFT JOIN ledger.staff s ON s.user_id = u.user_id
    LEFT JOIN ledger.patients p ON p.user_id = u.user_id
    ORDER BY r.role_id, u.full_name`);
  res.json({ users: rows });
}));

router.post('/users', wrap(async (req, res) => {
  const b = req.body || {};
  const role = oneOf(b.role, 'Role', Object.keys(ROLE_IDS), { required: true });
  const email = str(b.email, 'Email', { required: true, max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Invalid email');
  const password = str(b.password, 'Password', { required: true, max: 200 });
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  const needsHospital = ['Doctor', 'Lab Technician', 'Nurse/Staff'].includes(role);
  const hospitalId = needsHospital ? requireUuid(b.hospital_id, 'hospital') : null;

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const dup = await client.query('SELECT 1 FROM ledger.users WHERE lower(email) = $1', [email]);
    if (dup.rowCount) throw new HttpError(409, 'A user with this email already exists');

    const { rows } = await client.query(`
      INSERT INTO ledger.users (role_id, hospital_id, full_name, email, phone, password_hash)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING user_id`, [
      ROLE_IDS[role], hospitalId, str(b.full_name, 'Full name', { required: true, max: 120 }),
      email, str(b.phone, 'Phone', { max: 20 }), await bcrypt.hash(password, 10),
    ]);
    const userId = rows[0].user_id;
    const dept = b.department_id ? requireUuid(b.department_id, 'department') : null;

    if (role === 'Doctor') {
      await client.query(`
        INSERT INTO ledger.doctors (user_id, department_id, specialization, license_no, qualification, experience_years)
        VALUES ($1,$2,$3,$4,$5,$6)`, [
        userId, dept, str(b.specialization, 'Specialization', { required: true, max: 100 }),
        str(b.license_no, 'License number', { required: true, max: 50 }),
        str(b.qualification, 'Qualification', { max: 100 }),
        num(b.experience_years, 'Experience', { min: 0, max: 70, int: true }),
      ]);
    } else if (role === 'Lab Technician' || role === 'Nurse/Staff') {
      await client.query(`
        INSERT INTO ledger.staff (user_id, department_id, designation, employee_code) VALUES ($1,$2,$3,$4)`, [
        userId, dept, str(b.designation, 'Designation', { max: 100 }) || (role === 'Lab Technician' ? 'Lab Technician' : 'Staff Nurse'),
        str(b.employee_code, 'Employee code', { max: 30 }),
      ]);
    } else if (role === 'Patient') {
      const code = str(b.patient_code, 'Patient ID', { required: true, max: 20 }).toUpperCase();
      const link = await client.query(
        'UPDATE ledger.patients SET user_id = $1 WHERE patient_code = $2 AND user_id IS NULL RETURNING patient_id',
        [userId, code]);
      if (!link.rowCount) throw new HttpError(404, `Patient ${code} not found or already has a login`);
    }
    await client.query('COMMIT');
    await logAccess(req, { action: 'CREATE', resource: 'users', resourceId: email });
    res.status(201).json({ user_id: userId });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.code === '23505') throw new HttpError(409, 'Duplicate value (email, license or employee code already used)');
    throw e;
  } finally {
    client.release();
  }
}));

router.patch('/users/:id', wrap(async (req, res) => {
  const id = requireUuid(req.params.id, 'user id');
  if (id === req.user.user_id) throw new HttpError(400, 'You cannot deactivate your own account');
  if (typeof req.body?.is_active !== 'boolean') throw new HttpError(400, 'is_active must be true or false');
  const { rowCount } = await db.query('UPDATE ledger.users SET is_active = $1 WHERE user_id = $2', [req.body.is_active, id]);
  if (!rowCount) throw new HttpError(404, 'User not found');
  await logAccess(req, { action: req.body.is_active ? 'ACTIVATE' : 'DEACTIVATE', resource: 'users', resourceId: id });
  res.json({ ok: true });
}));

router.get('/hospitals', wrap(async (_req, res) => {
  const { rows } = await db.query(`
    SELECT h.*,
      (SELECT count(*)::int FROM ledger.users u WHERE u.hospital_id = h.hospital_id) AS staff_count,
      (SELECT count(*)::int FROM ledger.patients p WHERE p.registered_at_hospital = h.hospital_id) AS patient_count,
      (SELECT json_agg(json_build_object('department_id', d.department_id, 'name', d.name) ORDER BY d.name)
         FROM ledger.departments d WHERE d.hospital_id = h.hospital_id) AS departments
    FROM ledger.hospitals h ORDER BY h.name`);
  res.json({ hospitals: rows });
}));

router.post('/hospitals', wrap(async (req, res) => {
  const b = req.body || {};
  const depts = String(b.departments || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30);
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      INSERT INTO ledger.hospitals (name, registration_no, address, city, state, phone, email)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING hospital_id`, [
      str(b.name, 'Name', { required: true, max: 150 }), str(b.registration_no, 'Registration no', { max: 50 }),
      str(b.address, 'Address', { max: 300 }), str(b.city, 'City', { max: 80 }), str(b.state, 'State', { max: 80 }),
      str(b.phone, 'Phone', { max: 20 }), str(b.email, 'Email', { max: 200 }),
    ]);
    for (const d of depts) {
      await client.query('INSERT INTO ledger.departments (hospital_id, name) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [rows[0].hospital_id, d.slice(0, 80)]);
    }
    await client.query('COMMIT');
    await logAccess(req, { action: 'CREATE', resource: 'hospitals', resourceId: rows[0].hospital_id });
    res.status(201).json(rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.code === '23505') throw new HttpError(409, 'Registration number already exists');
    throw e;
  } finally {
    client.release();
  }
}));

// ---- Audit ledger -------------------------------------------------------------
router.get('/audit', wrap(async (req, res) => {
  const limit = num(req.query.limit, 'Limit', { min: 1, max: 500, int: true }) ?? 100;
  const before = num(req.query.before, 'Before', { min: 1, int: true });
  const action = str(req.query.action, 'Action', { max: 40 });
  const params = [limit];
  const where = [];
  if (before) { params.push(before); where.push(`l.log_id < $${params.length}`); }
  if (action) { params.push(action.toUpperCase()); where.push(`l.action = $${params.length}`); }
  const { rows } = await db.query(`
    SELECT l.log_id, l.action, l.resource, l.resource_id, l.success, l.logged_at, l.ip_address::text AS ip,
           l.prev_hash, l.row_hash, u.full_name AS actor_name, r.role_name AS actor_role,
           p.patient_code, c.purpose
    FROM ledger.access_logs l
    LEFT JOIN ledger.users u    ON u.user_id = l.user_id
    LEFT JOIN ledger.roles r    ON r.role_id = u.role_id
    LEFT JOIN ledger.patients p ON p.patient_id = l.patient_id
    LEFT JOIN ledger.consents c ON c.consent_id = l.consent_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY l.log_id DESC LIMIT $1`, params);
  res.json({ entries: rows });
}));

module.exports = router;
