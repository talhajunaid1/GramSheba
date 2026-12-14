// Union problem & grievance reporting with public tracking, QR codes, progress updates and SLA.
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const QRCode = require('qrcode');
const config = require('../config');
const db = require('../db/database');
const notify = require('../services/notify');
const services = require('../../shared/services.json');
const { nextNumber, settings, audit } = require('../services/core');
const v = require('../lib/validate');
const { wrap, fail, now, addHours, page, ip } = require('../lib/http');
const { optional, required, roles, needsUnion } = require('../middleware/auth');
const upload = require('../middleware/upload');
const rateLimit = require('../middleware/rateLimit');
const { mask, unionFilter, sameUnion } = require('./helpers');

const r = express.Router();
const photoUpload = upload.make('problems', { images: true, maxFiles: 1 });
const CATS = services.problem_categories.map(c => c[0]);
const STATUSES = services.problem_statuses.map(s => s[0]);
const OPEN = ['submitted', 'acknowledged', 'in_progress'];
const originOf = req => config.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
const slaFor = p => settings.num(`sla_problem_${p}_hours`) || 168;

const PUBLIC_COLS = `p.id, p.tracking_no, p.reporter_name, p.reporter_phone, p.union_id, p.ward_no, p.category, p.title, p.description, p.location_text,
  p.photo IS NOT NULL AS has_photo, p.priority, p.status, p.progress, p.upvotes, p.due_at, p.escalated_at, p.resolved_at, p.created_at, p.updated_at,
  un.name AS union_name, un.bn_name AS union_bn, up.name AS upazila_name, up.bn_name AS upazila_bn, di.name AS district_name, di.bn_name AS district_bn,
  vl.name AS village_name, vl.bn_name AS village_bn,
  (SELECT remark FROM problem_updates pu WHERE pu.problem_id = p.id ORDER BY pu.id DESC LIMIT 1) AS latest_update`;
const FROM = `FROM problems p JOIN unions un ON un.id = p.union_id JOIN upazilas up ON up.id = un.upazila_id JOIN districts di ON di.id = up.district_id
  LEFT JOIN villages vl ON vl.id = p.village_id`;

function shape(row, { full = false } = {}) {
  const out = { ...row, has_photo: Boolean(row.has_photo), overdue: Boolean(row.due_at && row.due_at < now() && OPEN.includes(row.status)) };
  if (!full) { out.reporter_phone = mask.phone(row.reporter_phone); delete out.reporter_email; }
  return out;
}
function locationWhere(q, where, params) {
  if (q.union_id) { where.push('p.union_id = ?'); params.push(Number(q.union_id)); }
  else if (q.upazila_id) { where.push('un.upazila_id = ?'); params.push(Number(q.upazila_id)); }
  else if (q.district_id) { where.push('up.district_id = ?'); params.push(Number(q.district_id)); }
  else if (q.division_id) { where.push('di.division_id = ?'); params.push(Number(q.division_id)); }
  if (q.ward) { where.push('p.ward_no = ?'); params.push(Number(q.ward)); }
  if (q.category && CATS.includes(q.category)) { where.push('p.category = ?'); params.push(q.category); }
  if (q.status && STATUSES.includes(q.status)) { where.push('p.status = ?'); params.push(q.status); }
  if (q.q) { const s = `%${String(q.q).trim()}%`; where.push('(p.tracking_no LIKE ? OR p.title LIKE ? OR p.description LIKE ? OR p.location_text LIKE ?)'); params.push(s, s, s, s); }
}
const updatesOf = id => db.all('SELECT id, status, progress, remark, actor_name, actor_role, created_at FROM problem_updates WHERE problem_id = ? ORDER BY id', [id]);

