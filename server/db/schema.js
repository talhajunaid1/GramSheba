// Database schema with simple versioned migrations (PRAGMA user_version).
const db = require('./database');

const V1 = `
CREATE TABLE IF NOT EXISTS divisions (id INTEGER PRIMARY KEY, name TEXT NOT NULL, bn_name TEXT NOT NULL, bbs_code TEXT);
CREATE TABLE IF NOT EXISTS districts (id INTEGER PRIMARY KEY, division_id INTEGER NOT NULL REFERENCES divisions(id), name TEXT NOT NULL, bn_name TEXT NOT NULL, bbs_code TEXT);
CREATE TABLE IF NOT EXISTS upazilas (id INTEGER PRIMARY KEY, district_id INTEGER NOT NULL REFERENCES districts(id), name TEXT NOT NULL, bn_name TEXT NOT NULL, bbs_code TEXT);
CREATE TABLE IF NOT EXISTS unions (
  id INTEGER PRIMARY KEY, upazila_id INTEGER NOT NULL REFERENCES upazilas(id), name TEXT NOT NULL, bn_name TEXT NOT NULL,
  bbs_code TEXT, website TEXT, ward_count INTEGER NOT NULL DEFAULT 9, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS villages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, union_id INTEGER NOT NULL REFERENCES unions(id), ward_no INTEGER NOT NULL,
  name TEXT NOT NULL, bn_name TEXT, created_by INTEGER, created_at TEXT NOT NULL, UNIQUE (union_id, ward_no, name));
CREATE INDEX IF NOT EXISTS ix_districts_div ON districts(division_id);
CREATE INDEX IF NOT EXISTS ix_upazilas_dist ON upazilas(district_id);
CREATE INDEX IF NOT EXISTS ix_unions_upz ON unions(upazila_id);
CREATE INDEX IF NOT EXISTS ix_villages_union ON villages(union_id, ward_no);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL CHECK (role IN ('citizen','operator','secretary','chairman','admin')),
  name TEXT NOT NULL, name_bn TEXT, phone TEXT NOT NULL UNIQUE, email TEXT, password_hash TEXT NOT NULL,
  nid TEXT UNIQUE, dob TEXT, gender TEXT, father_name TEXT, mother_name TEXT,
  union_id INTEGER REFERENCES unions(id), ward_no INTEGER, village_id INTEGER REFERENCES villages(id), address_line TEXT,
  photo TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','pending','verified','rejected')),
  verified_at TEXT, verified_by INTEGER,
  notify_email INTEGER NOT NULL DEFAULT 1, notify_sms INTEGER NOT NULL DEFAULT 1, notify_inapp INTEGER NOT NULL DEFAULT 1,
  lang TEXT NOT NULL DEFAULT 'bn', failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TEXT, must_change_password INTEGER NOT NULL DEFAULT 0,
  last_login_at TEXT, created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT);
CREATE INDEX IF NOT EXISTS ix_users_union ON users(union_id, role);

CREATE TABLE IF NOT EXISTS verification_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), nid TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'manual_document', status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  citizen_note TEXT, remarks TEXT, reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_verif_user ON verification_requests(user_id);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner_type TEXT NOT NULL CHECK (owner_type IN ('application','verification')),
  owner_id INTEGER NOT NULL, doc_type TEXT, original_name TEXT NOT NULL, stored_name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
  uploaded_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_docs_owner ON documents(owner_type, owner_id);

CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tracking_no TEXT NOT NULL UNIQUE, service TEXT NOT NULL,
  citizen_id INTEGER NOT NULL REFERENCES users(id), created_by INTEGER REFERENCES users(id),
  union_id INTEGER NOT NULL REFERENCES unions(id), ward_no INTEGER, village_id INTEGER REFERENCES villages(id),
  applicant_name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'draft',
  assigned_to INTEGER REFERENCES users(id), due_at TEXT, last_reminder_at TEXT, escalated_at TEXT,
  submitted_at TEXT, verified_at TEXT, decided_at TEXT, completed_at TEXT,
  certificate_no TEXT UNIQUE, verify_code TEXT UNIQUE, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_apps_union_status ON applications(union_id, status);
CREATE INDEX IF NOT EXISTS ix_apps_citizen ON applications(citizen_id);

CREATE TABLE IF NOT EXISTS application_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, application_id INTEGER NOT NULL REFERENCES applications(id),
  from_status TEXT, to_status TEXT NOT NULL, action TEXT NOT NULL, remarks TEXT,
  actor_id INTEGER REFERENCES users(id), actor_role TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_app_events ON application_events(application_id);

CREATE TABLE IF NOT EXISTS problems (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tracking_no TEXT NOT NULL UNIQUE,
  reporter_id INTEGER REFERENCES users(id), reporter_name TEXT NOT NULL, reporter_phone TEXT NOT NULL, reporter_email TEXT,
  union_id INTEGER NOT NULL REFERENCES unions(id), ward_no INTEGER NOT NULL, village_id INTEGER REFERENCES villages(id),
  category TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, location_text TEXT, photo TEXT,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status TEXT NOT NULL DEFAULT 'submitted', progress INTEGER NOT NULL DEFAULT 0, upvotes INTEGER NOT NULL DEFAULT 0,
  due_at TEXT, last_reminder_at TEXT, escalated_at TEXT, resolved_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_problems_union ON problems(union_id, status);

CREATE TABLE IF NOT EXISTS problem_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT, problem_id INTEGER NOT NULL REFERENCES problems(id), status TEXT NOT NULL,
  progress INTEGER NOT NULL, remark TEXT NOT NULL, actor_id INTEGER REFERENCES users(id), actor_name TEXT, actor_role TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_problem_updates ON problem_updates(problem_id);
CREATE TABLE IF NOT EXISTS problem_votes (problem_id INTEGER NOT NULL REFERENCES problems(id), voter_key TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (problem_id, voter_key));

CREATE TABLE IF NOT EXISTS holdings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, holding_no TEXT NOT NULL, union_id INTEGER NOT NULL REFERENCES unions(id),
  ward_no INTEGER NOT NULL, village_id INTEGER REFERENCES villages(id), owner_id INTEGER REFERENCES users(id),
  owner_name TEXT NOT NULL, owner_phone TEXT, property_type TEXT NOT NULL DEFAULT 'residential', address TEXT,
  annual_tax REAL NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_by INTEGER, created_at TEXT NOT NULL,
  UNIQUE (union_id, holding_no));
CREATE TABLE IF NOT EXISTS tax_assessments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, holding_id INTEGER NOT NULL REFERENCES holdings(id), fiscal_year TEXT NOT NULL,
  amount REAL NOT NULL, due_date TEXT, status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid','waived')),
  created_by INTEGER, created_at TEXT NOT NULL, paid_at TEXT, UNIQUE (holding_id, fiscal_year));
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, assessment_id INTEGER NOT NULL REFERENCES tax_assessments(id), amount REAL NOT NULL,
  method TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('sandbox','office')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','success','failed','cancelled')),
  txn_ref TEXT, receipt_no TEXT UNIQUE, payer_id INTEGER REFERENCES users(id), recorded_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL, completed_at TEXT);
CREATE INDEX IF NOT EXISTS ix_payments_assess ON payments(assessment_id);

CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('national','union')), union_id INTEGER REFERENCES unions(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','expired','archived')),
  publish_at TEXT NOT NULL, expires_at TEXT NOT NULL, expired_at TEXT, archived_at TEXT,
  created_by INTEGER REFERENCES users(id), updated_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_notices ON notices(status, scope, union_id);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), type TEXT NOT NULL,
  title TEXT NOT NULL, body TEXT, link TEXT, priority TEXT NOT NULL DEFAULT 'normal', read_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications(user_id, read_at);

CREATE TABLE IF NOT EXISTS email_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, to_email TEXT NOT NULL, subject TEXT NOT NULL, body_text TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','sent','failed','logged')), error TEXT, attempts INTEGER NOT NULL DEFAULT 0,
  message_id TEXT, user_id INTEGER, ref_type TEXT, ref_id INTEGER, created_at TEXT NOT NULL, last_attempt_at TEXT, sent_at TEXT);
CREATE TABLE IF NOT EXISTS sms_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL, message TEXT NOT NULL, kind TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','sent','failed','not_configured')), error TEXT, attempts INTEGER NOT NULL DEFAULT 0,
  provider_ref TEXT, created_at TEXT NOT NULL, last_attempt_at TEXT);

CREATE TABLE IF NOT EXISTS otp_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL, purpose TEXT NOT NULL, code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, user_name TEXT, action TEXT NOT NULL, entity TEXT, entity_id TEXT,
  details TEXT, ip TEXT, union_id INTEGER, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_audit_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_logs(created_at);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
`;

const MIGRATIONS = [V1];

function migrate() {
  const current = db.value('PRAGMA user_version') || 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.tx(() => { db.raw.exec(MIGRATIONS[v]); db.raw.exec(`PRAGMA user_version = ${v + 1}`); });
    console.log(`[db] migrated to schema v${v + 1}`);
  }
}

module.exports = { migrate };
