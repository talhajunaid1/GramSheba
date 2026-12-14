// End-to-end browser checks for GramSheba (Playwright, Chromium).
// The server must already be running with demo data, e.g.:
//   set DATA_DIR=%TEMP%\gs-e2e && set PORT=3300 && node server\index.js
// Then, once:  npm i --no-save playwright && npx playwright install chromium
// Run:         node tests/e2e.js [baseUrl]        (default http://localhost:3300)
// The script changes data (creates and approves an application), so use a throw-away DATA_DIR.
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:3300';
const results = [];
const consoleErrors = [];
const ok = (name, cond, extra = '') => { results.push([name, Boolean(cond)]); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' ' + extra : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const auth = t => ({ Authorization: 'Bearer ' + t });

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => consoleErrors.push('PAGEERR ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) consoleErrors.push(m.text()); });
  const api = pg.request;
  const token = async (phone, password) => (await (await api.post(BASE + '/api/auth/login', { data: { phone, password } })).json()).token;
  const uiLogin = async (phone, password) => {
    await pg.evaluate(() => localStorage.removeItem('gs_token')).catch(() => {});
    await pg.goto(BASE + '/login');
    await pg.getByLabel(/Mobile number|মোবাইল নম্বর/).fill(phone);
    await pg.locator('input[autocomplete=current-password]').fill(password);
    await pg.click('form button[type=submit]');
    await pg.waitForURL(/\/app/, { timeout: 8000 });
  };

  // ---- Public pages
  for (const path of ['/', '/services', '/notices', '/problems', '/verify', '/track', '/login', '/register', '/forgot']) {
    await pg.goto(BASE + path); await wait(400);
    ok('public page renders ' + path, (await pg.locator('main, .auth-shell').count()) > 0);
  }
  await pg.goto(BASE + '/'); await pg.locator('.lang-toggle').first().click(); await wait(300);
  ok('language toggle switches', (await pg.getByText('Union Parishad', { exact: false }).count()) > 0);

  // ---- Certificate verification & tracking
  const cit = await token('01700000003', 'Citizen@1234');
  const cert = await (await api.get(BASE + '/api/applications/1/certificate', { headers: auth(cit) })).json();
  const vc = (cert.application || cert).verify_code;
  await pg.goto(BASE + '/verify/' + vc); await wait(800);
  ok('public verification of a real certificate', (await pg.getByText(/Valid|genuine|বৈধ/i).count()) > 0, vc);
  await pg.goto(BASE + '/verify/ZZZZZZZZ'); await wait(700);
  ok('fake certificate code is rejected', (await pg.getByText(/not found|No certificate|পাওয়া যায়নি/i).count()) > 0);
  await pg.goto(BASE + '/track/APP-2026-000002'); await wait(700);
  ok('public application tracking', (await pg.getByText(/Chairman|চেয়ারম্যান/i).count()) > 0);

  // ---- Guest problem report
  let r = await api.post(BASE + '/api/problems', { multipart: { reporter_name: 'Test Guest', reporter_phone: '01811111111', union_id: '2876', ward_no: '2', category: 'road', title: 'Pothole near the bazar', description: 'Large pothole in front of the bazar mosque, dangerous for rickshaws.', location_text: 'Bazar road', priority: 'normal' } });
  const prb = await r.json();
  ok('guest reports a problem without an account', r.ok(), prb.tracking_no);
  await pg.goto(BASE + '/track/' + prb.tracking_no); await wait(800);
  ok('guest problem is trackable', (await pg.getByText('Pothole near the bazar').count()) > 0);

  // ---- Full application workflow across roles
  r = await api.post(BASE + '/api/applications', { headers: auth(cit), data: { service: 'character', data: { purpose: 'job', years_resident: 12, father_name: 'Abdul Karim' } } });
  const app = await r.json(); ok('citizen creates a draft', r.ok(), app.tracking_no);
  r = await api.post(BASE + `/api/applications/${app.id}/action`, { headers: auth(cit), data: { action: 'submit' } });
  ok('submit without documents is refused', r.status() >= 400);
  r = await api.post(BASE + `/api/applications/${app.id}/documents`, { headers: auth(cit), multipart: { files: { name: 'nid.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') } } });
  ok('citizen uploads a document', r.ok());
  r = await api.post(BASE + `/api/applications/${app.id}/documents`, { headers: auth(cit), multipart: { files: { name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ this is not a pdf') } } });
  ok('upload with wrong file content is refused', r.status() >= 400);
  r = await api.post(BASE + `/api/applications/${app.id}/action`, { headers: auth(cit), data: { action: 'submit' } }); ok('citizen submits', r.ok());
  const op = await token('01700000005', 'Operator@1234');
  const sec = await token('01700000002', 'Secretary@1234');
  r = await api.post(BASE + `/api/applications/${app.id}/action`, { headers: auth(cit), data: { action: 'verify' } });
  ok('citizen cannot perform official actions', r.status() >= 400);
  for (const [t, action] of [[op, 'check'], [sec, 'review'], [sec, 'verify']]) {
    r = await api.post(BASE + `/api/applications/${app.id}/action`, { headers: auth(t), data: { action, remarks: 'ok' } });
    ok('workflow step ' + action, r.ok());
  }
  await uiLogin('01700000004', 'Chairman@1234');
  await pg.goto(BASE + `/app/applications/${app.id}`); await wait(900);
  const approve = pg.getByRole('button', { name: /^(Approve|অনুমোদন)/i }).first();
  ok('chairman sees the Approve button', (await approve.count()) > 0);
  await approve.click(); await wait(400);
  const dlg = pg.locator('[role=dialog]').last();
  if (await dlg.locator('textarea').count()) await dlg.locator('textarea').fill('Approved');
  await dlg.getByRole('button', { name: /Approve|অনুমোদন|Confirm/i }).last().click(); await wait(1200);
  const ch = await token('01700000004', 'Chairman@1234');
  const after = await (await api.get(BASE + `/api/applications/${app.id}`, { headers: auth(ch) })).json();
  ok('chairman approves in the UI', (after.application || after).status === 'approved');
  r = await api.post(BASE + '/api/applications/4/action', { headers: auth(ch), data: { action: 'reject' } });
  ok('reject without remarks is refused', r.status() >= 400);

  // ---- Citizen views
  await uiLogin('01700000003', 'Citizen@1234');
  await pg.goto(BASE + `/app/applications/${app.id}/certificate`); await wait(1400);
  ok('certificate renders with a QR code', (await pg.locator('img[src^="data:image"]').count()) > 0);
  await pg.goto(BASE + '/app/system'); await wait(600);
  ok('citizen sees "no access" on the admin page', (await pg.getByText(/do not have access|প্রবেশাধিকার নেই/i).count()) > 0);
  r = await api.get(BASE + '/api/admin/settings', { headers: auth(cit) }); ok('admin API returns 403 to a citizen', r.status() === 403);
  await pg.goto(BASE + '/app/tax'); await wait(800);
  ok('tax page labels online payment as sandbox', (await pg.getByText(/sandbox|স্যান্ডবক্স/i).count()) > 0);
  await api.patch(BASE + '/api/me', { headers: auth(cit), data: { nid: '9999999999' } });
  const me = await (await api.get(BASE + '/api/me', { headers: auth(cit) })).json();
  ok('a verified citizen cannot change their NID', (me.user || me).nid !== '9999999999');

  // ---- Admin pages
  await uiLogin('01700000001', 'Admin@1234');
  for (const path of ['/app/users', '/app/locations', '/app/system', '/app/verifications', '/app/notices', '/app/applications', '/app/problems', '/app/tax', '/app/notifications']) {
    await pg.goto(BASE + path); await wait(700);
    ok('admin page ' + path, (await pg.getByText(/Something went wrong|কিছু একটা ভুল/).count()) === 0);
  }
  await pg.goto(BASE + '/app/system');
  await pg.getByRole('tab', { name: /Backup|ব্যাকআপ/ }).first().click(); await wait(500);
  const adm = await token('01700000001', 'Admin@1234');
  const before = (await (await api.get(BASE + '/api/admin/backups', { headers: auth(adm) })).json()).backups.length;
  await pg.getByRole('button', { name: /Create backup|এখনই ব্যাকআপ/ }).first().click(); await wait(1200);
  const afterB = (await (await api.get(BASE + '/api/admin/backups', { headers: auth(adm) })).json()).backups.length;
  ok('admin creates a backup from the UI', afterB === before + 1, `${before} -> ${afterB}`);

  // ---- Mobile layout (390 px)
  const m = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await m.newPage();
  for (const [path, tok] of [['/', null], ['/app', ch], ['/app/applications', ch]]) {
    if (tok) await mp.evaluate(t => localStorage.setItem('gs_token', t), tok);
    await mp.goto(BASE + path); await wait(1000);
    const sw = await mp.evaluate(() => document.documentElement.scrollWidth);
    ok('mobile: no sideways scrolling on ' + path, sw <= 392, String(sw));
  }
  await browser.close();

  console.log('\nBrowser console errors:', consoleErrors.length ? consoleErrors : 'none');
  const passed = results.filter(x => x[1]).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch(e => { console.error(e); process.exit(1); });
