// Certificate applications: create/edit drafts, documents, workflow actions, assignment, certificates.
const fs = require('fs');
const express = require('express');
const QRCode = require('qrcode');
const config = require('../config');
const db = require('../db/database');
const wf = require('../services/workflow');
const { nextNumber, audit } = require('../services/core');
const v = require('../lib/validate');
const { wrap, fail, now, page } = require('../lib/http');
const { required, roles, needsUnion } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { unionPath } = require('../db/geo');
const { publicUser, unionFilter, mask, village } = require('./helpers');

const r = express.Router();
r.use(required, needsUnion);
const docUpload = upload.make('applications', { maxFiles: 6 });

function validateData(serviceKey, input) {
  const svc = wf.SERVICE[serviceKey];
  if (!svc) fail(400, 'Choose a valid service', 'সঠিক সেবা নির্বাচন করুন');
  const out = {};
  for (const f of svc.fields) {
    const raw = input ? input[f.key] : undefined;
    const label = f.en; const labelBn = f.bn;
    if (f.type === 'date') out[f.key] = v.date(raw, { label, required: f.required, past: f.past });
    else if (f.type === 'nid') out[f.key] = v.nid(raw, f.required, label);
    else if (f.type === 'number') out[f.key] = v.int(raw, { label, min: f.min ?? 0, max: f.max ?? 100000, required: f.required });
    else if (f.type === 'select') { out[f.key] = raw ? v.oneOf(raw, f.options.map(o => o[0]), label) : null; if (f.required && !out[f.key]) fail(400, `${label} is required`, `${labelBn} আবশ্যক`); }
    else out[f.key] = v.str(raw, { label, labelBn, max: f.type === 'textarea' ? 1000 : 120, required: f.required });
  }
  return out;
}

const loadApp = (req, id) => {
  const app = db.get('SELECT * FROM applications WHERE id = ?', [Number(id)]);
  if (!app || !wf.canAccess(req.user, app)) fail(404, 'Application not found', 'আবেদন পাওয়া যায়নি');
  return app;
};
const editable = (user, app) => ['draft', 'returned'].includes(app.status) &&
  ((user.role === 'citizen' && app.citizen_id === user.id) || (user.role === 'operator' && user.union_id === app.union_id));

r.get('/', wrap((req, res) => {
  const u = req.user;
  const { limit, offset } = page(req, 200);
  const where = ['1=1']; const params = [];
  if (u.role === 'citizen') { where.push('a.citizen_id = ?'); params.push(u.id); }
  else { const f = unionFilter(u, 'a.union_id', req.query.union_id); where.push('1=1' + f.sql); params.push(...f.params); if (u.role !== 'admin') { where.push("a.status != 'draft' OR a.created_by = ?"); params.push(u.id); } }
  if (req.query.status) { const list = String(req.query.status).split(',').filter(s => wf.STATUS[s]); if (list.length) { where.push(`a.status IN (${list.map(() => '?').join(',')})`); params.push(...list); } }
  if (req.query.service && wf.SERVICE[req.query.service]) { where.push('a.service = ?'); params.push(req.query.service); }
  if (req.query.ward) { where.push('a.ward_no = ?'); params.push(Number(req.query.ward)); }
  if (req.query.overdue === '1') { where.push(`a.due_at < ? AND a.status IN (${wf.ACTIVE.map(() => '?').join(',')})`); params.push(now(), ...wf.ACTIVE); }
  if (req.query.assigned === 'me') { where.push('a.assigned_to = ?'); params.push(u.id); }
  if (req.query.q) { const q = `%${String(req.query.q).trim()}%`; where.push('(a.tracking_no LIKE ? OR a.applicant_name LIKE ? OR c.phone LIKE ? OR a.certificate_no LIKE ?)'); params.push(q, q, q, q); }
  const w = where.map(x => `(${x})`).join(' AND ');
  const total = db.value(`SELECT COUNT(*) FROM applications a JOIN users c ON c.id = a.citizen_id WHERE ${w}`, params);
  const rows = db.all(`SELECT a.id, a.tracking_no, a.service, a.status, a.applicant_name, a.ward_no, a.union_id, a.due_at, a.escalated_at, a.created_at, a.updated_at,
      a.submitted_at, a.certificate_no, c.phone AS citizen_phone, asg.name AS assigned_name, a.assigned_to,
      (SELECT COUNT(*) FROM documents d WHERE d.owner_type='application' AND d.owner_id=a.id) AS docs
    FROM applications a JOIN users c ON c.id = a.citizen_id LEFT JOIN users asg ON asg.id = a.assigned_to
    WHERE ${w} ORDER BY CASE WHEN a.due_at IS NOT NULL AND a.due_at < ? THEN 0 ELSE 1 END, a.updated_at DESC LIMIT ? OFFSET ?`, [...params, now(), limit, offset]);
  const t = now();
  rows.forEach(x => { x.overdue = Boolean(x.due_at && x.due_at < t && wf.ACTIVE.includes(x.status)); });
  res.json({ total, rows });
}));

