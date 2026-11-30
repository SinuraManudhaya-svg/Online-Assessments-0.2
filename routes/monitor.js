'use strict';
/** Live camera monitor: students send a small camera picture every few seconds; the exam's teacher and the administrator can watch. */
const A = require('../lib/app');
const { fs, path, DATA_DIR, now, q, q1, run, route, HttpError, bad, forbidden, notFound, audit, integrity, ownAssessment, ownAttempt, getSetting } = A;
const DIR = path.join(DATA_DIR, 'uploads', 'snap'); fs.mkdirSync(DIR, { recursive: true });
const RING = 40, MAX = 120 * 1024, MIN_GAP = 4000;
const file = (att, n) => path.join(DIR, `${att}-${n}.jpg`);
const retainMs = () => Math.max(1, +getSetting('snapRetainDays', 30)) * 86400000;

route('POST', '/api/attempts/:id/snap', ['student'], (c) => {
  const att = ownAttempt(c.user, c.params.id); if (att.status !== 'in-progress') return { ok: false };
  const a = q1('SELECT camera FROM assessments WHERE id=?', att.aid); if (!a || !a.camera) return { ok: false };
  let b; try { b = Buffer.from(String(c.body.data || ''), 'base64'); } catch { throw bad('Bad picture.'); }
  if (b.length < 200 || b.length > MAX || b[0] !== 0xff || b[1] !== 0xd8) throw bad('Bad picture.');
  const last = q1('SELECT n,ts FROM snaps WHERE attempt=? ORDER BY ts DESC LIMIT 1', att.id);
  if (last && now() - last.ts < MIN_GAP) return { ok: true, skipped: true };
  const n = last ? (last.n + 1) % RING : 0;
  fs.writeFileSync(file(att.id, n), b, { mode: 0o600 });
  run('INSERT INTO snaps(attempt,n,ts) VALUES(?,?,?) ON CONFLICT(attempt,n) DO UPDATE SET ts=excluded.ts', att.id, n, now());
  return { ok: true };
}, { maxBody: 200 * 1024 });

/** the people watching: in-progress attempts of one assessment, with the latest picture time */
route('GET', '/api/monitor/:aid', ['teacher', 'admin'], (c) => {
  const a = ownAssessment(c.user, c.params.aid);
  if (c.query.open) audit(c.user, 'monitor.open', a.id, a.title);
  const rows = q(`SELECT t.id,t.sid,t.ends_at,t.status,t.start,u.name,u.class_id,(SELECT MAX(ts) FROM snaps WHERE attempt=t.id) snapTs
    FROM attempts t JOIN users u ON u.id=t.sid WHERE t.aid=? AND (t.status='in-progress' OR t.end > ?) ORDER BY t.status!='in-progress', u.name`, a.id, now() - 3600000);
  const cn = Object.fromEntries(q('SELECT id,name FROM classes').map(x => [x.id, x.name]));
  return { assessment: { id: a.id, title: a.title, camera: !!a.camera }, now: now(), students: rows.map(r => ({ attempt: r.id, name: r.name, className: cn[r.class_id] || '', status: r.status, endsAt: r.ends_at, snapTs: r.snapTs, integrity: integrity(r.id) })) };
});
function viewable(c, attId) {
  const t = q1('SELECT aid FROM attempts WHERE id=?', attId); if (!t) throw notFound();
  ownAssessment(c.user, t.aid);
}
const jpg = buf => ({ binary: { mime: 'image/jpeg', name: 'camera.jpg', data: buf, inline: true } });
route('GET', '/api/snaps/:att/latest', ['teacher', 'admin'], (c) => {
  viewable(c, c.params.att);
  const r = q1('SELECT n FROM snaps WHERE attempt=? ORDER BY ts DESC LIMIT 1', c.params.att); if (!r || !fs.existsSync(file(c.params.att, r.n))) throw notFound();
  return jpg(fs.readFileSync(file(c.params.att, r.n)));
});
route('GET', '/api/snaps/:att', ['teacher', 'admin'], (c) => { viewable(c, c.params.att); return q('SELECT n,ts FROM snaps WHERE attempt=? ORDER BY ts', c.params.att); });
route('GET', '/api/snaps/:att/:n', ['teacher', 'admin'], (c) => {
  viewable(c, c.params.att); const n = +c.params.n; if (!Number.isInteger(n) || n < 0 || n >= RING) throw notFound();
  audit(c.user, 'snap.view', c.params.att, 'picture ' + n);
  if (!q1('SELECT 1 FROM snaps WHERE attempt=? AND n=?', c.params.att, n) || !fs.existsSync(file(c.params.att, n))) throw notFound();
  return jpg(fs.readFileSync(file(c.params.att, n)));
});

/* ---- true live video (WebRTC). The server only relays small signalling messages; video flows student → teacher directly (or via the school's TURN server).
   Nothing is recorded. Set ICE_SERVERS (JSON list) to add a TURN server for strict networks. ---- */
const live = new Map();                                       // attempt id -> { want, toS: [], toT: [] }
const ice = () => { try { return JSON.parse(process.env.ICE_SERVERS || ''); } catch { return [{ urls: 'stun:stun.l.google.com:19302' }]; } };
const room = id => { let r = live.get(id); if (!r) { r = { want: 0, toS: [], toT: [] }; live.set(id, r); } return r; };
setInterval(() => { const t = now(); for (const [k, r] of live) if (t - r.want > 120000) live.delete(k); }, 60000).unref();
route('POST', '/api/live/:att/signal', ['student', 'teacher', 'admin'], (c) => {
  let r;
  if (c.user.role === 'student') { const att = ownAttempt(c.user, c.params.att); if (att.status !== 'in-progress') throw bad('Finished.'); r = room(att.id); }
  else { viewable(c, c.params.att); r = room(c.params.att); }
  const m = c.body.msg; if (!m || typeof m !== 'object' || JSON.stringify(m).length > 20000) throw bad('Bad message.');
  const box = c.user.role === 'student' ? r.toT : r.toS; if (box.length > 200) box.shift(); box.push(m); return { ok: true };
}, { maxBody: 30000 });
route('GET', '/api/live/:att/poll', ['student', 'teacher', 'admin'], (c) => {
  if (c.user.role === 'student') {
    const att = ownAttempt(c.user, c.params.att); if (att.status !== 'in-progress') return { want: false, msgs: [] };
    const a = q1('SELECT camera FROM assessments WHERE id=?', att.aid); if (!a || !a.camera) return { want: false, msgs: [] };
    const r = room(att.id), msgs = r.toS.splice(0); return { want: now() - r.want < 15000, msgs, ice: ice() };
  }
  viewable(c, c.params.att); const r = room(c.params.att);
  if (!c.query.stop) { if (now() - r.want > 15000) { r.toS.length = 0; r.toT.length = 0; audit(c.user, 'live.watch', c.params.att, 'live video opened'); } r.want = now(); } else r.want = 0;
  return { msgs: r.toT.splice(0), ice: ice() };
});

/** delete pictures older than the retention period (default 30 days) */
function purge() {
  const old = q('SELECT attempt,n FROM snaps WHERE ts < ?', now() - retainMs());
  old.forEach(r => { try { fs.unlinkSync(file(r.attempt, r.n)); } catch {} run('DELETE FROM snaps WHERE attempt=? AND n=?', r.attempt, r.n); });
  return old.length;
}
module.exports = { purge };
