'use strict';
/** Creating, editing, listing and deleting assessments; question bank; practice mode; analytics. */
const A = require('../lib/app');
const { now, uid, q, q1, run, tx, route, HttpError, bad, forbidden, notFound, text, intIn, GRADES, parseScope, audit, archiveAttempt, archiveSubmission,
  publicAssessment, ownAssessment, eligible, cleanQuestion, publicQuestion, isCorrect, displayKey, integrity, thresholds, getJson, shuffle } = A;

const LATE = ['block', 'penalty', 'flag'];

/** Check and normalise the fields of an assessment. `old` is the existing row when editing. */
function buildFields(b, user, old) {
  const type = old ? old.type : b.type;
  if (!['quiz', 'exam', 'assignment'].includes(type)) throw bad('Invalid type.');
  const f = { type, title: text(b.title, 200, 'Title'), subject: text(b.subject, 100, 'Subject') };
  if (b.grade && !GRADES.includes(b.grade)) throw bad('Choose a valid class.');
  f.grade = b.grade || '';
  f.class_id = null;
  if (b.classId) {
    const cl = q1('SELECT * FROM classes WHERE id=?', b.classId); if (!cl) throw bad('That class does not exist.');
    if (f.grade && f.grade !== cl.grade) throw bad('That class is not in ' + f.grade + '.');
    f.grade = cl.grade; f.class_id = cl.id;
  }
  if (type === 'assignment') {
    f.instructions = text(b.instructions, 5000, 'Instructions');
    f.due = intIn(b.due, 1, 4102444800000, 'Due date');
    f.max_marks = intIn(b.maxMarks ?? 20, 1, 1000, 'Maximum marks');
    f.late_policy = LATE.includes(b.latePolicy) ? b.latePolicy : 'block';
    f.late_pct = f.late_policy === 'penalty' ? Math.round(intIn(b.latePct ?? 10, 1, 100, 'Late penalty (%)')) : 0;
    f.allow_file = b.allowFile ? 1 : 0;
  } else {
    const qs = Array.isArray(b.questions) ? b.questions : [];
    if (!qs.length || qs.length > 200) throw bad('Add between 1 and 200 questions.');
    const clean = qs.map(cleanQuestion);
    f.questions = JSON.stringify(clean);
    f.pick_n = Number.isInteger(b.pickN) && b.pickN >= 1 && b.pickN < clean.length ? b.pickN : null;
    f.retake_pct = Number.isInteger(b.retakePct) && b.retakePct >= 1 && b.retakePct <= 99 ? b.retakePct : null;
    f.start_at = +b.startAt > 0 ? +b.startAt : null; f.end_at = +b.endAt > 0 ? +b.endAt : null;
    if (f.start_at && f.end_at && f.end_at <= f.start_at) throw bad('The closing time must be after the opening time.');
    f.duration = Math.round(intIn(b.duration ?? 15, 1, 600, 'Duration (minutes)'));
    f.max_violations = Math.round(intIn(b.maxViolations ?? 3, 1, 20, 'Warning limit'));
    f.practice = type === 'quiz' && b.practice ? 1 : 0;
    f.camera = f.practice ? 0 : (b.camera ? 1 : 0);
  }
  if (user.role === 'teacher') {                                   // one teacher per grade + subject, set by the administrator
    if (!f.grade) throw forbidden('Choose the grade this is for.');
    const t = q1('SELECT teacher FROM teaching WHERE grade=? AND subject=?', f.grade, f.subject);
    if (!t || t.teacher !== user.id) throw forbidden('You are not the assigned teacher for ' + f.subject + ' in ' + f.grade + '. Ask the administrator.');
  }
  return f;
}
const hasWork = a => !!q1('SELECT 1 FROM attempts WHERE aid=? UNION SELECT 1 FROM submissions WHERE aid=?', a.id, a.id);

