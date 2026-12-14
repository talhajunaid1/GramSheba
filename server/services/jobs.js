// Background jobs: notice expiry, reminders, escalation, email retry and automatic backups.
// Each job is safe to run at any time (idempotent) and records when it last ran for the monitor page.
const db = require('../db/database');
const notify = require('./notify');
const mailer = require('./mailer');
const { settings, audit } = require('./core');
const { ACTIVE, RESPONSIBLE, slaHours, STATUS } = require('./workflow');
const { now } = require('../lib/http');

const lastRun = {};
const SYSTEM = { actorName: 'System (scheduler)' };

// Published notices whose end date has passed become "expired": removed from active listings,
// kept as an official record, never deleted automatically.
function expireNotices() {
  const t = now();
  const rows = db.all("SELECT id, title FROM notices WHERE status = 'published' AND expires_at <= ?", [t]);
  if (rows.length) {
    db.run("UPDATE notices SET status = 'expired', expired_at = ?, updated_at = ? WHERE status = 'published' AND expires_at <= ?", [t, t, t]);
    rows.forEach(r => audit(SYSTEM, 'notice.expired', 'notice', r.id, { title: r.title }));
  }
  lastRun.expireNotices = t;
  return rows.length;
}

function problemSla(priority) { return settings.num(`sla_problem_${priority}_hours`) || 168; }

function remindAndEscalate() {
  const t = Date.now();
  const interval = settings.num('reminder_interval_hours') * 3600e3;
  const out = { reminded: 0, escalated: 0 };
  const escalationEmail = settings.get('escalation_email');

  const appMarks = ACTIVE.map(() => '?').join(',');
  const apps = db.all(`SELECT * FROM applications WHERE status IN (${appMarks}) AND due_at IS NOT NULL AND due_at < ?`, [...ACTIVE, new Date(t).toISOString()]);
  for (const a of apps) {
    const link = `/app/applications/${a.id}`;
    const hoursLate = Math.round((t - Date.parse(a.due_at)) / 3600e3);
    if (!a.last_reminder_at || t - Date.parse(a.last_reminder_at) >= interval) {
      notify.officials(a.union_id, RESPONSIBLE[a.status], {
        title: { en: `Overdue: ${a.tracking_no}`, bn: `সময়সীমা পেরিয়েছে: ${a.tracking_no}` },
        body: { en: `"${STATUS[a.status].en}" is ${hoursLate}h past its deadline. Please act on it.`, bn: `"${STATUS[a.status].bn}" ধাপটি সময়সীমা থেকে ${hoursLate} ঘণ্টা পিছিয়ে। অনুগ্রহ করে ব্যবস্থা নিন।` },
        link, type: 'reminder', priority: 'high', ref_id: a.id
      }, { email: a.status === 'awaiting_chairman' });
      db.run('UPDATE applications SET last_reminder_at = ? WHERE id = ?', [now(), a.id]);
      out.reminded++;
    }
    // Escalate once the task is late by a further full SLA period.
    if (!a.escalated_at && t > Date.parse(a.due_at) + slaHours(a.status) * 3600e3) {
      const roles = a.status === 'awaiting_chairman' ? ['admin'] : ['chairman', 'admin'];
      notify.officials(a.union_id, roles, {
        title: { en: `Escalation: ${a.tracking_no} is seriously overdue`, bn: `এস্কেলেশন: ${a.tracking_no} অনেক দেরি হয়েছে` },
        body: { en: `Stuck at "${STATUS[a.status].en}" for ${hoursLate}h beyond the deadline.`, bn: `"${STATUS[a.status].bn}" ধাপে সময়সীমার পর ${hoursLate} ঘণ্টা আটকে আছে।` },
        link, type: 'escalation', priority: 'high', ref_id: a.id
      }, { email: true });
      if (escalationEmail) notify.guest({ email: escalationEmail, subject: `Escalation: application ${a.tracking_no} overdue`, text: `Application ${a.tracking_no} has been at "${STATUS[a.status].en}" for ${hoursLate} hours past its deadline (union id ${a.union_id}).`, kind: 'escalation' });
      db.run('UPDATE applications SET escalated_at = ? WHERE id = ?', [now(), a.id]);
      audit(SYSTEM, 'application.escalated', 'application', a.tracking_no, { status: a.status, hoursLate });
      out.escalated++;
    }
  }

  const probs = db.all("SELECT * FROM problems WHERE status IN ('submitted','acknowledged','in_progress') AND due_at IS NOT NULL AND due_at < ?", [new Date(t).toISOString()]);
  for (const p of probs) {
    const link = `/app/problems/${p.id}`;
    const hoursLate = Math.round((t - Date.parse(p.due_at)) / 3600e3);
    if (!p.last_reminder_at || t - Date.parse(p.last_reminder_at) >= interval) {
      notify.officials(p.union_id, ['secretary', 'chairman'], {
        title: { en: `Overdue problem: ${p.tracking_no}`, bn: `সময়সীমা পেরোনো সমস্যা: ${p.tracking_no}` },
        body: { en: `"${p.title}" (${p.progress}% done) is ${hoursLate}h past its deadline.`, bn: `"${p.title}" (${p.progress}% সম্পন্ন) সময়সীমা থেকে ${hoursLate} ঘণ্টা পিছিয়ে।` },
        link, type: 'reminder', priority: 'high', ref_id: p.id
      }, { email: true });
      db.run('UPDATE problems SET last_reminder_at = ? WHERE id = ?', [now(), p.id]);
      out.reminded++;
    }
    if (!p.escalated_at && t > Date.parse(p.due_at) + problemSla(p.priority) * 3600e3) {
      notify.officials(p.union_id, ['admin'], {
        title: { en: `Escalation: problem ${p.tracking_no}`, bn: `এস্কেলেশন: সমস্যা ${p.tracking_no}` },
        body: { en: `"${p.title}" remains unresolved ${hoursLate}h after its deadline.`, bn: `"${p.title}" সময়সীমার ${hoursLate} ঘণ্টা পরেও সমাধান হয়নি।` },
        link, type: 'escalation', priority: 'high', ref_id: p.id
      }, { email: true });
      if (escalationEmail) notify.guest({ email: escalationEmail, subject: `Escalation: Union problem ${p.tracking_no}`, text: `"${p.title}" (${p.tracking_no}) is unresolved ${hoursLate} hours past its deadline.`, kind: 'escalation' });
      db.run('UPDATE problems SET escalated_at = ? WHERE id = ?', [now(), p.id]);
      audit(SYSTEM, 'problem.escalated', 'problem', p.tracking_no, { hoursLate });
      out.escalated++;
    }
  }
  lastRun.remindAndEscalate = now();
  return out;
}

