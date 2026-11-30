'use strict';
/** Classes (6A, 10B, A-Level...), teacher-subject assignments, question photos, class-teacher and school-wide results. */
const A = require('../lib/app');
const { fs, path, DATA_DIR, now, uid, q, q1, run, tx, route, HttpError, bad, forbidden, notFound, text, GRADES, audit } = A;

/* ---------------- classes (administrator) ---------------- */
const classRow = c => ({ ...c, teacherName: (q1('SELECT name FROM users WHERE id=?', c.teacher) || {}).name || null,
  students: q1('SELECT COUNT(*) n FROM users WHERE class_id=?', c.id).n });
route('GET', '/api/classes', ['admin', 'teacher'], (c) => {
  const rows = q('SELECT * FROM classes ORDER BY grade, name');
  return (c.user.role === 'admin' ? rows : rows.filter(r => r.teacher === c.user.id || q1('SELECT 1 FROM teaching WHERE teacher=? AND grade=?', c.user.id, r.grade))).map(classRow);
});
route('GET', '/api/classes/public', null, () => q('SELECT id,name,grade FROM classes ORDER BY grade, name'));   // for the sign-up form
route('POST', '/api/admin/classes', ['admin'], (c) => {
  const name = text(c.body.name, 40, 'Class name');
  if (!GRADES.includes(c.body.grade)) throw bad('Choose a grade.');
  if (q1('SELECT 1 FROM classes WHERE name=?', name)) throw new HttpError(409, 'A class with that name already exists.');
  const kind = c.body.grade === 'Grade 12' || c.body.grade === 'Grade 13' ? (c.body.kind === 'al' ? 'al' : 'school') : 'school';
  const id = uid(); run('INSERT INTO classes(id,name,grade,kind,created) VALUES(?,?,?,?,?)', id, name, c.body.grade, kind, now());
  audit(c.user, 'class.create', id, name); return { id };
});
route('PATCH', '/api/admin/classes/:id', ['admin'], (c) => {
  const cl = q1('SELECT * FROM classes WHERE id=?', c.params.id); if (!cl) throw notFound();
  let teacher = cl.teacher, name = cl.name;
  if (c.body.teacher !== undefined) {
    if (c.body.teacher) { const t = q1("SELECT id FROM users WHERE id=? AND role='teacher'", c.body.teacher); if (!t) throw bad('Choose a teacher.'); }
    teacher = c.body.teacher || null;
  }
  if (c.body.name) { name = text(c.body.name, 40, 'Class name'); if (q1('SELECT 1 FROM classes WHERE name=? AND id!=?', name, cl.id)) throw new HttpError(409, 'A class with that name already exists.'); }
  run('UPDATE classes SET teacher=?, name=? WHERE id=?', teacher, name, cl.id); audit(c.user, 'class.update', cl.id, name); return { ok: true };
});
route('DELETE', '/api/admin/classes/:id', ['admin'], (c) => {
  const cl = q1('SELECT * FROM classes WHERE id=?', c.params.id); if (!cl) throw notFound();
  if (q1('SELECT 1 FROM assessments WHERE class_id=?', cl.id)) throw bad('This class has assessments. Remove or reassign them first.');
  tx(() => { run('UPDATE users SET class_id=NULL WHERE class_id=?', cl.id); run('DELETE FROM classes WHERE id=?', cl.id); });
  audit(c.user, 'class.delete', cl.id, cl.name); return { ok: true };
});
/** Put students into a class. Their grade follows the class. */
route('POST', '/api/admin/classes/:id/students', ['admin'], (c) => {
  const cl = q1('SELECT * FROM classes WHERE id=?', c.params.id); if (!cl) throw notFound();
  const ids = Array.isArray(c.body.ids) ? c.body.ids.slice(0, 500) : [];
  let n = 0;
  tx(() => ids.forEach(i => { const r = run("UPDATE users SET class_id=?, grade=? WHERE id=? AND role='student'", cl.id, cl.grade, String(i)); n += r.changes || 0; }));
  audit(c.user, 'class.assign', cl.id, `${n} students -> ${cl.name}`); return { moved: n };
});

