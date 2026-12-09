// Authentication: JWT in an httpOnly cookie, plus role guards.
const jwt = require('jsonwebtoken');
const { HttpError } = require('./http');
const db = require('../db');

const COOKIE = 'phl_session';
const TTL_SECONDS = 8 * 60 * 60; // 8-hour shift

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error('JWT_SECRET must be set (at least 32 characters)');
  return s;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setSession(res, userId) {
  const token = jwt.sign({ sub: userId }, secret(), { expiresIn: TTL_SECONDS });
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie',
    `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${TTL_SECONDS}${secure}`);
}

function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0`);
}

// Loads the user on every request so deactivated accounts lose access immediately.
async function loadUser(userId) {
  const { rows } = await db.query(`
    SELECT u.user_id, u.full_name, u.email, u.hospital_id, u.is_active, r.role_name AS role,
           h.name AS hospital_name, d.doctor_id, d.specialization, s.staff_id, s.designation,
           p.patient_id, p.patient_code
    FROM ledger.users u
    JOIN ledger.roles r ON r.role_id = u.role_id
    LEFT JOIN ledger.hospitals h ON h.hospital_id = u.hospital_id
    LEFT JOIN ledger.doctors d   ON d.user_id = u.user_id
    LEFT JOIN ledger.staff s     ON s.user_id = u.user_id
    LEFT JOIN ledger.patients p  ON p.user_id = u.user_id
    WHERE u.user_id = $1`, [userId]);
  return rows[0];
}

async function authenticate(req, _res, next) {
  try {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (!token) throw new HttpError(401, 'Please sign in');
    let payload;
    try {
      payload = jwt.verify(token, secret());
    } catch {
      throw new HttpError(401, 'Session expired, please sign in again');
    }
    const user = await loadUser(payload.sub);
    if (!user || !user.is_active) throw new HttpError(401, 'Account is not active');
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) return next(new HttpError(403, 'Your role cannot perform this action'));
  next();
};

const STAFF = ['Admin', 'Doctor', 'Lab Technician', 'Nurse/Staff'];
const CLINICAL = ['Doctor', 'Lab Technician', 'Nurse/Staff'];

module.exports = { authenticate, requireRole, setSession, clearSession, loadUser, STAFF, CLINICAL };