r.post('/', roles('citizen', 'operator', 'secretary'), wrap((req, res) => {
  const u = req.user;
  const service = req.body.service;
  const data = validateData(service, req.body.data);
  let citizen = u;
  if (u.role !== 'citizen') {
    const cid = v.int(req.body.citizen_id, { label: 'Citizen', min: 1, required: true });
    citizen = db.get("SELECT * FROM users WHERE id = ? AND role = 'citizen'", [cid]);
    if (!citizen || citizen.union_id !== u.union_id) fail(400, 'Select a citizen registered in your Union Parishad', 'আপনার ইউনিয়নে নিবন্ধিত একজন নাগরিক নির্বাচন করুন');
  }
  if (!citizen.union_id || !citizen.ward_no) fail(400, 'Add your Union Parishad and ward to your profile first', 'প্রথমে প্রোফাইলে ইউনিয়ন পরিষদ ও ওয়ার্ড যোগ করুন');
  const id = db.tx(() => {
    const appId = db.run(`INSERT INTO applications (tracking_no, service, citizen_id, created_by, union_id, ward_no, village_id, applicant_name, data, status, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,'draft',?,?)`, [nextNumber('APP'), service, citizen.id, u.id, citizen.union_id, citizen.ward_no, citizen.village_id, citizen.name, JSON.stringify(data), now(), now()]).id;
    db.run("INSERT INTO application_events (application_id, from_status, to_status, action, remarks, actor_id, actor_role, created_at) VALUES (?,NULL,'draft','create',?,?,?,?)",
      [appId, u.role !== 'citizen' ? 'Prepared by Union Parishad office on behalf of the citizen' : null, u.id, u.role, now()]);
    return appId;
  });
  const app = db.get('SELECT * FROM applications WHERE id = ?', [id]);
  audit(req, 'application.create', 'application', app.tracking_no, { service, for: citizen.id });
  res.status(201).json(app);
}));

r.get('/:id', wrap((req, res) => {
  const app = loadApp(req, req.params.id);
  const citizen = db.get('SELECT id, name, name_bn, phone, email, nid, dob, father_name, mother_name, verification_status, union_id, ward_no, village_id, address_line FROM users WHERE id = ?', [app.citizen_id]);
  const events = db.all(`SELECT e.*, u.name AS actor_name FROM application_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.application_id = ? ORDER BY e.id`, [app.id]);
  const documents = db.all("SELECT id, doc_type, original_name, mime, size, created_at FROM documents WHERE owner_type='application' AND owner_id=?", [app.id]);
  const operators = req.user.role === 'secretary' ? db.all("SELECT id, name FROM users WHERE role='operator' AND status='active' AND union_id = ?", [app.union_id]) : [];
  res.json({
    application: { ...app, data: JSON.parse(app.data || '{}'), overdue: Boolean(app.due_at && app.due_at < now() && wf.ACTIVE.includes(app.status)) },
    citizen: { ...citizen, nid: req.user.role === 'citizen' ? citizen.nid : citizen.nid, village: village(citizen.village_id) },
    location: unionPath(app.union_id), events, documents, operators,
    assigned: app.assigned_to ? db.get('SELECT id, name FROM users WHERE id = ?', [app.assigned_to]) : null,
    actions: wf.allowedActions(req.user, app), editable: editable(req.user, app),
    can_upload: editable(req.user, app) || (req.user.role === 'operator' && app.status === 'submitted' && req.user.union_id === app.union_id)
  });
}));

