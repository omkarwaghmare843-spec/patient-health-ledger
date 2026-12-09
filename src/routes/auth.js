const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { wrap, HttpError, str } = require('../lib/http');
const { authenticate, setSession, clearSession, loadUser } = require('../lib/auth');
const { logAccess } = require('../lib/audit');

const router = express.Router();
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

// Basic brute-force protection (per server instance): 8 failures / 15 min per email+IP.
const failures = new Map();
const WINDOW_MS = 15 * 60 * 1000;
function tooManyAttempts(key) {
  const now = Date.now();
  const list = (failures.get(key) || []).filter((t) => now - t < WINDOW_MS);
  failures.set(key, list);
  return list.length >= 8;
}

router.post('/login', wrap(async (req, res) => {
  const email = str(req.body?.email, 'Email', { required: true, max: 200 }).toLowerCase();
  const password = str(req.body?.password, 'Password', { required: true, max: 200 });
  const key = `${email}|${req.headers['x-forwarded-for'] || req.socket.remoteAddress}`;
  if (tooManyAttempts(key)) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');

  const { rows } = await db.query(
    'SELECT user_id, password_hash, is_active FROM ledger.users WHERE lower(email) = $1', [email]);
  const row = rows[0];
  // Compare against a dummy hash when the user doesn't exist, so timing doesn't reveal valid emails.
  const ok = await bcrypt.compare(password, row?.password_hash || DUMMY_HASH);
  if (!row || !ok || !row.is_active) {
    failures.get(key).push(Date.now());
    if (row) await logAccess(req, { userId: row.user_id, action: 'LOGIN', resource: 'auth', success: false });
    throw new HttpError(401, 'Incorrect email or password');
  }
  failures.delete(key);
  await db.query('UPDATE ledger.users SET last_login_at = now() WHERE user_id = $1', [row.user_id]);
  await logAccess(req, { userId: row.user_id, action: 'LOGIN', resource: 'auth' });
  setSession(res, row.user_id);
  res.json({ user: await loadUser(row.user_id) });
}));

router.post('/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

router.get('/me', authenticate, (req, res) => res.json({ user: req.user }));

module.exports = router;
