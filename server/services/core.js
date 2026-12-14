// Shared core services: settings, counters (tracking numbers), audit log.
const crypto = require('crypto');
const db = require('../db/database');
const { now } = require('../lib/http');

const DEFAULT_SETTINGS = {
  site_name: 'GramSheba',
  sla_operator_hours: '24',
  sla_secretary_hours: '72',
  sla_chairman_hours: '48',
  sla_problem_urgent_hours: '24',
  sla_problem_high_hours: '72',
  sla_problem_normal_hours: '168',
  sla_problem_low_hours: '336',
  reminder_interval_hours: '24',
  escalation_email: '',
  email_max_attempts: '5'
};

const settings = {
  ensureDefaults() {
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) db.run('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [k, v]);
  },
  get(key) { const r = db.get('SELECT value FROM settings WHERE key = ?', [key]); return r ? r.value : DEFAULT_SETTINGS[key]; },
  num(key) { return Number(settings.get(key)) || Number(DEFAULT_SETTINGS[key]) || 0; },
  all() { const o = { ...DEFAULT_SETTINGS }; for (const r of db.all('SELECT key, value FROM settings')) o[r.key] = r.value; return o; },
  set(key, value) { db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, String(value ?? '')]); },
  KEYS: Object.keys(DEFAULT_SETTINGS)
};

// Sequential, human-friendly numbers like APP-2026-000042 (per prefix and year).
function nextNumber(prefix, width = 6) {
  const year = new Date().getFullYear();
  const name = `${prefix}-${year}`;
  return db.tx(() => {
    db.run('INSERT INTO counters (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1', [name]);
    const v = db.value('SELECT value FROM counters WHERE name = ?', [name]);
    return `${name}-${String(v).padStart(width, '0')}`;
  });
}
const randomCode = (len = 8) => crypto.randomBytes(len).toString('hex').toUpperCase().slice(0, len);

function audit(req, action, entity, entityId, details) {
  const u = req && req.user;
  const ipAddr = req ? ((req.headers && req.headers['x-forwarded-for']) || (req.socket && req.socket.remoteAddress) || '') : '';
  db.run('INSERT INTO audit_logs (user_id, user_name, action, entity, entity_id, details, ip, union_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [u ? u.id : null, u ? u.name : (req && req.actorName) || 'System', action, entity || null, entityId == null ? null : String(entityId),
      details ? (typeof details === 'string' ? details : JSON.stringify(details)) : null, String(ipAddr).slice(0, 64), u ? u.union_id : null, now()]);
}

module.exports = { settings, nextNumber, randomCode, audit };