route('GET', '/api/assessments', ['student', 'teacher', 'admin'], (c) => {
  const u = c.user, light = a => { const o = publicAssessment(a); delete o.questions; o.nQuestions = a.questions ? Math.min(a.pick_n || 1e9, JSON.parse(a.questions).length) : 0; return o; };
  if (u.role === 'student') {
    return q('SELECT * FROM assessments ORDER BY created DESC').filter(a => eligible(a, u)).map(a => {
      const o = light(a);
      const att = q1('SELECT id,status FROM attempts WHERE aid=? AND sid=?', a.id, u.id);
      const sub = q1('SELECT id,at,marks,feedback,late FROM submissions WHERE aid=? AND sid=?', a.id, u.id);
      o.mine = { attempt: att || null, submission: sub || null };
      return o;
    });
  }
  const rows = u.role === 'admin' ? q('SELECT * FROM assessments ORDER BY created DESC') : q('SELECT * FROM assessments WHERE by=? ORDER BY created DESC', u.id);
  return rows.map(a => { const o = light(a);
    o.owner = (q1('SELECT name FROM users WHERE id=?', a.by) || {}).name;
    o.count = a.type === 'assignment' ? q1('SELECT COUNT(*) c FROM submissions WHERE aid=?', a.id).c : q1("SELECT COUNT(*) c FROM attempts WHERE aid=? AND status!='in-progress'", a.id).c;
    o.locked = hasWork(a); return o; });
});

route('POST', '/api/assessments', ['teacher', 'admin'], (c) => {
  const f = buildFields(c.body, c.user), id = uid();
  const cols = Object.keys(f);
  run(`INSERT INTO assessments(id,by,created,${cols.join(',')}) VALUES(?,?,?,${cols.map(() => '?').join(',')})`, id, c.user.id, now(), ...cols.map(k => f[k]));
  audit(c.user, 'assessment.create', id, `${f.type}: ${f.title}`);
  return { id };
});

/* edit: everything can change until students have started; after that only wording, dates and policies */
route('PUT', '/api/assessments/:id', ['teacher', 'admin'], (c) => {
  const a = ownAssessment(c.user, c.params.id), f = buildFields(c.body, c.user, a), locked = hasWork(a);
  if (locked && a.type !== 'assignment') {
    const same = JSON.stringify(f.questions) === JSON.stringify(a.questions) && f.duration === a.duration && (f.pick_n || null) === (a.pick_n || null) && (!!f.camera === !!a.camera) && (!!f.practice === !!a.practice);
    if (!same) throw new HttpError(409, 'Students have already started, so the questions, duration, camera and practice settings are locked. Duplicate the assessment to make a changed version.');
  }
  const cols = Object.keys(f);
  run(`UPDATE assessments SET ${cols.map(k => k + '=?').join(',')}, updated=? WHERE id=?`, ...cols.map(k => f[k]), now(), a.id);
  audit(c.user, 'assessment.edit', a.id, f.title + (locked ? ' (after students started)' : ''));
  return { ok: true };
});
route('PATCH', '/api/assessments/:id', ['teacher', 'admin'], (c) => {
  const a = ownAssessment(c.user, c.params.id); run('UPDATE assessments SET open=? WHERE id=?', c.body.open ? 1 : 0, a.id);
  audit(c.user, c.body.open ? 'assessment.reopen' : 'assessment.close', a.id, a.title); return { ok: true };
});
route('DELETE', '/api/assessments/:id', ['teacher', 'admin'], (c) => {
  const a = ownAssessment(c.user, c.params.id);
  tx(() => {      // keep the evidence: every attempt (answers + integrity events) and submission is archived before it is removed
    q('SELECT * FROM attempts WHERE aid=?', a.id).forEach(t => archiveAttempt(t, 'assessment deleted: ' + a.title, c.user));
    q('SELECT * FROM submissions WHERE aid=?', a.id).forEach(s => archiveSubmission(s, 'assessment deleted: ' + a.title, c.user));
    run('DELETE FROM assessments WHERE id=?', a.id);
  });
  audit(c.user, 'assessment.delete', a.id, a.title); return { ok: true };
});
route('GET', '/api/assessments/:id/full', ['teacher', 'admin'], (c) => {
  const a = ownAssessment(c.user, c.params.id), o = publicAssessment(a);
  if (a.type !== 'assignment') o.questions = JSON.parse(a.questions);
  o.locked = hasWork(a);
  return o;
});

