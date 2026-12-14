// System administration: settings, email/SMS logs & retry, audit log, backup/restore, monitoring,
// administrative master data (unions, wards, villages) and data import.
const os = require('os');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const config = require('../config');
const db = require('../db/database');
const geo = require('../db/geo');
const mailer = require('../services/mailer');
const sms = require('../services/sms');
const jobs = require('../services/jobs');
const { settings, audit } = require('../services/core');
const v = require('../lib/validate');
const { wrap, fail, now, page } = require('../lib/http');
const { required, roles, needsUnion } = require('../middleware/auth');

const r = express.Router();
r.use(required, needsUnion);
const admin = roles('admin');
const memUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 300 * 1024 * 1024, files: 1 } });
const startedAt = Date.now();

// ---------- Settings ----------
r.get('/settings', admin, wrap((req, res) => res.json({ settings: settings.all(), smtp_configured: mailer.configured(), sms_configured: sms.configured(), smtp_from: config.SMTP.from })));
r.put('/settings', admin, wrap((req, res) => {
  const changed = {};
  for (const k of settings.KEYS) {
    if (req.body[k] === undefined) continue;
    let val = req.body[k];
    if (k.endsWith('_hours')) val = String(v.int(val, { label: k, min: 1, max: 24 * 90, required: true }));
    else if (k === 'escalation_email') val = v.email(val) || '';
    else if (k === 'email_max_attempts') val = String(v.int(val, { label: 'Max attempts', min: 1, max: 20, required: true }));
    else val = v.str(val, { label: k, max: 120 }) || '';
    settings.set(k, val); changed[k] = val;
  }
  audit(req, 'settings.update', 'settings', null, changed);
  res.json({ settings: settings.all() });
}));

// ---------- Email & SMS ----------
r.get('/email-log', admin, wrap((req, res) => {
  const { limit, offset } = page(req, 200);
  const st = ['queued', 'sent', 'failed', 'logged'].includes(req.query.status) ? req.query.status : null;
  const q = req.query.q ? `%${String(req.query.q)}%` : null;
  const where = `WHERE 1=1${st ? ' AND status = ?' : ''}${q ? ' AND (to_email LIKE ? OR subject LIKE ?)' : ''}`;
  const params = [...(st ? [st] : []), ...(q ? [q, q] : [])];
  const counts = Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM email_log GROUP BY status').map(x => [x.status, x.n]));
  res.json({ total: db.value(`SELECT COUNT(*) FROM email_log ${where}`, params), counts, smtp_configured: mailer.configured(),
    rows: db.all(`SELECT * FROM email_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]) });
}));
r.post('/email/retry', admin, wrap(async (req, res) => { const out = await mailer.retryFailed(settings.num('email_max_attempts') + 1); audit(req, 'email.retry_all', 'email', null, out); res.json(out); }));
r.post('/email/:id/retry', admin, wrap(async (req, res) => {
  const row = db.get('SELECT * FROM email_log WHERE id = ?', [Number(req.params.id)]);
  if (!row) fail(404, 'Email not found', 'ইমেইল পাওয়া যায়নি');
  if (row.status === 'sent') fail(409, 'This email was already accepted by the mail server', 'এই ইমেইল ইতিমধ্যে পাঠানো হয়েছে');
  const out = await mailer.deliver(row.id);
  audit(req, 'email.retry', 'email', row.id, { status: out.status });
  res.json(out);
}));
r.post('/email/test', admin, wrap(async (req, res) => {
  const to = v.email(req.body.to || req.user.email, true);
  const id = mailer.queue({ to, subject: 'GramSheba test email', text: `This is a test email from GramSheba sent at ${new Date().toLocaleString()}.\nIf you received it, outgoing email is working.`, user_id: req.user.id, ref_type: 'test' });
  const out = await mailer.deliver(id);
  audit(req, 'email.test', 'email', id, { to, status: out.status });
  res.json(out);
}));
r.get('/sms-log', admin, wrap((req, res) => {
  const { limit, offset } = page(req, 200);
  const counts = Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM sms_log GROUP BY status').map(x => [x.status, x.n]));
  res.json({ total: db.value('SELECT COUNT(*) FROM sms_log'), counts, sms_configured: sms.configured(), rows: db.all('SELECT * FROM sms_log ORDER BY id DESC LIMIT ? OFFSET ?', [limit, offset]) });
}));
r.post('/sms/retry', admin, wrap(async (req, res) => { const out = await sms.retryFailed(); audit(req, 'sms.retry', 'sms', null, out); res.json(out); }));

// ---------- Audit ----------
r.get('/audit', admin, wrap((req, res) => {
  const { limit, offset } = page(req, 200);
  const where = ['1=1']; const params = [];
  if (req.query.action) { where.push('action LIKE ?'); params.push(`${String(req.query.action)}%`); }
  if (req.query.user_id) { where.push('user_id = ?'); params.push(Number(req.query.user_id)); }
  if (req.query.q) { const q = `%${String(req.query.q)}%`; where.push('(user_name LIKE ? OR action LIKE ? OR entity_id LIKE ? OR details LIKE ?)'); params.push(q, q, q, q); }
  const w = where.join(' AND ');
  res.json({ total: db.value(`SELECT COUNT(*) FROM audit_logs WHERE ${w}`, params), rows: db.all(`SELECT * FROM audit_logs WHERE ${w} ORDER BY id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]) });
}));

