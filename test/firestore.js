'use strict';
/**
 * Firestore mirror (optional). SQLite stays the live database; this copies its rows to Google Firestore
 * as a cloud copy. Zero dependencies: talks to the Firestore REST API and signs its own service-account token.
 *
 * Turned on only when BOTH are set:
 *   FIREBASE_PROJECT_ID
 *   FIREBASE_SERVICE_ACCOUNT       (the whole key JSON as text)   or   FIREBASE_SERVICE_ACCOUNT_FILE (path to the key file)
 * Optional: FIREBASE_SYNC_MINUTES (default 10), FIREBASE_PREFIX (collection prefix, default "acc_").
 * Never copied: password hashes, login sessions, camera snapshots.
 */
const crypto = require('node:crypto'), fs = require('node:fs');
const A = require('./app');

const TOKEN_URL = process.env.FIREBASE_TOKEN_URL || 'https://oauth2.googleapis.com/token', API = process.env.FIREBASE_API_BASE || 'https://firestore.googleapis.com/v1';   // overridable for tests
const SKIP = new Set(['sessions', 'snaps', 'sqlite_sequence', 'outbox']);       // secrets / big / temporary
const HIDE = { users: ['pw'] };                                                 // columns never sent
const last = new Map();                                                         // "table/id" -> row hash (what Firestore already has)
let token = null, tokenExp = 0, state = { enabled: false, lastRun: 0, ok: null, written: 0, deleted: 0, error: '' };

const key = () => {
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT || (process.env.FIREBASE_SERVICE_ACCOUNT_FILE ? fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE, 'utf8') : '');
    if (!raw) return null; const k = JSON.parse(raw); return k.client_email && k.private_key ? k : null;
  } catch { return null; }
};
const enabled = () => !!(process.env.FIREBASE_PROJECT_ID && key());
const b64 = x => Buffer.from(x).toString('base64url');

async function getToken() {
  if (token && Date.now() < tokenExp - 60000) return token;
  const k = key(), t = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64(JSON.stringify({ iss: k.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: TOKEN_URL, iat: t, exp: t + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(k.private_key, 'base64url');
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + sig, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw new Error('Google sign-in failed: ' + (j.error_description || j.error || r.status));
  token = j.access_token; tokenExp = Date.now() + (j.expires_in || 3600) * 1000; return token;
}

const val = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'bigint' ? { integerValue: String(v) } : { stringValue: String(v).slice(0, 900000) };
const docId = parts => { const s = parts.join('~'); return /^[A-Za-z0-9_~.@-]{1,200}$/.test(s) && !/^\.+$/.test(s) ? s : 'h_' + crypto.createHash('sha1').update(s).digest('hex'); };

function collect() {
  const out = [];
  for (const { name } of A.q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")) {
    if (SKIP.has(name)) continue;
    const info = A.q(`PRAGMA table_info("${name}")`), pk = info.filter(c => c.pk).sort((a, b) => a.pk - b.pk).map(c => c.name);
    const cols = info.map(c => c.name).filter(c => !(HIDE[name] || []).includes(c));
    for (const row of A.q(`SELECT ${cols.map(c => '"' + c + '"').join(',')} FROM "${name}"`)) {
      const id = docId(pk.length ? pk.map(c => row[c]) : [crypto.createHash('sha1').update(JSON.stringify(row)).digest('hex')]);
      out.push({ k: name + '/' + id, col: name, id, row });
    }
  }
  return out;
}

async function commit(writes) {
  const base = `projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  const r = await fetch(`${API}/${base}:commit`, { method: 'POST', headers: { Authorization: 'Bearer ' + await getToken(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error('Firestore said ' + r.status + ': ' + ((j.error && j.error.message) || '')); }
}

async function syncNow() {
  if (!enabled()) throw new Error('Firebase is not configured');
  const prefix = process.env.FIREBASE_PREFIX || 'acc_', base = `projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  const rows = collect(), seen = new Set(), writes = []; let written = 0, deleted = 0;
  for (const x of rows) {
    seen.add(x.k); const h = crypto.createHash('sha1').update(JSON.stringify(x.row)).digest('hex');
    if (last.get(x.k) === h) continue;
    const fields = {}; for (const [c, v] of Object.entries(x.row)) fields[c] = val(v);
    writes.push({ k: x.k, h, w: { update: { name: `${base}/${prefix}${x.col}/${x.id}`, fields } } });
  }
  for (const k of [...last.keys()]) if (!seen.has(k)) { const [col, id] = k.split('/'); writes.push({ k, del: true, w: { delete: `${base}/${prefix}${col}/${id}` } }); }
  for (let i = 0; i < writes.length; i += 400) {
    const part = writes.slice(i, i + 400); await commit(part.map(p => p.w));
    for (const p of part) if (p.del) { last.delete(p.k); deleted++; } else { last.set(p.k, p.h); written++; }
  }
  state = { enabled: true, lastRun: A.now(), ok: true, written, deleted, error: '', total: rows.length };
  return state;
}

function status() { return { ...state, enabled: enabled(), project: process.env.FIREBASE_PROJECT_ID ? process.env.FIREBASE_PROJECT_ID : '' }; }

function start() {
  if (!enabled()) return;
  const mins = Math.max(1, parseInt(process.env.FIREBASE_SYNC_MINUTES) || 10);
  const tick = () => syncNow().catch(e => { state = { ...state, enabled: true, lastRun: A.now(), ok: false, error: e.message }; console.error('Firebase sync problem:', e.message); });
  setTimeout(tick, 8000).unref(); setInterval(tick, mins * 60000).unref(); console.log('Firebase mirror is on (every ' + mins + ' min).');
}
module.exports = { enabled, status, syncNow, start, collect };
