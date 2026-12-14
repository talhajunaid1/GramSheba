// Express application: security headers, API routes, the built React client and error handling.
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const config = require('./config');
const db = require('./db/database');
const { HttpError } = require('./lib/http');

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "img-src 'self' data: blob:", "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
    "script-src 'self'", "connect-src 'self'", "object-src 'none'", "frame-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"
  ].join('; '));
  next();
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(securityHeaders);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString(), db_saved_at: db.stats.lastSaveAt }));
  app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api', require('./routes/public'));
  app.use('/api', require('./routes/users'));
  app.use('/api/applications', require('./routes/applications'));
  app.use('/api/problems', require('./routes/problems'));
  app.use('/api/tax', require('./routes/tax'));
  app.use('/api/notices', require('./routes/notices'));
  app.use('/api/dashboard', require('./routes/dashboard'));
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found', error_bn: 'এপিআই পাওয়া যায়নি' }));

  // React client (production build). In development Vite serves the client and proxies /api here.
  const index = path.join(config.CLIENT_DIST, 'index.html');
  if (fs.existsSync(index)) {
    app.use(express.static(config.CLIENT_DIST, { index: false, maxAge: '7d', setHeaders: (res, p) => { if (p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
    app.get('*', (req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(index); });
  } else {
    app.get('/', (req, res) => res.type('text').send('GramSheba API is running. Build the client with "npm run build" (or use "npm run dev" for development).'));
  }

  // Errors → JSON with English and Bangla messages.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
      const tooBig = err.code === 'LIMIT_FILE_SIZE';
      return res.status(400).json({
        error: tooBig ? `Each file must be ${config.MAX_UPLOAD_MB} MB or smaller` : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? 'Too many files' : err.message,
        error_bn: tooBig ? `প্রতিটি ফাইল সর্বোচ্চ ${config.MAX_UPLOAD_MB} এমবি হতে পারবে` : 'অনেক বেশি ফাইল'
      });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body', error_bn: 'অনুরোধটি সঠিক নয়' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large', error_bn: 'অনুরোধটি অনেক বড়' });
    const status = err.status || 500;
    if (status >= 500) console.error('[error]', req.method, req.originalUrl, err);
    res.status(status).json({
      error: status >= 500 ? 'Something went wrong on the server. Please try again.' : err.message,
      error_bn: status >= 500 ? 'সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।' : (err instanceof HttpError ? err.bn : err.bn || err.message),
      ...(err.extra || {})
    });
  });
  return app;
}

module.exports = { createApp };
