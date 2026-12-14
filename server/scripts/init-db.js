// Initialise the database (creates tables, imports Bangladesh locations, seeds demo/admin data).
//   npm run db:init           → safe: only creates what is missing
//   npm run db:reset          → backs up the current database, then starts again from scratch
const fs = require('fs');
const path = require('path');
const config = require('../config');
const db = require('../db/database');

(async () => {
  if (process.argv.includes('--reset') && fs.existsSync(config.DB_FILE)) {
    await db.open({ file: config.DB_FILE, backupDir: config.BACKUP_DIR, backupKeep: config.BACKUP_KEEP });
    const name = db.backup('pre-reset');
    console.log(`Backup of the old database saved: ${path.join(config.BACKUP_DIR, name)}`);
    fs.unlinkSync(config.DB_FILE);
    for (const sub of ['applications', 'verification', 'photos', 'problems']) fs.rmSync(path.join(config.UPLOAD_DIR, sub), { recursive: true, force: true });
  }
  await require('../index').initDatabase();
  console.log(`Database ready: ${config.DB_FILE}`);
  console.log(`Unions: ${db.value('SELECT COUNT(*) FROM unions')}, users: ${db.value('SELECT COUNT(*) FROM users')}`);
  process.exit(0);
})().catch(e => { console.error('Database initialisation failed:', e.message); process.exit(1); });
