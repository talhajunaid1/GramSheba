// Central configuration. Reads .env (if present) without any extra dependency.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv(path.join(ROOT, '.env'));

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const env = process.env;

const config = {
  ROOT,
  DATA_DIR,
  DB_FILE: path.join(DATA_DIR, 'gramsheba.sqlite'),
  UPLOAD_DIR: path.join(DATA_DIR, 'uploads'),
  BACKUP_DIR: path.join(DATA_DIR, 'backups'),
  CLIENT_DIST: path.join(ROOT, 'client', 'dist'),
  PORT: Number(env.PORT || 3000),
  HOST: env.HOST || '0.0.0.0',
  PUBLIC_URL: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  JWT_SECRET: env.JWT_SECRET || '',
  JWT_EXPIRES: env.JWT_EXPIRES || '12h',
  NODE_ENV: env.NODE_ENV || 'development',
  DEMO_MODE: env.DEMO_MODE !== 'false', // shows demo OTP codes & demo accounts when no SMS gateway is configured
  SEED_DEMO: env.SEED_DEMO !== 'false',
  SMTP: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || 'GramSheba <no-reply@gramsheba.local>'
  },
  SMS: {
    url: env.SMS_API_URL || '',
    key: env.SMS_API_KEY || '',
    sender: env.SMS_SENDER_ID || 'GramSheba'
  },
  BACKUP_KEEP: Number(env.BACKUP_KEEP || 14),
  MAX_UPLOAD_MB: Number(env.MAX_UPLOAD_MB || 5)
};

for (const d of [config.DATA_DIR, config.UPLOAD_DIR, config.BACKUP_DIR]) fs.mkdirSync(d, { recursive: true });

// A JWT secret is required. If none is configured, generate one once and keep it in the data folder
// so tokens survive restarts but the secret is never shipped with the source code.
if (!config.JWT_SECRET) {
  const f = path.join(DATA_DIR, '.jwt-secret');
  if (!fs.existsSync(f)) fs.writeFileSync(f, require('crypto').randomBytes(48).toString('hex'), { mode: 0o600 });
  config.JWT_SECRET = fs.readFileSync(f, 'utf8').trim();
}

module.exports = config;
