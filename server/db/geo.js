// Bangladesh administrative hierarchy: Division → District → Upazila → Union (bundled, verified dataset),
// Ward (1..ward_count per union, 9 by default as set by the Local Government (Union Parishad) Act 2009),
// Village (added by officials/admins or imported, because no verified nationwide village list is bundled).
const fs = require('fs');
const path = require('path');
const db = require('./database');

const BUNDLED = path.join(__dirname, '..', 'data', 'geo', 'bangladesh-geo.json');

const upsert = {
  divisions: r => db.run(`INSERT INTO divisions (id,name,bn_name,bbs_code) VALUES (?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, bn_name=excluded.bn_name, bbs_code=excluded.bbs_code`, r),
  districts: r => db.run(`INSERT INTO districts (id,division_id,name,bn_name,bbs_code) VALUES (?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET division_id=excluded.division_id, name=excluded.name, bn_name=excluded.bn_name, bbs_code=excluded.bbs_code`, r),
  upazilas: r => db.run(`INSERT INTO upazilas (id,district_id,name,bn_name,bbs_code) VALUES (?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET district_id=excluded.district_id, name=excluded.name, bn_name=excluded.bn_name, bbs_code=excluded.bbs_code`, r),
  unions: r => db.run(`INSERT INTO unions (id,upazila_id,name,bn_name,bbs_code,website) VALUES (?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET upazila_id=excluded.upazila_id, name=excluded.name, bn_name=excluded.bn_name, bbs_code=excluded.bbs_code, website=excluded.website`, r)
};

// Accepts the compact bundled format ({divisions:[[...]]...}) or the upstream nuhil/bangladesh-geocode
// JSON exports (arrays of objects, optionally wrapped in phpMyAdmin {type:'table', data:[...]}).
function normalise(input) {
  const unwrap = v => (Array.isArray(v) && v.some(x => x && x.type === 'table') ? v.find(x => x.type === 'table').data : v);
  const out = {};
  const map = {
    divisions: o => [o.id, o.name, o.bn_name, o.bbs_code || null],
    districts: o => [o.id, o.division_id, o.name, o.bn_name, o.bbs_code || null],
    upazilas: o => [o.id, o.district_id, o.name, o.bn_name, o.bbs_code || null],
    unions: o => [o.id, o.upazilla_id ?? o.upazila_id, o.name, o.bn_name, o.bbs_code || null, o.url || o.website || null]
  };
  for (const k of Object.keys(map)) {
    const rows = unwrap(input[k]);
    if (!rows) continue;
    if (!Array.isArray(rows)) throw new Error(`"${k}" must be an array`);
    out[k] = rows.map(r => (Array.isArray(r) ? r : map[k](r))).map(r => r.map((v, i) => (i === 0 || (i === 1 && k !== 'divisions') ? Number(v) : v)));
    for (const r of out[k]) {
      if (!Number.isInteger(r[0]) || r[0] <= 0) throw new Error(`Invalid id in ${k}`);
      const nameIdx = k === 'divisions' ? 1 : 2;
      if (!r[nameIdx] || !r[nameIdx + 1]) throw new Error(`Missing English/Bangla name in ${k} id ${r[0]}`);
    }
  }
  return out;
}

function importData(input) {
  const data = normalise(input);
  const counts = {};
  db.tx(() => {
    for (const k of ['divisions', 'districts', 'upazilas', 'unions']) {
      if (!data[k]) continue;
      for (const r of data[k]) upsert[k](r);
      counts[k] = data[k].length;
    }
  });
  return counts;
}

function ensureBundled() {
  if (db.value('SELECT COUNT(*) FROM unions') > 0) return null;
  const counts = importData(JSON.parse(fs.readFileSync(BUNDLED, 'utf8')));
  console.log(`[geo] imported ${counts.divisions} divisions, ${counts.districts} districts, ${counts.upazilas} upazilas, ${counts.unions} unions`);
  return counts;
}

// CSV: union (id or BBS code), ward_no, village name (English), village name (Bangla, optional)
function importVillagesCsv(text, userId, restrictUnionId) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let added = 0, skipped = 0; const errors = [];
  db.tx(() => {
    lines.forEach((line, i) => {
      const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
      if (i === 0 && /union/i.test(cols[0])) return; // header row
      const [u, w, name, bn] = cols;
      const union = /^\d+$/.test(u) ? db.get('SELECT id, ward_count FROM unions WHERE id = ?', [Number(u)]) : db.get('SELECT id, ward_count FROM unions WHERE bbs_code = ?', [u]);
      const ward = Number(w);
      if (!union) { errors.push(`Line ${i + 1}: union "${u}" not found`); return; }
      if (restrictUnionId && union.id !== restrictUnionId) { errors.push(`Line ${i + 1}: outside your union`); return; }
      if (!Number.isInteger(ward) || ward < 1 || ward > union.ward_count) { errors.push(`Line ${i + 1}: invalid ward "${w}"`); return; }
      if (!name || name.length > 80) { errors.push(`Line ${i + 1}: village name missing or too long`); return; }
      const r = db.run('INSERT OR IGNORE INTO villages (union_id, ward_no, name, bn_name, created_by, created_at) VALUES (?,?,?,?,?,?)',
        [union.id, ward, name, bn || null, userId, new Date().toISOString()]);
      r.changes ? added++ : skipped++;
    });
  });
  return { added, skipped, errors: errors.slice(0, 50) };
}

// Full location path for a union, used on certificates, notices and dashboards.
function unionPath(unionId) {
  if (!unionId) return null;
  return db.get(`SELECT un.id AS union_id, un.name AS union_name, un.bn_name AS union_bn, un.ward_count,
      up.id AS upazila_id, up.name AS upazila_name, up.bn_name AS upazila_bn,
      di.id AS district_id, di.name AS district_name, di.bn_name AS district_bn,
      dv.id AS division_id, dv.name AS division_name, dv.bn_name AS division_bn
    FROM unions un JOIN upazilas up ON up.id = un.upazila_id JOIN districts di ON di.id = up.district_id JOIN divisions dv ON dv.id = di.division_id
    WHERE un.id = ?`, [unionId]) || null;
}

module.exports = { ensureBundled, importData, importVillagesCsv, unionPath };
