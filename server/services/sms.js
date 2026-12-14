// SMS through any HTTP SMS gateway (e.g. a Bangladeshi bulk-SMS provider).
// Configure SMS_API_URL / SMS_API_KEY / SMS_SENDER_ID in .env. The gateway receives a JSON POST:
//   { "api_key": "...", "sender_id": "...", "to": "8801XXXXXXXXX", "message": "..." }
// If your provider expects a different format, adapt buildRequest() below — it is the only place to change.
// Without configuration nothing is sent and each message is logged as "not_configured" (never shown as sent).
const config = require('../config');
const db = require('../db/database');
const { now } = require('../lib/http');

const configured = () => Boolean(config.SMS.url);

function buildRequest(phone, message) {
  return {
    url: config.SMS.url,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: config.SMS.key ? `Bearer ${config.SMS.key}` : undefined },
      body: JSON.stringify({ api_key: config.SMS.key, sender_id: config.SMS.sender, to: '88' + phone, message })
    }
  };
}

const inflight = new Map();
function attempt(id) {
  if (inflight.has(id)) return inflight.get(id);
  const p = attemptOnce(id).finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

async function attemptOnce(id) {
  const row = db.get('SELECT * FROM sms_log WHERE id = ?', [id]);
  if (!row || row.status === 'sent') return row;
  if (!configured()) {
    db.run("UPDATE sms_log SET status='not_configured', error='SMS gateway not configured', last_attempt_at=? WHERE id=?", [now(), id]);
    return db.get('SELECT * FROM sms_log WHERE id = ?', [id]);
  }
  try {
    const { url, init } = buildRequest(row.phone, row.message);
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(url, { ...init, signal: ctrl.signal }); clearTimeout(to);
    const body = await res.text();
    if (!res.ok) throw new Error(`Gateway HTTP ${res.status}: ${body.slice(0, 200)}`);
    db.run("UPDATE sms_log SET status='sent', error=NULL, attempts=attempts+1, provider_ref=?, last_attempt_at=? WHERE id=?", [body.slice(0, 200), now(), id]);
  } catch (e) {
    db.run("UPDATE sms_log SET status='failed', error=?, attempts=attempts+1, last_attempt_at=? WHERE id=?", [String(e.message).slice(0, 300), now(), id]);
  }
  return db.get('SELECT * FROM sms_log WHERE id = ?', [id]);
}

function send(phone, message, kind = 'status') {
  if (!phone) return null;
  const { id } = db.run("INSERT INTO sms_log (phone, message, kind, status, created_at) VALUES (?,?,?,'queued',?)", [phone, message.slice(0, 480), kind, now()]);
  setImmediate(() => attempt(id).catch(e => console.error('[sms]', e.message)));
  return id;
}

async function retryFailed() {
  if (!configured()) return { tried: 0, sent: 0, note: 'SMS gateway not configured' };
  // Never resend a verification code after it has expired (codes are valid for 5 minutes).
  const otpCutoff = new Date(Date.now() - 5 * 60e3).toISOString();
  const rows = db.all("SELECT id FROM sms_log WHERE status IN ('failed','not_configured') AND attempts < 5 AND NOT (kind = 'otp' AND created_at < ?) ORDER BY id DESC LIMIT 50", [otpCutoff]);
  let sent = 0;
  for (const r of rows) { const out = await attempt(r.id); if (out && out.status === 'sent') sent++; }
  return { tried: rows.length, sent };
}

module.exports = { send, retryFailed, configured };
