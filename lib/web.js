'use strict';
/** Routing table, sessions and rate-limiting helpers. */
const crypto = require('node:crypto');
const C = require('./core');
const { q1, run, now, sha } = C;

const SECURE_COOKIE = process.env.COOKIE_SECURE === '1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';

const routes = [];
const route = (method, pattern, roles, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), roles, fn });

function parseCookies(req) {
  const o = {};
  (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) { const v = p.slice(i + 1).trim(), k = p.slice(0, i).trim(); try { o[k] = decodeURIComponent(v); } catch { o[k] = v; } } });
  return o;
}
function startSession(res, userId) {
  const tok = crypto.randomBytes(32).toString('base64url'), exp = now() + 12 * 3600e3;
  run('INSERT INTO sessions(tok,uid,expires,last) VALUES(?,?,?,?)', sha(tok), userId, exp, now());
  res.setHeader('Set-Cookie', `acc_sid=${tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${12 * 3600}${SECURE_COOKIE ? '; Secure' : ''}`);
}
function currentUser(req) {
  const tok = parseCookies(req).acc_sid; if (!tok) return null;
  const s = q1('SELECT * FROM sessions WHERE tok=?', sha(tok));
  if (!s) return null;
  const idleMs = Math.max(5, +C.getSetting('idleMinutes') || 60) * 60e3;
  if (s.expires < now() || now() - (s.last || 0) > idleMs) { run('DELETE FROM sessions WHERE tok=?', s.tok); return null; }
  if (now() - (s.last || 0) > 60e3) run('UPDATE sessions SET last=? WHERE tok=?', now(), s.tok);
  const u = q1('SELECT * FROM users WHERE id=?', s.uid);
  return u && !u.disabled && u.approved !== 0 ? u : null;
}
setInterval(() => { run('DELETE FROM sessions WHERE expires<?', now()); run('DELETE FROM reset_tokens WHERE expires<?', now()); prune(); }, 3600e3).unref();

const clientIp = req => TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress : req.socket.remoteAddress;

/* generic fixed-window limiter: limit(key, max, windowMs) -> true when the call is allowed */
const buckets = new Map();
function limit(key, max, windowMs) {
  let b = buckets.get(key);
  if (!b || b.reset < now()) b = { n: 0, reset: now() + windowMs };
  b.n++; buckets.set(key, b);
  return b.n <= max;
}
function prune() { for (const [k, b] of buckets) if (b.reset < now()) buckets.delete(k); }
/* failed-login counter: 8 tries / 15 min per ip+email */
const tries = new Map();
function throttle(key) {
  const t = tries.get(key) || { n: 0, reset: now() + 15 * 60e3 };
  if (t.reset < now()) { t.n = 0; t.reset = now() + 15 * 60e3; }
  tries.set(key, t); return t;
}
setInterval(() => { for (const [k, t] of tries) if (t.reset < now()) tries.delete(k); }, 600e3).unref();

const cleanUser = u => u && ({ id: u.id, role: u.role, name: u.name, email: u.email, grade: u.grade, disabled: !!u.disabled });

/* ownership helpers */
function ownAssessment(user, id) {
  const a = q1('SELECT * FROM assessments WHERE id=?', id);
  if (!a) throw C.notFound();
  if (user.role !== 'admin' && a.by !== user.id) throw C.forbidden();
  return a;
}
function ownAttempt(user, id) {
  const att = q1('SELECT * FROM attempts WHERE id=?', id);
  if (!att || att.sid !== user.id) throw C.notFound();
  return att;
}
const eligible = (a, u) => !a.grade || a.grade === u.grade;

module.exports = { routes, route, parseCookies, startSession, currentUser, clientIp, limit, throttle, tries, cleanUser, ownAssessment, ownAttempt, eligible, SECURE_COOKIE, TRUST_PROXY };
