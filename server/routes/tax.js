// Holding tax: holdings register, yearly assessments, payments (sandbox online / recorded office cash), receipts.
// Online payments run in SANDBOX mode only — no real money moves and receipts are clearly labelled.
const express = require('express');
const db = require('../db/database');
const notify = require('../services/notify');
const { nextNumber, randomCode, audit } = require('../services/core');
const v = require('../lib/validate');
const { wrap, fail, now, page } = require('../lib/http');
const { required, roles, needsUnion } = require('../middleware/auth');
const { unionPath } = require('../db/geo');
const { unionFilter, sameUnion, village } = require('./helpers');

const r = express.Router();
r.use(required, needsUnion);
const STAFF = ['operator', 'secretary', 'chairman', 'admin'];
const FY = /^20\d{2}-20\d{2}$/;
const fy = s => { const x = v.str(s, { label: 'Fiscal year', required: true, max: 9 }); if (!FY.test(x) || Number(x.slice(5)) !== Number(x.slice(0, 4)) + 1) fail(400, 'Fiscal year must look like 2026-2027', 'অর্থবছর 2026-2027 আকারে লিখুন'); return x; };
const ONLINE = ['bkash', 'nagad', 'card'];

function holdingFor(req, id) {
  const h = db.get('SELECT * FROM holdings WHERE id = ?', [Number(id)]);
  if (!h) fail(404, 'Holding not found', 'হোল্ডিং পাওয়া যায়নি');
  if (req.user.role === 'citizen' ? h.owner_id !== req.user.id : !sameUnion(req.user, h.union_id)) fail(404, 'Holding not found', 'হোল্ডিং পাওয়া যায়নি');
  return h;
}
const assessmentFor = (req, id) => {
  const a = db.get('SELECT * FROM tax_assessments WHERE id = ?', [Number(id)]);
  if (!a) fail(404, 'Tax bill not found', 'ট্যাক্স বিল পাওয়া যায়নি');
  holdingFor(req, a.holding_id);
  return a;
};

r.get('/holdings', wrap((req, res) => {
  const u = req.user;
  const where = ['1=1']; const params = [];
  if (u.role === 'citizen') { where.push('h.owner_id = ?'); params.push(u.id); }
  else { const f = unionFilter(u, 'h.union_id', req.query.union_id); where.push('1=1' + f.sql); params.push(...f.params); }
  if (req.query.ward) { where.push('h.ward_no = ?'); params.push(Number(req.query.ward)); }
  if (req.query.q) { const q = `%${String(req.query.q).trim()}%`; where.push('(h.holding_no LIKE ? OR h.owner_name LIKE ? OR h.owner_phone LIKE ?)'); params.push(q, q, q); }
  const rows = db.all(`SELECT h.*, vl.name AS village_name, vl.bn_name AS village_bn,
      (SELECT COUNT(*) FROM tax_assessments t WHERE t.holding_id = h.id AND t.status = 'unpaid') AS unpaid_bills,
      (SELECT COALESCE(SUM(amount),0) FROM tax_assessments t WHERE t.holding_id = h.id AND t.status = 'unpaid') AS due_amount
    FROM holdings h LEFT JOIN villages vl ON vl.id = h.village_id WHERE ${where.join(' AND ')} ORDER BY h.ward_no, h.holding_no LIMIT 500`, params);
  res.json(rows);
}));