/* ---------------- subjects ---------------- */
route('GET', '/api/subjects', ['student', 'teacher', 'admin'], (c) => {
  let list = getJson('subjects', []);
  if (c.user.role === 'teacher') { const sc = parseScope(c.user); if (sc.subjects.length) list = sc.subjects; }
  return { subjects: list };
});

/* ---------------- timetable clash warning: other exams/quizzes for the same grade or class that overlap in time ---------------- */
route('GET', '/api/clashes', ['teacher', 'admin'], (c) => {
  const grade = String(c.query.grade || ''), cls = String(c.query.classId || ''), s = +c.query.start, e = +c.query.end || 0, skip = String(c.query.skip || '');
  if (!s) return [];
  const mine = c.user.role === 'teacher';
  return q("SELECT id,title,subject,grade,class_id,start_at,end_at,duration FROM assessments WHERE type!='assignment' AND start_at IS NOT NULL AND id!=? AND (grade=? OR ?='')", skip, grade, grade)
    .filter(a => (!cls || !a.class_id || a.class_id === cls) && s < (a.end_at || a.start_at + a.duration * 60000) && (e || s + 60000) > a.start_at)
    .map(a => ({ id: a.id, title: a.title, subject: a.subject, grade: a.grade, startAt: a.start_at, endAt: a.end_at || a.start_at + a.duration * 60000 }));
});

/* ---------------- Word (.docx) import: returns a preview, nothing is saved ---------------- */
route('POST', '/api/import/docx', ['teacher', 'admin'], (c) => {
  const D = require('../lib/docx'); let r;
  try { r = D.parse(D.paragraphs(Buffer.from(String(c.body.data || ''), 'base64'))); } catch (e) { throw bad(e.message || 'Could not read that file.'); }
  if (!r.questions.length && !r.errors.length) throw bad('No numbered questions were found. Number each question like "1. ..." and add an "Answer:" line.');
  r.questions = r.questions.slice(0, 200); return r;
}, { maxBody: 12e6 });

/* ---------------- question bank (teachers and admins only) ---------------- */
route('GET', '/api/bank', ['teacher', 'admin'], (c) => {
  const s = (c.query.subject || '').trim(), t = (c.query.topic || '').trim(), k = (c.query.q || '').trim().toLowerCase();
  const rows = q('SELECT b.*,u.name AS owner_name FROM bank b JOIN users u ON u.id=b.owner WHERE (b.owner=? OR b.shared=1 OR ?) ORDER BY b.created DESC LIMIT 500', c.user.id, c.user.role === 'admin' ? 1 : 0);
  return rows.filter(r => (!s || r.subject.toLowerCase() === s.toLowerCase()) && (!t || r.topic.toLowerCase() === t.toLowerCase()) && (!k || r.q.toLowerCase().includes(k)))
    .map(r => ({ id: r.id, subject: r.subject, topic: r.topic, shared: !!r.shared, mine: r.owner === c.user.id, owner: r.owner_name, question: JSON.parse(r.q) }));
});
route('POST', '/api/bank', ['teacher', 'admin'], (c) => {
  const question = cleanQuestion(c.body.question), subject = text(c.body.subject, 100, 'Subject'), topic = String(c.body.topic || '').trim().slice(0, 100);
  if (q1('SELECT COUNT(*) c FROM bank WHERE owner=?', c.user.id).c >= 2000) throw bad('Your question bank is full.');
  const id = uid(); run('INSERT INTO bank(id,owner,subject,topic,q,shared,created) VALUES(?,?,?,?,?,?,?)', id, c.user.id, subject, topic, JSON.stringify(question), c.body.shared ? 1 : 0, now());
  return { id };
});
route('DELETE', '/api/bank/:id', ['teacher', 'admin'], (c) => {
  const r = q1('SELECT * FROM bank WHERE id=?', c.params.id); if (!r) throw notFound();
  if (r.owner !== c.user.id && c.user.role !== 'admin') throw forbidden();
  run('DELETE FROM bank WHERE id=?', r.id); return { ok: true };
});

