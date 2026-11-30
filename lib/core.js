'use strict';
/**
 * Shared core: database, schema + safe migrations, settings, helpers, audit log,
 * question validation and grading. Everything else (routes/*) builds on this.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'acc.db');
const db = new DatabaseSync(DB_FILE);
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
CREATE TABLE IF NOT EXISTS archive(
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, by_uid TEXT, reason TEXT NOT NULL,
  aid TEXT, assessment TEXT, sid TEXT, student TEXT, status TEXT, score REAL, total REAL, data TEXT, events TEXT);
CREATE TABLE IF NOT EXISTS reset_tokens(
  hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL, by_uid TEXT);
CREATE TABLE IF NOT EXISTS bank(
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, subject TEXT NOT NULL, topic TEXT DEFAULT '',
  shared INTEGER DEFAULT 0, question TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS appeals(
  id TEXT PRIMARY KEY, att TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE, sid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', response TEXT, decided_at INTEGER, decided_by TEXT, UNIQUE(att));
`);

/* additive, idempotent migrations: existing databases keep working */
function addCol(table, col, def) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
[['assessments', 'start_at', 'INTEGER'], ['assessments', 'end_at', 'INTEGER'], ['assessments', 'pick_n', 'INTEGER'], ['assessments', 'retake_pct', 'INTEGER'],
 ['assessments', 'late_policy', "TEXT DEFAULT 'block'"], ['assessments', 'late_penalty', 'INTEGER DEFAULT 0'],
 ['assessments', 'practice', 'INTEGER DEFAULT 0'], ['assessments', 'updated', 'INTEGER'],
 ['users', 'approved', 'INTEGER DEFAULT 1'], ['users', 'last_login', 'INTEGER'], ['users', 'login_count', 'INTEGER DEFAULT 0'],
 ['users', 'teach_grades', "TEXT DEFAULT ''"], ['users', 'teach_subjects', "TEXT DEFAULT ''"],
 ['sessions', 'last', 'INTEGER'], ['attempts', 'cleared', 'INTEGER DEFAULT 0'],
 ['submissions', 'late', 'INTEGER DEFAULT 0'], ['submissions', 'penalty', 'INTEGER DEFAULT 0'], ['submissions', 'raw_marks', 'REAL'], ['submissions', 'graded_at', 'INTEGER']].forEach(a => addCol(...a));
db.exec('CREATE INDEX IF NOT EXISTS idx_events_att ON events(att); CREATE INDEX IF NOT EXISTS idx_attempts_sid ON attempts(sid); CREATE INDEX IF NOT EXISTS idx_audit_at ON audit(at);');

