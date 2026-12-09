// Laboratory worklist: lab technicians process orders and enter results.
const express = require('express');
const db = require('../db');
const { wrap, HttpError, requireUuid, str, num, oneOf } = require('../lib/http');
const { requireRole } = require('../lib/auth');
const { logAccess } = require('../lib/audit');

const router = express.Router();
const OPEN = ['Ordered', 'Sample Collected', 'In Progress'];

router.get('/orders', requireRole('Lab Technician', 'Doctor'), wrap(async (req, res) => {
  const status = oneOf(req.query.status, 'Status', ['open', 'Completed', 'all', ...OPEN], { fallback: 'open' });
  const params = [req.user.hospital_id];
  let filter = '';
  if (status === 'open') filter = `AND o.status = ANY($2)`, params.push(OPEN);
  else if (status !== 'all') filter = `AND o.status = $2`, params.push(status);
  // Doctors see only the orders they placed.
  if (req.user.role === 'Doctor') {
    params.push(req.user.doctor_id);
    filter += ` AND o.ordered_by = $${params.length}`;
  }

  const { rows } = await db.query(`
    SELECT o.lab_order_id, o.status, o.priority, o.ordered_at, p.patient_id, p.patient_code, p.full_name,
           p.gender, date_part('year', age(p.date_of_birth))::int AS age,
           t.code, t.name AS test_name, t.unit, t.ref_low, t.ref_high, t.sample_type,
           u.full_name AS ordered_by_name, r.value_numeric, r.value_text, r.flag, r.resulted_at
    FROM ledger.lab_orders o
    JOIN ledger.patients p       ON p.patient_id = o.patient_id
    JOIN ledger.lab_test_types t ON t.test_type_id = o.test_type_id
    JOIN ledger.doctors d        ON d.doctor_id = o.ordered_by
    JOIN ledger.users u          ON u.user_id = d.user_id
    LEFT JOIN ledger.lab_results r ON r.lab_order_id = o.lab_order_id
    WHERE o.hospital_id = $1 ${filter}
    ORDER BY CASE o.priority WHEN 'STAT' THEN 0 WHEN 'Urgent' THEN 1 ELSE 2 END,
             CASE WHEN o.status = 'Completed' THEN r.resulted_at END DESC NULLS LAST, o.ordered_at
    LIMIT 200`, params);

  const counts = await db.query(`
    SELECT status, count(*)::int AS n FROM ledger.lab_orders WHERE hospital_id = $1 GROUP BY status`,
  [req.user.hospital_id]);
  res.json({ orders: rows, counts: Object.fromEntries(counts.rows.map((r) => [r.status, r.n])) });
}));

router.patch('/orders/:id/status', requireRole('Lab Technician'), wrap(async (req, res) => {
  const id = requireUuid(req.params.id, 'order id');
  const status = oneOf(req.body?.status, 'Status', ['Sample Collected', 'In Progress', 'Cancelled'], { required: true });
  const { rows } = await db.query(`
    UPDATE ledger.lab_orders SET status = $1
    WHERE lab_order_id = $2 AND hospital_id = $3 AND status <> 'Completed'
    RETURNING patient_id`, [status, id, req.user.hospital_id]);
  if (!rows[0]) throw new HttpError(404, 'Open order not found');
  await logAccess(req, { patientId: rows[0].patient_id, action: 'UPDATE', resource: 'lab_orders', resourceId: id });
  res.json({ ok: true });
}));

router.post('/orders/:id/result', requireRole('Lab Technician'), wrap(async (req, res) => {
  const id = requireUuid(req.params.id, 'order id');
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT o.patient_id, o.status, t.ref_low, t.ref_high, t.code
      FROM ledger.lab_orders o JOIN ledger.lab_test_types t ON t.test_type_id = o.test_type_id
      WHERE o.lab_order_id = $1 AND o.hospital_id = $2 FOR UPDATE OF o`, [id, req.user.hospital_id]);
    const order = rows[0];
    if (!order) throw new HttpError(404, 'Order not found');
    if (order.status === 'Completed' || order.status === 'Cancelled') throw new HttpError(409, `Order is already ${order.status.toLowerCase()}`);

    const value = num(req.body?.value_numeric, 'Result value', { min: -1e6, max: 1e6 });
    const text = str(req.body?.value_text, 'Result text', { max: 300 });
    if (value === null && !text) throw new HttpError(400, 'Enter a numeric value or a text result');

    // Flag automatically from the reference range; text results may carry an explicit flag.
    let flag = oneOf(req.body?.flag, 'Flag', ['Normal', 'Low', 'High', 'Critical', 'Positive', 'Negative']);
    if (value !== null && order.ref_low !== null && order.ref_high !== null) {
      const low = Number(order.ref_low), high = Number(order.ref_high), span = high - low;
      if (value < low - span || value > high + span) flag = 'Critical';
      else if (value < low) flag = 'Low';
      else if (value > high) flag = 'High';
      else flag = 'Normal';
    }

    await client.query(`
      INSERT INTO ledger.lab_results (lab_order_id, patient_id, value_numeric, value_text, flag, remarks, entered_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [id, order.patient_id, value, text, flag, str(req.body?.remarks, 'Remarks', { max: 500 }), req.user.staff_id]);
    await client.query(`UPDATE ledger.lab_orders SET status = 'Completed' WHERE lab_order_id = $1`, [id]);
    await client.query('COMMIT');
    await logAccess(req, { patientId: order.patient_id, action: 'CREATE', resource: 'lab_results', resourceId: id });
    res.status(201).json({ flag });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}));

module.exports = router;