/* ---------------- one teacher per grade + subject ---------------- */
route('GET', '/api/admin/teaching', ['admin'], () => q('SELECT t.grade,t.subject,t.teacher,u.name AS teacherName FROM teaching t JOIN users u ON u.id=t.teacher ORDER BY t.grade,t.subject'));
route('GET', '/api/teaching/mine', ['teacher'], (c) => q('SELECT grade,subject FROM teaching WHERE teacher=? ORDER BY grade,subject', c.user.id));
route('POST', '/api/admin/teaching', ['admin'], (c) => {
  const grade = c.body.grade, subject = text(c.body.subject, 100, 'Subject');
  if (!GRADES.includes(grade)) throw bad('Choose a grade.');
  const t = q1("SELECT id,name FROM users WHERE id=? AND role='teacher'", c.body.teacher); if (!t) throw bad('Choose a teacher.');
  const ex = q1('SELECT teacher FROM teaching WHERE grade=? AND subject=?', grade, subject);
  if (ex && ex.teacher !== t.id && !c.body.replace) throw new HttpError(409, `${subject} in ${grade} already has a teacher. Remove them first, or confirm replacing.`);
  run('INSERT INTO teaching(grade,subject,teacher) VALUES(?,?,?) ON CONFLICT(grade,subject) DO UPDATE SET teacher=excluded.teacher', grade, subject, t.id);
  audit(c.user, 'teaching.assign', `${grade}/${subject}`, t.name); return { ok: true };
});
route('DELETE', '/api/admin/teaching', ['admin'], (c) => {
  run('DELETE FROM teaching WHERE grade=? AND subject=?', String(c.query.grade), String(c.query.subject));
  audit(c.user, 'teaching.remove', `${c.query.grade}/${c.query.subject}`); return { ok: true };
});

