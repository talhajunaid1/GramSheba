// Notice management with scheduling and AUTOMATIC EXPIRY (expired notices leave the active list and
// move to the archive section; they are never deleted automatically).
const express = require('express');
const db = require('../db/database');
const notify = require('../services/notify');
const jobs = require('../services/jobs');
const { audit } = require('../services/core');
const v = require('../lib/validate');
const { wrap, fail, now, page } = require('../lib/http');
const { optional, required, roles, needsUnion } = require('../middleware/auth');

const r = express.Router();
const COLS = `n.*, un.name AS union_name, un.bn_name AS union_bn, up.name AS upazila_name, up.bn_name AS upazila_bn, cu.name AS created_by_name`;
const FROM = `FROM notices n LEFT JOIN unions un ON un.id = n.union_id LEFT JOIN upazilas up ON up.id = un.upazila_id LEFT JOIN users cu ON cu.id = n.created_by`;

function datetime(v1, label) {
  const s = String(v1 || '').trim();
  const d = new Date(s);
  if (!s || isNaN(d)) fail(400, `${label} is not a valid date/time`, `${label} সঠিক তারিখ/সময় নয়`);
  return d.toISOString();
}
const display = n => ({ ...n, display_status: n.status === 'published' && n.publish_at > now() ? 'scheduled' : n.status });

