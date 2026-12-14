// First-run data. With SEED_DEMO=true (default) a complete demo Union Parishad is created so every
// role and workflow can be tried immediately. With SEED_DEMO=false only one administrator is created.
// Demo villages and people are SAMPLE DATA (clearly fictional) — replace them for real use.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('./database');
const { nextNumber, randomCode } = require('../services/core');

const DEMO_UNION = 2876; // Pubail Union, Gazipur Sadar, Gazipur, Dhaka (from the bundled BBS dataset)
const SECOND_UNION = 1; // Subil Union, Debidwar, Cumilla, Chattogram — shows that officials only see their own union
const iso = (daysAgo, hours = 0) => new Date(Date.now() - daysAgo * 864e5 + hours * 3600e3).toISOString();

// Minimal valid one-page PDF used as a sample supporting document.
function samplePdf(text) {
  const content = `BT /F1 18 Tf 72 720 Td (${text.replace(/[()\\]/g, '')}) Tj ET BT /F1 11 Tf 72 690 Td (GramSheba demo document - not a real record) Tj ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const offsets = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
function addDoc(ownerType, ownerId, label, userId, created) {
  const sub = ownerType === 'application' ? 'applications' : 'verification';
  const dir = path.join(config.UPLOAD_DIR, sub); fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomBytes(16).toString('hex') + '.pdf';
  const buf = samplePdf(label);
  fs.writeFileSync(path.join(dir, name), buf);
  db.run('INSERT INTO documents (owner_type, owner_id, doc_type, original_name, stored_name, mime, size, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [ownerType, ownerId, 'supporting', `${label.replace(/[^\w ]/g, '').replace(/ /g, '_')}.pdf`, name, 'application/pdf', buf.length, userId, created]);
}

function user(d) {
  return db.run(`INSERT INTO users (role, name, name_bn, phone, email, password_hash, nid, dob, gender, father_name, mother_name, union_id, ward_no, village_id,
      address_line, verification_status, verified_at, verified_by, lang, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  [d.role, d.name, d.name_bn || null, d.phone, d.email || null, bcrypt.hashSync(d.password, 10), d.nid || null, d.dob || null, d.gender || null,
    d.father_name || null, d.mother_name || null, d.union_id || null, d.ward_no || null, d.village_id || null, d.address_line || null,
    d.verification_status || 'unverified', d.verified_at || null, d.verified_by || null, d.lang || 'bn', d.created_at || iso(60), iso(1)]).id;
}

