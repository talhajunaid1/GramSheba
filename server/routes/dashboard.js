// Role-based dashboards. Every figure is a live query against the database.
const express = require('express');
const db = require('../db/database');
const wf = require('../services/workflow');
const mailer = require('../services/mailer');
const sms = require('../services/sms');
const { wrap, now } = require('../lib/http');
const { required, needsUnion } = require('../middleware/auth');
const { unionPath } = require('../db/geo');

const r = express.Router();
r.use(required, needsUnion);

const count = (sql, p = []) => db.value(sql, p) || 0;
const ACTIVE_MARKS = wf.ACTIVE.map(() => '?').join(',');
const appRow = `a.id, a.tracking_no, a.service, a.status, a.applicant_name, a.ward_no, a.due_at, a.escalated_at, a.updated_at, a.created_at`;
const markOverdue = rows => { const t = now(); rows.forEach(x => { x.overdue = Boolean(x.due_at && x.due_at < t && (wf.ACTIVE.includes(x.status) || ['submitted', 'acknowledged', 'in_progress'].includes(x.status))); }); return rows; };

function monthly(where, params) {
  const since = new Date(); since.setMonth(since.getMonth() - 5); since.setDate(1);
  const rows = db.all(`SELECT substr(created_at, 1, 7) AS month, COUNT(*) AS total,
      SUM(CASE WHEN status IN ('approved','completed') THEN 1 ELSE 0 END) AS approved
    FROM applications WHERE status != 'draft' AND created_at >= ?${where} GROUP BY month ORDER BY month`, [since.toISOString(), ...params]);
  const out = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(since); d.setMonth(since.getMonth() + i);
    const m = d.toISOString().slice(0, 7);
    const hit = rows.find(x => x.month === m) || { total: 0, approved: 0 };
    out.push({ month: m, total: hit.total, approved: hit.approved });
  }
  return out;
}
function byStatus(where, params) {
  return Object.fromEntries(db.all(`SELECT status, COUNT(*) AS n FROM applications WHERE 1=1${where} GROUP BY status`, params).map(x => [x.status, x.n]));
}
function byService(where, params) {
  return db.all(`SELECT service, COUNT(*) AS n FROM applications WHERE status != 'draft'${where} GROUP BY service ORDER BY n DESC`, params);
}
const recentAudit = (unionId, limit = 12) => db.all(`SELECT id, user_name, action, entity, entity_id, created_at FROM audit_logs ${unionId ? 'WHERE union_id = ?' : ''} ORDER BY id DESC LIMIT ?`, unionId ? [unionId, limit] : [limit]);

