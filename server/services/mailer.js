// Email delivery with a full delivery log.
// Status meanings (shown honestly in the UI):
//   queued  – waiting to be handed to the mail server
//   sent    – the SMTP server ACCEPTED the message. This is not proof of delivery to the inbox, and
//             GramSheba does not track whether an email was opened or read.
//   failed  – the SMTP server rejected it or could not be reached (retried automatically)
//   logged  – SMTP is not configured, so the email was stored in the outbox only and NOT sent
const nodemailer = require('nodemailer');
const config = require('../config');
const db = require('../db/database');
const { now } = require('../lib/http');

let transport = null;
const configured = () => Boolean(config.SMTP.host);

function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: config.SMTP.host, port: config.SMTP.port, secure: config.SMTP.secure,
      auth: config.SMTP.user ? { user: config.SMTP.user, pass: config.SMTP.pass } : undefined,
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000
    });
  }
  return transport;
}

// One delivery attempt per message at a time (queue, retry job and manual retry can overlap).
const inflight = new Map();
function deliver(id) {
  if (inflight.has(id)) return inflight.get(id);
  const p = attempt(id).finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

async function attempt(id) {
  const row = db.get('SELECT * FROM email_log WHERE id = ?', [id]);
  if (!row || row.status === 'sent') return row;
  if (!configured()) {
    db.run("UPDATE email_log SET status='logged', error=?, last_attempt_at=? WHERE id=?", ['SMTP not configured — saved to outbox, not sent', now(), id]);
    return db.get('SELECT * FROM email_log WHERE id = ?', [id]);
  }
  try {
    const info = await getTransport().sendMail({ from: config.SMTP.from, to: row.to_email, subject: row.subject, text: row.body_text });
    db.run("UPDATE email_log SET status='sent', error=NULL, attempts=attempts+1, message_id=?, last_attempt_at=?, sent_at=? WHERE id=?",
      [info.messageId || null, now(), now(), id]);
  } catch (e) {
    db.run("UPDATE email_log SET status='failed', error=?, attempts=attempts+1, last_attempt_at=? WHERE id=?", [String(e.message).slice(0, 500), now(), id]);
  }
  return db.get('SELECT * FROM email_log WHERE id = ?', [id]);
}

function queue({ to, subject, text, user_id = null, ref_type = null, ref_id = null }) {
  if (!to) return null;
  const { id } = db.run('INSERT INTO email_log (to_email, subject, body_text, status, user_id, ref_type, ref_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [to, subject, text, 'queued', user_id, ref_type, ref_id, now()]);
  setImmediate(() => deliver(id).catch(e => console.error('[mail]', e.message)));
  return id;
}

async function retryFailed(maxAttempts = 5) {
  const rows = db.all("SELECT id FROM email_log WHERE status IN ('failed','queued') AND attempts < ? ORDER BY id LIMIT 50", [maxAttempts]);
  let sent = 0;
  for (const r of rows) { const out = await deliver(r.id); if (out && out.status === 'sent') sent++; }
  return { tried: rows.length, sent };
}

async function verify() {
  if (!configured()) return { ok: false, error: 'SMTP not configured' };
  try { await getTransport().verify(); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
}

module.exports = { queue, deliver, retryFailed, verify, configured };