function app(citizen, service, data, status, events, extra = {}) {
  const created = events[0][2];
  const id = db.run(`INSERT INTO applications (tracking_no, service, citizen_id, created_by, union_id, ward_no, village_id, applicant_name, data, status, due_at,
      submitted_at, verified_at, decided_at, completed_at, certificate_no, verify_code, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  [nextNumber('APP'), service, citizen.id, extra.created_by || citizen.id, citizen.union_id, citizen.ward_no, citizen.village_id, citizen.name, JSON.stringify(data), status,
    extra.due_at || null, extra.submitted_at || null, extra.verified_at || null, extra.decided_at || null, extra.completed_at || null,
    ['approved', 'completed'].includes(status) ? nextNumber('GSC') : null, ['approved', 'completed'].includes(status) ? randomCode(8) : null,
    created, events[events.length - 1][2]]).id;
  let from = null;
  for (const [action, to, at, actor, remarks] of events) {
    db.run('INSERT INTO application_events (application_id, from_status, to_status, action, remarks, actor_id, actor_role, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [id, from, to, action, remarks || null, actor ? actor.id : null, actor ? actor.role : 'system', at]);
    from = to;
  }
  if (status !== 'draft') addDoc('application', id, `Supporting document ${service}`, citizen.id, created);
  return id;
}

function demo() {
  const P = (r, extra) => ({ role: r, password: { admin: 'Admin@1234', secretary: 'Secretary@1234', chairman: 'Chairman@1234', operator: 'Operator@1234', citizen: 'Citizen@1234' }[r], ...extra });
  const now = new Date().toISOString();
  const villages = {};
  [[1, 'Uttarpara', 'উত্তরপাড়া'], [2, 'Dakshinpara', 'দক্ষিণপাড়া'], [3, 'Purbapara', 'পূর্বপাড়া'], [3, 'Madhyapara', 'মধ্যপাড়া'], [5, 'Paschimpara', 'পশ্চিমপাড়া'], [7, 'Bazar Para', 'বাজারপাড়া']]
    .forEach(([w, n, bn]) => { villages[n] = db.run('INSERT INTO villages (union_id, ward_no, name, bn_name, created_at) VALUES (?,?,?,?,?)', [DEMO_UNION, w, n, bn, now]).id; });

  const admin = { id: user(P('admin', { name: 'System Administrator', phone: '01700000001', email: 'admin@gramsheba.local', lang: 'en' })), role: 'admin' };
  const sec = { id: user(P('secretary', { name: 'Kamal Hossain', name_bn: 'কামাল হোসেন', phone: '01700000002', email: 'secretary@gramsheba.local', union_id: DEMO_UNION })), role: 'secretary' };
  const chm = { id: user(P('chairman', { name: 'Abdul Mannan', name_bn: 'আব্দুল মান্নান', phone: '01700000004', email: 'chairman@gramsheba.local', union_id: DEMO_UNION })), role: 'chairman' };
  const op = { id: user(P('operator', { name: 'Nasrin Akter', name_bn: 'নাসরিন আক্তার', phone: '01700000005', email: 'operator@gramsheba.local', union_id: DEMO_UNION })), role: 'operator' };
  user(P('secretary', { name: 'Shahidul Islam', phone: '01700000012', union_id: SECOND_UNION, email: 'secretary.subil@gramsheba.local' }));
  user(P('chairman', { name: 'Mizanur Rahman', phone: '01700000014', union_id: SECOND_UNION }));

  const rahim = { id: user(P('citizen', { name: 'Rahim Uddin', name_bn: 'রহিম উদ্দিন', phone: '01700000003', email: 'rahim@example.com', nid: '1990123456789', dob: '1990-04-12', gender: 'male', father_name: 'Karim Uddin', mother_name: 'Rokeya Begum', union_id: DEMO_UNION, ward_no: 3, village_id: villages.Purbapara, address_line: 'House 12, Purbapara Road', verification_status: 'verified', verified_at: iso(40), verified_by: sec.id, created_at: iso(45) })) };
  Object.assign(rahim, { role: 'citizen', name: 'Rahim Uddin', union_id: DEMO_UNION, ward_no: 3, village_id: villages.Purbapara });
  const karim = { id: user(P('citizen', { name: 'Karim Mia', name_bn: 'করিম মিয়া', phone: '01700000007', nid: '8712345678', dob: '1987-09-01', gender: 'male', father_name: 'Rashid Mia', mother_name: 'Amena Khatun', union_id: DEMO_UNION, ward_no: 5, village_id: villages.Paschimpara, verification_status: 'verified', verified_at: iso(30), verified_by: sec.id, created_at: iso(35) })) };
  Object.assign(karim, { role: 'citizen', name: 'Karim Mia', union_id: DEMO_UNION, ward_no: 5, village_id: villages.Paschimpara });
  const fatema = user(P('citizen', { name: 'Fatema Begum', name_bn: 'ফাতেমা বেগম', phone: '01700000006', nid: '19951234567890123', dob: '1995-02-20', gender: 'female', father_name: 'Abul Kashem', mother_name: 'Hasina Begum', union_id: DEMO_UNION, ward_no: 1, village_id: villages.Uttarpara, verification_status: 'pending', created_at: iso(3) }));
  [[rahim.id, iso(41), 'verified', sec.id, iso(40)], [karim.id, iso(31), 'verified', sec.id, iso(30)], [fatema, iso(2), 'pending', null, null]].forEach(([uid, at, st, by, rv]) => {
    const vid = db.run('INSERT INTO verification_requests (user_id, nid, status, remarks, reviewed_by, reviewed_at, created_at) VALUES (?,?,?,?,?,?,?)',
      [uid, db.value('SELECT nid FROM users WHERE id = ?', [uid]), st, st === 'verified' ? 'NID copy matches the entered details' : null, by, rv, at]).id;
    addDoc('verification', vid, 'NID copy front', uid, at);
  });

  const H = 3600e3; const due = h => new Date(Date.now() + h * H).toISOString();
  // 1. Completed birth certificate
  app(rahim, 'birth', { child_name: 'Ayesha Rahman', child_name_bn: 'আয়েশা রহমান', dob: '2026-08-14', gender: 'female', birth_place: 'Upazila Health Complex, Gazipur Sadar', father_name: 'Rahim Uddin', father_nid: '1990123456789', mother_name: 'Salma Akter' }, 'completed', [
    ['create', 'draft', iso(20)], ['submit', 'submitted', iso(20, 1), rahim], ['check', 'pending_verification', iso(19), op, 'Hospital record and parents\' NID attached'],
    ['review', 'under_review', iso(18), sec], ['verify', 'verified', iso(18, 2), sec, 'Birth record matches hospital register'], ['forward', 'awaiting_chairman', iso(18, 2), null, 'Forwarded to UP Chairman automatically'],
    ['approve', 'approved', iso(17), chm], ['complete', 'completed', iso(16), op, 'Certificate printed and handed over']], { submitted_at: iso(20, 1), verified_at: iso(18, 2), decided_at: iso(17), completed_at: iso(16) });
  // 2. Character certificate waiting for the Chairman (on time)
  app(rahim, 'character', { purpose: 'job', years_resident: 30, father_name: 'Karim Uddin', note: 'Required for a private sector job application' }, 'awaiting_chairman', [
    ['create', 'draft', iso(3)], ['submit', 'submitted', iso(3, 1), rahim], ['check', 'pending_verification', iso(2), op], ['review', 'under_review', iso(1, -4), sec],
    ['verify', 'verified', iso(1, -2), sec, 'Resident for 30+ years; no complaints on record'], ['forward', 'awaiting_chairman', iso(1, -2), null, 'Forwarded to UP Chairman automatically']], { submitted_at: iso(3, 1), verified_at: iso(1, -2), due_at: due(22) });
  // 3. Overdue at the Chairman stage (shows reminders / escalation)
  app(karim, 'relationship', { related_name: 'Rashid Mia', related_nid: '5512345678', relation: 'father', purpose: 'Land registration' }, 'awaiting_chairman', [
    ['create', 'draft', iso(8)], ['submit', 'submitted', iso(8, 1), karim], ['check', 'pending_verification', iso(7), op], ['review', 'under_review', iso(6), sec],
    ['verify', 'verified', iso(5), sec, 'Relationship confirmed with family records'], ['forward', 'awaiting_chairman', iso(5), null, 'Forwarded to UP Chairman automatically']], { submitted_at: iso(8, 1), verified_at: iso(5), due_at: due(-60) });
  // 4. New submission waiting for document check
  app(karim, 'character', { purpose: 'passport', years_resident: 12, father_name: 'Rashid Mia' }, 'submitted', [['create', 'draft', iso(0.3)], ['submit', 'submitted', iso(0.25), karim]], { submitted_at: iso(0.25), due_at: due(18) });
  // 5. Under review by the Secretary
  app(karim, 'birth', { child_name: 'Tanvir Mia', child_name_bn: 'তানভীর মিয়া', dob: '2026-10-02', gender: 'male', birth_place: 'Home delivery, Paschimpara', father_name: 'Karim Mia', mother_name: 'Rehana Begum' }, 'under_review', [
    ['create', 'draft', iso(2)], ['submit', 'submitted', iso(2, 1), karim], ['check', 'pending_verification', iso(1.5), op], ['review', 'under_review', iso(1), sec]], { submitted_at: iso(2, 1), due_at: due(48) });
  // 6. Returned for correction
  app(karim, 'death', { deceased_name: 'Sufia Khatun', date_of_death: '2026-11-20', place_of_death: 'Paschimpara', father_or_spouse: 'Late Abdul Jalil', relation: 'Grandson' }, 'returned', [
    ['create', 'draft', iso(6)], ['submit', 'submitted', iso(6, 1), karim], ['check', 'pending_verification', iso(5), op], ['review', 'under_review', iso(4), sec],
    ['return', 'returned', iso(4, 3), sec, 'Please upload the graveyard committee certificate or a doctor\'s death note.']], { submitted_at: iso(6, 1) });
  // 7. Rejected
  app(rahim, 'relationship', { related_name: 'Unknown person', relation: 'other', purpose: 'Bank account' }, 'rejected', [
    ['create', 'draft', iso(12)], ['submit', 'submitted', iso(12, 1), rahim], ['check', 'pending_verification', iso(11), op], ['review', 'under_review', iso(11, 3), sec],
    ['verify', 'verified', iso(10), sec], ['forward', 'awaiting_chairman', iso(10), null, 'Forwarded to UP Chairman automatically'],
    ['reject', 'rejected', iso(9), chm, 'The relationship could not be established from the documents provided.']], { submitted_at: iso(12, 1), verified_at: iso(10), decided_at: iso(9) });
  // 8. Draft
  app(rahim, 'character', { purpose: 'education', years_resident: 30, father_name: 'Karim Uddin' }, 'draft', [['create', 'draft', iso(0.5)]]);

  // Union problems
  const prob = (d, updates) => {
    const pid = db.run(`INSERT INTO problems (tracking_no, reporter_id, reporter_name, reporter_phone, union_id, ward_no, village_id, category, title, description, location_text,
        priority, status, progress, upvotes, due_at, resolved_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [nextNumber('PRB', 5), d.reporter_id || null, d.reporter_name, d.reporter_phone, d.union_id || DEMO_UNION, d.ward_no, d.village_id || null, d.category, d.title, d.description, d.location_text,
      d.priority, d.status, d.progress, d.upvotes, d.due_at, d.status === 'resolved' ? updates[updates.length - 1][3] : null, updates[0][3], updates[updates.length - 1][3]]).id;
    updates.forEach(([st, pg, remark, at, actor]) => db.run('INSERT INTO problem_updates (problem_id, status, progress, remark, actor_id, actor_name, actor_role, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [pid, st, pg, remark, actor ? actor.id : d.reporter_id || null, actor ? actor.name : d.reporter_name, actor ? actor.role : 'citizen', at]));
  };
  const secA = { ...sec, name: 'Kamal Hossain' }; const chmA = { ...chm, name: 'Abdul Mannan' };
  prob({ reporter_id: rahim.id, reporter_name: 'Rahim Uddin', reporter_phone: '01700000003', ward_no: 3, village_id: villages.Purbapara, category: 'road', title: 'Broken road between Purbapara and the primary school', description: 'About 300 metres of the road is broken with deep potholes. Rickshaws and school children face serious difficulty, especially after rain.', location_text: 'Purbapara to Govt. Primary School', priority: 'high', status: 'in_progress', progress: 65, upvotes: 24, due_at: due(30) }, [
    ['submitted', 0, 'Problem reported. The Union Parishad has been notified.', iso(14)], ['acknowledged', 10, 'Site inspected by the ward member. Estimate being prepared.', iso(12), secA],
    ['in_progress', 40, 'Brick and sand delivered. Work started from the school side.', iso(7), chmA], ['in_progress', 65, 'Two-thirds of the road has been repaired. Remaining part will be finished this week.', iso(1), chmA]]);
  prob({ reporter_name: 'Anowar Hossain', reporter_phone: '01812345678', ward_no: 7, village_id: villages['Bazar Para'], category: 'drainage', title: 'Blocked drain causes waterlogging at the bazar', description: 'The main drain beside the bazar is blocked with waste. Water stays on the road for days after rain and shops get flooded.', location_text: 'Pubail Bazar, east side', priority: 'normal', status: 'resolved', progress: 100, upvotes: 41, due_at: null }, [
    ['submitted', 0, 'Problem reported. The Union Parishad has been notified.', iso(25)], ['in_progress', 50, 'Cleaning crew assigned; half of the drain cleared.', iso(20), secA], ['resolved', 100, 'Drain fully cleared and a waste bin installed at the bazar.', iso(15), chmA]]);
  prob({ reporter_name: 'Shirin Akter', reporter_phone: '01912345678', ward_no: 1, village_id: villages.Uttarpara, category: 'electricity', title: 'Street lights not working on the mosque road', description: 'Four street lights on the mosque road have not worked for two weeks. The road is completely dark at night and unsafe for women and elderly people.', location_text: 'Uttarpara Jame Mosque road', priority: 'normal', status: 'submitted', progress: 0, upvotes: 9, due_at: due(-30) }, [
    ['submitted', 0, 'Problem reported. The Union Parishad has been notified.', iso(8.5)]]);
  prob({ reporter_id: karim.id, reporter_name: 'Karim Mia', reporter_phone: '01700000007', ward_no: 5, village_id: villages.Paschimpara, category: 'water', title: 'Tube-well water has high iron and bad smell', description: 'The community tube-well that serves about 40 families now gives yellow water with a strong smell. People are forced to collect water from far away.', location_text: 'Paschimpara community tube-well', priority: 'urgent', status: 'acknowledged', progress: 15, upvotes: 17, due_at: due(6) }, [
    ['submitted', 0, 'Problem reported. The Union Parishad has been notified.', iso(1)], ['acknowledged', 15, 'Water sample sent to DPHE for testing. Temporary water supply arranged.', iso(0.5), chmA]]);
  prob({ reporter_name: 'Jahangir Alam', reporter_phone: '01711112222', union_id: SECOND_UNION, ward_no: 2, category: 'bridge', title: 'Damaged culvert on the canal road', description: 'The culvert on the canal road has cracked and may collapse. Heavy vehicles still use it every day.', location_text: 'Canal road culvert', priority: 'high', status: 'acknowledged', progress: 10, upvotes: 6, due_at: due(40) }, [
    ['submitted', 0, 'Problem reported. The Union Parishad has been notified.', iso(4)]]);

  // Holding tax
  const hold = (no, ward, village, owner, name, phone, tax) => db.run(`INSERT INTO holdings (holding_no, union_id, ward_no, village_id, owner_id, owner_name, owner_phone, property_type, annual_tax, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,'residential',?,?,?)`, [no, DEMO_UNION, ward, village, owner, name, phone, tax, sec.id, iso(50)]).id;
  const h1 = hold('H-03-118', 3, villages.Purbapara, rahim.id, 'Rahim Uddin', '01700000003', 1250);
  const h2 = hold('H-05-022', 5, villages.Paschimpara, karim.id, 'Karim Mia', '01700000007', 800);
  const h3 = hold('H-07-305', 7, villages['Bazar Para'], null, 'Anowar Hossain', '01812345678', 2400);
  const assess = (h, fy, amt, status, paid) => db.run('INSERT INTO tax_assessments (holding_id, fiscal_year, amount, due_date, status, created_by, created_at, paid_at) VALUES (?,?,?,?,?,?,?,?)', [h, fy, amt, fy === '2026-2027' ? '2027-06-30' : '2026-06-30', status, sec.id, iso(fy === '2026-2027' ? 40 : 300), paid]).id;
  const a1 = assess(h1, '2025-2026', 1250, 'paid', iso(200));
  db.run("INSERT INTO payments (assessment_id, amount, method, mode, status, txn_ref, receipt_no, recorded_by, payer_id, created_at, completed_at) VALUES (?,?,'cash','office','success',?,?,?,?,?,?)", [a1, 1250, 'Counter cash', nextNumber('RCPT'), op.id, rahim.id, iso(200), iso(200)]);
  assess(h1, '2026-2027', 1250, 'unpaid', null);
  assess(h2, '2026-2027', 800, 'unpaid', null);
  const a4 = assess(h3, '2026-2027', 2400, 'paid', iso(10));
  db.run("INSERT INTO payments (assessment_id, amount, method, mode, status, txn_ref, receipt_no, recorded_by, created_at, completed_at) VALUES (?,?,'cash','office','success',?,?,?,?,?)", [a4, 2400, 'Counter cash', nextNumber('RCPT'), sec.id, iso(10), iso(10)]);

  // Notices: active, scheduled, about to expire (already past → auto-expired at startup), archived
  const notice = (scope, unionId, title, body, status, publish, expires, by) => db.run(`INSERT INTO notices (title, body, scope, union_id, status, publish_at, expires_at, archived_at, created_by, updated_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [title, body, scope, unionId, status, publish, expires, status === 'archived' ? iso(5) : null, by, by, publish, publish]);
  notice('national', null, 'Birth registration within 45 days is free', 'Register the birth of every child within 45 days. Registration within this period is free of charge at your Union Parishad. Apply online through GramSheba or visit the UP office.', 'published', iso(10), due(24 * 60), admin.id);
  notice('union', DEMO_UNION, 'Holding tax collection camp — Ward 3 & 5', 'A holding tax collection camp will be held at the Union Parishad office from 10 am to 4 pm. Citizens can also pay online through GramSheba (sandbox demo) or at the counter.', 'published', iso(2), due(24 * 14), sec.id);
  notice('union', DEMO_UNION, 'Free eye camp at the Union Health Centre', 'A free eye check-up camp will be held for elderly citizens. Bring your NID card. Registration at the UP office.', 'published', due(48), due(24 * 10), chm.id);
  notice('union', DEMO_UNION, 'VGF rice distribution list published', 'The VGF beneficiary list for this month has been published at the UP notice board. Objections can be submitted within 3 days.', 'published', iso(9), iso(1), sec.id);
  notice('union', DEMO_UNION, 'Union Parishad monthly meeting', 'The monthly coordination meeting of the Union Parishad was held on the first Sunday of last month.', 'archived', iso(40), iso(30), sec.id);

  // A few in-app notifications so dashboards are not empty
  const n = (uid, type, title, body, link, priority = 'normal', read = false) => db.run('INSERT INTO notifications (user_id, type, title, body, link, priority, read_at, created_at) VALUES (?,?,?,?,?,?,?,?)', [uid, type, title, body, link, priority, read ? iso(0.1) : null, iso(0.2)]);
  n(chm.id, 'task', 'অনুমোদন প্রয়োজন: চারিত্রিক সনদ', 'ইউপি সচিব রহিম উদ্দিনের চারিত্রিক সনদ আবেদন যাচাই করেছেন।', '/app/applications/2', 'high');
  n(chm.id, 'reminder', 'সময়সীমা পেরিয়েছে: সম্পর্ক সনদ', 'করিম মিয়ার সম্পর্ক সনদ আবেদন অনুমোদনের সময়সীমা পেরিয়ে গেছে।', '/app/applications/3', 'high');
  n(sec.id, 'task', 'পরিচয় যাচাই: ফাতেমা বেগম', 'একজন নাগরিক ম্যানুয়াল যাচাইয়ের জন্য এনআইডি কাগজ আপলোড করেছেন।', '/app/verifications/3');
  n(rahim.id, 'application', 'আবেদন যাচাইকৃত — চেয়ারম্যানের অনুমোদনের অপেক্ষায়', 'আপনার চারিত্রিক সনদ আবেদন ইউপি সচিব যাচাই করেছেন।', '/app/applications/2');
  n(karim.id, 'application', 'সংশোধনের জন্য ফেরত', 'মৃত্যু সনদ আবেদন: কবরস্থান কমিটির সনদ বা চিকিৎসকের মৃত্যু সনদ আপলোড করুন।', '/app/applications/6', 'high');

  db.run("INSERT INTO audit_logs (user_id, user_name, action, entity, details, created_at) VALUES (NULL, 'System', 'system.seed_demo', 'system', 'Demo Union Parishad created (Pubail, Gazipur Sadar)', ?)", [now]);
  console.log('[seed] demo data created — see README for demo accounts');
}

function adminOnly() {
  const phone = process.env.ADMIN_PHONE || '01700000001';
  const password = process.env.ADMIN_PASSWORD || ('Gs' + crypto.randomInt(10000000, 99999999) + 'a');
  db.run("INSERT INTO users (role, name, phone, password_hash, must_change_password, lang, created_at) VALUES ('admin',?,?,?,1,'en',?)", [process.env.ADMIN_NAME || 'System Administrator', phone, bcrypt.hashSync(password, 10), new Date().toISOString()]);
  console.log(`[seed] Administrator created. Phone: ${phone}  Password: ${process.env.ADMIN_PASSWORD ? '(from ADMIN_PASSWORD)' : password}  — change it after first login.`);
}

function run() {
  if (db.value('SELECT COUNT(*) FROM users') > 0) return false;
  db.tx(() => (config.SEED_DEMO ? demo() : adminOnly()));
  return true;
}

module.exports = { run };
