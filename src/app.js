// Express application (used by the local server and by the Vercel function).
const path = require('path');
const express = require('express');
const db = require('./db');
const { authenticate } = require('./lib/auth');
const { HttpError } = require('./lib/http');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

// Security headers (Vercel adds the same ones to static files via vercel.json)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'");
  next();
});

// Document uploads arrive as base64 JSON (3 MB file -> about 4 MB); Vercel caps requests at 4.5 MB.
app.use('/api/patients/:id/documents', express.json({ limit: '4.4mb' }));
app.use(express.json({ limit: '100kb' }));

// API responses carry patient data: never cache them.
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', async (_req, res) => {
  try {
    const { rows } = await db.query('SELECT now() AS time');
    res.json({ status: 'ok', database: 'connected', time: rows[0].time });
  } catch (e) {
    res.status(503).json({ status: 'error', database: 'unreachable' });
  }
});

app.use('/api/auth', require('./routes/auth'));

// Everything below requires a signed-in user.
app.use('/api', authenticate);
app.use('/api', require('./routes/lookups'));
app.use('/api/patients', require('./routes/patients'));
app.use('/api/lab', require('./routes/lab'));
app.use('/api/appointments', require('./routes/appointments'));
app.use('/api/me', require('./routes/me'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/analytics', require('./routes/analytics'));

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

// Static frontend (on Vercel the CDN serves public/ directly)
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

// Error handler: clean JSON errors, never leak internals.
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'File is too large (max 3 MB)' });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.code === '23505') return res.status(409).json({ error: 'That record already exists' });
  if (err.code === '23503') return res.status(400).json({ error: 'A referenced record does not exist' });
  if (err.code === '23514' || err.code === '22P02' || err.code === '22007') return res.status(400).json({ error: 'Some values are not valid' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

module.exports = app;