/* ---------------- question photos ---------------- */
const IMG = [['image/png', b => b.length > 8 && b.subarray(0, 4).toString('hex') === '89504e47'], ['image/jpeg', b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8],
  ['image/gif', b => b.subarray(0, 4).toString() === 'GIF8'], ['image/webp', b => b.length > 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP']];
const IMG_MAX = 1.5 * 1024 * 1024;
route('POST', '/api/images', ['teacher', 'admin'], (c) => {
  let buf; try { buf = Buffer.from(String(c.body.data || ''), 'base64'); } catch { throw bad('The image could not be read.'); }
  if (!buf.length) throw bad('The image is empty.');
  if (buf.length > IMG_MAX) throw bad('Images must be under 1.5 MB.');
  const t = IMG.find(([, ok]) => ok(buf)); if (!t) throw bad('Use a PNG, JPG, GIF or WebP picture.');
  const id = require('node:crypto').randomBytes(8).toString('hex');
  fs.writeFileSync(path.join(DATA_DIR, 'uploads', 'img-' + id), buf, { mode: 0o600 });
  fs.writeFileSync(path.join(DATA_DIR, 'uploads', 'img-' + id + '.type'), t[0]);
  audit(c.user, 'image.upload', id); return { id };
}, { maxBody: 2.5e6 });
route('GET', '/api/images/:id', ['student', 'teacher', 'admin'], (c) => {
  if (!/^[0-9a-f]{16}$/.test(c.params.id)) throw notFound();
  const p = path.join(DATA_DIR, 'uploads', 'img-' + c.params.id);
  if (!fs.existsSync(p)) throw notFound();
  return { binary: { mime: fs.readFileSync(p + '.type', 'utf8'), name: 'image', data: fs.readFileSync(p), inline: true } };
});

/* ---------------- results: class teacher (own class) and administrator (whole school) ---------------- */
function classResults(cl) {
  const students = q("SELECT id,name,email FROM users WHERE class_id=? AND role='student' ORDER BY name", cl.id);
  const asses = q('SELECT id,type,title,subject,max_marks FROM assessments WHERE grade=? AND (class_id IS NULL OR class_id=?) ORDER BY created', cl.grade, cl.id);
  const rows = students.map(s => {
    const marks = {}; let sum = 0, n = 0;
    asses.forEach(a => {
      let pct = null;
      if (a.type === 'assignment') { const x = q1('SELECT marks FROM submissions WHERE aid=? AND sid=?', a.id, s.id); if (x && x.marks != null) pct = x.marks / a.max_marks * 100; }
      else { const x = q1("SELECT score,total FROM attempts WHERE aid=? AND sid=? AND status!='in-progress'", a.id, s.id); if (x && x.total) pct = x.score / x.total * 100; }
      if (pct !== null) { marks[a.id] = Math.round(pct * 10) / 10; sum += pct; n++; }
    });
    return { id: s.id, name: s.name, email: s.email, marks, done: n, avg: n ? Math.round(sum / n * 10) / 10 : null };
  });
  const bySubject = {}; asses.forEach(a => { const v = rows.map(r => r.marks[a.id]).filter(x => x !== undefined); if (v.length) { (bySubject[a.subject] ||= []).push(...v); } });
  return { class: { id: cl.id, name: cl.name, grade: cl.grade }, assessments: asses, students: rows,
    subjects: Object.entries(bySubject).map(([subject, v]) => ({ subject, avg: Math.round(v.reduce((x, y) => x + y, 0) / v.length * 10) / 10, n: v.length })),
    avg: (() => { const v = rows.map(r => r.avg).filter(x => x !== null); return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length * 10) / 10 : null; })() };
}
route('GET', '/api/classes/:id/results', ['teacher', 'admin'], (c) => {
  const cl = q1('SELECT * FROM classes WHERE id=?', c.params.id); if (!cl) throw notFound();
  if (c.user.role === 'teacher' && cl.teacher !== c.user.id) throw forbidden('Only the class teacher can see this.');
  return classResults(cl);
});
/** Whole-school summary for the administrator: every class, every subject, recent results. */
route('GET', '/api/admin/school-results', ['admin'], () => {
  const classes = q('SELECT * FROM classes ORDER BY grade,name').map(cl => { const r = classResults(cl); return { id: cl.id, name: cl.name, grade: cl.grade, teacher: classRow(cl).teacherName, students: r.students.length, avg: r.avg, subjects: r.subjects }; });
  const subj = q(`SELECT a.subject, a.grade, COUNT(*) n, ROUND(AVG(t.score*100.0/t.total),1) avg FROM attempts t JOIN assessments a ON a.id=t.aid WHERE t.status!='in-progress' AND t.total>0 GROUP BY a.subject,a.grade ORDER BY a.grade,a.subject`);
  const recent = q(`SELECT a.title,a.type,a.subject,a.grade,u.name student,t.score,t.total,t.end FROM attempts t JOIN assessments a ON a.id=t.aid JOIN users u ON u.id=t.sid WHERE t.status!='in-progress' ORDER BY t.end DESC LIMIT 40`);
  return { classes, subjects: subj, recent, unassigned: q1("SELECT COUNT(*) n FROM users WHERE role='student' AND class_id IS NULL").n };
});

/* ---------------- announcements ---------------- */
const annOf = r => ({ id: r.id, title: r.title, body: r.body, grade: r.grade, classId: r.class_id, className: r.class_id ? (q1('SELECT name FROM classes WHERE id=?', r.class_id) || {}).name : null, by: (q1('SELECT name FROM users WHERE id=?', r.by) || {}).name, at: r.created, mine: false });
route('GET', '/api/announcements', ['student', 'teacher', 'admin', 'parent'], (c) => {
  const u = c.user, rows = q('SELECT * FROM announcements ORDER BY created DESC LIMIT 100');
  const kids = u.role === 'parent' ? q('SELECT s.grade,s.class_id FROM parent_links l JOIN users s ON s.id=l.student WHERE l.parent=?', u.id) : [];
  return rows.filter(r => u.role === 'parent' ? kids.some(k => (!r.grade || r.grade === k.grade) && (!r.class_id || r.class_id === k.class_id)) : (u.role !== 'student' || ((!r.grade || r.grade === u.grade) && (!r.class_id || r.class_id === u.class_id)))).slice(0, 30).map(r => ({ ...annOf(r), mine: r.by === u.id || u.role === 'admin' }));
});
route('POST', '/api/announcements', ['teacher', 'admin'], (c) => {
  const title = text(c.body.title, 120, 'Title'), body = text(c.body.body, 2000, 'Message');
  let grade = c.body.grade || null, cid = c.body.classId || null;
  if (cid) { const cl = q1('SELECT * FROM classes WHERE id=?', cid); if (!cl) throw bad('That class does not exist.'); grade = cl.grade;
    if (c.user.role === 'teacher' && cl.teacher !== c.user.id && !q1('SELECT 1 FROM teaching WHERE teacher=? AND grade=?', c.user.id, cl.grade)) throw forbidden('You can only write to your own classes.'); }
  else if (grade) { if (!GRADES.includes(grade)) throw bad('Choose a grade.'); if (c.user.role === 'teacher' && !q1('SELECT 1 FROM teaching WHERE teacher=? AND grade=?', c.user.id, grade)) throw forbidden('You can only write to grades you teach.'); }
  else if (c.user.role === 'teacher') throw forbidden('Only the administrator can write to the whole school.');
  const id = uid(); run('INSERT INTO announcements(id,title,body,grade,class_id,by,created,public) VALUES(?,?,?,?,?,?,?,?)', id, title, body, grade, cid, c.user.id, now(), c.user.role === 'admin' && c.body.public && !grade && !cid ? 1 : 0);
  audit(c.user, 'announcement.create', id, title); return { id };
});
route('DELETE', '/api/announcements/:id', ['teacher', 'admin'], (c) => {
  const r = q1('SELECT * FROM announcements WHERE id=?', c.params.id); if (!r) throw notFound(); if (r.by !== c.user.id && c.user.role !== 'admin') throw forbidden();
  run('DELETE FROM announcements WHERE id=?', r.id); audit(c.user, 'announcement.delete', r.id, r.title); return { ok: true };
});

/* ---------------- report card: a student's results, for the student, their class teacher, or the administrator ---------------- */
db_comments();
function db_comments() { A.db.exec('CREATE TABLE IF NOT EXISTS report_comments(sid TEXT NOT NULL, term TEXT NOT NULL, body TEXT NOT NULL, by_uid TEXT, at INTEGER NOT NULL, PRIMARY KEY(sid,term))'); }
/** terms of the Sri Lankan school year, by calendar date (Jan–Apr, May–Aug, Sep–Dec): term key "2026-1" */
const termRange = t => { const m = /^(\d{4})-([123])$/.exec(t || ''); if (!m) return null; const y = +m[1], n = +m[2]; return [Date.UTC(y, (n - 1) * 4, 1) - 5.5 * 3600e3, Date.UTC(y, n * 4, 1) - 5.5 * 3600e3]; };
function studentRows(sid) {
  const rows = [];
  q("SELECT t.score,t.total,t.end,a.title,a.type,a.subject FROM attempts t JOIN assessments a ON a.id=t.aid WHERE t.sid=? AND t.status!='in-progress' ORDER BY t.end", sid)
    .forEach(t => t.total > 0 && rows.push({ title: t.title, type: t.type, subject: t.subject, pct: Math.round(t.score / t.total * 1000) / 10, score: t.score, total: t.total, at: t.end }));
  q("SELECT m.marks,m.at,a.title,a.subject,a.max_marks FROM submissions m JOIN assessments a ON a.id=m.aid WHERE m.sid=? AND m.marks IS NOT NULL ORDER BY m.at", sid)
    .forEach(t => rows.push({ title: t.title, type: 'assignment', subject: t.subject, pct: Math.round(t.marks / t.max_marks * 1000) / 10, score: t.marks, total: t.max_marks, at: t.at }));
  return rows.sort((x, y) => x.at - y.at);
}
const avgOf = v => v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length * 10) / 10 : null;
function reportFor(user, sid, term) {
  const s = q1("SELECT * FROM users WHERE id=? AND role='student'", sid); if (!s) throw notFound();
  if (user.role === 'student' && user.id !== s.id) throw forbidden();
  if (user.role === 'parent' && !q1('SELECT 1 FROM parent_links WHERE parent=? AND student=?', user.id, s.id)) throw forbidden();
  const cl = s.class_id ? q1('SELECT * FROM classes WHERE id=?', s.class_id) : null;
  if (user.role === 'teacher' && !(cl && cl.teacher === user.id)) throw forbidden('Only the class teacher can open this.');
  const range = termRange(term), inTerm = r => !range || (r.at >= range[0] && r.at < range[1]);
  const all = studentRows(s.id), rows = all.filter(inTerm), by = {}; rows.forEach(r => (by[r.subject] ||= []).push(r.pct));
  let rank = null, of = null;                                           // class rank among classmates with results in the same period
  if (cl) { const mates = q("SELECT id FROM users WHERE class_id=? AND role='student'", cl.id).map(m => ({ id: m.id, avg: avgOf(studentRows(m.id).filter(inTerm).map(r => r.pct)) })).filter(m => m.avg !== null);
    const mine = mates.find(m => m.id === s.id); if (mine) { rank = 1 + mates.filter(m => m.avg > mine.avg).length; of = mates.length; } }
  const years = {}; all.forEach(r => { const y = new Date(r.at + 5.5 * 3600e3).getUTCFullYear(); ((years[y] ||= {})[r.subject] ||= []).push(r.pct); });
  const com = q1('SELECT c.body,c.at,u.name FROM report_comments c LEFT JOIN users u ON u.id=c.by_uid WHERE c.sid=? AND c.term=?', s.id, term || 'all');
  return { term: term || 'all', student: { id: s.id, name: s.name, grade: s.grade, className: cl ? cl.name : null, classTeacher: cl ? (q1('SELECT name FROM users WHERE id=?', cl.teacher) || {}).name : null },
    rows, subjects: Object.entries(by).map(([subject, v]) => ({ subject, avg: avgOf(v), n: v.length })), avg: avgOf(rows.map(r => r.pct)), rank, of,
    years: Object.entries(years).sort().map(([year, subs]) => ({ year: +year, avg: avgOf(Object.values(subs).flat()), subjects: Object.entries(subs).map(([subject, v]) => ({ subject, avg: avgOf(v) })) })),
    comment: com ? { body: com.body, by: com.name, at: com.at } : null, canComment: user.role === 'teacher' || user.role === 'admin', issued: now() };
}
route('GET', '/api/report/:sid', ['student', 'teacher', 'admin', 'parent'], (c) => reportFor(c.user, c.params.sid, c.query.term));
route('POST', '/api/report/:sid/comment', ['teacher', 'admin'], (c) => {
  const r = reportFor(c.user, c.params.sid, c.body.term), body = String(c.body.body || '').trim().slice(0, 1000);
  if (!body) run('DELETE FROM report_comments WHERE sid=? AND term=?', c.params.sid, r.term);
  else run('INSERT INTO report_comments(sid,term,body,by_uid,at) VALUES(?,?,?,?,?) ON CONFLICT(sid,term) DO UPDATE SET body=excluded.body,by_uid=excluded.by_uid,at=excluded.at', c.params.sid, r.term, body, c.user.id, now());
  audit(c.user, 'report.comment', c.params.sid, r.term); return { ok: true };
});

