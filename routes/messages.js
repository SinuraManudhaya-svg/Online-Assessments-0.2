'use strict';
/** Messages between teachers/administrators and students or parents. Students and parents cannot message each other or other students. */
const A = require('../lib/app');
const { now, uid, q, q1, run, route, bad, forbidden, notFound, text } = A;
const notify = require('../lib/notify');

A.db.exec(`CREATE TABLE IF NOT EXISTS messages(
  id TEXT PRIMARY KEY, from_uid TEXT NOT NULL, to_uid TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL, read_at INTEGER);
  CREATE INDEX IF NOT EXISTS msg_to ON messages(to_uid, read_at); CREATE INDEX IF NOT EXISTS msg_pair ON messages(from_uid, to_uid);`);

const person = id => q1('SELECT id,name,role,grade FROM users WHERE id=?', id);
const lowRole = r => r === 'student' || r === 'parent';
const allowed = (a, b) => a.id !== b.id && (!lowRole(a.role) || !lowRole(b.role));

/** people the user may start a conversation with */
route('GET', '/api/messages/people', ['student', 'teacher', 'admin', 'parent'], (c) => {
  const u = c.user;
  if (lowRole(u.role)) return q("SELECT id,name,role FROM users WHERE role IN ('teacher','admin') AND disabled=0 ORDER BY role DESC,name LIMIT 300");
  const k = String(c.query.q || '').trim().toLowerCase();
  return q("SELECT id,name,role,grade FROM users WHERE role IN ('student','parent') AND disabled=0 ORDER BY name LIMIT 2000").filter(s => !k || s.name.toLowerCase().includes(k)).slice(0, 50);
});
route('GET', '/api/messages/threads', ['student', 'teacher', 'admin', 'parent'], (c) => {
  const me = c.user.id, rows = q('SELECT * FROM messages WHERE from_uid=? OR to_uid=? ORDER BY at DESC LIMIT 1000', me, me), seen = new Map();
  for (const m of rows) { const o = m.from_uid === me ? m.to_uid : m.from_uid; let t = seen.get(o);
    if (!t) { const p = person(o); if (!p) continue; t = { uid: o, name: p.name, role: p.role, last: m.body.slice(0, 80), at: m.at, unread: 0 }; seen.set(o, t); }
    if (m.to_uid === me && !m.read_at) t.unread++; }
  return [...seen.values()];
});
route('GET', '/api/messages/unread', ['student', 'teacher', 'admin', 'parent'], (c) => ({ n: q1('SELECT COUNT(*) c FROM messages WHERE to_uid=? AND read_at IS NULL', c.user.id).c }));
route('GET', '/api/messages/with/:uid', ['student', 'teacher', 'admin', 'parent'], (c) => {
  const o = person(c.params.uid); if (!o || !allowed(c.user, o)) throw notFound();
  run('UPDATE messages SET read_at=? WHERE to_uid=? AND from_uid=? AND read_at IS NULL', now(), c.user.id, o.id);
  return { with: o, messages: q('SELECT id,from_uid,body,at FROM messages WHERE (from_uid=? AND to_uid=?) OR (from_uid=? AND to_uid=?) ORDER BY at DESC LIMIT 200', c.user.id, o.id, o.id, c.user.id).reverse().map(m => ({ id: m.id, mine: m.from_uid === c.user.id, body: m.body, at: m.at })) };
});
route('POST', '/api/messages', ['student', 'teacher', 'admin', 'parent'], (c) => {
  const o = person(c.body.to); if (!o) throw notFound(); if (!allowed(c.user, o)) throw forbidden('Students and parents can only message teachers and the administrator.');
  const body = text(c.body.body, 2000, 'Message');
  if (A.limit('msg:' + c.user.id, 30, 3600e3)) throw bad('You are sending messages too quickly. Please wait a little.');
  const id = uid(); run('INSERT INTO messages(id,from_uid,to_uid,body,at) VALUES(?,?,?,?,?)', id, c.user.id, o.id, body, now());
  notify.queue(o.id, 'New message from ' + c.user.name, body.slice(0, 300) + '\n\nOpen ACC Online Assessments to reply.', 'message');
  return { id };
});



