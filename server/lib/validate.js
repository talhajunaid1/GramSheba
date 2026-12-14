// Small, dependency-free input validation. Every helper throws a 400 HttpError with en/bn messages.
const { fail } = require('./http');

const RX = {
  phone: /^01[3-9]\d{8}$/, // Bangladesh mobile number
  nid: /^(\d{10}|\d{13}|\d{17})$/, // 10-digit smart card, 13-digit old card, 17-digit (with birth year)
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  date: /^\d{4}-\d{2}-\d{2}$/
};

function str(v, { label, labelBn, min = 0, max = 500, required = false } = {}) {
  const s = v === undefined || v === null ? '' : String(v).trim();
  if (!s) { if (required) fail(400, `${label} is required`, `${labelBn || label} আবশ্যক`); return null; }
  if (s.length < min || s.length > max) fail(400, `${label} must be ${min}–${max} characters`, `${labelBn || label} ${min}–${max} অক্ষরের হতে হবে`);
  return s;
}
function phone(v, required = true) {
  const s = String(v || '').replace(/[\s-]/g, '').replace(/^\+?88/, '');
  if (!s && !required) return null;
  if (!RX.phone.test(s)) fail(400, 'Enter a valid Bangladeshi mobile number (01XXXXXXXXX)', 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)');
  return s;
}
function nid(v, required = false, label = 'NID') {
  const s = String(v || '').replace(/\s/g, '');
  if (!s) { if (required) fail(400, `${label} is required`, 'এনআইডি নম্বর আবশ্যক'); return null; }
  if (!RX.nid.test(s)) fail(400, `${label} must be 10, 13 or 17 digits`, 'এনআইডি নম্বর ১০, ১৩ বা ১৭ অঙ্কের হতে হবে');
  return s;
}
function email(v, required = false) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) { if (required) fail(400, 'Email is required', 'ইমেইল আবশ্যক'); return null; }
  if (!RX.email.test(s) || s.length > 120) fail(400, 'Enter a valid email address', 'সঠিক ইমেইল ঠিকানা দিন');
  return s;
}
function date(v, { label = 'Date', required = false, past = false } = {}) {
  const s = String(v || '').trim();
  if (!s) { if (required) fail(400, `${label} is required`, `${label} আবশ্যক`); return null; }
  const d = new Date(s + 'T00:00:00Z');
  if (!RX.date.test(s) || isNaN(d)) fail(400, `${label} is not a valid date`, `${label} সঠিক তারিখ নয়`);
  if (past && d.getTime() > Date.now()) fail(400, `${label} cannot be in the future`, `${label} ভবিষ্যতের হতে পারে না`);
  return s;
}
function int(v, { label = 'Value', min = -Infinity, max = Infinity, required = false } = {}) {
  if (v === undefined || v === null || v === '') { if (required) fail(400, `${label} is required`, `${label} আবশ্যক`); return null; }
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label} must be a whole number between ${min} and ${max}`, `${label} সঠিক নয়`);
  return n;
}
function money(v, label = 'Amount') {
  const n = Number(v);
  if (!isFinite(n) || n <= 0 || n > 10000000) fail(400, `${label} must be a positive amount`, 'টাকার পরিমাণ সঠিক নয়');
  return Math.round(n * 100) / 100;
}
function oneOf(v, list, label = 'Value') {
  if (!list.includes(v)) fail(400, `${label} is not valid`, `${label} সঠিক নয়`);
  return v;
}
function password(v) {
  const s = String(v || '');
  if (s.length < 8 || s.length > 72 || !/[A-Za-z]/.test(s) || !/\d/.test(s))
    fail(400, 'Password must be 8+ characters and include letters and numbers', 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের এবং অক্ষর ও সংখ্যা মিশ্রিত হতে হবে');
  return s;
}
module.exports = { RX, str, phone, nid, email, date, int, money, oneOf, password };