r.put('/:id', wrap((req, res) => {
  const app = loadApp(req, req.params.id);
  if (!editable(req.user, app)) fail(409, 'Only drafts or returned applications can be edited', 'শুধু খসড়া বা ফেরত আসা আবেদন সম্পাদনা করা যায়');
  const data = validateData(app.service, req.body.data);
  db.run('UPDATE applications SET data = ?, updated_at = ? WHERE id = ?', [JSON.stringify(data), now(), app.id]);
  audit(req, 'application.edit', 'application', app.tracking_no);
  res.json({ ok: true });
}));

r.delete('/:id', wrap((req, res) => {
  const app = loadApp(req, req.params.id);
  if (app.status !== 'draft' || !editable(req.user, app)) fail(409, 'Only your own drafts can be deleted', 'শুধু নিজের খসড়া মুছে ফেলা যায়');
  const docs = db.all("SELECT stored_name FROM documents WHERE owner_type='application' AND owner_id=?", [app.id]);
  db.tx(() => {
    db.run("DELETE FROM documents WHERE owner_type='application' AND owner_id=?", [app.id]);
    db.run('DELETE FROM application_events WHERE application_id = ?', [app.id]);
    db.run('DELETE FROM applications WHERE id = ?', [app.id]);
  });
  docs.forEach(d => { try { fs.unlinkSync(upload.filePath('applications', d.stored_name)); } catch (_) {} });
  audit(req, 'application.delete_draft', 'application', app.tracking_no);
  res.json({ ok: true });
}));

r.post('/:id/documents', docUpload.array('files', 6), wrap((req, res) => {
  const cleanup = () => (req.files || []).forEach(f => { try { fs.unlinkSync(f.path); } catch (_) {} });
  let app;
  try {
    app = loadApp(req, req.params.id);
    const canUpload = editable(req.user, app) || (req.user.role === 'operator' && app.status === 'submitted' && req.user.union_id === app.union_id);
    if (!canUpload) fail(409, 'Documents can be added only while the application is a draft or returned for correction', 'শুধু খসড়া বা সংশোধনের জন্য ফেরত আসা আবেদনে কাগজ যোগ করা যায়');
    if (!req.files || !req.files.length) fail(400, 'Choose at least one file', 'অন্তত একটি ফাইল নির্বাচন করুন');
    const existing = db.value("SELECT COUNT(*) FROM documents WHERE owner_type='application' AND owner_id=?", [app.id]);
    if (existing + req.files.length > 10) fail(400, 'Maximum 10 documents per application', 'প্রতি আবেদনে সর্বোচ্চ ১০টি কাগজ');
    upload.checkMagic(req.files);
  } catch (e) { cleanup(); throw e; }
  const docType = v.str(req.body.doc_type, { label: 'Document type', max: 60 });
  db.tx(() => req.files.forEach(f => db.run("INSERT INTO documents (owner_type, owner_id, doc_type, original_name, stored_name, mime, size, uploaded_by, created_at) VALUES ('application',?,?,?,?,?,?,?,?)",
    [app.id, docType, f.originalname.slice(0, 120), f.filename, f.mimetype, f.size, req.user.id, now()])));
  audit(req, 'application.documents_upload', 'application', app.tracking_no, { count: req.files.length });
  res.status(201).json({ uploaded: req.files.length });
}));