r.post('/holdings', roles('operator', 'secretary', 'admin'), wrap((req, res) => {
  const b = req.body; const u = req.user;
  const unionId = u.role === 'admin' ? v.int(b.union_id, { label: 'Union', min: 1, required: true }) : u.union_id;
  const union = db.get('SELECT id, ward_count FROM unions WHERE id = ?', [unionId]);
  if (!union) fail(400, 'Select a valid Union Parishad', 'সঠিক ইউনিয়ন পরিষদ নির্বাচন করুন');
  const d = {
    holding_no: v.str(b.holding_no, { label: 'Holding number', labelBn: 'হোল্ডিং নম্বর', min: 1, max: 30, required: true }).toUpperCase(),
    ward_no: v.int(b.ward_no, { label: 'Ward', min: 1, max: union.ward_count, required: true }),
    village_id: b.village_id ? v.int(b.village_id, { label: 'Village', min: 1 }) : null,
    owner_name: v.str(b.owner_name, { label: "Owner's name", labelBn: 'মালিকের নাম', min: 3, max: 80, required: true }),
    owner_phone: v.phone(b.owner_phone, false),
    property_type: v.oneOf(b.property_type || 'residential', ['residential', 'commercial', 'mixed', 'other'], 'Property type'),
    address: v.str(b.address, { label: 'Address', max: 200 }),
    annual_tax: v.money(b.annual_tax, 'Annual tax')
  };
  if (d.village_id && !db.get('SELECT id FROM villages WHERE id=? AND union_id=? AND ward_no=?', [d.village_id, unionId, d.ward_no])) fail(400, 'The selected village is not in this ward', 'নির্বাচিত গ্রামটি এই ওয়ার্ডে নেই');
  if (db.get('SELECT id FROM holdings WHERE union_id = ? AND holding_no = ?', [unionId, d.holding_no])) fail(409, 'This holding number already exists in this Union', 'এই হোল্ডিং নম্বর এই ইউনিয়নে আগেই আছে');
  // Link to a registered citizen with the same phone number, if any.
  const owner = d.owner_phone ? db.get("SELECT id FROM users WHERE phone = ? AND role = 'citizen'", [d.owner_phone]) : null;
  const id = db.run(`INSERT INTO holdings (holding_no, union_id, ward_no, village_id, owner_id, owner_name, owner_phone, property_type, address, annual_tax, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [d.holding_no, unionId, d.ward_no, d.village_id, owner ? owner.id : null, d.owner_name, d.owner_phone, d.property_type, d.address, d.annual_tax, u.id, now()]).id;
  audit(req, 'holding.create', 'holding', d.holding_no, { annual_tax: d.annual_tax });
  res.status(201).json(db.get('SELECT * FROM holdings WHERE id = ?', [id]));
}));

r.patch('/holdings/:id', roles('operator', 'secretary', 'admin'), wrap((req, res) => {
  const h = holdingFor(req, req.params.id);
  const set = {};
  if (req.body.annual_tax !== undefined) set.annual_tax = v.money(req.body.annual_tax, 'Annual tax');
  if (req.body.owner_name !== undefined) set.owner_name = v.str(req.body.owner_name, { label: "Owner's name", min: 3, max: 80, required: true });
  if (req.body.owner_phone !== undefined) { set.owner_phone = v.phone(req.body.owner_phone, false); const o = set.owner_phone ? db.get("SELECT id FROM users WHERE phone = ? AND role='citizen'", [set.owner_phone]) : null; set.owner_id = o ? o.id : null; }
  if (req.body.status !== undefined) set.status = v.oneOf(req.body.status, ['active', 'inactive'], 'Status');
  const keys = Object.keys(set);
  if (keys.length) db.run(`UPDATE holdings SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map(k => set[k]), h.id]);
  audit(req, 'holding.update', 'holding', h.holding_no, set);
  res.json(db.get('SELECT * FROM holdings WHERE id = ?', [h.id]));
}));

r.get('/holdings/:id', wrap((req, res) => {
  const h = holdingFor(req, req.params.id);
  const bills = db.all('SELECT * FROM tax_assessments WHERE holding_id = ? ORDER BY fiscal_year DESC', [h.id]);
  const payments = db.all(`SELECT p.*, t.fiscal_year FROM payments p JOIN tax_assessments t ON t.id = p.assessment_id WHERE t.holding_id = ? ORDER BY p.id DESC`, [h.id]);
  res.json({ holding: { ...h, village: village(h.village_id) }, bills, payments, location: unionPath(h.union_id) });
}));