async function retryEmails() {
  const r = await mailer.retryFailed(settings.num('email_max_attempts'));
  lastRun.retryEmails = now();
  return r;
}

function dailyBackup() {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const exists = db.listBackups().some(b => b.name.includes(`-${today}-`) && b.name.endsWith('-auto.sqlite'));
  lastRun.dailyBackup = now();
  if (!exists) return db.backup('auto');
  return null;
}

const timers = [];
function start() {
  const safe = (name, fn) => () => { try { const r = fn(); if (r && r.catch) r.catch(e => console.error(`[jobs] ${name}:`, e.message)); } catch (e) { console.error(`[jobs] ${name}:`, e.message); } };
  safe('expireNotices', expireNotices)();
  safe('remindAndEscalate', remindAndEscalate)();
  safe('dailyBackup', dailyBackup)();
  timers.push(setInterval(safe('expireNotices', expireNotices), 60e3));
  timers.push(setInterval(safe('remindAndEscalate', remindAndEscalate), 5 * 60e3));
  timers.push(setInterval(safe('retryEmails', retryEmails), 10 * 60e3));
  timers.push(setInterval(safe('dailyBackup', dailyBackup), 60 * 60e3));
  timers.forEach(t => t.unref && t.unref());
}
function stop() { timers.splice(0).forEach(clearInterval); }

async function runAll() {
  return { expiredNotices: expireNotices(), ...remindAndEscalate(), emails: await retryEmails() };
}

module.exports = { start, stop, runAll, expireNotices, remindAndEscalate, retryEmails, dailyBackup, lastRun };
