// Profile (/me), citizen identity verification, user & role management.
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const express = require('express');
const db = require('../db/database');
const notify = require('../services/notify');
const { audit } = require('../services/core');
const v = require('../lib/validate');
const { wrap, fail, now, page } = require('../lib/http');
const { required, roles, USER_FIELDS } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { validateAddress, publicUser, unionFilter, sameUnion, isOfficial, mask } = require('./helpers');

const r = express.Router();
r.use(['/me', '/users', '/verifications', '/documents'], required);

const photoUpload = upload.make('photos', { images: true, maxFiles: 1 });
const verifUpload = upload.make('verification', { maxFiles: 4 });
const LOCKED_WHEN_VERIFIED = ['name', 'nid', 'dob', 'gender', 'father_name', 'mother_name'];
const tempPassword = () => 'Gs' + crypto.randomInt(10000000, 99999999);
const fresh = id => db.get(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [id]);

// ---------- Own profile ----------
r.get('/me', wrap((req, res) => {
  const unread = db.value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
  const verification = db.get('SELECT id, status, remarks, created_at, reviewed_at FROM verification_requests WHERE user_id = ? ORDER BY id DESC LIMIT 1', [req.user.id]);
  res.json({ user: publicUser(req.user), unread, verification: verification || null });
}));

