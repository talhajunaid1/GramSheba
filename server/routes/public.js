// Public endpoints: configuration, live statistics, locations, certificate verification, application tracking,
// and in-app notifications for signed-in users.
const express = require('express');
const db = require('../db/database');
const config = require('../config');
const services = require('../../shared/services.json');
const mailer = require('../services/mailer');
const sms = require('../services/sms');
const { unionPath } = require('../db/geo');
const { wrap, fail, now } = require('../lib/http');
const { required } = require('../middleware/auth');
const { mask } = require('./helpers');
const rateLimit = require('../middleware/rateLimit');
const pkg = require('../../package.json');

const r = express.Router();

r.get('/config', (req, res) => {
  res.json({
    version: pkg.version, services: services.services, problem_categories: services.problem_categories,
    application_statuses: services.application_statuses, problem_statuses: services.problem_statuses, roles: services.roles,
    smtp_configured: mailer.configured(), sms_configured: sms.configured(),
    demo_mode: config.DEMO_MODE && config.SEED_DEMO, max_upload_mb: config.MAX_UPLOAD_MB
  });
});

// Every number here is a live database query.
r.get('/stats', wrap((req, res) => {
  const unionId = Number(req.query.union_id) || null;
  const scope = unionId ? ' AND union_id = ?' : ''; const p = unionId ? [unionId] : [];
  const n = (sql, params = p) => db.value(sql, params) || 0;
  res.json({
    citizens: n(`SELECT COUNT(*) FROM users WHERE role='citizen'${scope}`),
    verified_citizens: n(`SELECT COUNT(*) FROM users WHERE role='citizen' AND verification_status='verified'${scope}`),
    applications: n(`SELECT COUNT(*) FROM applications WHERE status != 'draft'${scope}`),
    certificates: n(`SELECT COUNT(*) FROM applications WHERE status IN ('approved','completed')${scope}`),
    in_process: n(`SELECT COUNT(*) FROM applications WHERE status IN ('submitted','pending_verification','under_review','verified','awaiting_chairman')${scope}`),
    problems: n(`SELECT COUNT(*) FROM problems WHERE 1=1${scope}`),
    problems_resolved: n(`SELECT COUNT(*) FROM problems WHERE status='resolved'${scope}`),
    avg_progress: Math.round(n(`SELECT AVG(progress) FROM problems WHERE status != 'rejected'${scope}`)),
    tax_collected: n(`SELECT COALESCE(SUM(p.amount),0) FROM payments p JOIN tax_assessments t ON t.id=p.assessment_id JOIN holdings h ON h.id=t.holding_id WHERE p.status='success' AND p.mode='office'${unionId ? ' AND h.union_id = ?' : ''}`),
    active_notices: n("SELECT COUNT(*) FROM notices WHERE status='published' AND publish_at <= ? AND expires_at > ?", [now(), now()]),
    unions_total: n('SELECT COUNT(*) FROM unions', []),
    unions_active: n("SELECT COUNT(DISTINCT union_id) FROM users WHERE union_id IS NOT NULL AND role IN ('secretary','chairman','operator')", []),
    divisions: n('SELECT COUNT(*) FROM divisions', []), districts: n('SELECT COUNT(*) FROM districts', []), upazilas: n('SELECT COUNT(*) FROM upazilas', [])
  });
}));

// ---------- Locations (dependent dropdowns) ----------
const L = (sql, params) => db.all(sql, params);
r.get('/locations/divisions', wrap((req, res) => res.json(L('SELECT id, name, bn_name FROM divisions ORDER BY name'))));
r.get('/locations/districts', wrap((req, res) => res.json(L('SELECT id, division_id, name, bn_name FROM districts WHERE division_id = ? ORDER BY name', [Number(req.query.division_id) || 0]))));
r.get('/locations/upazilas', wrap((req, res) => res.json(L('SELECT id, district_id, name, bn_name FROM upazilas WHERE district_id = ? ORDER BY name', [Number(req.query.district_id) || 0]))));
r.get('/locations/unions', wrap((req, res) => res.json(L('SELECT id, upazila_id, name, bn_name, ward_count, website FROM unions WHERE upazila_id = ? AND active = 1 ORDER BY name', [Number(req.query.upazila_id) || 0]))));
r.get('/locations/villages', wrap((req, res) => {
  const ward = Number(req.query.ward_no) || null;
  res.json(L(`SELECT id, union_id, ward_no, name, bn_name FROM villages WHERE union_id = ?${ward ? ' AND ward_no = ?' : ''} ORDER BY ward_no, name`, ward ? [Number(req.query.union_id) || 0, ward] : [Number(req.query.union_id) || 0]));
}));
r.get('/locations/unions/:id', wrap((req, res) => { const u = unionPath(Number(req.params.id)); if (!u) fail(404, 'Union not found', 'ইউনিয়ন পাওয়া যায়নি'); res.json(u); }));
r.get('/locations/search', wrap((req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json([]);
  const like = `%${q}%`;
  res.json(L(`SELECT un.id, un.name, un.bn_name, up.name AS upazila_name, up.bn_name AS upazila_bn, di.name AS district_name, di.bn_name AS district_bn
    FROM unions un JOIN upazilas up ON up.id = un.upazila_id JOIN districts di ON di.id = up.district_id
    WHERE un.name LIKE ? OR un.bn_name LIKE ? ORDER BY un.name LIMIT 20`, [like, like]));
}));

