// Registration (with SMS OTP), login with lockout, password reset.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const express = require('express');
const config = require('../config');
const db = require('../db/database');
const sms = require('../services/sms');
const notify = require('../services/notify');
const { audit } = require('../services/core');
const v = require('../lib/validate');
const { wrap, fail, now, addHours } = require('../lib/http');
const { sign, USER_FIELDS } = require('../middleware/auth');
const rateLimit = require('../middleware/rateLimit');
const { validateAddress, publicUser } = require('./helpers');

const r = express.Router();
const hashCode = code => crypto.createHmac('sha256', config.JWT_SECRET).update(String(code)).digest('hex');

r.post('/otp', rateLimit({ windowMs: 10 * 60e3, max: 6, key: 'otp' }), wrap((req, res) => {
  const phone = v.phone(req.body.phone);
  const purpose = v.oneOf(req.body.purpose, ['register', 'reset'], 'Purpose');
  const exists = db.get('SELECT id FROM users WHERE phone = ?', [phone]);
  if (purpose === 'register' && exists) fail(409, 'This mobile number is already registered. Please log in.', 'এই মোবাইল নম্বর দিয়ে আগেই নিবন্ধন করা হয়েছে। লগইন করুন।');
  const code = String(crypto.randomInt(100000, 1000000));
  // For password reset we always answer the same way, so the endpoint cannot be used to discover accounts.
  if (purpose === 'register' || exists) {
    db.run('UPDATE otp_codes SET used_at = ? WHERE phone = ? AND purpose = ? AND used_at IS NULL', [now(), phone, purpose]);
    db.run('INSERT INTO otp_codes (phone, purpose, code_hash, expires_at, created_at) VALUES (?,?,?,?,?)', [phone, purpose, hashCode(code), addHours(5 / 60), now()]);
    sms.send(phone, `GramSheba verification code: ${code}. Valid for 5 minutes. Do not share it.`, 'otp');
  }
  const showDemo = config.DEMO_MODE && !sms.configured();
  res.json({ sent: true, sms_configured: sms.configured(), devCode: showDemo && (purpose === 'register' || exists) ? code : undefined, expires_in: 300 });
}));

function checkOtp(phone, purpose, code) {
  const row = db.get('SELECT * FROM otp_codes WHERE phone = ? AND purpose = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1', [phone, purpose]);
  if (!row || row.expires_at < now()) fail(400, 'The code has expired. Request a new one.', 'কোডের মেয়াদ শেষ। নতুন কোড নিন।');
  if (row.attempts >= 5) fail(429, 'Too many wrong attempts. Request a new code.', 'অনেকবার ভুল কোড দেওয়া হয়েছে। নতুন কোড নিন।');
  if (row.code_hash !== hashCode(String(code || '').trim())) {
    db.run('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?', [row.id]);
    fail(400, 'Incorrect verification code', 'যাচাই কোড সঠিক নয়');
  }
  db.run('UPDATE otp_codes SET used_at = ? WHERE id = ?', [now(), row.id]);
}

