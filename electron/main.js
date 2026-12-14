// GramSheba desktop app (Electron main process).
// Runs the same Express server in-process on a local port and shows it in a secure window.
// Data (database, uploads, backups) lives in the per-user app data folder, e.g.
//   C:\Users\<name>\AppData\Roaming\GramSheba\data
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const isDev = !app.isPackaged;
let win = null;
let serverUrl = null;
let serverModule = null;
let quitting = false;

// One window only: a second launch focuses the existing one (two processes must never share the database).
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function dataDir() { return path.join(app.getPath('userData'), 'data'); }

// Optional settings file for desktop installs: <userData>\gramsheba.env (same keys as .env).
function loadUserEnv() {
  const file = path.join(app.getPath('userData'), 'gramsheba.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

async function startServer() {
  loadUserEnv();
  process.env.DATA_DIR = process.env.DATA_DIR || dataDir();
  process.env.HOST = '127.0.0.1'; // never expose the desktop server to the network
  serverModule = require('../server/index.js');
  const { url } = await serverModule.start({ port: Number(process.env.PORT) || 3765, host: '127.0.0.1', fallbackPort: true });
  serverUrl = url;
  return url;
}

// --- Window state -----------------------------------------------------------------------------
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
function readState() { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch (_) { return { width: 1360, height: 860 }; } }
function saveState() {
  if (!win || win.isDestroyed()) return;
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch (_) { /* not critical */ }
}

function isInternal(url) { try { return new URL(url).origin === new URL(serverUrl).origin; } catch (_) { return false; } }

function createWindow() {
  const st = readState();
  win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1360, height: st.height || 860, minWidth: 980, minHeight: 640,
    title: 'GramSheba', backgroundColor: '#F4F7F5', show: false,
    icon: nativeImage.createFromPath(path.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png')),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  });
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', saveState);

  // Security: keep the window on the local app; open anything else in the user's browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } } };
    if (/^https?:|^mailto:|^tel:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!isInternal(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false)); // no camera, mic, geolocation…

  win.loadURL(serverUrl);
}

function buildMenu() {
  const template = [
    { label: 'File', submenu: [
      { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: () => win && win.webContents.print({ printBackground: true }) },
      { label: 'Open data folder', click: () => shell.openPath(dataDir()) },
      { label: 'Open in web browser', click: () => shell.openExternal(serverUrl) },
      { type: 'separator' }, { role: 'quit', label: 'Exit' }
    ] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(isDev ? [{ role: 'toggleDevTools' }] : [])] },
    { label: 'Help', submenu: [
      { label: 'About GramSheba', click: () => dialog.showMessageBox(win, { type: 'info', title: 'About GramSheba', message: `GramSheba ${app.getVersion()}`, detail: `Union Parishad digital services.\n\nData folder:\n${dataDir()}\n\nLocal address: ${serverUrl}\nElectron ${process.versions.electron} · Node ${process.versions.node}` }) }
    ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// --- Secure IPC: a small, fixed set of channels, only from our own pages ----------------------
function fromApp(e) { return e.senderFrame && isInternal(e.senderFrame.url); }
function safeName(n, ext) { const base = String(n || 'GramSheba').replace(/[^\w\-. ]+/g, '_').slice(0, 80) || 'GramSheba'; return base.toLowerCase().endsWith(ext) ? base : base + ext; }

ipcMain.handle('gs:print', async e => {
  if (!fromApp(e)) return { ok: false };
  const wc = e.sender;
  return new Promise(resolve => wc.print({ printBackground: true }, (ok, reason) => resolve({ ok, reason })));
});
ipcMain.handle('gs:savePdf', async (e, filename) => {
  if (!fromApp(e)) return { ok: false };
  const parent = BrowserWindow.fromWebContents(e.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(parent, { title: 'Save as PDF', defaultPath: path.join(app.getPath('documents'), safeName(filename, '.pdf')), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (canceled || !filePath) return { ok: false, canceled: true };
  const pdf = await e.sender.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'none' }, preferCSSPageSize: true });
  fs.writeFileSync(filePath, pdf);
  shell.showItemInFolder(filePath);
  return { ok: true, path: filePath };
});
ipcMain.handle('gs:info', e => (fromApp(e) ? { version: app.getVersion(), electron: process.versions.electron, dataDir: dataDir(), url: serverUrl, platform: process.platform } : null));
ipcMain.handle('gs:openDataFolder', async e => { if (!fromApp(e)) return { ok: false }; const err = await shell.openPath(dataDir()); return { ok: !err, error: err || undefined }; });

// --- Lifecycle ---------------------------------------------------------------------------------
app.whenReady().then(async () => {
  try {
    await startServer();
  } catch (err) {
    dialog.showErrorBox('GramSheba could not start', `${err.message}\n\nData folder: ${dataDir()}`);
    app.exit(1);
    return;
  }
  buildMenu();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());

// Make sure the last changes are written to disk before the process ends.
app.on('before-quit', async e => {
  if (quitting || !serverModule) return;
  e.preventDefault();
  quitting = true;
  try { await serverModule.stop(); } catch (err) { console.error('Shutdown error:', err); }
  app.quit();
});