/* ---------------- Excel (.xlsx) exports: each report has one ---------------- */
const X = require('../lib/xlsx'), xl = (name, sheets) => ({ binary: { mime: X.MIME, name, data: X.build(sheets) } });
route('GET', '/api/report-xlsx/:sid', ['student', 'teacher', 'admin', 'parent'], (c) => {
  const r = reportFor(c.user, c.params.sid, c.query.term);
  return xl('report-' + r.student.name.replace(/[^\w]+/g, '-') + '.xlsx', [
    { name: 'Summary', rows: [['Student', r.student.name], ['Grade', r.student.grade], ['Class', r.student.className || ''], ['Period', r.term], ['Average %', r.avg], ['Class rank', r.rank ? r.rank + ' of ' + r.of : ''], ['Teacher comment', r.comment ? r.comment.body : '']] },
    { name: 'Subjects', rows: [['Subject', 'Results', 'Average %'], ...r.subjects.map(x => [x.subject, x.n, x.avg])] },
    { name: 'All results', rows: [['Date', 'Subject', 'Assessment', 'Type', 'Score', 'Total', '%'], ...r.rows.map(x => [new Date(x.at).toISOString().slice(0, 10), x.subject, x.title, x.type, x.score, x.total, x.pct])] },
    { name: 'Year by year', rows: [['Year', 'Average %'], ...r.years.map(y => [y.year, y.avg])] }]);
});
route('GET', '/api/classes/:id/results-xlsx', ['teacher', 'admin'], (c) => {
  const cl = q1('SELECT * FROM classes WHERE id=?', c.params.id); if (!cl) throw notFound();
  if (c.user.role === 'teacher' && cl.teacher !== c.user.id) throw forbidden('Only the class teacher can see this.');
  const r = classResults(cl);
  return xl('class-' + cl.name.replace(/[^\w]+/g, '-') + '.xlsx', [{ name: 'Class results', rows: [['Student', 'Email', ...r.assessments.map(a => a.title + ' (' + a.subject + ')'), 'Average %'], ...r.students.map(s => [s.name, s.email, ...r.assessments.map(a => s.marks[a.id] ?? ''), s.avg])] },
    { name: 'Subjects', rows: [['Subject', 'Results', 'Average %'], ...r.subjects.map(x => [x.subject, x.n, x.avg])] }]);
});
route('GET', '/api/admin/school-results-xlsx', ['admin'], (c) => {
  const classes = q('SELECT * FROM classes ORDER BY grade,name').map(cl => { const r = classResults(cl); return [cl.grade, cl.name, r.students.length, r.avg]; });
  const subj = q("SELECT a.subject, a.grade, COUNT(*) n, ROUND(AVG(t.score*100.0/t.total),1) avg FROM attempts t JOIN assessments a ON a.id=t.aid WHERE t.status!='in-progress' AND t.total>0 GROUP BY a.subject,a.grade ORDER BY a.grade,a.subject");
  audit(c.user, 'export.xlsx', 'school results', '');
  return xl('school-results.xlsx', [{ name: 'Classes', rows: [['Grade', 'Class', 'Students', 'Average %'], ...classes] }, { name: 'Subjects', rows: [['Grade', 'Subject', 'Results', 'Average %'], ...subj.map(x => [x.grade, x.subject, x.n, x.avg])] }]);
});