// ---------- Backup & restore ----------
r.get('/backups', admin, wrap((req, res) => res.json({ backups: db.listBackups(), keep: config.BACKUP_KEEP, folder: config.BACKUP_DIR })));
r.post('/backups', admin, wrap((req, res) => { const name = db.backup('manual'); audit(req, 'backup.create', 'backup', name); res.status(201).json({ name }); }));
r.get('/backups/:name/download', admin, wrap((req, res) => {
  const name = path.basename(req.params.name);
  const file = path.join(config.BACKUP_DIR, name);
  if (!name.endsWith('.sqlite') || !fs.existsSync(file)) fail(404, 'Backup not found', 'ব্যাকআপ পাওয়া যায়নি');
  audit(req, 'backup.download', 'backup', name);
  res.download(file, name);
}));
r.get('/backup/current', admin, wrap((req, res) => {
  const name = db.backup('download');
  audit(req, 'backup.download_current', 'backup', name);
  res.download(path.join(config.BACKUP_DIR, name), name);
}));
r.post('/restore', admin, memUpload.single('file'), wrap((req, res) => {
  let buf;
  if (req.file) buf = req.file.buffer;
  else if (req.body.name) {
    const file = path.join(config.BACKUP_DIR, path.basename(String(req.body.name)));
    if (!fs.existsSync(file)) fail(404, 'Backup not found', 'ব্যাকআপ পাওয়া যায়নি');
    buf = fs.readFileSync(file);
  } else fail(400, 'Choose a backup file', 'একটি ব্যাকআপ ফাইল নির্বাচন করুন');
  if (!db.isSqlite(buf)) fail(400, 'This is not a GramSheba (SQLite) backup file', 'এটি গ্রামসেবা (SQLite) ব্যাকআপ ফাইল নয়');
  let before;
  try { before = db.restore(buf, ['users', 'applications', 'unions', 'settings']); } catch (e) { fail(400, `Restore failed: ${e.message}`, `রিস্টোর ব্যর্থ: ${e.message}`); }
  audit(req, 'backup.restore', 'backup', req.file ? req.file.originalname : req.body.name, { safety_copy: before });
  res.json({ ok: true, safety_copy: before });
}));

// ---------- Monitoring ----------
r.get('/monitor', admin, wrap((req, res) => {
  const tables = ['users', 'applications', 'application_events', 'documents', 'problems', 'holdings', 'payments', 'notices', 'notifications', 'email_log', 'sms_log', 'audit_logs', 'villages', 'unions'];
  let uploadsBytes = 0;
  const walk = d => { for (const n of fs.existsSync(d) ? fs.readdirSync(d) : []) { const p = path.join(d, n); const s = fs.statSync(p); s.isDirectory() ? walk(p) : (uploadsBytes += s.size); } };
  walk(config.UPLOAD_DIR);
  res.json({
    version: require('../../package.json').version, node: process.version, platform: `${os.type()} ${os.release()} (${process.arch})`,
    electron: process.versions.electron || null, uptime_seconds: Math.round((Date.now() - startedAt) / 1000),
    memory_mb: Math.round(process.memoryUsage().rss / 1048576), system_free_mb: Math.round(os.freemem() / 1048576),
    data_dir: config.DATA_DIR, db_size: db.sizeOnDisk(), db: db.stats, uploads_bytes: uploadsBytes,
    tables: Object.fromEntries(tables.map(t => [t, db.value(`SELECT COUNT(*) FROM ${t}`)])),
    jobs: jobs.lastRun, smtp_configured: mailer.configured(), sms_configured: sms.configured(),
    backups: db.listBackups().slice(0, 5)
  });
}));
r.post('/jobs/run', admin, wrap(async (req, res) => { const out = await jobs.runAll(); audit(req, 'jobs.run', 'system', null, out); res.json(out); }));

