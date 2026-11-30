'use strict';
/** Extras: public stats/news, notification bell, search, badges + leaderboard, mistakes/flashcards/planner, certificates,
 *  teacher "needs help"/weak questions, attendance, parent accounts. */
const A = require('../lib/app');
const { now, uid, q, q1, run, route, bad, forbidden, notFound, audit, credit, displayAnswer, displayKey, GRADES } = A;

for (const [t, c, d] of [['users', 'leaderboard', 'INTEGER DEFAULT 0'], ['announcements', 'public', 'INTEGER DEFAULT 0']]) { try { A.db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${d}`); } catch {} }
const day = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
const num = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/* ---------------- public (no sign-in): numbers and news for the home page ---------------- */
route('GET', '/api/public/stats', null, () => ({ students: q1("SELECT COUNT(*) n FROM users WHERE role='student' AND disabled=0").n, teachers: q1("SELECT COUNT(*) n FROM users WHERE role='teacher' AND disabled=0").n,
  assessments: q1("SELECT COUNT(*) n FROM assessments").n, attempts: q1("SELECT COUNT(*) n FROM attempts WHERE status!='in-progress'").n }));
route('GET', '/api/public/config', null, () => ({ lang: ['en', 'si', 'ta'].includes(A.getSetting('language', 'en')) ? A.getSetting('language', 'en') : 'en' }));
route('GET', '/api/public/news', null, () => q('SELECT id,title,body,created FROM announcements WHERE public=1 ORDER BY created DESC LIMIT 5'));

/* ---------------- student results helpers ---------------- */
const finished = sid => q("SELECT t.id,t.aid,t.score,t.total,t.end,a.title,a.subject,a.type FROM attempts t JOIN assessments a ON a.id=t.aid WHERE t.sid=? AND t.status!='in-progress' AND t.total>0 AND a.type!='assignment' ORDER BY t.end", sid)
  .map(t => ({ ...t, pct: t.score / t.total * 100 }));
const streakOf = days => { const set = new Set(days); let best = 0, run_ = 0, prev = null;
  [...set].sort().forEach(d => { run_ = prev && (Date.parse(d) - Date.parse(prev)) === 864e5 ? run_ + 1 : 1; best = Math.max(best, run_); prev = d; });
  let cur = 0, d = day(now()); if (!set.has(d)) d = day(now() - 864e5); while (set.has(d)) { cur++; d = day(Date.parse(d) - 864e5); } return { current: cur, best }; };
function badgesFor(sid) {
  const f = finished(sid), subj = {}; f.forEach(t => (subj[t.subject] ||= []).push(t.pct));
  const st = streakOf(f.map(t => day(t.end))), avg = f.length ? f.reduce((a, t) => a + t.pct, 0) / f.length : 0;
  const strong = Object.values(subj).filter(v => v.reduce((a, b) => a + b, 0) / v.length >= 70).length;
  const list = [['first', '🌱', 'First step', 'Finish your first quiz or exam', f.length >= 1], ['five', '📚', 'Getting going', 'Finish 5 quizzes or exams', f.length >= 5], ['ten', '🏅', 'Dedicated', 'Finish 15 quizzes or exams', f.length >= 15],
    ['high', '⭐', 'High scorer', 'Score 90% or more', f.some(t => t.pct >= 90)], ['perfect', '💯', 'Perfect!', 'Score 100%', f.some(t => t.pct >= 100)],
    ['streak3', '🔥', 'On fire', 'Study on 3 days in a row', st.best >= 3], ['streak7', '⚡', 'Unstoppable', 'Study on 7 days in a row', st.best >= 7],
    ['allround', '🎯', 'All-rounder', 'Average 70%+ in 3 subjects', strong >= 3], ['steady', '📈', 'Steady', 'Average 60%+ over at least 5 results', f.length >= 5 && avg >= 60]];
  return { badges: list.map(([id, icon, name, how, earned]) => ({ id, icon, name, how, earned })), streak: st, done: f.length, avg: f.length ? num(avg) : null };
}
route('GET', '/api/me/badges', ['student'], (c) => badgesFor(c.user.id));
route('PATCH', '/api/me/leaderboard', ['student'], (c) => { run('UPDATE users SET leaderboard=? WHERE id=?', c.body.on ? 1 : 0, c.user.id); return { on: !!c.body.on }; });
route('GET', '/api/leaderboard', ['student'], (c) => {
  const u = q1('SELECT * FROM users WHERE id=?', c.user.id), since = now() - 90 * 864e5;
  const mates = u.class_id ? q("SELECT id,name,avatar FROM users WHERE class_id=? AND role='student' AND leaderboard=1 AND disabled=0", u.class_id) : q("SELECT id,name,avatar FROM users WHERE grade=? AND role='student' AND leaderboard=1 AND disabled=0", u.grade);
  const rows = mates.map(m => { const f = finished(m.id).filter(t => t.end >= since); return { id: m.id, name: m.name, avatar: m.avatar || 0, n: f.length, avg: f.length ? num(f.reduce((a, t) => a + t.pct, 0) / f.length) : null }; })
    .filter(r => r.avg !== null).sort((a, b) => b.avg - a.avg).slice(0, 20).map((r, i) => ({ ...r, rank: i + 1, me: r.id === c.user.id }));
  return { on: !!u.leaderboard, scope: u.class_id ? 'your class' : u.grade, rows };
});

/* ---------------- mistakes → flashcards + study planner (only from assessments that are closed, so keys are never leaked early) ---------------- */
route('GET', '/api/me/mistakes', ['student'], (c) => {
  const t0 = now(), out = [], bySub = {};
  for (const t of q("SELECT t.data,a.* FROM attempts t JOIN assessments a ON a.id=t.aid WHERE t.sid=? AND t.status!='in-progress' AND a.type!='assignment' ORDER BY t.end DESC LIMIT 60", c.user.id)) {
    if (!(t.open === 0 || t.practice || (t.end_at && t.end_at < t0))) continue;
    const qs = JSON.parse(t.questions), d = JSON.parse(t.data);
    for (const i of d.order || []) { const x = qs[i]; if (!x || x.t === 'essay') continue; const cr = credit(x, d.answers[i]); if (cr >= 1) continue;
      out.push({ title: t.title, subject: t.subject, t: x.t, q: x.q, img: x.img || null, yours: displayAnswer(x, d.answers[i]), key: displayKey(x), e: x.e || '', options: x.t === 'mcq' ? x.o : undefined });
      bySub[t.subject] = (bySub[t.subject] || 0) + 1; }
  }
  const upcoming = q("SELECT title,subject,start_at,end_at,due FROM assessments WHERE open=1 AND (grade=? OR grade='' OR grade IS NULL)", c.user.grade).map(a => ({ ...a, at: a.start_at || a.end_at || a.due })).filter(a => a.at && a.at > t0).sort((a, b) => a.at - b.at);
  const plan = Object.entries(bySub).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([subject, n]) => { const nx = upcoming.find(a => a.subject === subject); return { subject, mistakes: n, next: nx ? { title: nx.title, at: nx.at } : null }; });
  return { cards: out.slice(0, 80), total: out.length, plan };
});

/* ---------------- certificate for good results ---------------- */
route('GET', '/api/certificate/:id', ['student'], (c) => {
  const t = A.ownAttempt(c.user, c.params.id); if (t.status === 'in-progress') throw bad('Finish first.');
  const a = q1('SELECT title,subject,type,questions FROM assessments WHERE id=?', t.aid), d = JSON.parse(t.data), qs = JSON.parse(a.questions);
  if ((d.order || []).some(i => qs[i].t === 'essay' && !(d.adj && d.adj[i]))) throw bad('Your essay answers are still being marked.');
  const pct = t.total > 0 ? t.score / t.total * 100 : 0, min = +A.getSetting('certPct', 80) || 80;
  if (t.status === 'terminated' || pct < min) throw forbidden('A certificate needs ' + min + '% or more.');
  return { school: 'Anuradhapura Central College', student: c.user.name, title: a.title, subject: a.subject, type: a.type, score: t.score, total: t.total, pct: Math.round(pct), date: t.end, grade: c.user.grade };
});

/* ---------------- notification bell ---------------- */
route('GET', '/api/notifications', ['student', 'teacher', 'admin', 'parent'], (c) => {
  const u = c.user, t0 = now(), items = [], push = (k, icon, text, href, at) => items.push({ k, icon, text, href, at });
  const um = q1('SELECT COUNT(*) n, MAX(at) at FROM messages WHERE to_uid=? AND read_at IS NULL', u.id); if (um.n) push('msg', '✉️', um.n + ' unread message' + (um.n > 1 ? 's' : ''), 'messages.html', um.at);
  if (u.role === 'student') {
    q("SELECT t.id,t.score,t.total,t.end,a.title FROM attempts t JOIN assessments a ON a.id=t.aid WHERE t.sid=? AND t.status!='in-progress' AND t.end>? ORDER BY t.end DESC LIMIT 5", u.id, t0 - 7 * 864e5).forEach(t => push('result', '📊', 'Result: ' + t.title + (t.total ? ' — ' + Math.round(t.score / t.total * 100) + '%' : ''), 'result.html?id=' + t.id, t.end));
    q("SELECT id,title,type,end_at,due FROM assessments WHERE open=1 AND (grade=? OR grade='' OR grade IS NULL) AND (class_id IS NULL OR class_id='' OR class_id=?)", u.grade, u.class_id || '').forEach(a => { const at = a.type === 'assignment' ? a.due : a.end_at; if (!at || at < t0 || at > t0 + 3 * 864e5) return;
      const done = a.type === 'assignment' ? q1('SELECT 1 FROM submissions WHERE aid=? AND sid=?', a.id, u.id) : q1('SELECT 1 FROM attempts WHERE aid=? AND sid=?', a.id, u.id); if (!done) push('due', '⏰', a.title + ' closes ' + new Date(at + 5.5 * 3600e3).toISOString().slice(5, 16).replace('T', ' '), 'dashboard.html', at - 1); });
  }
  if (u.role === 'teacher') {
    const n = q1("SELECT COUNT(*) n FROM submissions s JOIN assessments a ON a.id=s.aid WHERE a.by=? AND s.marks IS NULL", u.id).n; if (n) push('mark', '📝', n + ' assignment' + (n > 1 ? 's' : '') + ' to mark', 'teacher.html', t0);
    const ap = q1("SELECT COUNT(*) n FROM attempts t JOIN assessments a ON a.id=t.aid WHERE a.by=? AND t.appeal IS NOT NULL AND t.review IS NULL", u.id).n; if (ap) push('appeal', '⚖️', ap + ' appeal' + (ap > 1 ? 's' : '') + ' to decide', 'teacher.html', t0);
  }
  const ann = q('SELECT * FROM announcements WHERE created>? ORDER BY created DESC LIMIT 10', t0 - 7 * 864e5).filter(r => u.role === 'admin' || u.role === 'teacher' ? false : ((!r.grade || r.grade === u.grade) && (!r.class_id || r.class_id === u.class_id)));
  ann.slice(0, 3).forEach(r => push('news', '📣', r.title, 'announcements.html', r.created));
  return items.sort((a, b) => b.at - a.at).slice(0, 12);
});

/* ---------------- "/" search ---------------- */
route('GET', '/api/search', ['student', 'teacher', 'admin'], (c) => {
  const k = String(c.query.q || '').trim().toLowerCase(); if (k.length < 2) return [];
  const u = c.user, out = [], like = '%' + k.replace(/[%_]/g, '') + '%';
  if (u.role !== 'student') {
    q("SELECT id,name,grade,class_id FROM users WHERE role='student' AND (lower(name) LIKE ? OR lower(email) LIKE ?) ORDER BY name LIMIT 8", like, like).forEach(s => {
      const cl = s.class_id ? q1('SELECT teacher FROM classes WHERE id=?', s.class_id) : null; if (u.role === 'admin' || (cl && cl.teacher === u.id)) out.push({ icon: '🎓', text: s.name + ' — ' + (s.grade || ''), href: 'report.html?sid=' + s.id }); });
    q(u.role === 'admin' ? "SELECT id,title,subject FROM assessments WHERE lower(title) LIKE ? ORDER BY created DESC LIMIT 8" : "SELECT id,title,subject FROM assessments WHERE by=? AND lower(title) LIKE ? ORDER BY created DESC LIMIT 8", ...(u.role === 'admin' ? [like] : [u.id, like]))
      .forEach(a => out.push({ icon: '📝', text: a.title + ' (' + a.subject + ')', href: 'assessment-results.html?id=' + a.id }));
  } else q("SELECT id,title,subject,type FROM assessments WHERE open=1 AND (grade=? OR grade='' OR grade IS NULL) AND lower(title) LIKE ? LIMIT 8", u.grade, like).forEach(a => out.push({ icon: '📝', text: a.title + ' (' + a.subject + ')', href: a.type === 'assignment' ? 'assignment.html?id=' + a.id : 'take.html?id=' + a.id }));
  return out;
});

/* ---------------- teacher: students needing help, weak questions, deadlines, class card ---------------- */
route('GET', '/api/teacher/helpers', ['teacher'], (c) => {
  const mine = q('SELECT id,title,subject,grade,type,end_at,due FROM assessments WHERE by=?', c.user.id), ids = mine.map(a => a.id), t0 = now(), help = {}, weak = [];
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    q(`SELECT t.sid,t.score,t.total,t.end,u.name,u.grade FROM attempts t JOIN users u ON u.id=t.sid WHERE t.aid IN (${ph}) AND t.status!='in-progress' AND t.total>0 ORDER BY t.end`, ...ids).forEach(t => { const h = (help[t.sid] ||= { id: t.sid, name: t.name, grade: t.grade, p: [] }); h.p.push(t.score / t.total * 100); });
    for (const a of q(`SELECT a.id,a.title,a.questions FROM assessments a WHERE a.id IN (${ph})`, ...ids)) {
      let qs; try { qs = JSON.parse(a.questions); } catch { continue; } if (!Array.isArray(qs)) continue; const tot = qs.map(() => [0, 0]);
      q("SELECT data FROM attempts WHERE aid=? AND status!='in-progress' LIMIT 300", a.id).forEach(r => { const d = JSON.parse(r.data); (d.order || []).forEach(i => { if (!qs[i] || qs[i].t === 'essay') return; tot[i][1]++; tot[i][0] += credit(qs[i], (d.answers || {})[i]); }); });
      tot.forEach(([s, n], i) => { if (n >= 3) weak.push({ title: a.title, q: String(qs[i].q).slice(0, 90), pct: Math.round(s / n * 100), n }); });
    }
  }
  const needs = Object.values(help).map(h => { const avg = h.p.reduce((a, b) => a + b, 0) / h.p.length, drop = h.p.length >= 2 ? h.p[h.p.length - 2] - h.p[h.p.length - 1] : 0; return { id: h.id, name: h.name, grade: h.grade, avg: num(avg), n: h.p.length, drop: num(drop), why: avg < 50 ? 'low average' : drop >= 15 ? 'recent drop' : '' }; })
    .filter(h => h.why).sort((a, b) => a.avg - b.avg).slice(0, 8);
  const deadlines = mine.map(a => ({ id: a.id, title: a.title, type: a.type, at: a.type === 'assignment' ? a.due : a.end_at })).filter(a => a.at && a.at > t0 && a.at < t0 + 7 * 864e5).sort((a, b) => a.at - b.at).slice(0, 6);
  const cl = q1('SELECT * FROM classes WHERE teacher=? ORDER BY name LIMIT 1', c.user.id); let klass = null;
  if (cl) { const ss = q("SELECT id FROM users WHERE class_id=? AND role='student'", cl.id), ps = ss.flatMap(s => finished(s.id).map(t => t.pct));
    klass = { id: cl.id, name: cl.name, students: ss.length, avg: ps.length ? num(ps.reduce((a, b) => a + b, 0) / ps.length) : null, presentToday: q1("SELECT COUNT(*) n FROM attendance WHERE day=? AND status IN ('present','late') AND student IN (SELECT id FROM users WHERE class_id=?)", day(t0), cl.id).n }; }
  return { needs, weak: weak.sort((a, b) => a.pct - b.pct).slice(0, 8), deadlines, klass };
});

/* ---------------- attendance (class teacher or administrator) ---------------- */
const STAT = ['present', 'absent', 'late', 'excused'];
const myClass = (u, id) => { const cl = q1('SELECT * FROM classes WHERE id=?', id); if (!cl) throw notFound(); if (u.role === 'teacher' && cl.teacher !== u.id) throw forbidden('Only the class teacher can take attendance.'); return cl; };
route('GET', '/api/attendance/class/:id', ['teacher', 'admin'], (c) => { const cl = myClass(c.user, c.params.id), d = /^\d{4}-\d\d-\d\d$/.test(c.query.day || '') ? c.query.day : day(now());
  return { class: { id: cl.id, name: cl.name }, day: d, students: q("SELECT u.id,u.name,(SELECT status FROM attendance WHERE student=u.id AND day=?) status FROM users u WHERE u.class_id=? AND u.role='student' AND u.disabled=0 ORDER BY u.name", d, cl.id) }; });
route('POST', '/api/attendance', ['teacher', 'admin'], (c) => {
  const cl = myClass(c.user, c.body.classId), d = String(c.body.day || ''); if (!/^\d{4}-\d\d-\d\d$/.test(d) || d > day(now())) throw bad('Choose today or an earlier date.');
  const ok = new Set(q("SELECT id FROM users WHERE class_id=? AND role='student'", cl.id).map(s => s.id)), m = c.body.marks || {};
  A.tx(() => Object.entries(m).forEach(([sid, st]) => { if (ok.has(sid) && STAT.includes(st)) run('INSERT INTO attendance(student,day,status,by_uid) VALUES(?,?,?,?) ON CONFLICT(student,day) DO UPDATE SET status=excluded.status,by_uid=excluded.by_uid', sid, d, st, c.user.id); }));
  audit(c.user, 'attendance.save', cl.name, d); return { ok: true };
});
const mayWatch = (u, sid) => { const s = q1("SELECT * FROM users WHERE id=? AND role='student'", sid); if (!s) throw notFound();
  if (u.role === 'student' ? u.id !== sid : u.role === 'parent' ? !q1('SELECT 1 FROM parent_links WHERE parent=? AND student=?', u.id, sid) : u.role === 'teacher' && !(s.class_id && (q1('SELECT teacher FROM classes WHERE id=?', s.class_id) || {}).teacher === u.id)) throw forbidden(); return s; };
route('GET', '/api/attendance/student/:sid', ['student', 'teacher', 'admin', 'parent'], (c) => { mayWatch(c.user, c.params.sid);
  const r = q('SELECT day,status FROM attendance WHERE student=? ORDER BY day DESC', c.params.sid), n = Object.fromEntries(STAT.map(s => [s, r.filter(x => x.status === s).length]));
  return { ...n, days: r.length, percent: r.length ? Math.round((n.present + n.late) / r.length * 100) : null, recent: r.slice(0, 14) }; });

/* ---------------- parents ---------------- */
route('GET', '/api/parent/children', ['parent'], (c) => q('SELECT u.id,u.name,u.grade,u.class_id FROM parent_links l JOIN users u ON u.id=l.student WHERE l.parent=? ORDER BY u.name', c.user.id).map(s => {
  const f = finished(s.id), b = badgesFor(s.id); return { id: s.id, name: s.name, grade: s.grade, className: s.class_id ? (q1('SELECT name FROM classes WHERE id=?', s.class_id) || {}).name : null, done: f.length, avg: f.length ? num(f.reduce((a, t) => a + t.pct, 0) / f.length) : null, streak: b.streak.current, badges: b.badges.filter(x => x.earned).length };
}));
route('POST', '/api/admin/parent-links', ['admin'], (c) => {
  const p = q1("SELECT id FROM users WHERE role='parent' AND email=?", String(c.body.parentEmail || '').toLowerCase()), s = q1("SELECT id,name FROM users WHERE role='student' AND email=?", String(c.body.studentEmail || '').toLowerCase());
  if (!p) throw bad('No parent account with that email.'); if (!s) throw bad('No student with that email.');
  run('INSERT OR IGNORE INTO parent_links(parent,student) VALUES(?,?)', p.id, s.id); audit(c.user, 'parent.link', String(c.body.parentEmail), s.name); return { ok: true };
});
route('GET', '/api/admin/parent-links', ['admin'], () => q('SELECT p.name pn,p.email pe,s.name sn,s.email se FROM parent_links l JOIN users p ON p.id=l.parent JOIN users s ON s.id=l.student ORDER BY p.name'));
route('DELETE', '/api/admin/parent-links', ['admin'], (c) => { run('DELETE FROM parent_links WHERE parent=(SELECT id FROM users WHERE email=?) AND student=(SELECT id FROM users WHERE email=?)', String(c.body.parentEmail || '').toLowerCase(), String(c.body.studentEmail || '').toLowerCase()); return { ok: true }; });