r.patch('/me', wrap((req, res) => {
  const u = req.user;
  const b = req.body;
  const locked = u.verification_status === 'verified' || u.verification_status === 'pending';
  const set = {};
  if (b.email !== undefined) set.email = v.email(b.email);
  if (b.name_bn !== undefined) set.name_bn = v.str(b.name_bn, { label: 'Bangla name', max: 80 });
  for (const k of ['notify_email', 'notify_sms', 'notify_inapp']) if (b[k] !== undefined) set[k] = b[k] ? 1 : 0;
  if (b.lang !== undefined) set.lang = b.lang === 'en' ? 'en' : 'bn';
  if (b.union_id !== undefined && u.role === 'citizen') Object.assign(set, validateAddress(b, true));
  else if (b.address_line !== undefined) set.address_line = v.str(b.address_line, { label: 'Address', max: 200 });
  const wantsLocked = LOCKED_WHEN_VERIFIED.filter(k => b[k] !== undefined && String(b[k] || '') !== String(u[k] || ''));
  if (wantsLocked.length) {
    if (locked) fail(403, 'Verified identity details (name, NID, date of birth, parents) cannot be edited. Contact your Union Parishad to correct them.', 'যাচাইকৃত পরিচয়ের তথ্য (নাম, এনআইডি, জন্ম তারিখ, পিতা-মাতা) পরিবর্তন করা যায় না। সংশোধনের জন্য ইউনিয়ন পরিষদে যোগাযোগ করুন।');
    if (b.name !== undefined) set.name = v.str(b.name, { label: 'Full name', min: 3, max: 80, required: true });
    if (b.nid !== undefined) {
      set.nid = v.nid(b.nid, u.role === 'citizen');
      if (set.nid && db.get('SELECT id FROM users WHERE nid = ? AND id != ?', [set.nid, u.id])) fail(409, 'This NID is already registered with another account', 'এই এনআইডি অন্য অ্যাকাউন্টে নিবন্ধিত');
    }
    if (b.dob !== undefined) set.dob = v.date(b.dob, { label: 'Date of birth', past: true });
    if (b.gender !== undefined) set.gender = v.oneOf(b.gender, ['male', 'female', 'other'], 'Gender');
    if (b.father_name !== undefined) set.father_name = v.str(b.father_name, { label: "Father's name", max: 80 });
    if (b.mother_name !== undefined) set.mother_name = v.str(b.mother_name, { label: "Mother's name", max: 80 });
    if (u.verification_status === 'rejected') set.verification_status = 'unverified';
  }
  const keys = Object.keys(set);
  if (!keys.length) return res.json({ user: publicUser(u) });
  db.run(`UPDATE users SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [...keys.map(k => set[k]), now(), u.id]);
  audit(req, 'profile.update', 'user', u.id, { fields: keys });
  res.json({ user: publicUser(fresh(u.id)) });
}));

r.post('/me/photo', photoUpload.single('photo'), wrap((req, res) => {
  if (!req.file) fail(400, 'Choose a photo (JPG or PNG)', 'একটি ছবি নির্বাচন করুন (JPG বা PNG)');
  upload.checkMagic([req.file]);
  if (req.user.photo) { try { fs.unlinkSync(upload.filePath('photos', req.user.photo)); } catch (_) {} }
  db.run('UPDATE users SET photo = ?, updated_at = ? WHERE id = ?', [req.file.filename, now(), req.user.id]);
  audit(req, 'profile.photo', 'user', req.user.id);
  res.json({ user: publicUser(fresh(req.user.id)) });
}));

r.delete('/me/photo', wrap((req, res) => {
  if (req.user.photo) { try { fs.unlinkSync(upload.filePath('photos', req.user.photo)); } catch (_) {} }
  db.run('UPDATE users SET photo = NULL WHERE id = ?', [req.user.id]);
  res.json({ user: publicUser(fresh(req.user.id)) });
}));

r.get('/users/:id/photo', wrap((req, res) => {
  const target = db.get('SELECT id, photo, union_id FROM users WHERE id = ?', [Number(req.params.id)]);
  if (!target || !target.photo) fail(404, 'No photo', 'ছবি নেই');
  if (target.id !== req.user.id && !sameUnion(req.user, target.union_id)) fail(403, 'Not allowed', 'অনুমতি নেই');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(upload.filePath('photos', target.photo));
}));

r.post('/me/password', wrap((req, res) => {
  const row = db.get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!bcrypt.compareSync(String(req.body.current || ''), row.password_hash)) fail(400, 'Current password is incorrect', 'বর্তমান পাসওয়ার্ড সঠিক নয়');
  const next = v.password(req.body.next);
  if (bcrypt.compareSync(next, row.password_hash)) fail(400, 'Choose a password different from the current one', 'বর্তমানটি থেকে ভিন্ন পাসওয়ার্ড দিন');
  db.run('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?', [bcrypt.hashSync(next, 10), now(), req.user.id]);
  audit(req, 'profile.password_change', 'user', req.user.id);
  notify.user(req.user.id, { type: 'security', title: { en: 'Your password was changed', bn: 'আপনার পাসওয়ার্ড পরিবর্তন করা হয়েছে' }, body: { en: 'If this was not you, contact your Union Parishad immediately.', bn: 'এটি আপনি না করে থাকলে এখনই ইউনিয়ন পরিষদে যোগাযোগ করুন।' } }, { sms: true });
  res.json({ ok: true });
}));

r.get('/me/activity', wrap((req, res) => {
  res.json(db.all('SELECT id, action, entity, entity_id, ip, created_at FROM audit_logs WHERE user_id = ? ORDER BY id DESC LIMIT 100', [req.user.id]));
}));

// ---------- Identity (NID) verification — manual, document-based ----------
// GramSheba has no access to the official Election Commission NID server. Officials compare the uploaded
// NID copy with the entered details. The `method` column is ready for a future authorised API integration.
r.get('/me/verification', wrap((req, res) => {
  const rows = db.all(`SELECT vr.*, u.name AS reviewer_name FROM verification_requests vr LEFT JOIN users u ON u.id = vr.reviewed_by WHERE vr.user_id = ? ORDER BY vr.id DESC`, [req.user.id]);
  rows.forEach(x => { x.documents = db.all("SELECT id, original_name, mime, size, doc_type, created_at FROM documents WHERE owner_type='verification' AND owner_id=?", [x.id]); });
  res.json(rows);
}));

r.post('/me/verification', verifUpload.array('files', 4), wrap((req, res) => {
  const u = req.user;
  const cleanup = () => (req.files || []).forEach(f => { try { fs.unlinkSync(f.path); } catch (_) {} });
  try {
    if (u.role !== 'citizen') fail(400, 'Only citizens submit identity verification', 'শুধু নাগরিক পরিচয় যাচাইয়ের আবেদন করতে পারেন');
    if (u.verification_status === 'verified') fail(409, 'Your identity is already verified', 'আপনার পরিচয় ইতিমধ্যে যাচাইকৃত');
    if (u.verification_status === 'pending') fail(409, 'A verification request is already under review', 'একটি যাচাই আবেদন ইতিমধ্যে পর্যালোচনাধীন');
    if (!u.nid) fail(400, 'Add your NID number to your profile first', 'প্রথমে প্রোফাইলে এনআইডি নম্বর যোগ করুন');
    if (!u.union_id) fail(400, 'Add your Union Parishad address to your profile first', 'প্রথমে প্রোফাইলে ইউনিয়ন পরিষদের ঠিকানা যোগ করুন');
    if (!req.files || !req.files.length) fail(400, 'Upload a clear copy of your NID (front and back)', 'আপনার এনআইডির স্পষ্ট কপি আপলোড করুন (সামনে ও পেছনে)');
    upload.checkMagic(req.files);
  } catch (e) { cleanup(); throw e; }
  const id = db.tx(() => {
    const vid = db.run('INSERT INTO verification_requests (user_id, nid, citizen_note, created_at) VALUES (?,?,?,?)', [u.id, u.nid, v.str(req.body.note, { label: 'Note', max: 500 }), now()]).id;
    req.files.forEach((f, i) => db.run("INSERT INTO documents (owner_type, owner_id, doc_type, original_name, stored_name, mime, size, uploaded_by, created_at) VALUES ('verification',?,?,?,?,?,?,?,?)",
      [vid, i === 0 ? 'nid_front' : i === 1 ? 'nid_back' : 'supporting', f.originalname.slice(0, 120), f.filename, f.mimetype, f.size, u.id, now()]));
    db.run("UPDATE users SET verification_status = 'pending' WHERE id = ?", [u.id]);
    return vid;
  });
  audit(req, 'verification.submit', 'verification', id);
  notify.officials(u.union_id, ['secretary', 'operator'], {
    type: 'task', link: `/app/verifications/${id}`,
    title: { en: `Identity verification: ${u.name}`, bn: `পরিচয় যাচাই: ${u.name}` },
    body: { en: 'A citizen uploaded NID documents for manual verification.', bn: 'একজন নাগরিক ম্যানুয়াল যাচাইয়ের জন্য এনআইডি কাগজ আপলোড করেছেন।' }
  });
  res.status(201).json({ id });
}));

r.get('/verifications', roles('operator', 'secretary', 'chairman', 'admin'), wrap((req, res) => {
  const f = unionFilter(req.user, 'u.union_id', req.query.union_id);
  const status = ['pending', 'verified', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const q = req.query.q ? `%${String(req.query.q).trim()}%` : null;
  const rows = db.all(`SELECT vr.id, vr.status, vr.created_at, vr.reviewed_at, vr.remarks, u.id AS user_id, u.name, u.phone, u.nid, u.ward_no, u.union_id,
      rv.name AS reviewer_name, (SELECT COUNT(*) FROM documents d WHERE d.owner_type='verification' AND d.owner_id=vr.id) AS docs
    FROM verification_requests vr JOIN users u ON u.id = vr.user_id LEFT JOIN users rv ON rv.id = vr.reviewed_by
    WHERE vr.status = ?${f.sql}${q ? ' AND (u.name LIKE ? OR u.phone LIKE ? OR u.nid LIKE ?)' : ''}
    ORDER BY vr.id ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 200`, [status, ...f.params, ...(q ? [q, q, q] : [])]);
  res.json(rows);
}));

r.get('/verifications/:id', roles('operator', 'secretary', 'chairman', 'admin'), wrap((req, res) => {
  const vr = db.get('SELECT * FROM verification_requests WHERE id = ?', [Number(req.params.id)]);
  if (!vr) fail(404, 'Request not found', 'আবেদন পাওয়া যায়নি');
  const citizen = fresh(vr.user_id);
  if (!sameUnion(req.user, citizen.union_id)) fail(404, 'Request not found', 'আবেদন পাওয়া যায়নি');
  vr.documents = db.all("SELECT id, original_name, mime, size, doc_type, created_at FROM documents WHERE owner_type='verification' AND owner_id=?", [vr.id]);
  const history = db.all('SELECT vr.id, vr.status, vr.remarks, vr.created_at, vr.reviewed_at, u.name AS reviewer_name FROM verification_requests vr LEFT JOIN users u ON u.id = vr.reviewed_by WHERE vr.user_id = ? ORDER BY vr.id DESC', [vr.user_id]);
  const duplicates = db.all('SELECT id, name, phone FROM users WHERE nid = ? AND id != ?', [vr.nid, vr.user_id]);
  res.json({ request: vr, citizen: publicUser(citizen), history, duplicates, can_decide: ['secretary', 'admin'].includes(req.user.role) && vr.status === 'pending' });
}));

r.post('/verifications/:id/decision', roles('secretary', 'admin'), wrap((req, res) => {
  const decision = v.oneOf(req.body.decision, ['verified', 'rejected'], 'Decision');
  const remarks = v.str(req.body.remarks, { label: 'Remarks', labelBn: 'মন্তব্য', min: decision === 'rejected' ? 5 : 0, max: 500, required: decision === 'rejected' });
  const vr = db.get('SELECT * FROM verification_requests WHERE id = ?', [Number(req.params.id)]);
  if (!vr) fail(404, 'Request not found', 'আবেদন পাওয়া যায়নি');
  const citizen = fresh(vr.user_id);
  if (!sameUnion(req.user, citizen.union_id)) fail(404, 'Request not found', 'আবেদন পাওয়া যায়নি');
  if (vr.status !== 'pending') fail(409, 'This request was already decided', 'এই আবেদনের সিদ্ধান্ত আগেই হয়েছে');
  db.tx(() => {
    db.run('UPDATE verification_requests SET status = ?, remarks = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?', [decision, remarks, req.user.id, now(), vr.id]);
    db.run('UPDATE users SET verification_status = ?, verified_at = ?, verified_by = ?, updated_at = ? WHERE id = ?',
      [decision, decision === 'verified' ? now() : null, decision === 'verified' ? req.user.id : null, now(), vr.user_id]);
  });
  audit(req, `verification.${decision}`, 'verification', vr.id, { citizen: citizen.name, remarks });
  notify.user(vr.user_id, {
    type: 'verification', link: '/app/profile', priority: decision === 'rejected' ? 'high' : 'normal',
    title: decision === 'verified' ? { en: 'Your identity is verified', bn: 'আপনার পরিচয় যাচাই সম্পন্ন হয়েছে' } : { en: 'Identity verification was not accepted', bn: 'পরিচয় যাচাই গ্রহণ করা হয়নি' },
    body: decision === 'verified' ? { en: 'You can now use all GramSheba services.', bn: 'এখন আপনি গ্রামসেবার সকল সেবা ব্যবহার করতে পারবেন।' } : { en: `Reason: ${remarks}. Please correct your details and submit again.`, bn: `কারণ: ${remarks}। তথ্য সংশোধন করে আবার জমা দিন।` }
  }, { sms: true, email: true });
  res.json({ ok: true });
}));

// ---------- Users & roles ----------
r.get('/users', roles('operator', 'secretary', 'chairman', 'admin'), wrap((req, res) => {
  const { limit, offset } = page(req, 200);
  const where = ['1=1']; const params = [];
  if (req.user.role !== 'admin') { where.push("role = 'citizen' AND union_id = ?"); params.push(req.user.union_id); }
  else {
    if (req.query.role) { where.push('role = ?'); params.push(String(req.query.role)); }
    if (req.query.union_id) { where.push('union_id = ?'); params.push(Number(req.query.union_id)); }
  }
  if (req.query.status) { where.push('status = ?'); params.push(String(req.query.status)); }
  if (req.query.verification) { where.push('verification_status = ?'); params.push(String(req.query.verification)); }
  if (req.query.q) { const q = `%${String(req.query.q).trim()}%`; where.push('(name LIKE ? OR phone LIKE ? OR nid LIKE ? OR email LIKE ?)'); params.push(q, q, q, q); }
  const total = db.value(`SELECT COUNT(*) FROM users WHERE ${where.join(' AND ')}`, params);
  const rows = db.all(`SELECT ${USER_FIELDS} FROM users WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  res.json({ total, rows: rows.map(publicUser) });
}));

r.get('/users/:id', roles('operator', 'secretary', 'chairman', 'admin'), wrap((req, res) => {
  const u = fresh(Number(req.params.id));
  if (!u || (req.user.role !== 'admin' && (u.role !== 'citizen' || u.union_id !== req.user.union_id))) fail(404, 'User not found', 'ব্যবহারকারী পাওয়া যায়নি');
  res.json({
    user: publicUser(u),
    applications: db.all('SELECT id, tracking_no, service, status, created_at FROM applications WHERE citizen_id = ? ORDER BY id DESC LIMIT 50', [u.id]),
    verifications: db.all('SELECT id, status, remarks, created_at, reviewed_at FROM verification_requests WHERE user_id = ? ORDER BY id DESC', [u.id]),
    holdings: db.all('SELECT id, holding_no, annual_tax, ward_no FROM holdings WHERE owner_id = ?', [u.id]),
    activity: req.user.role === 'admin' ? db.all('SELECT action, entity, entity_id, created_at FROM audit_logs WHERE user_id = ? ORDER BY id DESC LIMIT 30', [u.id]) : []
  });
}));

// Admin creates any account; secretaries/operators register citizens on their behalf (assisted registration).
r.post('/users', roles('operator', 'secretary', 'admin'), wrap((req, res) => {
  const b = req.body;
  const role = req.user.role === 'admin' ? v.oneOf(b.role, ['citizen', 'operator', 'secretary', 'chairman', 'admin'], 'Role') : 'citizen';
  const data = {
    name: v.str(b.name, { label: 'Full name', labelBn: 'পূর্ণ নাম', min: 3, max: 80, required: true }),
    phone: v.phone(b.phone),
    email: v.email(b.email),
    nid: v.nid(b.nid, role === 'citizen'),
    dob: v.date(b.dob, { label: 'Date of birth', past: true, required: role === 'citizen' }),
    gender: b.gender ? v.oneOf(b.gender, ['male', 'female', 'other'], 'Gender') : null,
    father_name: v.str(b.father_name, { label: "Father's name", max: 80, required: role === 'citizen' }),
    mother_name: v.str(b.mother_name, { label: "Mother's name", max: 80, required: role === 'citizen' })
  };
  let addr;
  if (role === 'admin') addr = { union_id: null, ward_no: null, village_id: null, address_line: null };
  else if (req.user.role !== 'admin') addr = validateAddress({ ...b, union_id: req.user.union_id }, true);
  else if (role === 'citizen') addr = validateAddress(b, true);
  else {
    const unionId = v.int(b.union_id, { label: 'Union Parishad', min: 1, required: true });
    if (!db.get('SELECT id FROM unions WHERE id = ?', [unionId])) fail(400, 'Select a valid Union Parishad', 'সঠিক ইউনিয়ন পরিষদ নির্বাচন করুন');
    addr = { union_id: unionId, ward_no: null, village_id: null, address_line: null };
  }
  if (db.get('SELECT id FROM users WHERE phone = ?', [data.phone])) fail(409, 'This mobile number is already registered', 'এই মোবাইল নম্বর আগেই নিবন্ধিত');
  if (data.nid && db.get('SELECT id FROM users WHERE nid = ?', [data.nid])) fail(409, 'This NID is already registered with another account', 'এই এনআইডি অন্য অ্যাকাউন্টে নিবন্ধিত');
  if (role === 'chairman' && db.get("SELECT id FROM users WHERE role='chairman' AND status='active' AND union_id = ?", [addr.union_id]))
    fail(409, 'This Union Parishad already has an active Chairman account. Suspend it first.', 'এই ইউনিয়ন পরিষদে ইতিমধ্যে একজন সক্রিয় চেয়ারম্যান আছেন।');
  const temp = b.password ? v.password(b.password) : tempPassword();
  const id = db.run(`INSERT INTO users (role, name, phone, email, password_hash, nid, dob, gender, father_name, mother_name, union_id, ward_no, village_id,
      address_line, must_change_password, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`,
  [role, data.name, data.phone, data.email, bcrypt.hashSync(temp, 10), data.nid, data.dob, data.gender, data.father_name, data.mother_name,
    addr.union_id, addr.ward_no, addr.village_id, addr.address_line, req.user.id, now(), now()]).id;
  audit(req, 'user.create', 'user', id, { role, assisted: req.user.role !== 'admin' });
  notify.guest({ phone: data.phone, subject: 'Account created', smsText: `Your GramSheba ${role} account was created. Login: ${data.phone}. Temporary password: ${temp}. Change it after login.`, kind: 'account' });
  res.status(201).json({ user: publicUser(fresh(id)), temporary_password: b.password ? undefined : temp });
}));

r.patch('/users/:id', roles('admin'), wrap((req, res) => {
  const target = fresh(Number(req.params.id));
  if (!target) fail(404, 'User not found', 'ব্যবহারকারী পাওয়া যায়নি');
  const b = req.body; const set = {};
  if (target.id === req.user.id && ((b.role && b.role !== 'admin') || b.status === 'suspended')) fail(400, 'You cannot demote or suspend your own account', 'নিজের অ্যাকাউন্টের ভূমিকা কমানো বা স্থগিত করা যায় না');
  if (b.role !== undefined) set.role = v.oneOf(b.role, ['citizen', 'operator', 'secretary', 'chairman', 'admin'], 'Role');
  if (b.status !== undefined) set.status = v.oneOf(b.status, ['active', 'suspended'], 'Status');
  if (b.union_id !== undefined) {
    set.union_id = b.union_id ? v.int(b.union_id, { label: 'Union', min: 1 }) : null;
    if (set.union_id && !db.get('SELECT id FROM unions WHERE id = ?', [set.union_id])) fail(400, 'Select a valid Union Parishad', 'সঠিক ইউনিয়ন পরিষদ নির্বাচন করুন');
  }
  if (b.email !== undefined) set.email = v.email(b.email);
  if (b.name !== undefined) set.name = v.str(b.name, { label: 'Full name', min: 3, max: 80, required: true });
  // NID correction: admin only, with a written reason. The citizen must be verified again afterwards.
  let nidNote = null;
  if (b.nid !== undefined && String(b.nid || '') !== String(target.nid || '')) {
    const reason = v.str(b.nid_reason, { label: 'Reason for NID correction', min: 5, max: 300, required: true });
    set.nid = v.nid(b.nid, (set.role || target.role) === 'citizen');
    if (set.nid && db.get('SELECT id FROM users WHERE nid = ? AND id != ?', [set.nid, target.id])) fail(409, 'This NID is already registered with another account', 'এই এনআইডি অন্য অ্যাকাউন্টে নিবন্ধিত');
    if (target.verification_status === 'verified' || target.verification_status === 'pending') set.verification_status = 'unverified';
    nidNote = { nid_corrected: `${mask.nid(target.nid || "")} -> ${mask.nid(set.nid || "")}`, reason };
  }
  const role = set.role || target.role; const unionId = set.union_id !== undefined ? set.union_id : target.union_id;
  if (['operator', 'secretary', 'chairman'].includes(role) && !unionId) fail(400, 'Officials must be assigned to a Union Parishad', 'কর্মকর্তাকে অবশ্যই একটি ইউনিয়ন পরিষদে যুক্ত করতে হবে');
  if (role === 'chairman' && (set.role || set.union_id !== undefined || set.status === 'active') &&
    db.get("SELECT id FROM users WHERE role='chairman' AND status='active' AND union_id = ? AND id != ?", [unionId, target.id])) fail(409, 'This Union Parishad already has an active Chairman', 'এই ইউনিয়ন পরিষদে ইতিমধ্যে সক্রিয় চেয়ারম্যান আছেন');
  const keys = Object.keys(set);
  if (keys.length) db.run(`UPDATE users SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [...keys.map(k => set[k]), now(), target.id]);
  audit(req, 'user.update', 'user', target.id, nidNote ? { ...set, nid: undefined, ...nidNote } : set);
  if (nidNote) {
    db.run("UPDATE verification_requests SET status='rejected', remarks=?, reviewed_by=?, reviewed_at=? WHERE user_id=? AND status='pending'", ['NID number corrected by administrator — please submit again', req.user.id, now(), target.id]);
    notify.user(target.id, { type: 'verification', priority: 'high', title: { en: 'Your NID number was corrected', bn: 'আপনার এনআইডি নম্বর সংশোধন করা হয়েছে' }, body: { en: `An administrator corrected your NID number. Reason: ${nidNote.reason}. Please submit your NID documents again for verification.`, bn: `একজন অ্যাডমিন আপনার এনআইডি নম্বর সংশোধন করেছেন। কারণ: ${nidNote.reason}। যাচাইয়ের জন্য আবার এনআইডির কাগজ জমা দিন।` }, link: '/app/profile' }, { email: true, sms: true });
  }
  res.json({ user: publicUser(fresh(target.id)) });
}));

r.post('/users/:id/reset-password', roles('admin'), wrap((req, res) => {
  const target = fresh(Number(req.params.id));
  if (!target) fail(404, 'User not found', 'ব্যবহারকারী পাওয়া যায়নি');
  const temp = tempPassword();
  db.run('UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL WHERE id = ?', [bcrypt.hashSync(temp, 10), target.id]);
  audit(req, 'user.reset_password', 'user', target.id);
  res.json({ temporary_password: temp });
}));

// Shared document download with permission checks.
r.get('/documents/:id/file', wrap((req, res) => {
  const d = db.get('SELECT * FROM documents WHERE id = ?', [Number(req.params.id)]);
  if (!d) fail(404, 'File not found', 'ফাইল পাওয়া যায়নি');
  let ok = false;
  if (d.owner_type === 'application') {
    const a = db.get('SELECT citizen_id, union_id FROM applications WHERE id = ?', [d.owner_id]);
    ok = a && (a.citizen_id === req.user.id || sameUnion(req.user, a.union_id));
  } else {
    const vr = db.get('SELECT vr.user_id, u.union_id FROM verification_requests vr JOIN users u ON u.id = vr.user_id WHERE vr.id = ?', [d.owner_id]);
    ok = vr && (vr.user_id === req.user.id || (isOfficial(req.user) && sameUnion(req.user, vr.union_id)));
  }
  if (!ok) fail(403, 'You cannot open this file', 'এই ফাইল খোলার অনুমতি নেই');
  res.setHeader('Content-Type', d.mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(d.original_name)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(upload.filePath(d.owner_type === 'application' ? 'applications' : 'verification', d.stored_name));
}));

module.exports = r;