// ---------- Administrative master data ----------
r.get('/locations/unions', roles('admin'), wrap((req, res) => {
  const where = []; const params = [];
  if (req.query.upazila_id) { where.push('un.upazila_id = ?'); params.push(Number(req.query.upazila_id)); }
  if (req.query.q) { const q = `%${String(req.query.q)}%`; where.push('(un.name LIKE ? OR un.bn_name LIKE ? OR un.bbs_code LIKE ?)'); params.push(q, q, q); }
  if (!where.length) where.push('1=1');
  res.json(db.all(`SELECT un.*, up.name AS upazila_name, up.bn_name AS upazila_bn, di.name AS district_name, di.bn_name AS district_bn,
      (SELECT COUNT(*) FROM villages vl WHERE vl.union_id = un.id) AS villages,
      (SELECT COUNT(*) FROM users u WHERE u.union_id = un.id AND u.role = 'citizen') AS citizens,
      (SELECT COUNT(*) FROM users u WHERE u.union_id = un.id AND u.role IN ('operator','secretary','chairman')) AS officials
    FROM unions un JOIN upazilas up ON up.id = un.upazila_id JOIN districts di ON di.id = up.district_id WHERE ${where.join(' AND ')} ORDER BY un.name LIMIT 200`, params));
}));
r.patch('/locations/unions/:id', admin, wrap((req, res) => {
  const un = db.get('SELECT * FROM unions WHERE id = ?', [Number(req.params.id)]);
  if (!un) fail(404, 'Union not found', 'ইউনিয়ন পাওয়া যায়নি');
  const set = {};
  if (req.body.ward_count !== undefined) {
    set.ward_count = v.int(req.body.ward_count, { label: 'Number of wards', min: 1, max: 30, required: true });
    const maxUsed = Math.max(db.value('SELECT MAX(ward_no) FROM villages WHERE union_id = ?', [un.id]) || 0, db.value('SELECT MAX(ward_no) FROM users WHERE union_id = ?', [un.id]) || 0);
    if (set.ward_count < maxUsed) fail(400, `Ward ${maxUsed} is already in use`, `ওয়ার্ড ${maxUsed} ইতিমধ্যে ব্যবহৃত হচ্ছে`);
  }
  if (req.body.active !== undefined) set.active = req.body.active ? 1 : 0;
  if (req.body.name !== undefined) set.name = v.str(req.body.name, { label: 'Name', min: 2, max: 80, required: true });
  if (req.body.bn_name !== undefined) set.bn_name = v.str(req.body.bn_name, { label: 'Bangla name', min: 2, max: 80, required: true });
  const keys = Object.keys(set);
  if (keys.length) db.run(`UPDATE unions SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map(k => set[k]), un.id]);
  audit(req, 'location.union_update', 'union', un.id, set);
  res.json(db.get('SELECT * FROM unions WHERE id = ?', [un.id]));
}));

const villageUnion = (req, unionId) => (req.user.role === 'admin' ? unionId : req.user.union_id);
r.post('/locations/villages', roles('operator', 'secretary', 'admin'), wrap((req, res) => {
  const unionId = villageUnion(req, v.int(req.body.union_id, { label: 'Union', min: 1, required: req.user.role === 'admin' }));
  const un = db.get('SELECT id, ward_count FROM unions WHERE id = ?', [unionId]);
  if (!un) fail(400, 'Select a valid Union Parishad', 'সঠিক ইউনিয়ন পরিষদ নির্বাচন করুন');
  const ward = v.int(req.body.ward_no, { label: 'Ward', min: 1, max: un.ward_count, required: true });
  const name = v.str(req.body.name, { label: 'Village name', labelBn: 'গ্রামের নাম', min: 2, max: 80, required: true });
  const bn = v.str(req.body.bn_name, { label: 'Bangla name', max: 80 });
  if (db.get('SELECT id FROM villages WHERE union_id = ? AND ward_no = ? AND lower(name) = lower(?)', [un.id, ward, name])) fail(409, 'This village already exists in this ward', 'এই গ্রামটি এই ওয়ার্ডে আগেই আছে');
  const id = db.run('INSERT INTO villages (union_id, ward_no, name, bn_name, created_by, created_at) VALUES (?,?,?,?,?,?)', [un.id, ward, name, bn, req.user.id, now()]).id;
  audit(req, 'location.village_create', 'village', id, { union: un.id, ward, name });
  res.status(201).json(db.get('SELECT * FROM villages WHERE id = ?', [id]));
}));
r.patch('/locations/villages/:id', roles('operator', 'secretary', 'admin'), wrap((req, res) => {
  const vl = db.get('SELECT * FROM villages WHERE id = ?', [Number(req.params.id)]);
  if (!vl || (req.user.role !== 'admin' && vl.union_id !== req.user.union_id)) fail(404, 'Village not found', 'গ্রাম পাওয়া যায়নি');
  const name = v.str(req.body.name ?? vl.name, { label: 'Village name', min: 2, max: 80, required: true });
  const bn = v.str(req.body.bn_name ?? vl.bn_name, { label: 'Bangla name', max: 80 });
  db.run('UPDATE villages SET name = ?, bn_name = ? WHERE id = ?', [name, bn, vl.id]);
  audit(req, 'location.village_update', 'village', vl.id, { name, bn });
  res.json(db.get('SELECT * FROM villages WHERE id = ?', [vl.id]));
}));
r.delete('/locations/villages/:id', roles('secretary', 'admin'), wrap((req, res) => {
  const vl = db.get('SELECT * FROM villages WHERE id = ?', [Number(req.params.id)]);
  if (!vl || (req.user.role !== 'admin' && vl.union_id !== req.user.union_id)) fail(404, 'Village not found', 'গ্রাম পাওয়া যায়নি');
  const used = ['users', 'applications', 'problems', 'holdings'].reduce((a, t) => a + db.value(`SELECT COUNT(*) FROM ${t} WHERE village_id = ?`, [vl.id]), 0);
  if (used) fail(409, `This village is used by ${used} record(s) and cannot be deleted. Rename it instead.`, `এই গ্রামটি ${used}টি রেকর্ডে ব্যবহৃত, তাই মুছা যাবে না। নাম পরিবর্তন করুন।`);
  db.run('DELETE FROM villages WHERE id = ?', [vl.id]);
  audit(req, 'location.village_delete', 'village', vl.id, { name: vl.name });
  res.json({ ok: true });
}));
r.post('/locations/villages/import', roles('secretary', 'admin'), express.text({ type: '*/*', limit: '5mb' }), wrap((req, res) => {
  const text = typeof req.body === 'string' ? req.body : String(req.body.csv || '');
  if (!text.trim()) fail(400, 'The CSV is empty', 'সিএসভি খালি');
  const out = geo.importVillagesCsv(text, req.user.id, req.user.role === 'admin' ? null : req.user.union_id);
  audit(req, 'location.villages_import', 'village', null, { added: out.added, skipped: out.skipped, errors: out.errors.length });
  res.json(out);
}));
// Import / update Division–District–Upazila–Union data (bundled format or upstream bangladesh-geocode JSON).
r.post('/locations/import', admin, memUpload.single('file'), wrap((req, res) => {
  let data;
  try { data = JSON.parse(req.file ? req.file.buffer.toString('utf8') : JSON.stringify(req.body)); } catch (e) { fail(400, 'The file is not valid JSON', 'ফাইলটি সঠিক JSON নয়'); }
  let counts;
  try { counts = geo.importData(data); } catch (e) { fail(400, `Import failed: ${e.message}`, `ইমপোর্ট ব্যর্থ: ${e.message}`); }
  if (!Object.keys(counts).length) fail(400, 'No divisions, districts, upazilas or unions found in the file', 'ফাইলে কোনো প্রশাসনিক তথ্য পাওয়া যায়নি');
  audit(req, 'location.import', 'location', null, counts);
  res.json(counts);
}));

module.exports = r;