// ---------- Public / citizen ----------
r.get('/', optional, wrap((req, res) => {
  jobs.expireNotices();
  const { limit, offset } = page(req, 100);
  const tab = req.query.tab === 'archive' ? 'archive' : 'active';
  const where = []; const params = [];
  if (tab === 'active') { where.push("n.status = 'published' AND n.publish_at <= ? AND n.expires_at > ?"); params.push(now(), now()); }
  else where.push("n.status IN ('expired','archived')");
  const unionId = Number(req.query.union_id) || (req.user && req.user.union_id) || null;
  if (req.query.scope === 'national') where.push("n.scope = 'national'");
  else if (unionId) { where.push("(n.scope = 'national' OR n.union_id = ?)"); params.push(unionId); }
  if (req.query.q) { const q = `%${String(req.query.q).trim()}%`; where.push('(n.title LIKE ? OR n.body LIKE ?)'); params.push(q, q); }
  const w = where.join(' AND ');
  const total = db.value(`SELECT COUNT(*) ${FROM} WHERE ${w}`, params);
  const rows = db.all(`SELECT ${COLS} ${FROM} WHERE ${w} ORDER BY ${tab === 'active' ? 'n.publish_at' : 'COALESCE(n.expired_at, n.archived_at, n.expires_at)'} DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  res.json({ total, rows: rows.map(display) });
}));

// ---------- Management ----------
r.get('/manage', required, needsUnion, roles('secretary', 'chairman', 'admin'), wrap((req, res) => {
  jobs.expireNotices();
  const u = req.user; const where = ['1=1']; const params = [];
  if (u.role !== 'admin') { where.push('n.union_id = ?'); params.push(u.union_id); }
  const st = String(req.query.status || '');
  if (st === 'scheduled') { where.push("n.status = 'published' AND n.publish_at > ?"); params.push(now()); }
  else if (st === 'published') { where.push("n.status = 'published' AND n.publish_at <= ?"); params.push(now()); }
  else if (['draft', 'expired', 'archived'].includes(st)) { where.push('n.status = ?'); params.push(st); }
  const rows = db.all(`SELECT ${COLS} ${FROM} WHERE ${where.join(' AND ')} ORDER BY n.updated_at DESC LIMIT 300`, params);
  const counts = {};
  for (const s of ['draft', 'published', 'scheduled', 'expired', 'archived']) counts[s] = 0;
  db.all(`SELECT n.status, n.publish_at FROM notices n WHERE 1=1${u.role !== 'admin' ? ' AND n.union_id = ?' : ''}`, u.role !== 'admin' ? [u.union_id] : [])
    .forEach(n => { counts[display(n).display_status]++; });
  res.json({ rows: rows.map(display), counts });
}));

function readBody(req, existing) {
  const b = req.body; const u = req.user;
  const scope = u.role === 'admin' ? v.oneOf(b.scope || (existing && existing.scope) || 'national', ['national', 'union'], 'Scope') : 'union';
  let unionId = null;
  if (scope === 'union') {
    unionId = u.role === 'admin' ? v.int(b.union_id || (existing && existing.union_id), { label: 'Union Parishad', min: 1, required: true }) : u.union_id;
    if (!db.get('SELECT id FROM unions WHERE id = ?', [unionId])) fail(400, 'Select a valid Union Parishad', 'সঠিক ইউনিয়ন পরিষদ নির্বাচন করুন');
  }
  const publishAt = b.publish_at ? datetime(b.publish_at, 'Publication date') : (existing ? existing.publish_at : now());
  const expiresAt = datetime(b.expires_at || (existing && existing.expires_at), 'Expiration date');
  if (expiresAt <= publishAt) fail(400, 'The expiration date must be after the publication date', 'মেয়াদ শেষের তারিখ প্রকাশের তারিখের পরে হতে হবে');
  return {
    title: v.str(b.title, { label: 'Title', labelBn: 'শিরোনাম', min: 5, max: 150, required: true }),
    body: v.str(b.body, { label: 'Description', labelBn: 'বিবরণ', min: 10, max: 5000, required: true }),
    scope, union_id: unionId, publish_at: publishAt, expires_at: expiresAt
  };
}
const own = (req, id) => {
  const n = db.get('SELECT * FROM notices WHERE id = ?', [Number(id)]);
  if (!n || (req.user.role !== 'admin' && n.union_id !== req.user.union_id)) fail(404, 'Notice not found', 'নোটিশ পাওয়া যায়নি');
  return n;
};
function announce(n) {
  if (n.status !== 'published' || n.publish_at > now() || n.scope !== 'union') return;
  const citizens = db.all("SELECT id FROM users WHERE role='citizen' AND status='active' AND union_id = ? LIMIT 5000", [n.union_id]);
  citizens.forEach(c => notify.user(c.id, { type: 'notice', link: '/notices', title: { en: `New notice: ${n.title}`, bn: `নতুন নোটিশ: ${n.title}` }, body: n.body.slice(0, 200) }));
}

r.post('/', required, needsUnion, roles('secretary', 'chairman', 'admin'), wrap((req, res) => {
  const d = readBody(req);
  const status = req.body.status === 'draft' ? 'draft' : 'published';
  if (status === 'published' && d.expires_at <= now()) fail(400, 'The expiration date has already passed', 'মেয়াদ শেষের তারিখ ইতিমধ্যে পেরিয়ে গেছে');
  const id = db.run(`INSERT INTO notices (title, body, scope, union_id, status, publish_at, expires_at, created_by, updated_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [d.title, d.body, d.scope, d.union_id, status, d.publish_at, d.expires_at, req.user.id, req.user.id, now(), now()]).id;
  const n = db.get('SELECT * FROM notices WHERE id = ?', [id]);
  audit(req, `notice.${status === 'draft' ? 'draft' : 'publish'}`, 'notice', id, { title: d.title });
  announce(n);
  res.status(201).json(display(n));
}));

r.put('/:id', required, needsUnion, roles('secretary', 'chairman', 'admin'), wrap((req, res) => {
  const n = own(req, req.params.id);
  if (n.status === 'archived') fail(409, 'Archived notices are read-only records', 'আর্কাইভকৃত নোটিশ শুধু পড়ার জন্য');
  const d = readBody(req, n);
  // Editing an expired notice with a new future end date does not republish it automatically; use Publish.
  db.run('UPDATE notices SET title=?, body=?, scope=?, union_id=?, publish_at=?, expires_at=?, updated_by=?, updated_at=? WHERE id=?',
    [d.title, d.body, d.scope, d.union_id, d.publish_at, d.expires_at, req.user.id, now(), n.id]);
  audit(req, 'notice.edit', 'notice', n.id);
  jobs.expireNotices();
  res.json(display(db.get('SELECT * FROM notices WHERE id = ?', [n.id])));
}));

r.post('/:id/:action(publish|unpublish|archive)', required, needsUnion, roles('secretary', 'chairman', 'admin'), wrap((req, res) => {
  const n = own(req, req.params.id);
  const a = req.params.action;
  if (a === 'publish') {
    if (n.status === 'archived') fail(409, 'Archived notices cannot be republished', 'আর্কাইভকৃত নোটিশ পুনরায় প্রকাশ করা যায় না');
    if (n.expires_at <= now()) fail(400, 'Set a future expiration date before publishing', 'প্রকাশের আগে ভবিষ্যতের মেয়াদ শেষের তারিখ দিন');
    db.run("UPDATE notices SET status='published', expired_at=NULL, updated_by=?, updated_at=? WHERE id=?", [req.user.id, now(), n.id]);
    announce(db.get('SELECT * FROM notices WHERE id = ?', [n.id]));
  } else if (a === 'unpublish') {
    if (n.status !== 'published') fail(409, 'Only published notices can be withdrawn', 'শুধু প্রকাশিত নোটিশ প্রত্যাহার করা যায়');
    db.run("UPDATE notices SET status='draft', updated_by=?, updated_at=? WHERE id=?", [req.user.id, now(), n.id]);
  } else {
    db.run("UPDATE notices SET status='archived', archived_at=?, updated_by=?, updated_at=? WHERE id=?", [now(), req.user.id, now(), n.id]);
  }
  audit(req, `notice.${a}`, 'notice', n.id);
  res.json(display(db.get('SELECT * FROM notices WHERE id = ?', [n.id])));
}));

module.exports = r;