// ---------- Public ----------
r.get('/public', wrap((req, res) => {
  const { limit, offset } = page(req, 100);
  const where = ['1=1']; const params = [];
  locationWhere(req.query, where, params);
  const w = where.join(' AND ');
  const total = db.value(`SELECT COUNT(*) ${FROM} WHERE ${w}`, params);
  const rows = db.all(`SELECT ${PUBLIC_COLS} ${FROM} WHERE ${w} ORDER BY CASE p.status WHEN 'resolved' THEN 1 WHEN 'rejected' THEN 2 ELSE 0 END, p.upvotes DESC, p.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  res.json({ total, rows: rows.map(x => shape(x)) });
}));

r.get('/public/:code', wrap((req, res) => {
  const row = db.get(`SELECT ${PUBLIC_COLS} ${FROM} WHERE p.tracking_no = ?`, [String(req.params.code).toUpperCase()]);
  if (!row) fail(404, 'No problem found with this tracking ID', 'এই ট্র্যাকিং আইডির কোনো সমস্যা পাওয়া যায়নি');
  res.json({ problem: shape(row), updates: updatesOf(row.id) });
}));

r.get('/:id/photo', wrap((req, res) => {
  const p = db.get('SELECT photo FROM problems WHERE id = ?', [Number(req.params.id)]);
  if (!p || !p.photo) fail(404, 'No photo', 'ছবি নেই');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(upload.filePath('problems', p.photo));
}));

r.get('/qr/:code', wrap(async (req, res) => {
  const p = db.get('SELECT tracking_no, title, progress, status FROM problems WHERE tracking_no = ?', [String(req.params.code).toUpperCase()]);
  if (!p) fail(404, 'Problem not found', 'সমস্যা পাওয়া যায়নি');
  const url = `${originOf(req)}/track?id=${p.tracking_no}`;
  res.json({ ...p, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: '#0B3B2E', light: '#FFFFFF' } }) });
}));

r.post('/:id/upvote', optional, rateLimit({ windowMs: 60e3, max: 30, key: 'vote' }), wrap((req, res) => {
  const p = db.get('SELECT id, upvotes FROM problems WHERE id = ?', [Number(req.params.id)]);
  if (!p) fail(404, 'Problem not found', 'সমস্যা পাওয়া যায়নি');
  const key = req.user ? `u${req.user.id}` : 'ip' + crypto.createHash('sha256').update(ip(req) + config.JWT_SECRET).digest('hex').slice(0, 24);
  const added = db.run('INSERT OR IGNORE INTO problem_votes (problem_id, voter_key, created_at) VALUES (?,?,?)', [p.id, key, now()]).changes;
  if (added) db.run('UPDATE problems SET upvotes = upvotes + 1 WHERE id = ?', [p.id]);
  res.json({ upvotes: db.value('SELECT upvotes FROM problems WHERE id = ?', [p.id]), already: !added });
}));

// Report a problem — open to everyone (guests give name + phone).
r.post('/', optional, rateLimit({ windowMs: 10 * 60e3, max: 8, key: 'report' }), photoUpload.single('photo'), wrap(async (req, res) => {
  const cleanup = () => { if (req.file) try { fs.unlinkSync(req.file.path); } catch (_) {} };
  let d;
  try {
    const b = req.body; const u = req.user;
    const unionId = v.int(b.union_id || (u && u.union_id), { label: 'Union Parishad', min: 1, required: true });
    const union = db.get('SELECT id, ward_count FROM unions WHERE id = ? AND active = 1', [unionId]);
    if (!union) fail(400, 'Select a valid Union Parishad', 'সঠিক ইউনিয়ন পরিষদ নির্বাচন করুন');
    d = {
      reporter_id: u ? u.id : null,
      reporter_name: u ? u.name : v.str(b.reporter_name, { label: 'Your name', labelBn: 'আপনার নাম', min: 3, max: 80, required: true }),
      reporter_phone: u ? u.phone : v.phone(b.reporter_phone),
      reporter_email: v.email(b.reporter_email || (u && u.email)),
      union_id: unionId,
      ward_no: v.int(b.ward_no, { label: 'Ward', min: 1, max: union.ward_count, required: true }),
      village_id: b.village_id ? v.int(b.village_id, { label: 'Village', min: 1 }) : null,
      category: v.oneOf(b.category, CATS, 'Category'),
      title: v.str(b.title, { label: 'Title', labelBn: 'শিরোনাম', min: 5, max: 140, required: true }),
      description: v.str(b.description, { label: 'Description', labelBn: 'বিবরণ', min: 15, max: 2000, required: true }),
      location_text: v.str(b.location_text, { label: 'Location', max: 160 })
    };
    if (d.village_id && !db.get('SELECT id FROM villages WHERE id = ? AND union_id = ? AND ward_no = ?', [d.village_id, unionId, d.ward_no])) fail(400, 'The selected village is not in this ward', 'নির্বাচিত গ্রামটি এই ওয়ার্ডে নেই');
    if (req.file) upload.checkMagic([req.file]);
  } catch (e) { cleanup(); throw e; }
  const tracking = nextNumber('PRB', 5);
  const id = db.tx(() => {
    const pid = db.run(`INSERT INTO problems (tracking_no, reporter_id, reporter_name, reporter_phone, reporter_email, union_id, ward_no, village_id, category, title, description,
        location_text, photo, priority, status, progress, due_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'normal','submitted',0,?,?,?)`,
    [tracking, d.reporter_id, d.reporter_name, d.reporter_phone, d.reporter_email, d.union_id, d.ward_no, d.village_id, d.category, d.title, d.description,
      d.location_text, req.file ? req.file.filename : null, addHours(slaFor('normal')), now(), now()]).id;
    db.run('INSERT INTO problem_updates (problem_id, status, progress, remark, actor_id, actor_name, actor_role, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [pid, 'submitted', 0, 'Problem reported. The Union Parishad has been notified.', d.reporter_id, d.reporter_name, req.user ? req.user.role : 'guest', now()]);
    return pid;
  });
  req.actorName = d.reporter_name;
  audit(req, 'problem.report', 'problem', tracking, { title: d.title });
  const link = `/app/problems/${id}`;
  const chairmen = notify.officials(d.union_id, ['chairman'], {
    type: 'task', link, priority: 'high', ref_id: id,
    title: { en: `New Union problem ${tracking}`, bn: `নতুন এলাকার সমস্যা ${tracking}` },
    body: { en: `${d.title} — Ward ${d.ward_no}. ${d.description.slice(0, 300)}`, bn: `${d.title} — ওয়ার্ড ${d.ward_no}। ${d.description.slice(0, 300)}` }
  }, { email: true });
  notify.officials(d.union_id, ['secretary'], {
    type: 'task', link, ref_id: id,
    title: { en: `New Union problem ${tracking}`, bn: `নতুন এলাকার সমস্যা ${tracking}` },
    body: { en: d.title, bn: d.title }
  });
  if (!req.user) notify.guest({ phone: d.reporter_phone, subject: 'Problem received', smsText: `Problem ${tracking} received. Track: ${originOf(req)}/track?id=${tracking}`, kind: 'problem' });
  const url = `${originOf(req)}/track?id=${tracking}`;
  res.status(201).json({ id, tracking_no: tracking, track_url: url, chairman_notified: chairmen > 0, qr: await QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: '#0B3B2E', light: '#FFFFFF' } }) });
}));

// ---------- Signed-in ----------
r.get('/', required, needsUnion, wrap((req, res) => {
  const u = req.user;
  const { limit, offset } = page(req, 200);
  const where = ['1=1']; const params = [];
  if (u.role === 'citizen') { where.push('(p.reporter_id = ? OR p.reporter_phone = ?)'); params.push(u.id, u.phone); }
  else { const f = unionFilter(u, 'p.union_id', req.query.union_id); where.push('1=1' + f.sql); params.push(...f.params); }
  const q = { ...req.query }; if (u.role !== 'admin') delete q.union_id;
  locationWhere(q, where, params);
  if (req.query.open === '1') { where.push(`p.status IN ('submitted','acknowledged','in_progress')`); }
  if (req.query.overdue === '1') { where.push(`p.due_at < ? AND p.status IN ('submitted','acknowledged','in_progress')`); params.push(now()); }
  if (req.query.priority) { where.push('p.priority = ?'); params.push(String(req.query.priority)); }
  const w = where.join(' AND ');
  const total = db.value(`SELECT COUNT(*) ${FROM} WHERE ${w}`, params);
  const rows = db.all(`SELECT ${PUBLIC_COLS} ${FROM} WHERE ${w}
    ORDER BY CASE WHEN p.status IN ('resolved','rejected') THEN 1 ELSE 0 END, CASE p.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, p.due_at, p.id DESC
    LIMIT ? OFFSET ?`, [...params, limit, offset]);
  res.json({ total, rows: rows.map(x => shape(x, { full: u.role !== 'citizen' })) });
}));

r.get('/:id', required, wrap((req, res) => {
  const row = db.get(`SELECT ${PUBLIC_COLS}, p.reporter_email, p.reporter_id ${FROM} WHERE p.id = ?`, [Number(req.params.id)]);
  const mine = row && req.user.role === 'citizen' && (row.reporter_id === req.user.id || row.reporter_phone === req.user.phone);
  if (!row || (!mine && !sameUnion(req.user, row.union_id))) fail(404, 'Problem not found', 'সমস্যা পাওয়া যায়নি');
  res.json({ problem: shape(row, { full: !mine || true }), updates: updatesOf(row.id), can_update: ['operator', 'secretary', 'chairman', 'admin'].includes(req.user.role) });
}));

r.post('/:id/updates', required, roles('operator', 'secretary', 'chairman', 'admin'), wrap((req, res) => {
  const p = db.get('SELECT * FROM problems WHERE id = ?', [Number(req.params.id)]);
  if (!p || !sameUnion(req.user, p.union_id)) fail(404, 'Problem not found', 'সমস্যা পাওয়া যায়নি');
  const status = v.oneOf(req.body.status || p.status, STATUSES, 'Status');
  let progress = v.int(req.body.progress ?? p.progress, { label: 'Progress', min: 0, max: 100, required: true });
  if (status === 'resolved') progress = 100;
  const remark = v.str(req.body.remark, { label: 'Official remark', labelBn: 'দাপ্তরিক মন্তব্য', min: 5, max: 1000, required: true });
  const priority = req.body.priority ? v.oneOf(req.body.priority, ['low', 'normal', 'high', 'urgent'], 'Priority') : p.priority;
  const t = now();
  db.tx(() => {
    const dueAt = priority !== p.priority ? addHours(slaFor(priority), Date.parse(p.created_at)) : p.due_at;
    db.run(`UPDATE problems SET status=?, progress=?, priority=?, due_at=?, updated_at=?, resolved_at=?, last_reminder_at=NULL WHERE id=?`,
      [status, progress, priority, OPEN.includes(status) ? dueAt : null, t, status === 'resolved' ? t : null, p.id]);
    db.run('INSERT INTO problem_updates (problem_id, status, progress, remark, actor_id, actor_name, actor_role, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [p.id, status, progress, remark, req.user.id, req.user.name, req.user.role, t]);
  });
  audit(req, 'problem.update', 'problem', p.tracking_no, { status, progress, priority });
  const st = services.problem_statuses.find(s => s[0] === status);
  const msg = { en: `${p.tracking_no}: ${st[1]} (${progress}%) — ${remark}`, bn: `${p.tracking_no}: ${st[2]} (${progress}%) — ${remark}` };
  if (p.reporter_id) notify.user(p.reporter_id, { type: 'problem', link: `/app/problems/${p.id}`, title: { en: `Update on ${p.tracking_no}`, bn: `${p.tracking_no}-এর আপডেট` }, body: msg, smsText: msg }, { sms: ['resolved', 'in_progress', 'rejected'].includes(status) && status !== p.status, email: true });
  else notify.guest({ phone: status !== p.status ? p.reporter_phone : null, email: p.reporter_email, subject: `Update on ${p.tracking_no}`, text: msg.en, smsText: msg.en.slice(0, 150), kind: 'problem' });
  res.json({ ok: true });
}));

module.exports = r;
