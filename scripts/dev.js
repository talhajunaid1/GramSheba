// Development: runs the API server (port 3000) and the Vite dev server (port 5173) together.
// Uses only Node built-ins, so no extra packages are needed.
const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const procs = [];
let down = false;

function shutdown() {
  if (down) return;
  down = true;
  procs.forEach(p => { try { p.kill(); } catch (_) { /* already gone */ } });
  setTimeout(() => process.exit(0), 300);
}

function run(name, color, cmd, args) {
  const p = spawn(cmd, args, { cwd: root, shell: isWin, env: { ...process.env, FORCE_COLOR: '1' } });
  const tag = `\x1b[${color}m[${name}]\x1b[0m `;
  const pipe = s => s.on('data', d => String(d).split(/\r?\n/).filter(Boolean).forEach(l => console.log(tag + l)));
  pipe(p.stdout);
  pipe(p.stderr);
  p.on('exit', code => { console.log(`${tag}exited (${code})`); shutdown(); });
  procs.push(p);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

run('api', '32', process.execPath, ['server/index.js']);
run('web', '36', isWin ? 'npx.cmd' : 'npx', ['vite']);
console.log('\n  API: http://localhost:3000   Web with hot reload: http://localhost:5173\n');
