// Notifications: in-app (always stored), email and SMS (respecting each user's preferences).
// In-app notifications are the source of truth for officials: pending work stays visible on the
// dashboard regardless of whether an email was sent, delivered or opened.
const db = require('../db/database');
const mailer = require('./mailer');
const sms = require('./sms');
const config = require('../config');
const { now } = require('../lib/http');

// Messages may be given as { en, bn }; each user receives their preferred language.
const pick = (v, lang) => (v && typeof v === 'object' ? v[lang] || v.en : v);
const baseUrl = () => config.PUBLIC_URL || `http://localhost:${config.PORT}`;
const absolute = link => (link && link.startsWith('/') ? baseUrl() + link : link);

function inApp(userId, { type, title, body, link, priority = 'normal' }) {
  db.run('INSERT INTO notifications (user_id, type, title, body, link, priority, created_at) VALUES (?,?,?,?,?,?,?)',
    [userId, type, title, body || null, link || null, priority, now()]);
}

// channels: { email: bool, sms: bool } — what this event deserves; user prefs can switch email/SMS off.
function user(userId, payload, channels = {}) {
  const u = db.get('SELECT id, name, phone, email, role, lang, status, notify_email, notify_sms, notify_inapp FROM users WHERE id = ?', [userId]);
  if (!u || u.status !== 'active') return;
  const lang = u.lang === 'en' ? 'en' : 'bn';
  const p = { ...payload, title: pick(payload.title, lang), body: pick(payload.body, lang) };
  // Work items for officials and high-priority items are always stored in-app; citizens can mute the rest.
  if (u.notify_inapp || u.role !== 'citizen' || p.priority === 'high') inApp(u.id, p);
  const text = `${p.title}\n\n${p.body || ''}${p.link ? `\n\nOpen GramSheba: ${absolute(p.link)}` : ''}\n\n— GramSheba`;
  if (channels.email && u.email && u.notify_email) mailer.queue({ to: u.email, subject: `GramSheba: ${p.title}`, text, user_id: u.id, ref_type: payload.type, ref_id: payload.ref_id });
  if (channels.sms && u.phone && u.notify_sms) sms.send(u.phone, `GramSheba: ${pick(payload.smsText, lang) || p.title}`, payload.type);
}

function officials(unionId, roles, payload, channels = {}) {
  const marks = roles.map(() => '?').join(',');
  const rows = db.all(`SELECT id FROM users WHERE status='active' AND role IN (${marks}) AND (union_id = ? OR role = 'admin')`, [...roles, unionId]);
  rows.forEach(r => user(r.id, payload, channels));
  return rows.length;
}

// For people without an account (e.g. a guest who reported a problem).
function guest({ phone, email, subject, text, smsText, kind }) {
  if (email) mailer.queue({ to: email, subject: `GramSheba: ${subject}`, text: `${text}\n\n— GramSheba`, ref_type: kind });
  if (phone) sms.send(phone, `GramSheba: ${smsText || subject}`, kind);
}

module.exports = { inApp, user, officials, guest, absolute };
