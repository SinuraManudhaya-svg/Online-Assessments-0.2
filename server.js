'use strict';
/**
 * ACC Online Assessments – server
 * Zero dependencies. Needs Node.js 22.13+ (uses the built-in node:sqlite).
 * Run:  node --no-warnings server.js
 *
 *   lib/app.js            database, schema + migrations, grading, audit log, helpers
 *   lib/backup.js         database backups
 *   routes/auth.js        sign-in, registration, sessions, password reset requests
 *   routes/assessments.js create / edit / delete, question bank, practice mode, analytics
 *   routes/attempts.js    exam taking, results, marking, integrity review, appeals
 *   routes/assignments.js assignments, late policy, file uploads
 *   routes/admin.js       users, import, rollover, settings, audit, backups, statistics, feedback
 */
const http = require('node:http');
const A = require('./lib/app');
const { fs, path, PORT, PUBLIC_DIR, SECURE_COOKIE, HttpError, bad, forbidden, notFound, routes, q1 } = A;
const auth = require('./routes/auth');
require('./routes/assessments'); require('./routes/classes'); const monitor = require('./routes/monitor'); require('./routes/attempts'); require('./routes/assignments'); require('./routes/admin'); require('./routes/messages'); require('./routes/extras');
const backup = require('./lib/backup');

const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.ico':'image/x-icon', '.json':'application/json', '.webmanifest':'application/manifest+json' };
const STILL_ALLOWED = new Set(['/api/me', '/api/logout', '/api/me/password', '/api/ping']);   // while a temporary password must be changed

function secHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  if (SECURE_COOKIE) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');     // only when the site is served over HTTPS
}
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', d => { n += d.length; if (n > max) { reject(new HttpError(413, 'That is too large.')); req.destroy(); } else chunks.push(d); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch (e) { reject(bad('Bad JSON')); } });
  });
}
const sendJson = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };

const server = http.createServer(async (req, res) => {
  secHeaders(res);
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') { // CSRF: same-origin only
        const o = req.headers.origin; let oh = null; if (o) { try { oh = new URL(o).host; } catch {} }
        if (o && oh !== req.headers.host) throw forbidden('Cross-site request blocked');
      }
      const r = routes.find(r => r.method === req.method && r.re.test(url.pathname));
      if (!r) throw notFound('No such endpoint');
      const user = auth.currentUser(req);
      if (r.roles && (!user || !r.roles.includes(user.role))) throw new HttpError(user ? 403 : 401, user ? 'Not allowed' : 'Please sign in.');
      if (user && user.must_change && !STILL_ALLOWED.has(url.pathname)) { res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ error: 'Please choose a new password first.', mustChange: true })); }
      const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req, r.opts.maxBody || 1e6) : {};
      const out = await r.fn({ req, res, user, body, query: Object.fromEntries(url.searchParams), params: r.re.exec(url.pathname).groups || {}, ip: auth.clientIp(req) });
      if (out && out.csv !== undefined) { res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="acc-results.csv"', 'Cache-Control': 'no-store' }); return res.end(out.csv); }
      if (out && out.binary) {
        const b = out.binary;
        res.writeHead(200, { 'Content-Type': b.mime, 'Content-Disposition': (b.inline ? 'inline' : 'attachment') + `; filename="${b.name.replace(/[^\w.\- ]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(b.name)}`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'no-store' });
        return res.end(b.data);
      }
      return sendJson(res, 200, out);
    }
    let decoded; try { decoded = decodeURIComponent(url.pathname); } catch { throw bad('Bad URL'); }
    let p = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
    if (p === '/' || p === '\\') p = '/index.html';
    const file = path.join(PUBLIC_DIR, p);
    if (!(file === PUBLIC_DIR || file.startsWith(PUBLIC_DIR + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      const nf = path.join(PUBLIC_DIR, '404.html');                       // friendly "page not found" page
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.existsSync(nf) ? fs.createReadStream(nf).pipe(res) : res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    if (e && e.code === 'ERR_INVALID_ARG_TYPE' && /SQLite/.test(e.message)) return sendJson(res, 400, { error: 'Bad request' });   // a missing or wrong-typed field
    if (e instanceof HttpError) return sendJson(res, e.code, { error: e.message, ...(e.extra || {}) });
    console.error(e); sendJson(res, 500, { error: 'Server error' });
  }
});
module.exports = server;
if (require.main === module) {
  server.listen(PORT, () => console.log(`ACC Online Assessments running on http://localhost:${PORT}`));
  require('./lib/notify').start(); backup.startSchedule(); require('./lib/firestore').start(); monitor.purge(); setInterval(monitor.purge, 6 * 3600 * 1000).unref();
}