r.post('/holdings/:id/assessments', roles('operator', 'secretary', 'admin'), wrap((req, res) => {
  const h = holdingFor(req, req.params.id);
  const year = fy(req.body.fiscal_year);
  const amount = req.body.amount ? v.money(req.body.amount) : h.annual_tax;
  const due = v.date(req.body.due_date, { label: 'Due date' });
  if (db.get('SELECT id FROM tax_assessments WHERE holding_id = ? AND fiscal_year = ?', [h.id, year])) fail(409, 'A bill for this fiscal year already exists', 'এই অর্থবছরের বিল আগেই তৈরি হয়েছে');
  const id = db.run('INSERT INTO tax_assessments (holding_id, fiscal_year, amount, due_date, created_by, created_at) VALUES (?,?,?,?,?,?)', [h.id, year, amount, due, req.user.id, now()]).id;
  audit(req, 'tax.assess', 'holding', h.holding_no, { fiscal_year: year, amount });
  if (h.owner_id) notify.user(h.owner_id, { type: 'tax', link: '/app/tax', title: { en: `Holding tax bill ${year}`, bn: `হোল্ডিং ট্যাক্স বিল ${year}` }, body: { en: `Holding ${h.holding_no}: ৳${amount}${due ? `, due ${due}` : ''}.`, bn: `হোল্ডিং ${h.holding_no}: ৳${amount}${due ? `, পরিশোধের শেষ তারিখ ${due}` : ''}।` } }, { sms: true });
  res.status(201).json({ id });
}));

// Create bills for every active holding of the union that does not yet have one for the year.
r.post('/assess-bulk', roles('secretary', 'admin'), wrap((req, res) => {
  const year = fy(req.body.fiscal_year);
  const due = v.date(req.body.due_date, { label: 'Due date' });
  const unionId = req.user.role === 'admin' ? v.int(req.body.union_id, { label: 'Union', min: 1, required: true }) : req.user.union_id;
  const holdings = db.all("SELECT * FROM holdings WHERE union_id = ? AND status = 'active' AND id NOT IN (SELECT holding_id FROM tax_assessments WHERE fiscal_year = ?)", [unionId, year]);
  db.tx(() => holdings.forEach(h => db.run('INSERT INTO tax_assessments (holding_id, fiscal_year, amount, due_date, created_by, created_at) VALUES (?,?,?,?,?,?)', [h.id, year, h.annual_tax, due, req.user.id, now()])));
  holdings.filter(h => h.owner_id).forEach(h => notify.user(h.owner_id, { type: 'tax', link: '/app/tax', title: { en: `Holding tax bill ${year}`, bn: `হোল্ডিং ট্যাক্স বিল ${year}` }, body: { en: `Holding ${h.holding_no}: ৳${h.annual_tax}.`, bn: `হোল্ডিং ${h.holding_no}: ৳${h.annual_tax}।` } }));
  audit(req, 'tax.assess_bulk', 'union', unionId, { fiscal_year: year, created: holdings.length });
  res.json({ created: holdings.length });
}));

// Citizen starts an online (sandbox) payment.
r.post('/assessments/:id/pay', roles('citizen'), wrap((req, res) => {
  const a = assessmentFor(req, req.params.id);
  if (a.status !== 'unpaid') fail(409, 'This bill is already settled', 'এই বিল ইতিমধ্যে পরিশোধিত');
  const method = v.oneOf(req.body.method, ONLINE, 'Payment method');
  db.run("UPDATE payments SET status = 'cancelled' WHERE assessment_id = ? AND status = 'pending'", [a.id]);
  const id = db.run("INSERT INTO payments (assessment_id, amount, method, mode, status, txn_ref, payer_id, created_at) VALUES (?,?,?,'sandbox','pending',?,?,?)",
    [a.id, a.amount, method, 'SBX-' + randomCode(10), req.user.id, now()]).id;
  audit(req, 'payment.start', 'payment', id, { method, mode: 'sandbox' });
  res.status(201).json(db.get('SELECT * FROM payments WHERE id = ?', [id]));
}));

