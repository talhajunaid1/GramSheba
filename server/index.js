// GramSheba server entry point. Used by `npm start`, the Windows start script and the Electron app.
const config = require('./config');
const db = require('./db/database');
const { migrate } = require('./db/schema');
const geo = require('./db/geo');
const seed = require('./db/seed');
const jobs = require('./services/jobs');
const { settings } = require('./services/core');
const { createApp } = require('./app');

let server = null;
let hooked = false;

async function initDatabase() {
  await db.open({ file: config.DB_FILE, backupDir: config.BACKUP_DIR, backupKeep: config.BACKUP_KEEP });
  migrate();
  settings.ensureDefaults();
  geo.ensureBundled();
  seed.run();
  db.flush();
}

function listen(app, port, host) {
  return new Promise((resolve, reject) => {
    const s = app.listen(port, host);
    s.once('listening', () => resolve(s));
    s.once('error', reject);
  });
}

async function start({ port = config.PORT, host = config.HOST, fallbackPort = false } = {}) {
  await initDatabase();
  jobs.start();
  const app = createApp();
  try {
    server = await listen(app, port, host);
  } catch (e) {
    if (e.code === 'EADDRINUSE' && fallbackPort) server = await listen(app, 0, host);
    else if (e.code === 'EADDRINUSE') throw new Error(`Port ${port} is already in use. Close the other program or set PORT in .env`);
    else throw e;
  }
  const actual = server.address().port;
  if (!hooked) {
    hooked = true;
    const shutdown = code => { try { jobs.stop(); db.flush(); } catch (err) { console.error('[db] final save failed:', err.message); } process.exit(code); };
    process.on('SIGINT', () => shutdown(0));
    process.on('SIGTERM', () => shutdown(0));
    process.on('exit', () => { try { db.flush(); } catch (_) { /* ignore */ } });
  }
  return { server, port: actual, url: `http://localhost:${actual}` };
}

async function stop() {
  jobs.stop();
  db.flush();
  if (server) await new Promise(r => server.close(r));
  server = null;
}

// Opens the default browser once the server is listening (used by start-windows.bat).
function openBrowser(url) {
  const { spawn } = require('child_process');
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref(); } catch (_) { /* no browser available */ }
}

module.exports = { start, stop, initDatabase };

if (require.main === module) {
  start().then(({ url }) => {
    console.log('');
    console.log('  GramSheba is running');
    console.log(`  Open:      ${url}`);
    console.log(`  Data:      ${config.DATA_DIR}`);
    console.log(`  Email:     ${require('./services/mailer').configured() ? 'SMTP configured' : 'SMTP not configured (emails saved to outbox only)'}`);
    console.log(`  SMS:       ${require('./services/sms').configured() ? 'gateway configured' : 'gateway not configured (demo OTP codes shown on screen)'}`);
    console.log('  Stop:      press Ctrl+C');
    console.log('');
    if (process.env.OPEN_BROWSER === '1') openBrowser(url);
  }).catch(e => { console.error('Failed to start GramSheba:', e.message); process.exit(1); });
}
