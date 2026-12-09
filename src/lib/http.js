// Small HTTP helpers: errors, async wrapper, input validation.

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v) {
  return typeof v === 'string' && UUID_RE.test(v);
}

function requireUuid(v, name = 'id') {
  if (!isUuid(v)) throw new HttpError(400, `Invalid ${name}`);
  return v;
}

// Trimmed string or null. Throws if required and empty, or if too long.
function str(v, name, { required = false, max = 500 } = {}) {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
    if (required) throw new HttpError(400, `${name} is required`);
    return null;
  }
  if (typeof v !== 'string' && typeof v !== 'number') throw new HttpError(400, `${name} must be text`);
  const s = String(v).trim();
  if (s.length > max) throw new HttpError(400, `${name} is too long (max ${max})`);
  return s;
}

function num(v, name, { required = false, min = -Infinity, max = Infinity, int = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `${name} is required`);
    return null;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || (int && !Number.isInteger(n)) || n < min || n > max) {
    throw new HttpError(400, `${name} must be a number between ${min} and ${max}`);
  }
  return n;
}

function oneOf(v, name, allowed, { required = false, fallback = null } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `${name} is required`);
    return fallback;
  }
  if (!allowed.includes(v)) throw new HttpError(400, `${name} must be one of: ${allowed.join(', ')}`);
  return v;
}

module.exports = { HttpError, wrap, isUuid, requireUuid, str, num, oneOf };
