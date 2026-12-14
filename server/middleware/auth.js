// Authentication (JWT bearer tokens) and role-based access control.
const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db/database');
const { fail } = require('../lib/http');

const USER_FIELDS = `id, role, name, name_bn, phone, email, nid, dob, gender, father_name, mother_name, union_id, ward_no, village_id,
  address_line, photo, status, verification_status, verified_at, notify_email, notify_sms, notify_inapp, lang, must_change_password,
  last_login_at, created_at`;

const sign = user => jwt.sign({ sub: user.id, role: user.role }, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES });

function load(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) return null;
  let payload;
  try { payload = jwt.verify(token, config.JWT_SECRET); } catch (e) { fail(401, 'Your session has expired. Please log in again.', 'সেশনের মেয়াদ শেষ। আবার লগইন করুন।'); }
  const user = db.get(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [payload.sub]);
  if (!user) fail(401, 'Account not found', 'অ্যাকাউন্ট পাওয়া যায়নি');
  if (user.status !== 'active') fail(403, 'This account is suspended. Contact your Union Parishad.', 'এই অ্যাকাউন্ট স্থগিত। ইউনিয়ন পরিষদে যোগাযোগ করুন।');
  return user;
}

const optional = (req, res, next) => { try { req.user = load(req); next(); } catch (e) { req.user = null; next(); } };
const required = (req, res, next) => {
  try {
    req.user = load(req);
    if (!req.user) fail(401, 'Please log in to continue', 'চালিয়ে যেতে লগইন করুন');
    next();
  } catch (e) { next(e); }
};
const roles = (...allowed) => (req, res, next) => {
  if (!req.user) return next(Object.assign(new Error('Please log in'), { status: 401 }));
  if (!allowed.includes(req.user.role)) return next(Object.assign(new Error('You do not have permission for this action'), { status: 403, bn: 'এই কাজের অনুমতি আপনার নেই' }));
  next();
};
// Officials (operator/secretary/chairman) must be assigned to a union to work.
const needsUnion = (req, res, next) => {
  if (req.user && ['operator', 'secretary', 'chairman'].includes(req.user.role) && !req.user.union_id)
    return next(Object.assign(new Error('Your official account is not assigned to a Union Parishad yet. Ask the administrator.'), { status: 403, bn: 'আপনার অ্যাকাউন্ট এখনো কোনো ইউনিয়ন পরিষদে যুক্ত নয়। অ্যাডমিনকে জানান।' }));
  next();
};

const OFFICIAL = ['operator', 'secretary', 'chairman'];
module.exports = { sign, optional, required, roles, needsUnion, USER_FIELDS, OFFICIAL };