// Sandbox gateway result (simulated). In production this would be the gateway's signed callback.
r.post('/payments/:id/sandbox', roles('citizen'), wrap((req, res) => {
  const p = db.get('SELECT * FROM payments WHERE id = ?', [Number(req.params.id)]);
  if (!p || p.payer_id !== req.user.id) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
  if (p.status !== 'pending' || p.mode !== 'sandbox') fail(409, 'This payment is already finished', 'এই পেমেন্ট ইতিমধ্যে সম্পন্ন');
  const result = v.oneOf(req.body.result, ['success', 'failed', 'cancelled'], 'Result');
  const t = now();
  db.tx(() => {
    db.run('UPDATE payments SET status = ?, completed_at = ?, receipt_no = ? WHERE id = ?', [result, t, result === 'success' ? nextNumber('SBX-RCPT') : null, p.id]);
    if (result === 'success') db.run("UPDATE tax_assessments SET status = 'paid', paid_at = ? WHERE id = ?", [t, p.assessment_id]);
  });
  audit(req, `payment.sandbox_${result}`, 'payment', p.id);
  res.json(db.get('SELECT * FROM payments WHERE id = ?', [p.id]));
}));

// Office staff record a real cash payment received at the Union Parishad counter.
r.post('/assessments/:id/cash', roles('operator', 'secretary'), wrap((req, res) => {
  const a = assessmentFor(req, req.params.id);
  if (a.status !== 'unpaid') fail(409, 'This bill is already settled', 'এই বিল ইতিমধ্যে পরিশোধিত');
  const t = now();
  const id = db.tx(() => {
    const pid = db.run("INSERT INTO payments (assessment_id, amount, method, mode, status, txn_ref, receipt_no, recorded_by, payer_id, created_at, completed_at) VALUES (?,?,'cash','office','success',?,?,?,?,?,?)",
      [a.id, a.amount, v.str(req.body.reference, { label: 'Reference', max: 60 }), nextNumber('RCPT'), req.user.id, db.value('SELECT owner_id FROM holdings WHERE id = ?', [a.holding_id]), t, t]).id;
    db.run("UPDATE tax_assessments SET status = 'paid', paid_at = ? WHERE id = ?", [t, a.id]);
    return pid;
  });
  audit(req, 'payment.cash_recorded', 'payment', id, { amount: a.amount });
  const h = db.get('SELECT owner_id, holding_no FROM holdings WHERE id = ?', [a.holding_id]);
  if (h.owner_id) notify.user(h.owner_id, { type: 'tax', link: `/app/tax/receipt/${id}`, title: { en: 'Holding tax payment received', bn: 'হোল্ডিং ট্যাক্স পরিশোধ গৃহীত' }, body: { en: `৳${a.amount} for ${a.fiscal_year}, holding ${h.holding_no}.`, bn: `${a.fiscal_year} অর্থবছরের ৳${a.amount}, হোল্ডিং ${h.holding_no}।` } }, { sms: true });
  res.status(201).json(db.get('SELECT * FROM payments WHERE id = ?', [id]));
}));

r.get('/payments', wrap((req, res) => {
  const u = req.user; const { limit, offset } = page(req, 200);
  const where = ['1=1']; const params = [];
  if (u.role === 'citizen') { where.push('h.owner_id = ?'); params.push(u.id); }
  else { const f = unionFilter(u, 'h.union_id', req.query.union_id); where.push('1=1' + f.sql); params.push(...f.params); }
  if (req.query.status) { where.push('p.status = ?'); params.push(String(req.query.status)); }
  if (req.query.mode) { where.push('p.mode = ?'); params.push(String(req.query.mode)); }
  const rows = db.all(`SELECT p.*, t.fiscal_year, h.holding_no, h.owner_name, rb.name AS recorded_by_name FROM payments p JOIN tax_assessments t ON t.id = p.assessment_id
    JOIN holdings h ON h.id = t.holding_id LEFT JOIN users rb ON rb.id = p.recorded_by WHERE ${where.join(' AND ')} ORDER BY p.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  res.json(rows);
}));

r.get('/payments/:id', wrap((req, res) => {
  const p = db.get(`SELECT p.*, t.fiscal_year, t.holding_id, rb.name AS recorded_by_name FROM payments p JOIN tax_assessments t ON t.id = p.assessment_id LEFT JOIN users rb ON rb.id = p.recorded_by WHERE p.id = ?`, [Number(req.params.id)]);
  if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
  const h = holdingFor(req, p.holding_id);
  res.json({ payment: p, holding: { ...h, village: village(h.village_id) }, location: unionPath(h.union_id) });
}));

module.exports = r;