/* ---------------- profile: name and picture (every role) ---------------- */
const AV_MAX = 400 * 1024;
const avFile = id => path.join(DATA_DIR, 'uploads', 'avatar-' + id);
route('PATCH', '/api/me', ['student', 'teacher', 'admin', 'parent'], (c) => {
  const name = String(c.body.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 100) throw bad('Enter your full name (2 to 100 letters).');
  let phone = c.body.phone === undefined ? undefined : String(c.body.phone || '').replace(/[\s-]/g, '');
  if (phone !== undefined && phone !== '' && !/^\+?\d{9,15}$/.test(phone)) throw bad('Enter the phone number with digits only, like 0771234567 or +94771234567.');
  run('UPDATE users SET name=? WHERE id=?', name, c.user.id);
  if (phone !== undefined) run('UPDATE users SET phone=? WHERE id=?', phone, c.user.id);
  if (c.body.notify !== undefined) run('UPDATE users SET notify=? WHERE id=?', c.body.notify ? 1 : 0, c.user.id);
  audit(c.user, 'profile.name', c.user.id, name); return { name };
});
route('POST', '/api/me/avatar', ['student', 'teacher', 'admin', 'parent'], (c) => {
  let b; try { b = Buffer.from(String(c.body.data || ''), 'base64'); } catch { throw bad('The picture could not be read.'); }
  if (!b.length) throw bad('The picture is empty.'); if (b.length > AV_MAX) throw bad('Please choose a smaller picture (under 400 KB).');
  const t = IMG.find(([m, ok]) => m !== 'image/gif' && ok(b)); if (!t) throw bad('Use a PNG, JPG or WebP picture.');
  fs.writeFileSync(avFile(c.user.id), b, { mode: 0o600 }); fs.writeFileSync(avFile(c.user.id) + '.type', t[0]);
  run('UPDATE users SET avatar=? WHERE id=?', now(), c.user.id); return { avatar: q1('SELECT avatar FROM users WHERE id=?', c.user.id).avatar };
}, { maxBody: 700 * 1024 });
route('DELETE', '/api/me/avatar', ['student', 'teacher', 'admin'], (c) => {
  for (const f of [avFile(c.user.id), avFile(c.user.id) + '.type']) { try { fs.unlinkSync(f); } catch {} }
  run('UPDATE users SET avatar=NULL WHERE id=?', c.user.id); return { ok: true };
});
route('GET', '/api/avatar/:uid', ['student', 'teacher', 'admin', 'parent'], (c) => {
  if (!/^[0-9a-f]{8,64}$/i.test(c.params.uid)) throw notFound();
  const f = avFile(c.params.uid); if (!fs.existsSync(f) || !fs.existsSync(f + '.type')) throw notFound();
  return { binary: { mime: fs.readFileSync(f + '.type', 'utf8'), name: 'avatar', data: fs.readFileSync(f), inline: true } };
});