r.delete('/:id/documents/:docId', wrap((req, res) => {
  const app = loadApp(req, req.params.id);
  if (!editable(req.user, app)) fail(409, 'Documents cannot be removed at this stage', 'এই ধাপে কাগজ সরানো যায় না');
  const d = db.get("SELECT * FROM documents WHERE id = ? AND owner_type='application' AND owner_id = ?", [Number(req.params.docId), app.id]);
  if (!d) fail(404, 'File not found', 'ফাইল পাওয়া যায়নি');
  db.run('DELETE FROM documents WHERE id = ?', [d.id]);
  try { fs.unlinkSync(upload.filePath('applications', d.stored_name)); } catch (_) {}
  audit(req, 'application.document_delete', 'application', app.tracking_no, { file: d.original_name });
  res.json({ ok: true });
}));

r.post('/:id/action', wrap((req, res) => {
  const app = wf.perform(req, Number(req.params.id), String(req.body.action || ''), req.body.remarks);
  res.json({ application: app });
}));

r.post('/:id/assign', roles('secretary'), wrap((req, res) => {
  const app = loadApp(req, req.params.id);
  if (wf.FINAL.includes(app.status)) fail(409, 'Closed applications cannot be assigned', 'বন্ধ আবেদন বরাদ্দ করা যায় না');
  const userId = req.body.user_id ? v.int(req.body.user_id, { label: 'Operator', min: 1 }) : null;
  if (userId && !db.get("SELECT id FROM users WHERE id = ? AND role = 'operator' AND status='active' AND union_id = ?", [userId, app.union_id])) fail(400, 'Select an operator of this Union Parishad', 'এই ইউনিয়নের একজন অপারেটর নির্বাচন করুন');
  db.run('UPDATE applications SET assigned_to = ?, updated_at = ? WHERE id = ?', [userId, now(), app.id]);
  db.run('INSERT INTO application_events (application_id, from_status, to_status, action, remarks, actor_id, actor_role, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [app.id, app.status, app.status, 'assign', userId ? `Assigned to ${db.value('SELECT name FROM users WHERE id = ?', [userId])}` : 'Assignment removed', req.user.id, req.user.role, now()]);
  if (userId) require('../services/notify').user(userId, { type: 'task', link: `/app/applications/${app.id}`, title: { en: `Assigned to you: ${app.tracking_no}`, bn: `আপনাকে বরাদ্দ: ${app.tracking_no}` }, body: { en: 'Please check the documents of this application.', bn: 'অনুগ্রহ করে এই আবেদনের কাগজপত্র যাচাই করুন।' } });
  audit(req, 'application.assign', 'application', app.tracking_no, { to: userId });
  res.json({ ok: true });
}));

const originOf = req => config.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;

r.get('/:id/certificate', wrap(async (req, res) => {
  const app = loadApp(req, req.params.id);
  if (!['approved', 'completed'].includes(app.status)) fail(409, 'The certificate is available after the Chairman approves the application', 'চেয়ারম্যানের অনুমোদনের পর সনদ পাওয়া যাবে');
  const citizen = db.get('SELECT name, name_bn, nid, dob, father_name, mother_name, gender, ward_no, village_id, address_line FROM users WHERE id = ?', [app.citizen_id]);
  const ev = name => db.get(`SELECT e.created_at, u.name, u.role FROM application_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.application_id = ? AND e.action = ? ORDER BY e.id DESC LIMIT 1`, [app.id, name]);
  const url = `${originOf(req)}/verify/${app.verify_code}`;
  res.json({
    application: { ...app, data: JSON.parse(app.data || '{}') },
    citizen: { ...citizen, nid_masked: mask.nid(citizen.nid), village: village(citizen.village_id) },
    location: unionPath(app.union_id),
    verified_by: ev('verify'), approved_by: ev('approve'),
    verify_url: url,
    qr: await QRCode.toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: 'M', color: { dark: '#0B3B2E', light: '#FFFFFF' } })
  });
}));

module.exports = r;
