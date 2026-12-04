'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), crypto = require('node:crypto'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
test('firestore mirror copies rows, hides secrets and only re-sends changes', async () => {
  const calls = []; const srv = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
    if (req.url === '/token') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ access_token: 'tok', expires_in: 3600 })); }
    calls.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(b) }); res.setHeader('content-type', 'application/json'); res.end('{}'); }); });
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.FIREBASE_PROJECT_ID = 'demo'; process.env.FIREBASE_TOKEN_URL = `http://127.0.0.1:${port}/token`; process.env.FIREBASE_API_BASE = `http://127.0.0.1:${port}/v1`;
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ client_email: 'x@demo.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-'));
  const A = require('../lib/app'), F = require('../lib/firestore'); assert.equal(F.enabled(), true);
  A.run("INSERT INTO users(id,role,name,email,pw,grade,created) VALUES('u1','student','Kid','k@t.lk','SECRETHASH','Grade 6',1)");
  const r1 = await F.syncNow(); assert.ok(r1.written >= 1); assert.equal(calls[0].auth, 'Bearer tok');
  const all = JSON.stringify(calls); assert.ok(all.includes('acc_users/u1')); assert.ok(!all.includes('SECRETHASH'));
  const n = calls.length; const r2 = await F.syncNow(); assert.equal(r2.written, 0); assert.equal(calls.length, n);
  A.run("UPDATE users SET name='Kid2' WHERE id='u1'"); assert.equal((await F.syncNow()).written, 1);
  A.run("DELETE FROM users WHERE id='u1'"); assert.equal((await F.syncNow()).deleted, 1); srv.close();
});
