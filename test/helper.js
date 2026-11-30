'use strict';
// Starts a real server on a free port with a temporary database, and gives tiny cookie-aware clients.
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { DatabaseSync } = require('node:sqlite');

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

async function startServer(extraEnv = {}, keepDir) {
  const dir = keepDir || fs.mkdtempSync(path.join(os.tmpdir(), 'acc-test-')), port = await freePort();
  const child = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, ADMIN_EMAIL: 'admin@test.lk', ADMIN_PASSWORD: 'admin-pass-1', REG_LIMIT: '100000', ...extraEnv }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res, rej) => { child.stdout.on('data', d => { if (String(d).includes('running on')) res(); }); child.on('exit', c => rej(new Error('server exited ' + c))); setTimeout(() => rej(new Error('server start timeout')), 10000); });
  const base = 'http://127.0.0.1:' + port;
  const client = () => { let ck = ''; const f = async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { cookie: ck } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    const text = await r.text(); let j; try { j = JSON.parse(text); } catch { j = text; }
    return { status: r.status, body: j, headers: r.headers }; }; f.cookie = () => ck; return f; };
  const db = () => new DatabaseSync(path.join(dir, 'acc.db'));
  return { base, port, client, db, dir, async stop(keep) { child.kill(); await new Promise(r => child.on('exit', r)); if (!keep) fs.rmSync(dir, { recursive: true, force: true }); } };
}
module.exports = { startServer };
