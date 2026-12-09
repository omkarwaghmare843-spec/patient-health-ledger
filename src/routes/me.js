// Patient self-service: consent manager and "who accessed my record".
const express = require('express');
const db = require('../db');
const { wrap, HttpError, requireUuid, num, oneOf } = require('../lib/http');
const { requireRole } = require('../lib/auth');
const { SCOPES } = require('../lib/access');
const { logAccess } = require('../lib/audit');

const router = express.Router();
router.use(requireRole('Patient'));
router.use((req, _res, next) => {
  if (!req.user.patient_id) return next(new HttpError(409, 'This login is not linked to a patient record'));
  next();
});

router.get('/consents', wrap(async (req, res) => {
  const { rows } = await db.query(`
    SELECT c.consent_id, c.purpose, c.scope, c.valid_from, c.expires_at, c.revoked_at, c.created_at,
           CASE WHEN c.status = 'Granted' AND c.expires_at < now() THEN 'Expired' ELSE c.status END AS status,
           CASE WHEN c.granted_to_user IS NOT NULL THEN 'person' ELSE 'hospital' END AS grantee_type,
           COALESCE(u.full_name, h.name) AS grantee_name,
           COALESCE(r.role_name, 'Hospital') AS grantee_role,
           COALESCE(uh.name, h.city) AS grantee_detail,
           (SELECT count(*)::int FROM ledger.access_logs l WHERE l.consent_id = c.consent_id) AS uses
    FROM ledger.consents c
    LEFT JOIN ledger.users u      ON u.user_id = c.granted_to_user
    LEFT JOIN ledger.roles r      ON r.role_id = u.role_id
    LEFT JOIN ledger.hospitals uh ON uh.hospital_id = u.hospital_id
    LEFT JOIN ledger.hospitals h  ON h.hospital_id = c.granted_to_hospital
    WHERE c.patient_id = $1
    ORDER BY (c.status = 'Pending') DESC, c.created_at DESC`, [req.user.patient_id]);
  res.json({ consents: rows });
}));

router.post('/consents', wrap(async (req, res) => {
  const b = req.body || {};
  const type = oneOf(b.grantee_type, 'Grant to', ['hospital', 'person'], { required: true });
  const granteeId = requireUuid(b.grantee_id, type);
  const purpose = oneOf(b.purpose, 'Purpose', ['Treatment', 'Research', 'Insurance', 'Second Opinion'], { required: true });
  let scope = Array.isArray(b.scope) ? b.scope.filter((s) => s === 'ALL' || SCOPES.includes(s)) : [];
  if (!scope.length) throw new HttpError(400, 'Choose at least one record type');
  if (scope.includes('ALL')) scope = ['ALL'];
  const days = num(b.days, 'Duration', { min: 1, max: 365, int: true, required: true });

  const exists = type === 'hospital'
    ? await db.query('SELECT 1 FROM ledger.hospitals WHERE hospital_id = $1 AND is_active', [granteeId])
    : await db.query(`SELECT 1 FROM ledger.users u JOIN ledger.roles r ON r.role_id = u.role_id
                      WHERE u.user_id = $1 AND u.is_active AND r.role_name IN ('Doctor','Nurse/Staff','Lab Technician')`, [granteeId]);
  if (!exists.rowCount) throw new HttpError(404, 'Recipient not found');

  const { rows } = await db.query(`
    INSERT INTO ledger.consents (patient_id, granted_to_user, granted_to_hospital, purpose, scope, status, expires_at)
    VALUES ($1, $2, $3, $4, $5, 'Granted', now() + make_interval(days => $6)) RETURNING consent_id`,
  [req.user.patient_id, type === 'person' ? granteeId : null, type === 'hospital' ? granteeId : null, purpose, scope, days]);
  await logAccess(req, { patientId: req.user.patient_id, action: 'CONSENT_GRANT', resource: 'consents', resourceId: rows[0].consent_id, consentId: rows[0].consent_id });
  res.status(201).json(rows[0]);
}));

const transitions = {
  approve: { from: ['Pending'], to: 'Granted', action: 'CONSENT_APPROVE' },
  deny:    { from: ['Pending'], to: 'Denied',  action: 'CONSENT_DENY' },
  revoke:  { from: ['Granted'], to: 'Revoked', action: 'CONSENT_REVOKE' },
};

router.post('/consents/:id/:op', wrap(async (req, res) => {
  const id = requireUuid(req.params.id, 'consent id');
  const t = Object.hasOwn(transitions, req.params.op) ? transitions[req.params.op] : null;
  if (!t) throw new HttpError(404, 'Unknown action');
  const { rows } = await db.query(`
    UPDATE ledger.consents
    SET status = $1,
        revoked_at = CASE WHEN $1 = 'Revoked' THEN now() ELSE revoked_at END,
        valid_from = CASE WHEN $1 = 'Granted' THEN now() ELSE valid_from END,
        expires_at = CASE WHEN $1 = 'Granted' THEN now() + (expires_at - created_at) ELSE expires_at END
    WHERE consent_id = $2 AND patient_id = $3 AND status = ANY($4)
    RETURNING consent_id`, [t.to, id, req.user.patient_id, t.from]);
  if (!rows[0]) throw new HttpError(404, 'Consent not found or not in a state that allows this');
  await logAccess(req, { patientId: req.user.patient_id, action: t.action, resource: 'consents', resourceId: id, consentId: id });
  res.json({ ok: true });
}));

router.get('/access-log', wrap(async (req, res) => {
  const { rows } = await db.query(`
    SELECT l.log_id, l.action, l.resource, l.logged_at, l.success, l.row_hash,
           u.full_name AS actor_name, r.role_name AS actor_role, h.name AS actor_hospital,
           (l.user_id = $2) AS is_me, c.purpose
    FROM ledger.access_logs l
    LEFT JOIN ledger.users u     ON u.user_id = l.user_id
    LEFT JOIN ledger.roles r     ON r.role_id = u.role_id
    LEFT JOIN ledger.hospitals h ON h.hospital_id = u.hospital_id
    LEFT JOIN ledger.consents c  ON c.consent_id = l.consent_id
    WHERE l.patient_id = $1
    ORDER BY l.log_id DESC LIMIT 200`, [req.user.patient_id, req.user.user_id]);
  res.json({ entries: rows });
}));

module.exports = router;
