// Helpers shared by route modules.
const db = require('../db/database');
const v = require('../lib/validate');
const { fail } = require('../lib/http');
const { unionPath } = require('../db/geo');

// Validates union → ward → village and returns normalised address fields.
function validateAddress(b, required = true) {
  const unionId = v.int(b.union_id, { label: 'Union Parishad', min: 1, required });
  if (!unionId) return { union_id: null, ward_no: null, village_id: null, address_line: v.str(b.address_line, { label: 'Address', max: 200 }) };
  const union = db.get('SELECT id, ward_count, active FROM unions WHERE id = ?', [unionId]);
  if (!union || !union.active) fail(400, 'Select a valid Union Parishad', 'সঠিক ইউনিয়ন পরিষদ নির্বাচন করুন');
  const ward = v.int(b.ward_no, { label: 'Ward', min: 1, max: union.ward_count, required: true });
  let villageId = null;
  if (b.village_id) {
    villageId = v.int(b.village_id, { label: 'Village', min: 1 });
    const vil = db.get('SELECT id FROM villages WHERE id = ? AND union_id = ? AND ward_no = ?', [villageId, unionId, ward]);
    if (!vil) fail(400, 'The selected village is not in this ward', 'নির্বাচিত গ্রামটি এই ওয়ার্ডে নেই');
  }
  return { union_id: unionId, ward_no: ward, village_id: villageId, address_line: v.str(b.address_line, { label: 'Address', labelBn: 'ঠিকানা', max: 200 }) };
}

function village(id) { return id ? db.get('SELECT id, name, bn_name, ward_no FROM villages WHERE id = ?', [id]) : null; }

function publicUser(u) {
  if (!u) return null;
  const { password_hash, failed_logins, locked_until, ...rest } = u;
  return { ...rest, location: unionPath(u.union_id), village: village(u.village_id), has_photo: Boolean(u.photo) };
}

const mask = {
  phone: p => (p ? `${p.slice(0, 3)}****${p.slice(-3)}` : ''),
  nid: n => (n ? `${'*'.repeat(Math.max(0, n.length - 4))}${n.slice(-4)}` : '')
};

// SQL filter that limits officials to their own union; admins see everything (optionally filtered).
function unionFilter(user, column = 'union_id', requested) {
  if (user.role === 'admin') return requested ? { sql: ` AND ${column} = ?`, params: [Number(requested)] } : { sql: '', params: [] };
  return { sql: ` AND ${column} = ?`, params: [user.union_id] };
}

const isOfficial = u => ['operator', 'secretary', 'chairman', 'admin'].includes(u.role);
const sameUnion = (u, unionId) => u.role === 'admin' || (isOfficial(u) && u.union_id === unionId);

module.exports = { validateAddress, publicUser, mask, unionFilter, isOfficial, sameUnion, village };