/* ---------------- teacher dashboard numbers (own assessments only) ---------------- */
route('GET', '/api/teacher/overview', ['teacher'], (c) => {
  const mine = q('SELECT id,title,type,subject,grade FROM assessments WHERE by=? ORDER BY created DESC', c.user.id), ids = mine.map(a => a.id);
  const th = A.thresholds(), day = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10), t0 = now(), days = [];
  for (let i = 13; i >= 0; i--) days.push(day(t0 - i * 864e5));
  const perDay = Object.fromEntries(days.map(d => [d, 0]));
  const per = mine.map(a => ({ id: a.id, title: a.title, subject: a.subject, type: a.type, n: 0, sum: 0 })), by = Object.fromEntries(per.map(p => [p.id, p]));
  let clear = 0, review = 0, flagged = 0, ended = 0, total = 0;
  if (ids.length) {
    q(`SELECT id,aid,score,total,status,end FROM attempts WHERE aid IN (${ids.map(() => '?').join(',')}) AND status!='in-progress'`, ...ids).forEach(t => {
      total++; const d = day(t.end); if (d in perDay) perDay[d]++;
      if (t.total > 0) { by[t.aid].n++; by[t.aid].sum += t.score / t.total; }
      if (t.status === 'terminated') ended++; const i = A.integrity(t.id); if (i >= th.clear) clear++; else if (i < th.review) flagged++; else review++;
    });
    q(`SELECT aid,marks FROM submissions WHERE aid IN (${ids.map(() => '?').join(',')})`, ...ids).forEach(s => { if (s.marks != null) { const a = mine.find(x => x.id === s.aid); const m = q1('SELECT max_marks FROM assessments WHERE id=?', s.aid); if (m && m.max_marks) { by[s.aid].n++; by[s.aid].sum += s.marks / m.max_marks; } } });
  }
  const ung = ids.length ? q1(`SELECT COUNT(*) n FROM submissions WHERE marks IS NULL AND aid IN (${ids.map(() => '?').join(',')})`, ...ids).n : 0;
  const appeals = ids.length ? q1(`SELECT COUNT(*) n FROM attempts WHERE appeal IS NOT NULL AND review IS NULL AND aid IN (${ids.map(() => '?').join(',')})`, ...ids).n : 0;
  const live = ids.length ? q1(`SELECT COUNT(*) n FROM attempts WHERE status='in-progress' AND aid IN (${ids.map(() => '?').join(',')})`, ...ids).n : 0;
  return { assessments: mine.length, results: total, avg: (() => { const v = per.filter(p => p.n); return v.length ? Math.round(v.reduce((s, p) => s + p.sum / p.n, 0) / v.length * 100) : null; })(),
    perAssessment: per.filter(p => p.n).slice(0, 8).reverse().map(p => ({ title: p.title, subject: p.subject, avg: Math.round(p.sum / p.n * 100), n: p.n })),
    days, perDay: days.map(d => perDay[d]), integrity: { clear, review, flagged, ended }, ungraded: ung, openAppeals: appeals, sittingNow: live,
    myClasses: q('SELECT id,name FROM classes WHERE teacher=?', c.user.id) };
});
