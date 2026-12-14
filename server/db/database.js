// SQLite via sql.js (WebAssembly) — no native modules, so it installs cleanly on Windows and inside Electron.
//
// How persistence works:
//   * The database is loaded from disk into memory when the server starts.
//   * Every write marks the database "dirty"; a save is scheduled 150 ms later (writes are batched).
//   * A save exports the database and writes it ATOMICALLY: data goes to a temp file, is fsync'ed,
//     then renamed over the real file. A crash mid-save can never leave a half-written database.
//   * The database is also flushed synchronously on shutdown (SIGINT/SIGTERM/exit, Electron quit).
//   * Automatic rotating backups are written to data/backups (daily + before restore/reset).
//
// Limitation: one Node.js process owns the database. Many browser users can use that one server at the
// same time (requests are serialised), but you must not run two servers against the same file.
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

let SQL = null;
let db = null;
let file = null;
let backupDir = null;
let backupKeep = 14;
let txDepth = 0;
let dirty = false;
let timer = null;
const stats = { lastSaveAt: null, saves: 0, lastSaveMs: 0, lastError: null, openedAt: null, recoveredFrom: null };

const isSqlite = buf => Buffer.isBuffer(buf) && buf.length >= 100 && buf.subarray(0, 16).toString('latin1') === 'SQLite format 3\u0000';

function tryOpen(buf) {
  if (!isSqlite(buf)) throw new Error('Not an SQLite database file');
  const d = new SQL.Database(buf);
  const r = d.exec('PRAGMA integrity_check');
  const ok = r[0] && r[0].values[0][0] === 'ok';
  if (!ok) { d.close(); throw new Error('Integrity check failed'); }
  return d;
}

async function open(opts) {
  file = opts.file;
  backupDir = opts.backupDir;
  backupKeep = opts.backupKeep || 14;
  if (!SQL) {
    const wasmDir = path.dirname(require.resolve('sql.js/dist/sql-wasm.wasm'));
    SQL = await initSqlJs({ locateFile: f => path.join(wasmDir, f) });
  }
  if (fs.existsSync(file)) {
    try {
      db = tryOpen(fs.readFileSync(file));
    } catch (e) {
      // Main file is damaged: keep it for inspection and fall back to the newest good backup.
      const broken = file + '.damaged-' + Date.now();
      fs.copyFileSync(file, broken);
      const b = listBackups()[0];
      if (!b) throw new Error(`Database file is damaged (${e.message}) and no backup exists. Damaged copy kept at ${broken}`);
      db = tryOpen(fs.readFileSync(path.join(backupDir, b.name)));
      stats.recoveredFrom = b.name;
      console.warn(`[db] Database was damaged (${e.message}). Restored from backup ${b.name}.`);
      dirty = true;
    }
  } else {
    db = new SQL.Database();
    dirty = true;
  }
  db.run('PRAGMA foreign_keys = ON');
  stats.openedAt = new Date().toISOString();
  return db;
}

const norm = params => (params || []).map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

function all(sql, params) {
  const st = db.prepare(sql);
  try {
    st.bind(norm(params));
    const rows = [];
    while (st.step()) rows.push(st.getAsObject());
    return rows;
  } finally {
    st.free();
  }
}

const get = (sql, params) => all(sql, params)[0];
const value = (sql, params) => { const r = get(sql, params); return r ? Object.values(r)[0] : undefined; };

function run(sql, params) {
  const st = db.prepare(sql);
  try {
    st.bind(norm(params));
    st.step();
  } finally {
    st.free();
  }
  const changes = db.getRowsModified();
  const id = db.exec('SELECT last_insert_rowid()')[0].values[0][0];
  markDirty();
  return { changes, id };
}

function exec(sql) { db.exec(sql); markDirty(); }

// Run fn inside a transaction. Nested calls join the outer transaction.
function tx(fn) {
  if (txDepth > 0) return fn();
  db.run('BEGIN');
  txDepth++;
  try {
    const r = fn();
    txDepth--;
    db.run('COMMIT');
    markDirty();
    return r;
  } catch (e) {
    txDepth--;
    try { db.run('ROLLBACK'); } catch (_) { /* already rolled back */ }
    throw e;
  }
}

function markDirty() {
  dirty = true;
  if (txDepth > 0 || timer) return;
  timer = setTimeout(() => { timer = null; try { save(); } catch (e) { console.error('[db] save failed:', e.message); } }, 150);
}

function writeAtomic(target, data) {
  const tmp = target + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  // Windows can briefly lock files (antivirus/indexer) — retry the rename a few times.
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, target); return; } catch (e) {
      if (i >= 5) throw e;
      const until = Date.now() + 40 * (i + 1); while (Date.now() < until) { /* short sync wait */ }
    }
  }
}

function exportBytes() {
  const data = Buffer.from(db.export());
  db.run('PRAGMA foreign_keys = ON'); // export() can reset connection pragmas
  return data;
}

function save() {
  if (!db || !dirty || txDepth > 0) return false;
  const t0 = Date.now();
  try {
    writeAtomic(file, exportBytes());
    dirty = false;
    stats.saves++;
    stats.lastSaveAt = new Date().toISOString();
    stats.lastSaveMs = Date.now() - t0;
    stats.lastError = null;
    return true;
  } catch (e) {
    stats.lastError = e.message;
    throw e;
  }
}

function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (dirty) save();
}

function listBackups() {
  if (!backupDir || !fs.existsSync(backupDir)) return [];
  return fs.readdirSync(backupDir)
    .filter(n => n.endsWith('.sqlite'))
    .map(n => { const s = fs.statSync(path.join(backupDir, n)); return { name: n, size: s.size, created_at: s.mtime.toISOString() }; })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function backup(label = 'manual') {
  flush();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const name = `gramsheba-${stamp}-${String(label).replace(/[^a-z0-9-]/gi, '')}.sqlite`;
  writeAtomic(path.join(backupDir, name), exportBytes());
  // Keep the newest N backups.
  for (const old of listBackups().slice(backupKeep)) {
    try { fs.unlinkSync(path.join(backupDir, old.name)); } catch (_) { /* ignore */ }
  }
  return name;
}

// Replace the live database with an uploaded/selected backup (validated first).
function restore(buf, requiredTables = ['users']) {
  const candidate = tryOpen(buf);
  const tables = new Set((candidate.exec("SELECT name FROM sqlite_master WHERE type='table'")[0] || { values: [] }).values.map(v => v[0]));
  const missing = requiredTables.filter(t => !tables.has(t));
  if (missing.length) { candidate.close(); throw new Error('Backup is missing tables: ' + missing.join(', ')); }
  const before = backup('pre-restore');
  db.close();
  db = candidate;
  db.run('PRAGMA foreign_keys = ON');
  dirty = true;
  save();
  return before;
}

function sizeOnDisk() { try { return fs.statSync(file).size; } catch (_) { return 0; } }

module.exports = { open, all, get, value, run, exec, tx, save, flush, backup, restore, listBackups, sizeOnDisk, stats, isSqlite, get raw() { return db; } };