/* ---------------- practice mode: unmarked, instant feedback, nothing is recorded ---------------- */
function practiceOf(c) {
  const a = q1("SELECT * FROM assessments WHERE id=? AND practice=1 AND type='quiz'", c.params.id);
  if (!a || !eligible(a, c.user) || !a.open) throw notFound();
  return a;
}
route('GET', '/api/practice/:id', ['student'], (c) => {
  const a = practiceOf(c), o = publicAssessment(a); o.order = shuffle(o.questions.map((_, i) => i)); return o;
});
route('POST', '/api/practice/:id/check', ['student'], (c) => {
  const a = practiceOf(c), qs = JSON.parse(a.questions), i = c.body.qi;
  if (!Number.isInteger(i) || i < 0 || i >= qs.length) throw bad('Bad question.');
  const qq = qs[i];
  if (qq.t === 'essay') return { correct: null, answer: displayKey(qq), explanation: qq.e || '', note: 'Essays are marked by your teacher.' };
  return { correct: isCorrect(qq, c.body.value), ...(qq.t === 'match' ? { partial: A.credit(qq, c.body.value) } : {}), answer: displayKey(qq), explanation: qq.e || '' };
});

/* ---------------- analytics for one assessment ---------------- */
route('GET', '/api/assessments/:id/analytics', ['teacher', 'admin'], (c) => {
  const a = ownAssessment(c.user, c.params.id);
  if (a.type === 'assignment') {
    const rows = q('SELECT marks,late FROM submissions WHERE aid=?', a.id), graded = rows.filter(r => r.marks != null).map(r => r.marks / a.max_marks);
    return { kind: 'assignment', submissions: rows.length, graded: graded.length, late: rows.filter(r => r.late).length, ...stats(graded), buckets: buckets(graded) };
  }
  const qs = JSON.parse(a.questions), per = qs.map((x, i) => ({ i, q: x.q, t: x.t, m: x.m, shown: 0, answered: 0, correct: 0 }));
  const atts = q("SELECT * FROM attempts WHERE aid=? AND status!='in-progress'", a.id), pcts = []; let flagged = 0;
  const th = thresholds();
  atts.forEach(t => {
    const d = JSON.parse(t.data), adj = d.adj || {}; if (t.total > 0) pcts.push(t.score / t.total);
    if (integrity(t.id) < th.clear) flagged++;
    (d.order || []).forEach(i => { const p = per[i]; p.shown++; const ans = d.answers[i]; if (ans !== undefined && ans !== '' && ans !== null) p.answered++;
      if (adj[i] && Number.isFinite(adj[i].m) ? adj[i].m >= qs[i].m : isCorrect(qs[i], ans)) p.correct++; });
  });
  per.forEach(p => { p.pctCorrect = p.shown ? Math.round(100 * p.correct / p.shown) : null; });
  return { kind: 'attempts', attempts: atts.length, terminated: atts.filter(t => t.status === 'terminated').length, flagged, ...stats(pcts), buckets: buckets(pcts), questions: per };
});
function stats(a) {
  if (!a.length) return { mean: null, median: null, high: null, low: null };
  const s = [...a].sort((x, y) => x - y), r = v => Math.round(v * 100);
  return { mean: r(s.reduce((x, y) => x + y, 0) / s.length), median: r(s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2), high: r(s[s.length - 1]), low: r(s[0]) };
}
function buckets(a) { const b = Array(10).fill(0); a.forEach(v => { b[Math.min(9, Math.floor(v * 10))]++; }); return b; }

module.exports = { buildFields, hasWork, stats, buckets };
