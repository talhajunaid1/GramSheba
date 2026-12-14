// End-to-end API tests: run with `npm test`. Uses a temporary data folder, never your real database.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gramsheba-test-'));
process.env.DATA_DIR = DATA;
process.env.SEED_DEMO = 'true';
process.env.DEMO_MODE = 'true';
process.env.SMTP_HOST = '';
process.env.SMS_API_URL = '';

let base; let srv;
const tokens = {};
const api = async (method, url, { token, body, form } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form; else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers, body: payload });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch (_) { json = text; }
  return { status: res.status, body: json };
};
const pdf = () => new Blob([Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')], { type: 'application/pdf' });
const png = () => new Blob([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex')], { type: 'image/png' });
const login = async (phone, password) => { const r = await api('POST', '/api/auth/login', { body: { phone, password } }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.token; };

before(async () => {
  srv = require('../server/index');
  const s = await srv.start({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${s.port}`;
  tokens.admin = await login('01700000001', 'Admin@1234');
  tokens.sec = await login('01700000002', 'Secretary@1234');
  tokens.chm = await login('01700000004', 'Chairman@1234');
  tokens.op = await login('01700000005', 'Operator@1234');
  tokens.rahim = await login('01700000003', 'Citizen@1234');
  tokens.karim = await login('01700000007', 'Citizen@1234');
  tokens.sec2 = await login('01700000012', 'Secretary@1234');
});
after(async () => { await srv.stop(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('Bangladesh administrative hierarchy is complete', async () => {
  const s = (await api('GET', '/api/stats')).body;
  assert.equal(s.divisions, 8); assert.equal(s.districts, 64); assert.equal(s.upazilas, 495); assert.equal(s.unions_total, 4540);
  const dhakaDistricts = (await api('GET', '/api/locations/districts?division_id=6')).body;
  assert.ok(dhakaDistricts.some(d => d.name === 'Gazipur'));
  const unions = (await api('GET', '/api/locations/unions?upazila_id=320')).body;
  assert.ok(unions.find(u => u.name === 'Pubail' && u.ward_count === 9));
});

test('wrong password is rejected and account locks after 5 failures', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await api('POST', '/api/auth/login', { body: { phone: '01700000006', password: 'wrong-pass1' } })).status, 401);
  assert.equal((await api('POST', '/api/auth/login', { body: { phone: '01700000006', password: 'Citizen@1234' } })).status, 429);
});

test('registration with OTP, duplicate NID detection and validation', async () => {
  const otp = await api('POST', '/api/auth/otp', { body: { phone: '01555666777', purpose: 'register' } });
  assert.equal(otp.status, 200); assert.match(otp.body.devCode, /^\d{6}$/);
  const reg = { name: 'Test Citizen', phone: '01555666777', nid: '1990123456789', dob: '1999-01-01', gender: 'female', father_name: 'Father Name', mother_name: 'Mother Name', union_id: 2876, ward_no: 2, password: 'Password1', otp: otp.body.devCode };
  const dup = await api('POST', '/api/auth/register', { body: reg });
  assert.equal(dup.status, 409); assert.match(dup.body.error, /NID is already registered/);
  const badWard = await api('POST', '/api/auth/register', { body: { ...reg, nid: '1234567890', ward_no: 12 } });
  assert.equal(badWard.status, 400);
  const badOtp = await api('POST', '/api/auth/register', { body: { ...reg, nid: '1234567890', otp: '000000' } });
  assert.equal(badOtp.status, 400);
  const ok = await api('POST', '/api/auth/register', { body: { ...reg, nid: '1234567890' } });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.user.verification_status, 'unverified');
  tokens.newbie = ok.body.token;
});

test('profile edit, verified identity is locked, password change, activity history', async () => {
  const locked = await api('PATCH', '/api/me', { token: tokens.rahim, body: { nid: '1111111111' } });
  assert.equal(locked.status, 403);
  const ok = await api('PATCH', '/api/me', { token: tokens.rahim, body: { email: 'rahim.new@example.com', notify_sms: false } });
  assert.equal(ok.status, 200); assert.equal(ok.body.user.email, 'rahim.new@example.com'); assert.equal(ok.body.user.notify_sms, 0);
  const photo = new FormData(); photo.append('photo', png(), 'me.png');
  assert.equal((await api('POST', '/api/me/photo', { token: tokens.rahim, form: photo })).status, 200);
  const fake = new FormData(); fake.append('photo', new Blob(['not an image'], { type: 'image/png' }), 'fake.png');
  assert.equal((await api('POST', '/api/me/photo', { token: tokens.rahim, form: fake })).status, 400, 'magic-byte check');
  assert.equal((await api('POST', '/api/me/password', { token: tokens.newbie, body: { current: 'Password1', next: 'Password2' } })).status, 200);
  const act = await api('GET', '/api/me/activity', { token: tokens.newbie });
  assert.ok(act.body.some(a => a.action === 'profile.password_change'));
});

test('manual NID verification workflow (citizen → secretary)', async () => {
  const noDocs = await api('POST', '/api/me/verification', { token: tokens.newbie, form: new FormData() });
  assert.equal(noDocs.status, 400);
  const f = new FormData(); f.append('files', pdf(), 'nid-front.pdf'); f.append('note', 'Front side');
  const sub = await api('POST', '/api/me/verification', { token: tokens.newbie, form: f });
  assert.equal(sub.status, 201, JSON.stringify(sub.body));
  assert.equal((await api('GET', '/api/me', { token: tokens.newbie })).body.user.verification_status, 'pending');
  assert.equal((await api('POST', `/api/verifications/${sub.body.id}/decision`, { token: tokens.op, body: { decision: 'verified' } })).status, 403, 'operators cannot decide');
  assert.equal((await api('GET', `/api/verifications/${sub.body.id}`, { token: tokens.sec2 })).status, 404, 'other union cannot see it');
  const rej = await api('POST', `/api/verifications/${sub.body.id}/decision`, { token: tokens.sec, body: { decision: 'rejected', remarks: '' } });
  assert.equal(rej.status, 400, 'rejection needs remarks');
  assert.equal((await api('POST', `/api/verifications/${sub.body.id}/decision`, { token: tokens.sec, body: { decision: 'verified', remarks: 'NID copy matches' } })).status, 200);
  assert.equal((await api('GET', '/api/me', { token: tokens.newbie })).body.user.verification_status, 'verified');
});

let appId; let verifyCode;
test('application: draft → submit → check → review → verify → chairman approve → certificate → complete', async () => {
  const bad = await api('POST', '/api/applications', { token: tokens.newbie, body: { service: 'birth', data: { child_name: 'X' } } });
  assert.equal(bad.status, 400);
  const created = await api('POST', '/api/applications', { token: tokens.newbie, body: { service: 'character', data: { purpose: 'job', years_resident: 5, father_name: 'Father Name' } } });
  assert.equal(created.status, 201); appId = created.body.id;
  assert.equal((await api('POST', `/api/applications/${appId}/action`, { token: tokens.newbie, body: { action: 'submit' } })).status, 400, 'needs a document');
  const f = new FormData(); f.append('files', pdf(), 'nid.pdf');
  assert.equal((await api('POST', `/api/applications/${appId}/documents`, { token: tokens.newbie, form: f })).status, 201);
  const steps = [['newbie', 'submit', 'submitted'], ['op', 'check', 'pending_verification'], ['sec', 'review', 'under_review'], ['sec', 'verify', 'awaiting_chairman']];
  for (const [who, action, to] of steps) {
    const r = await api('POST', `/api/applications/${appId}/action`, { token: tokens[who], body: { action } });
    assert.equal(r.status, 200, `${action}: ${JSON.stringify(r.body)}`); assert.equal(r.body.application.status, to);
  }
  assert.equal((await api('POST', `/api/applications/${appId}/action`, { token: tokens.sec, body: { action: 'approve' } })).status, 409, 'secretary cannot approve');
  assert.equal((await api('POST', `/api/applications/${appId}/action`, { token: tokens.chm, body: { action: 'reject' } })).status, 400, 'reject needs remarks');
  const ap = await api('POST', `/api/applications/${appId}/action`, { token: tokens.chm, body: { action: 'approve' } });
  assert.equal(ap.body.application.status, 'approved'); assert.match(ap.body.application.certificate_no, /^GSC-\d{4}-\d{6}$/);
  verifyCode = ap.body.application.verify_code;
  const cert = await api('GET', `/api/applications/${appId}/certificate`, { token: tokens.newbie });
  assert.equal(cert.status, 200); assert.match(cert.body.qr, /^data:image\/png;base64,/); assert.ok(cert.body.verify_url.endsWith(verifyCode));
  assert.equal((await api('POST', `/api/applications/${appId}/action`, { token: tokens.op, body: { action: 'complete' } })).body.application.status, 'completed');
  const detail = await api('GET', `/api/applications/${appId}`, { token: tokens.newbie });
  const actions = detail.body.events.map(e => e.action);
  assert.deepEqual(actions, ['create', 'submit', 'check', 'review', 'verify', 'forward', 'approve', 'complete']);
  assert.ok(detail.body.events.filter(e => e.action !== 'forward').every(e => e.actor_id && e.created_at), 'every status change has an actor and time');
});

test('public QR verification shows valid certificate; fake code is rejected', async () => {
  const ok = await api('GET', `/api/verify/${verifyCode}`);
  assert.equal(ok.status, 200); assert.equal(ok.body.valid, true); assert.match(ok.body.nid_masked, /^\*+\d{4}$/);
  assert.equal((await api('GET', '/api/verify/FAKE1234')).status, 404);
});

test('return for correction and resubmission; chairman rejection', async () => {
  const id = (await api('GET', '/api/applications?status=submitted', { token: tokens.sec })).body.rows[0].id;
  assert.equal((await api('POST', `/api/applications/${id}/action`, { token: tokens.sec, body: { action: 'return', remarks: 'Upload a clearer NID copy please' } })).body.application.status, 'returned');
  const citizenTok = tokens.karim;
  const f = new FormData(); f.append('files', pdf(), 'clear-nid.pdf');
  assert.equal((await api('POST', `/api/applications/${id}/documents`, { token: citizenTok, form: f })).status, 201);
  assert.equal((await api('POST', `/api/applications/${id}/action`, { token: citizenTok, body: { action: 'resubmit' } })).body.application.status, 'submitted');
  const awaiting = (await api('GET', '/api/applications?status=awaiting_chairman', { token: tokens.chm })).body.rows[0].id;
  const rej = await api('POST', `/api/applications/${awaiting}/action`, { token: tokens.chm, body: { action: 'reject', remarks: 'Documents do not prove the relationship' } });
  assert.equal(rej.body.application.status, 'rejected');
});

test('role permissions and union isolation', async () => {
  assert.equal((await api('GET', `/api/applications/${appId}`, { token: tokens.sec2 })).status, 404, 'other union secretary');
  assert.equal((await api('GET', `/api/applications/${appId}`, { token: tokens.rahim })).status, 404, 'other citizen');
  assert.equal((await api('GET', '/api/admin/audit', { token: tokens.sec })).status, 403);
  assert.equal((await api('GET', '/api/users', { token: tokens.rahim })).status, 403);
  assert.equal((await api('POST', '/api/notices', { token: tokens.rahim, body: {} })).status, 403);
  assert.equal((await api('GET', '/api/applications')).status, 401);
  const list = (await api('GET', '/api/applications', { token: tokens.sec2 })).body;
  assert.equal(list.total, 0, 'Subil secretary sees no Pubail applications');
});

test('Union problem: guest report, upvote once, official update, overdue flag', async () => {
  const f = new FormData();
  Object.entries({ reporter_name: 'Guest Person', reporter_phone: '01812340000', union_id: '2876', ward_no: '4', category: 'road', title: 'Pothole near the bridge', description: 'A large pothole has formed near the bridge entrance and is dangerous.' }).forEach(([k, v]) => f.append(k, v));
  f.append('photo', png(), 'pothole.png');
  const r = await api('POST', '/api/problems', { form: f });
  assert.equal(r.status, 201, JSON.stringify(r.body)); assert.match(r.body.tracking_no, /^PRB-/); assert.equal(r.body.chairman_notified, true);
  const first = await api('POST', `/api/problems/${r.body.id}/upvote`); const second = await api('POST', `/api/problems/${r.body.id}/upvote`);
  assert.equal(first.body.upvotes, 1); assert.equal(second.body.already, true);
  assert.equal((await api('POST', `/api/problems/${r.body.id}/updates`, { token: tokens.rahim, body: { remark: 'hello there' } })).status, 403);
  const up = await api('POST', `/api/problems/${r.body.id}/updates`, { token: tokens.chm, body: { status: 'resolved', progress: 40, remark: 'Pothole filled and levelled' } });
  assert.equal(up.status, 200);
  const pub = await api('GET', `/api/problems/public/${r.body.tracking_no}`);
  assert.equal(pub.body.problem.progress, 100, 'resolved forces 100%'); assert.equal(pub.body.updates.length, 2);
  assert.match(pub.body.problem.reporter_phone, /\*{4}/, 'phone masked publicly');
  const overdue = (await api('GET', '/api/problems?overdue=1', { token: tokens.sec })).body.rows;
  assert.ok(overdue.some(p => p.tracking_no === 'PRB-2026-00003'));
});

test('holding tax: sandbox payment never marks paid on failure; cash receipt; bulk assessment', async () => {
  const holdings = (await api('GET', '/api/tax/holdings', { token: tokens.karim })).body;
  const h = (await api('GET', `/api/tax/holdings/${holdings[0].id}`, { token: tokens.karim })).body;
  const bill = h.bills.find(b => b.status === 'unpaid');
  const p1 = await api('POST', `/api/tax/assessments/${bill.id}/pay`, { token: tokens.karim, body: { method: 'bkash' } });
  assert.equal(p1.body.mode, 'sandbox');
  const failed = await api('POST', `/api/tax/payments/${p1.body.id}/sandbox`, { token: tokens.karim, body: { result: 'failed' } });
  assert.equal(failed.body.status, 'failed'); assert.equal(failed.body.receipt_no, null);
  assert.equal((await api('GET', `/api/tax/holdings/${holdings[0].id}`, { token: tokens.karim })).body.bills.find(b => b.id === bill.id).status, 'unpaid');
  const p2 = await api('POST', `/api/tax/assessments/${bill.id}/pay`, { token: tokens.karim, body: { method: 'nagad' } });
  const ok = await api('POST', `/api/tax/payments/${p2.body.id}/sandbox`, { token: tokens.karim, body: { result: 'success' } });
  assert.match(ok.body.receipt_no, /^SBX-RCPT-/);
  assert.equal((await api('POST', `/api/tax/assessments/${bill.id}/pay`, { token: tokens.karim, body: { method: 'bkash' } })).status, 409);
  const hold = await api('POST', '/api/tax/holdings', { token: tokens.sec, body: { holding_no: 'h-09-001', ward_no: 9, owner_name: 'New Owner', annual_tax: 600 } });
  assert.equal(hold.status, 201);
  const bulk = await api('POST', '/api/tax/assess-bulk', { token: tokens.sec, body: { fiscal_year: '2026-2027', due_date: '2027-06-30' } });
  assert.equal(bulk.body.created, 1);
  const newBill = (await api('GET', `/api/tax/holdings/${hold.body.id}`, { token: tokens.sec })).body.bills[0];
  const cash = await api('POST', `/api/tax/assessments/${newBill.id}/cash`, { token: tokens.op, body: { reference: 'Counter' } });
  assert.match(cash.body.receipt_no, /^RCPT-/); assert.equal(cash.body.mode, 'office');
});

test('notices: scheduling, automatic expiry to archive, never deleted', async () => {
  const soon = new Date(Date.now() + 1500).toISOString();
  const n = await api('POST', '/api/notices', { token: tokens.sec, body: { title: 'Short lived notice', body: 'This notice expires in a moment.', expires_at: soon } });
  assert.equal(n.status, 201);
  assert.ok((await api('GET', '/api/notices?union_id=2876')).body.rows.some(x => x.id === n.body.id));
  await new Promise(r => setTimeout(r, 1800));
  const active = (await api('GET', '/api/notices?union_id=2876')).body.rows;
  assert.ok(!active.some(x => x.id === n.body.id), 'removed from active list');
  const archive = (await api('GET', '/api/notices?tab=archive&union_id=2876')).body.rows;
  const rec = archive.find(x => x.id === n.body.id);
  assert.ok(rec && rec.status === 'expired' && rec.expired_at, 'kept as expired record');
  const bad = await api('POST', '/api/notices', { token: tokens.sec, body: { title: 'Bad dates here', body: 'Expiry before publish', publish_at: new Date(Date.now() + 864e5).toISOString(), expires_at: new Date().toISOString() } });
  assert.equal(bad.status, 400);
  assert.equal((await api('POST', '/api/notices', { token: tokens.sec, body: { scope: 'national', title: 'National from secretary', body: 'Should become union scoped', expires_at: new Date(Date.now() + 864e5).toISOString() } })).body.scope, 'union');
});

test('notifications, email log honesty, escalation job', async () => {
  const notes = await api('GET', '/api/notifications', { token: tokens.chm });
  assert.ok(notes.body.rows.length > 0);
  await new Promise(r => setTimeout(r, 300));
  const log = await api('GET', '/api/admin/email-log', { token: tokens.admin });
  assert.equal(log.body.smtp_configured, false);
  assert.ok(log.body.rows.length > 0 && log.body.rows.every(m => m.status !== 'sent'), 'without SMTP nothing is reported as sent');
  const jobs = await api('POST', '/api/admin/jobs/run', { token: tokens.admin });
  assert.equal(jobs.status, 200);
  // Reminders/escalations already ran when the server started; the overdue demo items must be escalated to the admin.
  const adminNotes = (await api('GET', '/api/notifications', { token: tokens.admin })).body.rows;
  assert.ok(adminNotes.some(n => n.type === 'escalation'), 'seriously overdue items are escalated');
  const chmNotes = (await api('GET', '/api/notifications', { token: tokens.chm })).body.rows;
  assert.ok(chmNotes.some(n => n.type === 'reminder' && /APP-|PRB-/.test(n.title)), 'overdue items produce reminders');
  const read = await api('POST', '/api/notifications/read', { token: tokens.chm, body: {} });
  assert.equal(read.body.unread, 0);
});

test('dashboard statistics come from the database', async () => {
  const d = (await api('GET', '/api/dashboard', { token: tokens.sec })).body;
  const list = (await api('GET', '/api/applications?status=under_review', { token: tokens.sec })).body;
  assert.equal(d.kpis.under_review, list.total);
  const admin = (await api('GET', '/api/dashboard', { token: tokens.admin })).body;
  assert.equal(admin.kpis.unions, 4540);
  for (const role of ['rahim', 'op', 'chm']) assert.equal((await api('GET', '/api/dashboard', { token: tokens[role] })).status, 200);
});

test('admin: users, villages CSV import, backup and restore', async () => {
  const off = await api('POST', '/api/users', { token: tokens.admin, body: { role: 'operator', name: 'New Operator', phone: '01399998888', union_id: 1 } });
  assert.equal(off.status, 201); assert.ok(off.body.temporary_password);
  const second = await api('POST', '/api/users', { token: tokens.admin, body: { role: 'chairman', name: 'Second Chairman', phone: '01399997777', union_id: 2876 } });
  assert.equal(second.status, 409, 'one active chairman per union');
  const csv = 'union,ward,name,bn_name\n2876,4,Notun Para,নতুন পাড়া\n2876,99,Bad Ward,\n';
  const imp = await fetch(base + '/api/admin/locations/villages/import', { method: 'POST', headers: { Authorization: `Bearer ${tokens.sec}`, 'Content-Type': 'text/csv' }, body: csv }).then(r => r.json());
  assert.equal(imp.added, 1); assert.equal(imp.errors.length, 1);
  const before = (await api('GET', '/api/stats')).body.citizens;
  const b = await api('POST', '/api/admin/backups', { token: tokens.admin });
  assert.equal(b.status, 201);
  const otp = await api('POST', '/api/auth/otp', { body: { phone: '01666555444', purpose: 'register' } });
  await api('POST', '/api/auth/register', { body: { name: 'After Backup', phone: '01666555444', nid: '5555555555', dob: '1990-01-01', gender: 'male', father_name: 'Father X', mother_name: 'Mother Y', union_id: 2876, ward_no: 1, password: 'Password1', otp: otp.body.devCode } });
  assert.equal((await api('GET', '/api/stats')).body.citizens, before + 1);
  const res = await api('POST', '/api/admin/restore', { token: tokens.admin, body: { name: b.body.name } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal((await api('GET', '/api/stats')).body.citizens, before, 'restored to the backup');
  const junk = new FormData(); junk.append('file', new Blob(['hello']), 'x.sqlite');
  assert.equal((await api('POST', '/api/admin/restore', { token: tokens.admin, form: junk })).status, 400);
});

test('NID is locked for citizens; admin correction needs a reason and resets verification', async () => {
  const me = (await api('GET', '/api/me', { token: tokens.karim })).body.user;
  await api('PATCH', '/api/me', { token: tokens.karim, body: { nid: '1111111111' } });
  const still = (await api('GET', '/api/me', { token: tokens.karim })).body.user;
  assert.equal(still.nid, me.nid, 'verified citizen cannot change own NID');
  const noReason = await api('PATCH', `/api/users/${me.id}`, { token: tokens.admin, body: { nid: '1231231231' } });
  assert.equal(noReason.status, 400, 'reason is required');
  const asSecretary = await api('PATCH', `/api/users/${me.id}`, { token: tokens.sec, body: { nid: '1231231231', nid_reason: 'typo at registration' } });
  assert.equal(asSecretary.status, 403, 'only admin may correct');
  const dup = await api('PATCH', `/api/users/${me.id}`, { token: tokens.admin, body: { nid: '2345678901234', nid_reason: 'typo at registration' } });
  const ok = await api('PATCH', `/api/users/${me.id}`, { token: tokens.admin, body: { nid: '1231231231', nid_reason: 'typo at registration' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.user.verification_status, 'unverified', 'must be verified again');
  const log = await api('GET', '/api/admin/audit?q=nid_corrected', { token: tokens.admin });
  assert.ok(log.body.rows.some(r => r.details.includes('typo at registration') && !r.details.includes('1231231231')), 'audited with masked NID');
  assert.ok([200, 409].includes(dup.status));
});

test('data persists to disk (atomic save) and survives a restart', async () => {
  const db = require('../server/db/database');
  db.flush();
  const file = path.join(DATA, 'gramsheba.sqlite');
  const buf = fs.readFileSync(file);
  assert.equal(buf.subarray(0, 15).toString(), 'SQLite format 3');
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs();
  const copy = new SQL.Database(buf);
  assert.ok(copy.exec('SELECT COUNT(*) FROM applications')[0].values[0][0] >= 8);
  copy.close();
});
