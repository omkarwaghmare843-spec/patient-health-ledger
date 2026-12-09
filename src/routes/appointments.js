const express = require('express');
const db = require('../db');
const { wrap, HttpError, requireUuid, str, oneOf } = require('../lib/http');
const { requireRole } = require('../lib/auth');
const { logAccess } = require('../lib/audit');

const router = express.Router();

// Doctor: own schedule. Nurse/Admin: hospital schedule. Patient: own appointments.
router.get('/', wrap(async (req, res) => {
  const range = oneOf(req.query.range, 'Range', ['today', 'upcoming', 'past', 'all'], { fallback: 'upcoming' });
  const u = req.user;
  const params = [];
  const where = [];
  if (u.role === 'Doctor') { params.push(u.doctor_id); where.push(`a.doctor_id = $${params.length}`); }
  else if (u.role === 'Patient') { params.push(u.patient_id); where.push(`a.patient_id = $${params.length}`); }
  else if (u.hospital_id) { params.push(u.hospital_id); where.push(`a.hospital_id = $${params.length}`); }

  const day = `date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`;
  if (range === 'today') where.push(`a.scheduled_at >= ${day} AND a.scheduled_at < ${day} + interval '1 day'`);
  if (range === 'upcoming') where.push(`a.scheduled_at >= ${day}`);
  if (range === 'past') where.push(`a.scheduled_at < ${day}`);

  const { rows } = await db.query(`
    SELECT a.appointment_id, a.scheduled_at, a.status, a.reason,
           p.patient_id, p.patient_code, p.full_name AS patient_name, p.gender,
           date_part('year', age(p.date_of_birth))::int AS age,
           du.full_name AS doctor_name, d.specialization, h.name AS hospital_name
    FROM ledger.appointments a
    JOIN ledger.patients p  ON p.patient_id = a.patient_id
    JOIN ledger.doctors d   ON d.doctor_id = a.doctor_id
    JOIN ledger.users du    ON du.user_id = d.user_id
    JOIN ledger.hospitals h ON h.hospital_id = a.hospital_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY a.scheduled_at ${range === 'past' ? 'DESC' : 'ASC'}
    LIMIT 200`, params);
  res.json({ appointments: rows });
}));

router.post('/', requireRole('Admin', 'Nurse/Staff', 'Doctor', 'Patient'), wrap(async (req, res) => {
  const u = req.user;
  const patientId = u.role === 'Patient' ? u.patient_id : requireUuid(req.body?.patient_id, 'patient');
  const doctorId = requireUuid(req.body?.doctor_id, 'doctor');
  const when = new Date(req.body?.scheduled_at);
  if (Number.isNaN(when.getTime())) throw new HttpError(400, 'Choose a date and time');
  if (when < new Date(Date.now() - 5 * 60 * 1000)) throw new HttpError(400, 'Appointment must be in the future');

  const doc = await db.query(`
    SELECT d.doctor_id, u.hospital_id FROM ledger.doctors d JOIN ledger.users u ON u.user_id = d.user_id
    WHERE d.doctor_id = $1 AND u.is_active`, [doctorId]);
  if (!doc.rows[0]) throw new HttpError(404, 'Doctor not found');

  const clash = await db.query(`
    SELECT 1 FROM ledger.appointments WHERE doctor_id = $1 AND status = 'Scheduled'
      AND scheduled_at > $2::timestamptz - interval '15 minutes' AND scheduled_at < $2::timestamptz + interval '15 minutes'`,
  [doctorId, when.toISOString()]);
  if (clash.rowCount) throw new HttpError(409, 'The doctor already has an appointment within 15 minutes of that time');

  const { rows } = await db.query(`
    INSERT INTO ledger.appointments (patient_id, doctor_id, hospital_id, scheduled_at, reason)
    VALUES ($1,$2,$3,$4,$5) RETURNING appointment_id`,
  [patientId, doctorId, doc.rows[0].hospital_id, when.toISOString(), str(req.body?.reason, 'Reason', { max: 200 })]);
  await logAccess(req, { patientId, action: 'CREATE', resource: 'appointments', resourceId: rows[0].appointment_id });
  res.status(201).json(rows[0]);
}));

router.patch('/:id', wrap(async (req, res) => {
  const id = requireUuid(req.params.id, 'appointment id');
  const status = oneOf(req.body?.status, 'Status', ['Completed', 'Cancelled', 'No-show'], { required: true });
  const u = req.user;
  if (u.role === 'Patient' && status !== 'Cancelled') throw new HttpError(403, 'Patients can only cancel');
  if (u.role === 'Lab Technician') throw new HttpError(403, 'Not allowed');
  const { rows } = await db.query(`
    UPDATE ledger.appointments a SET status = $1
    WHERE a.appointment_id = $2 AND a.status = 'Scheduled'
      AND ( ($3 = 'Patient' AND a.patient_id = $4)
         OR ($3 = 'Doctor'  AND a.doctor_id = $5)
         OR ($3 IN ('Admin','Nurse/Staff') AND ($6::uuid IS NULL OR a.hospital_id = $6)) )
    RETURNING patient_id`,
  [status, id, u.role, u.patient_id || null, u.doctor_id || null, u.hospital_id || null]);
  if (!rows[0]) throw new HttpError(404, 'Scheduled appointment not found');
  await logAccess(req, { patientId: rows[0].patient_id, action: 'UPDATE', resource: 'appointments', resourceId: id });
  res.json({ ok: true });
}));

module.exports = router;