/* ---------------- helpers ---------------- */
const now = () => Date.now();
const uid = () => crypto.randomBytes(8).toString('hex');
const q = (sql, ...p) => db.prepare(sql).all(...p);
const q1 = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);
function tx(fn) { // all-or-nothing group of writes (handlers are synchronous, so nothing can interleave)
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const scryptAsync = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, (e, k) => e ? rej(e) : res(k)));
async function hashPwAsync(pw) { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + (await scryptAsync(pw, salt)).toString('hex'); }
function hashPw(pw) { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + crypto.scryptSync(pw, salt, 64).toString('hex'); }
function checkPw(pw, stored) {
  const [s, h] = String(stored).split(':'); if (!s || !h) return false;
  const a = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
class HttpError extends Error { constructor(code, msg, extra) { super(msg); this.code = code; this.extra = extra; } }
const bad = m => new HttpError(400, m), forbidden = (m = 'Not allowed') => new HttpError(403, m), notFound = (m = 'Not found') => new HttpError(404, m);
const text = (v, max, what) => { v = String(v ?? '').trim(); if (!v || v.length > max) throw bad(`${what} is required (max ${max} characters).`); return v; };
const optText = (v, max, what) => { v = String(v ?? '').trim(); if (v.length > max) throw bad(`${what} is too long (max ${max} characters).`); return v; };
const intIn = (v, lo, hi, what) => { v = Number(v); if (!Number.isFinite(v) || v < lo || v > hi) throw bad(`${what} must be between ${lo} and ${hi}.`); return v; };
const isEmail = e => /^\S+@\S+\.\S+$/.test(e || '') && String(e).length <= 200;
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const GRADES = ['Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'Grade 13'];

/* ---------------- settings ---------------- */
const SETTING_DEFAULTS = { allowRegistration: '1', requireApproval: '0', registrationCode: '', subjects: '[]', strongWeight: '8', flagBelow: '85', reviewBelow: '60',
  weights: '{}', idleMinutes: '60', keepBackups: '14' };
const getSetting = (k, d) => { const r = q1('SELECT value FROM settings WHERE key=?', k); return r ? r.value : (d !== undefined ? d : SETTING_DEFAULTS[k]); };
const setSetting = (k, v) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v));
const jsonSetting = (k, d) => { try { return JSON.parse(getSetting(k)); } catch { return d; } };
const DEFAULT_WEIGHT = { tab: 15, blur: 8, fs: 15, paste: 15, copy: 10, ctx: 3, key: 5, dev: 15, noface: 10, multiface: 20, reload: 2, bulk: 15, offline: 5 };
// 'reload' is logged for review but is deliberately NOT a strong warning (weight < strongWeight): a refresh or a network drop must not end an exam.
const weights = () => { const o = jsonSetting('weights', {}), w = { ...DEFAULT_WEIGHT }; for (const k in w) if (Number.isFinite(+o[k]) && +o[k] >= 0 && +o[k] <= 100) w[k] = Math.round(+o[k]); return w; };
const strongAt = () => intIn(getSetting('strongWeight'), 1, 100, 'strongWeight');
const thresholds = () => ({ flagBelow: +getSetting('flagBelow'), reviewBelow: +getSetting('reviewBelow') });
const subjects = () => { const s = jsonSetting('subjects', []); return Array.isArray(s) ? s.filter(x => typeof x === 'string') : []; };