r.get('/', wrap((req, res) => {
  const u = req.user;
  const t = now();
  const unread = count('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [u.id]);

  if (u.role === 'citizen') {
    const s = byStatus(' AND citizen_id = ?', [u.id]);
    const unpaid = db.get(`SELECT COUNT(*) AS n, COALESCE(SUM(t.amount),0) AS amount FROM tax_assessments t JOIN holdings h ON h.id = t.holding_id WHERE h.owner_id = ? AND t.status = 'unpaid'`, [u.id]);
    const pending = [];
    if (u.verification_status !== 'verified') pending.push({ type: 'verification', status: u.verification_status, link: '/app/profile#verification' });
    db.all("SELECT id, tracking_no, service, status FROM applications WHERE citizen_id = ? AND status IN ('returned','draft') ORDER BY updated_at DESC", [u.id])
      .forEach(a => pending.push({ type: a.status === 'returned' ? 'returned' : 'draft', ...a, link: `/app/applications/${a.id}` }));
    if (unpaid.n) pending.push({ type: 'tax', count: unpaid.n, amount: unpaid.amount, link: '/app/tax' });
    db.all("SELECT id, tracking_no, service FROM applications WHERE citizen_id = ? AND status = 'approved'", [u.id])
      .forEach(a => pending.push({ type: 'certificate', ...a, link: `/app/applications/${a.id}` }));
    return res.json({
      role: u.role, unread, location: unionPath(u.union_id),
      kpis: {
        applications: Object.entries(s).filter(([k]) => k !== 'draft').reduce((a, [, n]) => a + n, 0),
        in_process: ['submitted', 'pending_verification', 'under_review', 'verified', 'awaiting_chairman'].reduce((a, k) => a + (s[k] || 0), 0),
        certificates: (s.approved || 0) + (s.completed || 0),
        returned: s.returned || 0,
        unpaid_amount: unpaid.amount, unpaid_bills: unpaid.n,
        problems_open: count("SELECT COUNT(*) FROM problems WHERE (reporter_id = ? OR reporter_phone = ?) AND status IN ('submitted','acknowledged','in_progress')", [u.id, u.phone])
      },
      pending,
      recent_applications: db.all(`SELECT ${appRow} FROM applications a WHERE a.citizen_id = ? ORDER BY a.updated_at DESC LIMIT 6`, [u.id]),
      recent_notifications: db.all('SELECT id, title, body, link, read_at, created_at, priority FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 5', [u.id]),
      notices: db.all("SELECT id, title, body, publish_at, expires_at, scope FROM notices WHERE status='published' AND publish_at <= ? AND expires_at > ? AND (scope='national' OR union_id = ?) ORDER BY publish_at DESC LIMIT 4", [t, t, u.union_id])
    });
  }

  if (u.role === 'admin') {
    const roles = Object.fromEntries(db.all('SELECT role, COUNT(*) AS n FROM users GROUP BY role').map(x => [x.role, x.n]));
    const mail = Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM email_log GROUP BY status').map(x => [x.status, x.n]));
    const smsS = Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM sms_log GROUP BY status').map(x => [x.status, x.n]));
    const backups = db.listBackups();
    return res.json({
      role: u.role, unread,
      kpis: {
        users: count('SELECT COUNT(*) FROM users'), citizens: roles.citizen || 0, officials: (roles.operator || 0) + (roles.secretary || 0) + (roles.chairman || 0),
        unions: count('SELECT COUNT(*) FROM unions'), unions_active: count("SELECT COUNT(DISTINCT union_id) FROM users WHERE role IN ('secretary','chairman','operator') AND union_id IS NOT NULL"),
        villages: count('SELECT COUNT(*) FROM villages'), applications: count("SELECT COUNT(*) FROM applications WHERE status != 'draft'"),
        problems_open: count("SELECT COUNT(*) FROM problems WHERE status IN ('submitted','acknowledged','in_progress')"),
        verifications_pending: count("SELECT COUNT(*) FROM verification_requests WHERE status='pending'"),
        escalations: count('SELECT COUNT(*) FROM applications WHERE escalated_at IS NOT NULL AND status NOT IN (\'rejected\',\'completed\')') + count("SELECT COUNT(*) FROM problems WHERE escalated_at IS NOT NULL AND status IN ('submitted','acknowledged','in_progress')")
      },
      roles, email: mail, sms: smsS, smtp_configured: mailer.configured(), sms_configured: sms.configured(),
      by_status: byStatus('', []), monthly: monthly('', []), by_service: byService('', []),
      db: { size: db.sizeOnDisk(), last_save: db.stats.lastSaveAt, last_backup: backups[0] || null, backups: backups.length },
      recent_activity: recentAudit(null, 15)
    });
  }

  // Officials of a Union Parishad
  const U = u.union_id;
  const s = byStatus(' AND union_id = ?', [U]);
  const overdueApps = markOverdue(db.all(`SELECT ${appRow} FROM applications a WHERE a.union_id = ? AND a.status IN (${ACTIVE_MARKS}) AND a.due_at < ? ORDER BY a.due_at LIMIT 20`, [U, ...wf.ACTIVE, t]));
  const overdueProblems = markOverdue(db.all("SELECT id, tracking_no, title, status, priority, progress, ward_no, due_at, escalated_at FROM problems WHERE union_id = ? AND status IN ('submitted','acknowledged','in_progress') AND due_at < ? ORDER BY due_at LIMIT 20", [U, t]));
  const openProblems = count("SELECT COUNT(*) FROM problems WHERE union_id = ? AND status IN ('submitted','acknowledged','in_progress')", [U]);
  const base = {
    role: u.role, unread, location: unionPath(U),
    by_status: s, monthly: monthly(' AND union_id = ?', [U]), by_service: byService(' AND union_id = ?', [U]),
    overdue: { applications: overdueApps, problems: overdueProblems },
    recent_activity: recentAudit(U, 12)
  };
  const tasks = statuses => markOverdue(db.all(`SELECT ${appRow}, a.assigned_to FROM applications a WHERE a.union_id = ? AND a.status IN (${statuses.map(() => '?').join(',')}) ORDER BY CASE WHEN a.due_at < ? THEN 0 ELSE 1 END, a.due_at LIMIT 15`, [U, ...statuses, t]));

  if (u.role === 'operator') {
    return res.json({
      ...base,
      kpis: {
        to_check: s.submitted || 0, assigned_to_me: count("SELECT COUNT(*) FROM applications WHERE assigned_to = ? AND status IN ('submitted','approved')", [u.id]),
        to_issue: s.approved || 0, verifications_pending: count("SELECT COUNT(*) FROM verification_requests vr JOIN users c ON c.id = vr.user_id WHERE vr.status='pending' AND c.union_id = ?", [U]),
        holdings: count('SELECT COUNT(*) FROM holdings WHERE union_id = ?', [U]), villages: count('SELECT COUNT(*) FROM villages WHERE union_id = ?', [U]),
        overdue: overdueApps.length
      },
      assigned: markOverdue(db.all(`SELECT ${appRow} FROM applications a WHERE a.assigned_to = ? AND a.status IN ('submitted','approved') ORDER BY a.due_at LIMIT 15`, [u.id])),
      tasks: tasks(['submitted', 'approved'])
    });
  }

  if (u.role === 'secretary') {
    return res.json({
      ...base,
      kpis: {
        to_review: (s.submitted || 0) + (s.pending_verification || 0), under_review: s.under_review || 0, returned: s.returned || 0,
        awaiting_chairman: s.awaiting_chairman || 0, to_issue: s.approved || 0,
        verifications_pending: count("SELECT COUNT(*) FROM verification_requests vr JOIN users c ON c.id = vr.user_id WHERE vr.status='pending' AND c.union_id = ?", [U]),
        problems_open: openProblems, overdue: overdueApps.length + overdueProblems.length,
        citizens: count("SELECT COUNT(*) FROM users WHERE role='citizen' AND union_id = ?", [U])
      },
      tasks: tasks(['submitted', 'pending_verification', 'under_review', 'approved']),
      returned: db.all(`SELECT ${appRow} FROM applications a WHERE a.union_id = ? AND a.status = 'returned' ORDER BY a.updated_at DESC LIMIT 8`, [U])
    });
  }

  // Chairman
  const chairmanEmail = u.email;
  const mail = chairmanEmail ? Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM email_log WHERE to_email = ? GROUP BY status', [chairmanEmail]).map(x => [x.status, x.n])) : {};
  return res.json({
    ...base,
    kpis: {
      awaiting_approval: s.awaiting_chairman || 0, problems_open: openProblems,
      urgent: count("SELECT COUNT(*) FROM problems WHERE union_id = ? AND status IN ('submitted','acknowledged','in_progress') AND (priority IN ('urgent','high') OR escalated_at IS NOT NULL)", [U]),
      overdue: overdueApps.length + overdueProblems.length,
      approved_total: count("SELECT COUNT(*) FROM application_events e JOIN applications a ON a.id = e.application_id WHERE e.action = 'approve' AND a.union_id = ?", [U])
    },
    awaiting: tasks(['awaiting_chairman']),
    pending_problems: markOverdue(db.all(`SELECT id, tracking_no, title, category, status, priority, progress, ward_no, due_at, escalated_at, upvotes, created_at FROM problems
      WHERE union_id = ? AND status IN ('submitted','acknowledged','in_progress') ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, due_at LIMIT 10`, [U])),
    approval_history: db.all(`SELECT e.id, e.action, e.remarks, e.created_at, a.id AS application_id, a.tracking_no, a.service, a.applicant_name FROM application_events e JOIN applications a ON a.id = e.application_id
      WHERE e.actor_id = ? AND e.action IN ('approve','reject','return') ORDER BY e.id DESC LIMIT 10`, [u.id]),
    notification_status: {
      email: chairmanEmail, smtp_configured: mailer.configured(), counts: mail,
      recent: chairmanEmail ? db.all('SELECT id, subject, status, error, created_at, sent_at FROM email_log WHERE to_email = ? ORDER BY id DESC LIMIT 6', [chairmanEmail]) : [],
      unread_in_app: unread
    }
  });
}));

module.exports = r;