r.post('/register', rateLimit({ windowMs: 10 * 60e3, max: 10, key: 'register' }), wrap((req, res) => {
  const b = req.body;
  const data = {
    name: v.str(b.name, { label: 'Full name', labelBn: 'পূর্ণ নাম', min: 3, max: 80, required: true }),
    name_bn: v.str(b.name_bn, { label: 'Bangla name', max: 80 }),
    phone: v.phone(b.phone),
    email: v.email(b.email),
    nid: v.nid(b.nid, true),
    dob: v.date(b.dob, { label: 'Date of birth', required: true, past: true }),
    gender: v.oneOf(b.gender, ['male', 'female', 'other'], 'Gender'),
    father_name: v.str(b.father_name, { label: "Father's name", labelBn: 'পিতার নাম', min: 3, max: 80, required: true }),
    mother_name: v.str(b.mother_name, { label: "Mother's name", labelBn: 'মাতার নাম', min: 3, max: 80, required: true }),
    ...validateAddress(b, true)
  };
  const password = v.password(b.password);
  if (db.get('SELECT id FROM users WHERE phone = ?', [data.phone])) fail(409, 'This mobile number is already registered', 'এই মোবাইল নম্বর আগেই নিবন্ধিত');
  if (db.get('SELECT id FROM users WHERE nid = ?', [data.nid])) fail(409, 'This NID is already registered with another account. Contact your Union Parishad if this is a mistake.', 'এই এনআইডি অন্য একটি অ্যাকাউন্টে নিবন্ধিত। ভুল হলে ইউনিয়ন পরিষদে যোগাযোগ করুন।');
  checkOtp(data.phone, 'register', b.otp);
  const id = db.tx(() => db.run(`INSERT INTO users (role, name, name_bn, phone, email, password_hash, nid, dob, gender, father_name, mother_name,
      union_id, ward_no, village_id, address_line, lang, created_at, updated_at) VALUES ('citizen',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  [data.name, data.name_bn, data.phone, data.email, bcrypt.hashSync(password, 10), data.nid, data.dob, data.gender, data.father_name, data.mother_name,
    data.union_id, data.ward_no, data.village_id, data.address_line, b.lang === 'en' ? 'en' : 'bn', now(), now()]).id);
  const user = db.get(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [id]);
  req.user = user;
  audit(req, 'auth.register', 'user', id);
  notify.user(id, {
    type: 'welcome', link: '/app/profile',
    title: { en: 'Welcome to GramSheba', bn: 'গ্রামসেবায় স্বাগতম' },
    body: { en: 'Next step: verify your identity by uploading your NID copy from your profile page.', bn: 'পরবর্তী ধাপ: প্রোফাইল পেজ থেকে এনআইডি কপি আপলোড করে পরিচয় যাচাই করুন।' }
  });
  res.status(201).json({ token: sign(user), user: publicUser(user) });
}));

r.post('/login', rateLimit({ windowMs: 5 * 60e3, max: 20, key: 'login' }), wrap((req, res) => {
  const phone = String(req.body.phone || '').replace(/[\s-]/g, '').replace(/^\+?88/, '');
  const password = String(req.body.password || '');
  const row = db.get('SELECT * FROM users WHERE phone = ?', [phone]);
  const bad = () => fail(401, 'Incorrect mobile number or password', 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়');
  if (!row) bad();
  if (row.locked_until && row.locked_until > now()) fail(429, 'Too many failed attempts. Try again in 15 minutes or reset your password.', 'অনেকবার ভুল চেষ্টা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন বা পাসওয়ার্ড রিসেট করুন।');
  if (!bcrypt.compareSync(password, row.password_hash)) {
    const fails = row.failed_logins + 1;
    db.run('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', [fails >= 5 ? 0 : fails, fails >= 5 ? addHours(0.25) : null, row.id]);
    audit({ user: { id: row.id, name: row.name, union_id: row.union_id }, headers: req.headers, socket: req.socket }, 'auth.login_failed', 'user', row.id);
    bad();
  }
  if (row.status !== 'active') fail(403, 'This account is suspended. Contact your Union Parishad.', 'এই অ্যাকাউন্ট স্থগিত। ইউনিয়ন পরিষদে যোগাযোগ করুন।');
  db.run('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?', [now(), row.id]);
  const user = db.get(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [row.id]);
  req.user = user;
  audit(req, 'auth.login', 'user', row.id);
  res.json({ token: sign(user), user: publicUser(user) });
}));

r.post('/reset', rateLimit({ windowMs: 10 * 60e3, max: 10, key: 'reset' }), wrap((req, res) => {
  const phone = v.phone(req.body.phone);
  const password = v.password(req.body.password);
  const row = db.get('SELECT id, name, union_id FROM users WHERE phone = ?', [phone]);
  if (!row) fail(400, 'Incorrect verification code', 'যাচাই কোড সঠিক নয়');
  checkOtp(phone, 'reset', req.body.otp);
  db.run('UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL, must_change_password = 0, updated_at = ? WHERE id = ?', [bcrypt.hashSync(password, 10), now(), row.id]);
  req.user = row;
  audit(req, 'auth.password_reset', 'user', row.id);
  res.json({ ok: true });
}));

module.exports = r;