/* ---------------- audit log ---------------- */
function audit(user, action, target = '', detail = '') {
  const d = typeof detail === 'string' ? detail : JSON.stringify(detail);
  run('INSERT INTO audit(at,uid,name,role,action,target,detail) VALUES(?,?,?,?,?,?,?)', now(), user ? user.id : null, user ? user.name : 'system', user ? user.role : '', action, String(target).slice(0, 200), d.slice(0, 2000));
}
/* keep the evidence before an attempt is removed (retake, delete assessment/user) */
function archiveAttempt(att, reason, by) {
  const a = q1('SELECT title FROM assessments WHERE id=?', att.aid) || {}, u = q1('SELECT name FROM users WHERE id=?', att.sid) || {};
  run('INSERT INTO archive(at,by_uid,reason,aid,assessment,sid,student,status,score,total,data,events) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    now(), by ? by.id : null, reason, att.aid, a.title || '', att.sid, u.name || '', att.status, att.score, att.total, att.data, JSON.stringify(q('SELECT type,at,w,detail FROM events WHERE att=? ORDER BY id', att.id)));
}

/* ---------------- questions: validation and grading ---------------- */
const Q_TYPES = ['mcq', 'tf', 'num', 'short'];
function cleanQuestion(x) {
  if (!x || typeof x !== 'object') throw bad('Bad question.');
  const qtext = String(x.q || '').trim();
  if (!qtext || qtext.length > 1000) throw bad('Every question needs text (max 1000 characters).');
  const m = intIn(x.m, 1, 100, 'Question marks');
  const e = optText(x.e, 500, 'Explanation'), out = { t: x.t, q: qtext, m };
  if (e) out.e = e;
  switch (x.t) {
    case 'mcq':
      if (!Array.isArray(x.o) || x.o.length !== 4 || x.o.some(v => !String(v || '').trim() || String(v).length > 300) || ![0, 1, 2, 3].includes(x.a)) throw bad('Multiple choice needs 4 options and a correct one.');
      return { ...out, o: x.o.map(v => String(v).trim()), a: x.a };
    case 'tf':
      if (![0, 1].includes(x.a)) throw bad('True/false needs the correct answer.');
      return { ...out, a: x.a };           // 0 = True, 1 = False
    case 'num': {
      const a = Number(x.a), tol = x.tol === undefined || x.tol === '' ? 0 : Number(x.tol);
      if (x.a === '' || x.a === null || !Number.isFinite(a)) throw bad('Number questions need a numeric answer.');
      if (!Number.isFinite(tol) || tol < 0 || tol > 1e9) throw bad('Tolerance must be 0 or more.');
      return { ...out, a, tol };
    }
    case 'short': {
      const a = String(x.a || '').trim(); if (!a || a.length > 500) throw bad('Short answers need an accepted answer.');
      return { ...out, a };
    }
    default: throw bad('Unknown question type.');
  }
}
const normText = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const parseNum = v => { const s = String(v ?? '').trim().replace(/,/g, ''); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
function autoMarks(qq, ans) {
  if (ans == null || ans === '') return 0;
  switch (qq.t) {
    case 'mcq': case 'tf': return ans === qq.a ? qq.m : 0;
    case 'num': { const v = parseNum(ans); return v !== null && Math.abs(v - qq.a) <= (qq.tol || 0) + 1e-9 ? qq.m : 0; }
    default: return [normText(qq.a), ...String(qq.a).split(',').map(normText)].includes(normText(ans)) ? qq.m : 0;   // whole key, or any comma-separated alternative
  }
}
function gradeAttempt(a, data) {
  let score = 0, total = 0; const all = JSON.parse(a.questions), per = {};
  (data.order || all.map((_, i) => i)).forEach(i => {
    const qq = all[i]; total += qq.m;
    let got = autoMarks(qq, data.answers[i]); const mo = data.manual && data.manual[i];
    if (mo && Number.isFinite(mo.m)) got = Math.min(qq.m, Math.max(0, mo.m));
    per[i] = got; score += got;
  });
  return { score: Math.round(score * 100) / 100, total, per };
}
/* what a student may see of a question (never the key) */
const publicQuestion = x => { const o = { t: x.t, q: x.q, m: x.m }; if (x.t === 'mcq') o.o = x.o; return o; };
const answerText = (qq, v) => v == null || v === '' ? '' : qq.t === 'mcq' ? qq.o[v] : qq.t === 'tf' ? (v === 0 ? 'True' : 'False') : String(v);
const keyText = qq => qq.t === 'mcq' ? qq.o[qq.a] : qq.t === 'tf' ? (qq.a === 0 ? 'True' : 'False') : qq.t === 'num' ? String(qq.a) + (qq.tol ? ` (± ${qq.tol})` : '') : qq.a;

/* ---------------- integrity ---------------- */
const integrity = attId => {
  const att = q1('SELECT cleared FROM attempts WHERE id=?', attId); if (att && att.cleared) return 100;
  return Math.max(0, 100 - q1('SELECT COALESCE(SUM(w),0) s FROM events WHERE att=?', attId).s);
};
const strongCount = attId => q1('SELECT COUNT(*) c FROM events WHERE att=? AND w>=?', attId, strongAt()).c;

/* ---------------- first-run admin ---------------- */
function ensureAdmin() {
  if (q1("SELECT 1 FROM users WHERE role='admin'")) return;
  const email = (process.env.ADMIN_EMAIL || 'admin@school.local').toLowerCase();
  const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  run('INSERT INTO users(id,role,name,email,pw,created) VALUES(?,?,?,?,?,?)', uid(), 'admin', 'School Administrator', email, hashPw(pw), now());
  console.log('\n=== First run: administrator account created ===');
  console.log('  Email:    ' + email);
  console.log('  Password: ' + pw + (process.env.ADMIN_PASSWORD ? '' : '   <-- write this down, it is shown only once'));
  console.log('================================================\n');
}

module.exports = { ROOT, DATA_DIR, DB_FILE, db, now, uid, q, q1, run, tx, sha, hashPw, hashPwAsync, checkPw, HttpError, bad, forbidden, notFound, text, optText, intIn, isEmail, shuffle, GRADES,
  SETTING_DEFAULTS, getSetting, setSetting, jsonSetting, DEFAULT_WEIGHT, weights, strongAt, thresholds, subjects, audit, archiveAttempt,
  Q_TYPES, cleanQuestion, normText, parseNum, autoMarks, gradeAttempt, publicQuestion, answerText, keyText, integrity, strongCount, ensureAdmin };
