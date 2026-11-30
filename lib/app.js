'use strict';
/**
 * Shared core: database, schema + migrations, helpers, settings, audit log,
 * evidence archive, grading, route registry. Every file in routes/ builds on this.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SECURE_COOKIE = process.env.COOKIE_SECURE === '1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'acc.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN('admin','teacher','student')),
  name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, pw TEXT NOT NULL, grade TEXT DEFAULT '',
  disabled INTEGER DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  tok TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS assessments(
  id TEXT PRIMARY KEY, type TEXT NOT NULL, title TEXT NOT NULL, subject TEXT NOT NULL, grade TEXT,
  duration INTEGER, max_violations INTEGER, camera INTEGER DEFAULT 0, open INTEGER DEFAULT 1,
  by TEXT NOT NULL REFERENCES users(id), created INTEGER NOT NULL,
  due INTEGER, max_marks INTEGER, instructions TEXT, questions TEXT);
CREATE TABLE IF NOT EXISTS attempts(
  id TEXT PRIMARY KEY, aid TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  sid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start INTEGER NOT NULL, ends_at INTEGER NOT NULL, status TEXT NOT NULL,
  score REAL, total REAL, end INTEGER, data TEXT NOT NULL, UNIQUE(aid,sid));
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, att TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  type TEXT NOT NULL, at INTEGER NOT NULL, w INTEGER NOT NULL, detail TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS submissions(
  id TEXT PRIMARY KEY, aid TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  sid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL, pasted INTEGER DEFAULT 0, at INTEGER NOT NULL, marks REAL, feedback TEXT, UNIQUE(aid,sid));
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS feedback(
  id TEXT PRIMARY KEY, uid TEXT REFERENCES users(id) ON DELETE SET NULL, name TEXT, role TEXT,
  category TEXT NOT NULL, rating INTEGER, message TEXT NOT NULL, at INTEGER NOT NULL, resolved INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS audit(
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, uid TEXT, name TEXT, role TEXT,
  action TEXT NOT NULL, target TEXT DEFAULT '', detail TEXT DEFAULT '');
CREATE INDEX IF NOT EXISTS audit_at ON audit(at);
CREATE TABLE IF NOT EXISTS archive(
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, by_uid TEXT, by_name TEXT, reason TEXT,
  kind TEXT NOT NULL, aid TEXT, sid TEXT, student TEXT, title TEXT, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bank(
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, subject TEXT NOT NULL,
  topic TEXT DEFAULT '', q TEXT NOT NULL, shared INTEGER DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS classes(
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, grade TEXT NOT NULL, kind TEXT DEFAULT 'school',
  teacher TEXT REFERENCES users(id) ON DELETE SET NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS teaching(
  grade TEXT NOT NULL, subject TEXT NOT NULL COLLATE NOCASE, teacher TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(grade, subject));
CREATE TABLE IF NOT EXISTS snaps(attempt TEXT NOT NULL, n INTEGER NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY(attempt, n));
CREATE TABLE IF NOT EXISTS announcements(id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, grade TEXT, class_id TEXT, by TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resetreq(
  id TEXT PRIMARY KEY, email TEXT NOT NULL, uid TEXT, at INTEGER NOT NULL, handled INTEGER DEFAULT 0);
`);

/* ---- additive migrations: safe to run on an existing database ---- */
const hasCol = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c);
const addCol = (t, c, def) => { if (!hasCol(t, c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
[['assessments','start_at','INTEGER'],['assessments','end_at','INTEGER'],['assessments','pick_n','INTEGER'],['assessments','retake_pct','INTEGER'],
 ['assessments','practice','INTEGER DEFAULT 0'],['assessments','late_policy',"TEXT DEFAULT 'block'"],['assessments','late_pct','INTEGER DEFAULT 0'],
 ['assessments','allow_file','INTEGER DEFAULT 0'],['assessments','updated','INTEGER'],
 ['users','pending','INTEGER DEFAULT 0'],['users','must_change','INTEGER DEFAULT 0'],['users','scope',"TEXT DEFAULT ''"],
 ['users','last_login','INTEGER'],['users','class_id','TEXT'],['users','avatar','INTEGER'],['assessments','class_id','TEXT'],['users','logins','INTEGER DEFAULT 0'],
 ['sessions','last','INTEGER'],
 ['attempts','appeal','TEXT'],['attempts','appeal_at','INTEGER'],['attempts','review','TEXT'],['attempts','review_note','TEXT'],['attempts','reviewed_by','TEXT'],['attempts','reviewed_at','INTEGER'],
 ['submissions','late','INTEGER DEFAULT 0'],['submissions','raw_marks','REAL'],['submissions','file_id','TEXT'],['submissions','file_name','TEXT'],['submissions','file_mime','TEXT']
].forEach(([t, c, d]) => addCol(t, c, d));

/* ---- allow the "parent" role: SQLite cannot change a CHECK rule in place, so the users table is rebuilt once (a copy of the database is saved first) ---- */
(function parentRole() {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (!row || /'parent'/.test(row.sql)) return;
  try { fs.copyFileSync(path.join(DATA_DIR, 'acc.db'), path.join(DATA_DIR, 'acc-before-parent-upgrade.db')); } catch {}
  const idx = db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='users' AND sql IS NOT NULL").all().map(x => x.sql);
  const sql = row.sql.replace("'student')", "'student','parent')").replace(/CREATE TABLE\s+(IF NOT EXISTS\s+)?"?users"?/i, 'CREATE TABLE users_new');
  if (!/'parent'/.test(sql)) throw new Error('Could not upgrade the users table.');
  db.exec('PRAGMA foreign_keys=OFF; BEGIN');
  try { db.exec(sql); db.exec('INSERT INTO users_new SELECT * FROM users; DROP TABLE users; ALTER TABLE users_new RENAME TO users'); idx.forEach(i => db.exec(i)); db.exec('COMMIT'); }
  catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys=ON'); }
})();
db.exec(`CREATE TABLE IF NOT EXISTS parent_links(parent TEXT NOT NULL, student TEXT NOT NULL, PRIMARY KEY(parent, student));
CREATE TABLE IF NOT EXISTS attendance(student TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL, by_uid TEXT, PRIMARY KEY(student, day));`);



/* ---------------- helpers ---------------- */
const now = () => Date.now();
const uid = () => crypto.randomBytes(8).toString('hex');
const q = (sql, ...p) => db.prepare(sql).all(...p);
const q1 = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);
function tx(fn) {            // all-or-nothing group of writes
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}
const GRADES = ['Grade 6','Grade 7','Grade 8','Grade 9','Grade 10','Grade 11','Grade 12','Grade 13'];
const STRONG = 8;    // an event of this weight or more counts as a "warning"

function hashPw(pw) { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + crypto.scryptSync(pw, salt, 64).toString('hex'); }
function hashPwAsync(pw) {
  return new Promise((res, rej) => { const salt = crypto.randomBytes(16);
    crypto.scrypt(pw, salt, 64, (e, k) => e ? rej(e) : res(salt.toString('hex') + ':' + k.toString('hex'))); });
}
function checkPw(pw, stored) {
  const [s, h] = String(stored).split(':');
  const a = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function checkPwAsync(pw, stored) {            // same check, but the hashing runs off the main thread so 300 sign-ins do not freeze the server
  const [s, h] = String(stored).split(':');
  return new Promise((res, rej) => crypto.scrypt(pw, Buffer.from(s, 'hex'), 64, (e, a) => { if (e) return rej(e); const b = Buffer.from(h, 'hex'); res(a.length === b.length && crypto.timingSafeEqual(a, b)); }));
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const getSetting = (k, d) => { const r = q1('SELECT value FROM settings WHERE key=?', k); return r ? r.value : d; };
const setSetting = (k, v) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v));
const getJson = (k, d) => { try { const v = JSON.parse(getSetting(k, '')); return v ?? d; } catch { return d; } };
const parseScope = u => { try { const s = JSON.parse(u.scope || ''); return { grades: Array.isArray(s.grades) ? s.grades : [], subjects: Array.isArray(s.subjects) ? s.subjects : [] }; } catch { return { grades: [], subjects: [] }; } };
const cleanUser = u => u && ({ id:u.id, role:u.role, name:u.name, email:u.email, grade:u.grade, classId:u.class_id || null, avatar:u.avatar || 0, phone:u.phone || '', notify:u.notify !== 0, disabled:!!u.disabled, mustChange:!!u.must_change, scope: u.role === 'teacher' ? parseScope(u) : undefined });

class HttpError extends Error { constructor(code, msg, extra) { super(msg); this.code = code; this.extra = extra; } }
const bad = (m, extra) => new HttpError(400, m, extra), forbidden = (m = 'Not allowed') => new HttpError(403, m), notFound = (m = 'Not found') => new HttpError(404, m);
const text = (v, max, what) => { v = String(v ?? '').trim(); if (!v || v.length > max) throw bad(`${what} is required (max ${max} characters).`); return v; };
const intIn = (v, lo, hi, what) => { v = Number(v); if (!Number.isFinite(v) || v < lo || v > hi) throw bad(`${what} must be between ${lo} and ${hi}.`); return v; };

/* ---------------- audit log + evidence archive ---------------- */
function audit(user, action, target = '', detail = '') {
  run('INSERT INTO audit(at,uid,name,role,action,target,detail) VALUES(?,?,?,?,?,?,?)', now(), user ? user.id : null, user ? user.name : 'system', user ? user.role : '', action, String(target).slice(0, 200), String(detail).slice(0, 500));
}
/** Keep a permanent copy of an attempt (answers + integrity events) before it is deleted. */
function archiveAttempt(att, reason, by) {
  const a = q1('SELECT title FROM assessments WHERE id=?', att.aid) || {}, s = q1('SELECT name FROM users WHERE id=?', att.sid) || {};
  run('INSERT INTO archive(id,at,by_uid,by_name,reason,kind,aid,sid,student,title,payload) VALUES(?,?,?,?,?,?,?,?,?,?,?)', uid(), now(), by ? by.id : null, by ? by.name : 'system', reason, 'attempt', att.aid, att.sid, s.name || '', a.title || '',
    JSON.stringify({ attempt: att, events: q('SELECT type,at,w,detail FROM events WHERE att=? ORDER BY id', att.id) }));
}
function archiveSubmission(sub, reason, by) {
  const a = q1('SELECT title FROM assessments WHERE id=?', sub.aid) || {}, s = q1('SELECT name FROM users WHERE id=?', sub.sid) || {};
  run('INSERT INTO archive(id,at,by_uid,by_name,reason,kind,aid,sid,student,title,payload) VALUES(?,?,?,?,?,?,?,?,?,?,?)', uid(), now(), by ? by.id : null, by ? by.name : 'system', reason, 'submission', sub.aid, sub.sid, s.name || '', a.title || '', JSON.stringify({ submission: sub }));
}

/* ---------------- integrity configuration ---------------- */
const DEFAULT_WEIGHT = { tab:15, blur:8, fs:15, paste:15, copy:10, ctx:3, key:5, dev:15, noface:10, multiface:20, reload:2, bulk:15, offline:5 };
// 'reload' is logged for review but is deliberately NOT a strong warning (weight < 8): a refresh or a network drop must not end an exam.
function weights() { const o = getJson('weights', {}), w = { ...DEFAULT_WEIGHT }; for (const k in w) if (Number.isFinite(+o[k]) && +o[k] >= 0 && +o[k] <= 100) w[k] = Math.round(+o[k]); return w; }
function thresholds() { const c = +getSetting('integrityClear', 85), r = +getSetting('integrityReview', 60); return { clear: c, review: Math.min(r, c) }; }
const integrity = att => {
  const t = q1('SELECT review FROM attempts WHERE id=?', att); if (t && t.review === 'dismissed') return 100;
  const r = q1('SELECT COALESCE(SUM(w),0) s FROM events WHERE att=?', att); return Math.max(0, 100 - r.s);
};
const strongCount = att => q1('SELECT COUNT(*) c FROM events WHERE att=? AND w>=?', att, STRONG).c;

/* ---------------- questions & grading ---------------- */
const normText = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const QTYPES = ['mcq', 'short', 'tf', 'num', 'match', 'essay'];
/** Validate + normalise one question from a teacher. Returns the stored shape. */
function cleanQuestion(x) {
  if (!x || !x.q || String(x.q).length > 1000) throw bad('Every question needs text (max 1000 characters).');
  intIn(x.m, 1, 100, 'Question marks');
  const base = { q: String(x.q), m: +x.m }, e = String(x.e || '').trim().slice(0, 500); if (e) base.e = e;
  if (x.img) { if (!/^[0-9a-f]{16}$/.test(String(x.img))) throw bad('Bad image reference.'); base.img = String(x.img); }
  switch (x.t) {
    case 'mcq':
      if (!Array.isArray(x.o) || x.o.length !== 4 || x.o.some(v => !v || String(v).length > 300) || ![0,1,2,3].includes(x.a)) throw bad('Multiple choice needs 4 options and a correct one.');
      return { t:'mcq', ...base, o:x.o.map(String), a:x.a };
    case 'tf':
      if (typeof x.a !== 'boolean') throw bad('True/false needs a correct answer.');
      return { t:'tf', ...base, a:x.a };
    case 'num': {
      const a = Number(x.a), tol = x.tol === undefined || x.tol === '' ? 0 : Number(x.tol);
      if (x.a === '' || x.a === null || !Number.isFinite(a)) throw bad('Numeric questions need a number as the answer.');
      if (!Number.isFinite(tol) || tol < 0) throw bad('Tolerance must be 0 or more.');
      return { t:'num', ...base, a, tol };
    }
    case 'short':
      if (!x.a || String(x.a).length > 500) throw bad('Short answers need an accepted answer.');
      return { t:'short', ...base, a:String(x.a) };
    case 'match': {
      const pairs = Array.isArray(x.pairs) ? x.pairs.map(p => ({ l: String(p && p.l || '').trim(), r: String(p && p.r || '').trim() })) : [];
      if (pairs.length < 2 || pairs.length > 8 || pairs.some(p => !p.l || !p.r || p.l.length > 120 || p.r.length > 120)) throw bad('Matching needs 2 to 8 pairs, each with a left and a right item (max 120 characters).');
      const dup = a => new Set(a.map(v => v.toLowerCase())).size !== a.length;
      if (dup(pairs.map(p => p.l)) || dup(pairs.map(p => p.r))) throw bad('Items in a matching question must all be different.');
      return { t:'match', ...base, pairs };
    }
    case 'essay': {
      let rubric = [];
      if (x.rubric !== undefined && x.rubric !== null && !(Array.isArray(x.rubric) && !x.rubric.length)) {
        if (!Array.isArray(x.rubric) || x.rubric.length > 8) throw bad('A rubric can have up to 8 criteria.');
        rubric = x.rubric.map(r => ({ c: String(r && r.c || '').trim().slice(0, 100), m: Number(r && r.m) }));
        if (rubric.some(r => !r.c || !Number.isInteger(r.m) || r.m < 1)) throw bad('Every rubric criterion needs a name and whole marks.');
        if (rubric.reduce((a, r) => a + r.m, 0) !== +x.m) throw bad('The rubric marks must add up to the question marks (' + x.m + ').');
      }
      const words = x.words ? Math.min(2000, Math.max(10, parseInt(x.words) || 0)) : 0;
      return { t:'essay', ...base, rubric, words, a: String(x.a || '').slice(0, 2000) };
    }
    default: throw bad('Unknown question type.');
  }
}
/** share of the question's marks earned, 0..1 (essays are marked by hand, so 0 until then) */
function credit(qq, ans) {
  if (qq.t === 'essay') return 0;
  if (qq.t === 'match') { if (!Array.isArray(ans)) return 0; return qq.pairs.filter((p, k) => normText(ans[k]) === normText(p.r)).length / qq.pairs.length; }
  return isCorrect(qq, ans) ? 1 : 0;
}
/** What a student may see of a question: never the answer or the explanation. */
const publicQuestion = x => { const o = x.t === 'mcq' ? { t:'mcq', q:x.q, o:x.o, m:x.m }
    : x.t === 'match' ? { t:'match', q:x.q, m:x.m, left:x.pairs.map(p => p.l), right:x.pairs.map(p => p.r).sort((a, b) => a.localeCompare(b)) }
    : x.t === 'essay' ? { t:'essay', q:x.q, m:x.m, rubric:(x.rubric || []).map(r => ({ c:r.c, m:r.m })), words:x.words || 0 }
    : { t:x.t, q:x.q, m:x.m }; if (x.img) o.img = x.img; return o; };
/** Is this answer right? */
function isCorrect(qq, ans) {
  if (qq.t === 'match') return credit(qq, ans) === 1;
  if (qq.t === 'essay') return false;
  if (ans === null || ans === undefined || ans === '') return false;
  switch (qq.t) {
    case 'mcq': return ans === qq.a;
    case 'tf': return ans === qq.a;
    case 'num': { const n = Number(String(ans).replace(/,/g, '').trim()); return String(ans).trim() !== '' && Number.isFinite(n) && Math.abs(n - qq.a) <= (qq.tol || 0) + 1e-9; }
    default: return [normText(qq.a), ...String(qq.a).split(',').map(normText)].includes(normText(ans));   // whole key, or any comma-separated alternative
  }
}
/** Score an attempt: automatic marks, replaced per question by any teacher adjustment. */
function gradeAttempt(a, data) {
  let score = 0, total = 0; const all = JSON.parse(a.questions), adj = data.adj || {};
  (data.order || all.map((_, i) => i)).forEach(i => {
    const qq = all[i]; total += qq.m;
    if (adj[i] && Number.isFinite(adj[i].m)) { score += Math.min(Math.max(adj[i].m, 0), qq.m); return; }
    score += Math.round(qq.m * credit(qq, data.answers[i]) * 100) / 100;
  });
  return { score, total };
}
const displayAnswer = (qq, v) => qq.t === 'match' ? (Array.isArray(v) ? qq.pairs.map((p, k) => `${p.l} → ${v[k] || '—'}`).join('; ') : '') : v === undefined || v === null || v === '' ? '' : qq.t === 'mcq' ? String(qq.o[v] ?? '') : qq.t === 'tf' ? (v ? 'True' : 'False') : String(v);
const displayKey = qq => qq.t === 'match' ? qq.pairs.map(p => `${p.l} → ${p.r}`).join('; ') : qq.t === 'essay' ? (qq.a || '(marked by the teacher)') : qq.t === 'mcq' ? qq.o[qq.a] : qq.t === 'tf' ? (qq.a ? 'True' : 'False') : qq.t === 'num' ? String(qq.a) + (qq.tol ? ` (±${qq.tol})` : '') : String(qq.a);

function finishAttempt(att, status) {
  if (att.status !== 'in-progress') return att;
  const a = q1('SELECT * FROM assessments WHERE id=?', att.aid);
  const g = gradeAttempt(a, JSON.parse(att.data));
  run('UPDATE attempts SET status=?,score=?,total=?,end=? WHERE id=?', status, g.score, g.total, now(), att.id);
  try { if (!a.practice && a.type !== 'assignment') require('./notify').queue(att.sid, 'Your result: ' + a.title, a.title + ' (' + a.subject + '): ' + g.score + ' / ' + g.total + '. Open ACC Online Assessments for the full review.', 'result'); } catch {}
  return q1('SELECT * FROM attempts WHERE id=?', att.id);
}
function addEvent(att, type, detail) {
  const W = weights();
  if (!(type in W)) throw bad('Unknown event');
  if (q1('SELECT COUNT(*) c FROM events WHERE att=?', att.id).c >= 500) return { strong: strongCount(att.id), terminated: false };   // cap runaway logs
  run('INSERT INTO events(att,type,at,w,detail) VALUES(?,?,?,?,?)', att.id, type, now(), W[type], String(detail || '').slice(0, 200));
  const a = q1('SELECT * FROM assessments WHERE id=?', att.aid);
  const strong = strongCount(att.id);
  if (strong >= a.max_violations) { finishAttempt(att, 'terminated'); return { strong, terminated: true }; }
  return { strong, terminated: false };
}
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const eligible = (a, u) => (!a.grade || a.grade === u.grade) && (!a.class_id || a.class_id === u.class_id);

function publicAssessment(a) {
  const o = { id:a.id, type:a.type, title:a.title, subject:a.subject, grade:a.grade, classId:a.class_id || null, className:a.class_id ? (q1('SELECT name FROM classes WHERE id=?', a.class_id) || {}).name : null, open:!!a.open, by:a.by, created:a.created };
  if (a.type === 'assignment') Object.assign(o, { due:a.due, maxMarks:a.max_marks, instructions:a.instructions, latePolicy:a.late_policy || 'block', latePct:a.late_pct || 0, allowFile:!!a.allow_file });
  else Object.assign(o, { duration:a.duration, maxViolations:a.max_violations, camera:!!a.camera, startAt:a.start_at, endAt:a.end_at, pickN:a.pick_n, retakePct:a.retake_pct || null, practice:!!a.practice,
    questions: JSON.parse(a.questions).map(publicQuestion) });
  return o;
}
function ownAssessment(user, id) {
  const a = q1('SELECT * FROM assessments WHERE id=?', id);
  if (!a) throw notFound();
  if (user.role !== 'admin' && a.by !== user.id) throw forbidden();
  return a;
}
function ownAttempt(user, id) {
  const att = q1('SELECT * FROM attempts WHERE id=?', id);
  if (!att || att.sid !== user.id) throw notFound();
  return att;
}

/* ---------------- rate limits (in memory) ---------------- */
const buckets = new Map();
function limit(key, max, windowMs) {      // returns true when the caller is OVER the limit
  const t = now(), b = buckets.get(key) || { n: 0, reset: t + windowMs };
  if (b.reset < t) { b.n = 0; b.reset = t + windowMs; }
  b.n++; buckets.set(key, b); return b.n > max;
}
const overLimit = (key, max) => { const b = buckets.get(key); return !!b && b.reset >= now() && b.n >= max; };   // look without counting
const hit = (key, windowMs) => { const t = now(), b = buckets.get(key); if (!b || b.reset < t) buckets.set(key, { n: 1, reset: t + windowMs }); else b.n++; };
const clearLimit = key => buckets.delete(key);
setInterval(() => { const t = now(); for (const [k, b] of buckets) if (b.reset < t) buckets.delete(k); }, 600e3).unref();

/* ---------------- route registry ---------------- */
const routes = [];
const route = (method, pattern, roles, fn, opts = {}) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), roles, fn, opts });

module.exports = {
  fs, path, crypto, db, ROOT, PORT, DATA_DIR, PUBLIC_DIR, SECURE_COOKIE, TRUST_PROXY,
  now, uid, q, q1, run, tx, GRADES, STRONG, hashPw, hashPwAsync, checkPw, checkPwAsync, sha, getSetting, setSetting, getJson, parseScope, cleanUser,
  HttpError, bad, forbidden, notFound, text, intIn, audit, archiveAttempt, archiveSubmission,
  DEFAULT_WEIGHT, weights, thresholds, integrity, strongCount, normText, QTYPES, cleanQuestion, publicQuestion, isCorrect, credit, gradeAttempt, displayAnswer, displayKey,
  finishAttempt, addEvent, shuffle, eligible, publicAssessment, ownAssessment, ownAttempt, limit, overLimit, hit, clearLimit, routes, route
};