// ---------- Certificate verification (public, from the QR code) ----------
r.get('/verify/:code', rateLimit({ windowMs: 60e3, max: 60, key: 'verify' }), wrap((req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const a = db.get('SELECT * FROM applications WHERE verify_code = ? OR certificate_no = ?', [code, code]);
  if (!a) fail(404, 'No certificate found with this code. It may be fake — contact the Union Parishad.', 'এই কোডে কোনো সনদ পাওয়া যায়নি। এটি জাল হতে পারে — ইউনিয়ন পরিষদে যোগাযোগ করুন।');
  const c = db.get('SELECT name, name_bn, nid, father_name FROM users WHERE id = ?', [a.citizen_id]);
  const approved = db.get(`SELECT e.created_at, u.name FROM application_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.application_id = ? AND e.action='approve' ORDER BY e.id DESC LIMIT 1`, [a.id]);
  const verified = db.get(`SELECT e.created_at, u.name FROM application_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.application_id = ? AND e.action='verify' ORDER BY e.id DESC LIMIT 1`, [a.id]);
  const valid = ['approved', 'completed'].includes(a.status);
  const data = JSON.parse(a.data || '{}');
  res.json({
    valid, status: a.status, service: a.service, certificate_no: valid ? a.certificate_no : null, verify_code: valid ? a.verify_code : null,
    tracking_no: a.tracking_no, holder: a.applicant_name, holder_bn: c && c.name_bn, nid_masked: mask.nid(c && c.nid), father_name: c && c.father_name,
    subject: data.child_name || data.deceased_name || data.related_name || null,
    issued_at: valid ? a.decided_at : null, approved_by: valid && approved ? approved.name : null, verified_by: verified ? verified.name : null,
    location: unionPath(a.union_id), ward_no: a.ward_no
  });
}));

// ---------- Public application tracking (no personal data) ----------
r.get('/track/:code', rateLimit({ windowMs: 60e3, max: 60, key: 'track' }), wrap((req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (code.startsWith('PRB')) return res.json({ type: 'problem', redirect: `/api/problems/public/${code}` });
  const a = db.get('SELECT id, tracking_no, service, status, union_id, created_at, submitted_at, updated_at, due_at FROM applications WHERE tracking_no = ?', [code]);
  if (!a || a.status === 'draft') fail(404, 'No application found with this tracking ID', 'এই ট্র্যাকিং আইডির কোনো আবেদন পাওয়া যায়নি');
  const events = db.all("SELECT to_status, action, created_at, actor_role, CASE WHEN action IN ('return','reject') THEN remarks ELSE NULL END AS remarks FROM application_events WHERE application_id = ? AND action != 'assign' ORDER BY id", [a.id]);
  res.json({ type: 'application', application: { ...a, id: undefined }, events, location: unionPath(a.union_id) });
}));

// ---------- In-app notifications ----------
r.get('/notifications', required, wrap((req, res) => {
  const onlyUnread = req.query.unread === '1';
  const rows = db.all(`SELECT * FROM notifications WHERE user_id = ?${onlyUnread ? ' AND read_at IS NULL' : ''} ORDER BY id DESC LIMIT ?`, [req.user.id, Math.min(200, Number(req.query.limit) || 50)]);
  res.json({ unread: db.value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]), rows });
}));
r.post('/notifications/read', required, wrap((req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Boolean).slice(0, 200) : null;
  if (ids && ids.length) db.run(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`, [now(), req.user.id, ...ids]);
  else db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [now(), req.user.id]);
  res.json({ unread: db.value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]) });
}));

module.exports = r;
