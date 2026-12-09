// Writes one entry to the hash-chained access log (ledger.access_logs).
const db = require('../db');

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  const ip = (fwd ? fwd.split(',')[0] : req.socket?.remoteAddress || '').trim().replace(/^::ffff:/, '');
  return /^[0-9a-f.:]+$/i.test(ip) ? ip : null;
}

async function logAccess(req, { userId, patientId = null, action, resource, resourceId = null, consentId = null, success = true }) {
  await db.query(
    `INSERT INTO ledger.access_logs (user_id, patient_id, action, resource, resource_id, consent_id, ip_address, success)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [userId ?? req.user?.user_id ?? null, patientId, action, resource,
     resourceId == null ? null : String(resourceId), consentId, clientIp(req), success]);
}

module.exports = { logAccess };
