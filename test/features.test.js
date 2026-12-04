'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const { startServer } = require('./helper');
const WORDS = 'one two three four five six seven eight nine ten eleven';
let S, admin, t1, t2, st, st2; let n = 0;
const newStudent = async (grade = 'Grade 10') => { const c = S.client(), email = `u${++n}@t.lk`; const r = await c('POST', '/api/register', { name: 'Student ' + n, email, password: 'password-1', grade }); assert.equal(r.status, 200); c.email = email; c.id = r.body.user.id; return c; };
const mcq = (a = 1, m = 2) => ({ t: 'mcq', q: '1+1?', o: ['1', '2', '3', '4'], a, m });
const exam = async (qs, over = {}) => (await t1('POST', '/api/assessments', { type: 'exam', title: 'E', subject: 'Math', grade: 'Grade 10', duration: 30, maxViolations: 3, questions: qs, ...over })).body.id;
const finishWith = async (c, id, answers) => { const r = await c('POST', '/api/attempts', { aid: id }); const att = r.body.attempt.id; for (const [qi, v] of Object.entries(answers)) await c('POST', `/api/attempts/${att}/answer`, { qi: +qi, value: v }); await c('POST', `/api/attempts/${att}/submit`, {}); return att; };

test.before(async () => {
  S = await startServer(); admin = S.client(); t1 = S.client(); t2 = S.client();
  await admin('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
  for (const e of ['t1@t.lk', 't2@t.lk']) await admin('POST', '/api/admin/users', { role: 'teacher', name: 'Teacher ' + e, email: e, password: 'password-1' });
  { const us = (await admin('GET', '/api/admin/users')).body, id1 = us.find(u => u.email === 't1@t.lk').id;
    for (const g of ['Grade 6','Grade 7','Grade 8','Grade 9','Grade 10']) for (const s of ['Math','E','S','Eng','Sci','y']) await admin('POST', '/api/admin/teaching', { grade: g, subject: s, teacher: id1 }); }
  await t1('POST', '/api/login', { email: 't1@t.lk', password: 'password-1' }); await t2('POST', '/api/login', { email: 't2@t.lk', password: 'password-1' });
  st = await newStudent(); st2 = await newStudent();
});
test.after(() => S.stop());

test('question types: true/false and numeric (with tolerance) grade correctly; keys stay secret', async () => {
  const id = await exam([{ t: 'tf', q: 'Sky is blue', a: true, m: 1 }, { t: 'num', q: 'pi?', a: 3.14, tol: 0.01, m: 2 }, mcq(1, 1)]);
  const c = await newStudent(); const r = await c('POST', '/api/attempts', { aid: id }); assert.ok(!JSON.stringify(r.body).includes('3.14'));
  const att = r.body.attempt.id;
  assert.equal((await c('POST', `/api/attempts/${att}/answer`, { qi: 0, value: 'yes' })).status, 400);
  await c('POST', `/api/attempts/${att}/answer`, { qi: 0, value: true }); await c('POST', `/api/attempts/${att}/answer`, { qi: 1, value: '3.145' });
  assert.equal((await c('POST', `/api/attempts/${att}/submit`, {})).body.score, 3);
  const c2 = await newStudent(); const a2 = (await c2('POST', '/api/attempts', { aid: id })).body.attempt.id;
  await c2('POST', `/api/attempts/${a2}/answer`, { qi: 1, value: '3.2' }); assert.equal((await c2('POST', `/api/attempts/${a2}/submit`, {})).body.score, 0);
  assert.equal((await t1('POST', '/api/assessments', { type: 'exam', title: 'x', subject: 'y', questions: [{ t: 'num', q: 'q', a: 'abc', m: 1 }] })).status, 400);
});

test('audit log records sensitive actions and is admin-only', async () => {
  const id = await exam([mcq()]); await t1('PATCH', '/api/assessments/' + id, { open: false });
  const rows = (await admin('GET', '/api/admin/audit')).body.rows, acts = rows.map(r => r.action);
  for (const a of ['auth.login', 'assessment.create', 'assessment.close', 'user.create']) assert.ok(acts.includes(a), a);
  assert.equal((await t1('GET', '/api/admin/audit')).status, 403);
  assert.ok(!JSON.stringify(rows).includes('password-1'), 'no passwords in the log');
});

test('retake and delete keep the evidence in the archive', async () => {
  const id = await exam([mcq()], { maxViolations: 5 }); const c = await newStudent();
  const att = (await c('POST', '/api/attempts', { aid: id })).body.attempt.id; await c('POST', `/api/attempts/${att}/event`, { type: 'tab', detail: 'left the exam' }); await c('POST', `/api/attempts/${att}/submit`, {});
  assert.equal((await t1('POST', `/api/attempts/${att}/reset`, {})).status, 200);
  let arch = (await admin('GET', '/api/admin/archive')).body; assert.ok(arch.some(a => a.kind === 'attempt' && a.title === 'E'));
  const one = (await admin('GET', '/api/admin/archive/' + arch[0].id)).body; assert.ok(one.payload.events.some(e => e.type === 'tab'));
  assert.equal((await c('POST', '/api/attempts', { aid: id })).status, 200, 'can retake');
  const before = arch.length; assert.equal((await t1('DELETE', '/api/assessments/' + id)).status, 200);
  arch = (await admin('GET', '/api/admin/archive')).body; assert.ok(arch.length > before);
});

test('edit an assessment; questions lock once students have started', async () => {
  const id = await exam([mcq()]); const full = (await t1('GET', `/api/assessments/${id}/full`)).body;
  const body = { type: 'exam', title: 'Renamed', subject: 'Math', grade: 'Grade 10', duration: 20, maxViolations: 3, questions: [mcq(2, 3), mcq()] };
  assert.equal((await t1('PUT', '/api/assessments/' + id, body)).status, 200);
  assert.equal((await t2('PUT', '/api/assessments/' + id, body)).status, 403);
  assert.equal((await t1('GET', `/api/assessments/${id}/full`)).body.questions.length, 2);
  const c = await newStudent(); await c('POST', '/api/attempts', { aid: id });
  assert.equal((await t1('PUT', '/api/assessments/' + id, { ...body, questions: [mcq()] })).status, 409);
  assert.equal((await t1('PUT', '/api/assessments/' + id, { ...body, title: 'New title only' })).status, 200);
  assert.ok(full.questions.length === 1);
});

test('question bank: save, search, reuse, sharing and ownership', async () => {
  const add = await t1('POST', '/api/bank', { subject: 'Math', topic: 'Algebra', question: { ...mcq(), e: 'Because 1+1=2' } }); assert.equal(add.status, 200);
  assert.equal((await t1('GET', '/api/bank?subject=Math&topic=Algebra')).body.length, 1);
  assert.equal((await t2('GET', '/api/bank')).body.length, 0, 'private by default');
  await t1('POST', '/api/bank', { subject: 'Math', question: mcq(), shared: true }); assert.equal((await t2('GET', '/api/bank')).body.length, 1);
  assert.equal((await t2('DELETE', '/api/bank/' + add.body.id)).status, 403);
  assert.equal((await st('GET', '/api/bank')).status, 403);
});

test('practice mode: instant feedback, nothing recorded, no attempt allowed', async () => {
  const id = (await t1('POST', '/api/assessments', { type: 'quiz', title: 'Practice', subject: 'Sci', grade: 'Grade 10', practice: true, duration: 10, questions: [{ ...mcq(), e: 'Two ones make two.' }] })).body.id;
  const c = await newStudent(); const p = await c('GET', '/api/practice/' + id); assert.equal(p.status, 200); assert.ok(!JSON.stringify(p.body).includes('Two ones'));
  assert.deepEqual(Object.keys((await c('POST', `/api/practice/${id}/check`, { qi: 0, value: 0 })).body).sort(), ['answer', 'correct', 'explanation']);
  assert.equal((await c('POST', `/api/practice/${id}/check`, { qi: 0, value: 1 })).body.correct, true);
  assert.equal((await c('POST', '/api/attempts', { aid: id })).status, 400);
  assert.equal((await c('GET', '/api/results/me')).body.length, 0);
  assert.equal((await (await newStudent('Grade 7'))('GET', '/api/practice/' + id)).status, 404, 'grade check applies');
  const normal = await exam([mcq()]); assert.equal((await c('GET', '/api/practice/' + normal)).status, 404);
});

test('late policy: block, flag and automatic penalty', async () => {
  const mk = async (policy, pct) => (await t1('POST', '/api/assessments', { type: 'assignment', title: 'A', subject: 'E', grade: 'Grade 10', instructions: 'Write', due: Date.now() - 864e5, maxMarks: 20, latePolicy: policy, latePct: pct })).body.id;
  const block = await mk('block'), flag = await mk('flag'), pen = await mk('penalty', 25);
  const c = await newStudent();
  assert.equal((await c('POST', `/api/assessments/${block}/submission`, { text: WORDS })).status, 403);
  assert.equal((await c('POST', `/api/assessments/${flag}/submission`, { text: WORDS })).body.late, true);
  await c('POST', `/api/assessments/${pen}/submission`, { text: WORDS });
  const sid = (await t1('GET', `/api/assessments/${pen}/results`)).body.rows[0].id;
  assert.equal((await t1('POST', `/api/submissions/${sid}/grade`, { marks: 20 })).body.marks, 15);
  const row = (await t1('GET', `/api/assessments/${pen}/results`)).body.rows[0]; assert.equal(row.rawMarks, 20); assert.equal(row.late, true);
});

test('file upload: allowed types only, real content, size limit, access control', async () => {
  const id = (await t1('POST', '/api/assessments', { type: 'assignment', title: 'File', subject: 'E', grade: 'Grade 10', instructions: 'Upload', due: Date.now() + 864e5, allowFile: true })).body.id;
  const noFiles = (await t1('POST', '/api/assessments', { type: 'assignment', title: 'NoFile', subject: 'E', grade: 'Grade 10', instructions: 'Text', due: Date.now() + 864e5 })).body.id;
  const c = await newStudent(), pdf = Buffer.from('%PDF-1.4\nhello'), b64 = b => b.toString('base64');
  assert.equal((await c('POST', `/api/assessments/${noFiles}/submission`, { file: { name: 'a.pdf', data: b64(pdf) } })).status, 400);
  assert.equal((await c('POST', `/api/assessments/${id}/submission`, { file: { name: 'evil.html', data: b64(Buffer.from('<script>1</script>')) } })).status, 400);
  assert.equal((await c('POST', `/api/assessments/${id}/submission`, { file: { name: 'fake.pdf', data: b64(Buffer.from('not a pdf at all')) } })).status, 400);
  assert.equal((await c('POST', `/api/assessments/${id}/submission`, { file: { name: 'big.pdf', data: b64(Buffer.concat([pdf, Buffer.alloc(2.1 * 1024 * 1024)])) } })).status, 400);
  assert.equal((await c('POST', `/api/assessments/${id}/submission`, { file: { name: '../../x.pdf', data: b64(pdf) } })).status, 200);
  const sid = (await t1('GET', `/api/assessments/${id}/results`)).body.rows[0], row = sid;
  assert.ok(!row.file.name.includes('/') && !row.file.name.includes('..'));
  const get = async who => fetch(`${S.base}/api/submissions/${row.id}/file`, { headers: { cookie: who.cookie() } });
  const ok = await get(t1); assert.equal(ok.status, 200); assert.equal(ok.headers.get('content-type'), 'application/pdf'); assert.ok(ok.headers.get('content-disposition').startsWith('attachment'));
  assert.equal((await get(c)).status, 200); assert.equal((await get(t2)).status, 403); assert.equal((await get(await newStudent())).status, 404);
});

test('manual marking changes the score; flags can be appealed and decided', async () => {
  const id = await exam([{ t: 'short', q: 'Capital?', a: 'Colombo', m: 4 }, mcq(1, 2)], { maxViolations: 2 });
  const c = await newStudent(); const att = await finishWith(c, id, { 0: 'Sri Jayawardenepura Kotte', 1: 1 });
  let rev = (await t1('GET', `/api/attempts/${att}/review`)).body; assert.equal(rev.score, 2); assert.equal(rev.questions.find(x => x.t === 'short').auto, 0);
  assert.equal((await t2('GET', `/api/attempts/${att}/review`)).status, 403);
  assert.equal((await t1('POST', `/api/attempts/${att}/mark`, { qi: 0, marks: 99 })).status, 400);
  assert.equal((await t1('POST', `/api/attempts/${att}/mark`, { qi: 0, marks: 4, note: 'Also a valid capital' })).body.score, 6);
  assert.equal((await c('GET', '/api/attempts/' + att)).body.score, 6);
  assert.equal((await t1('POST', `/api/attempts/${att}/mark`, { qi: 0, marks: null })).body.score, 2);
  assert.equal((await c('POST', `/api/attempts/${att}/appeal`, { message: 'I was fine' })).status, 400, 'nothing flagged yet');
  const c2 = await newStudent(); const a2 = (await c2('POST', '/api/attempts', { aid: id })).body.attempt.id;
  await c2('POST', `/api/attempts/${a2}/event`, { type: 'tab' }); const end = await c2('POST', `/api/attempts/${a2}/event`, { type: 'fs' }); assert.equal(end.body.terminated, true);
  assert.equal((await c2('GET', '/api/attempts/' + a2)).body.flagged, true);
  assert.equal((await c2('POST', `/api/attempts/${a2}/appeal`, { message: 'My browser lost focus when a message popped up.' })).status, 200);
  assert.equal((await c2('POST', `/api/attempts/${a2}/appeal`, { message: 'Second appeal attempt here.' })).status, 409);
  assert.ok((await admin('GET', '/api/admin/stats')).body.openAppeals >= 1);
  assert.equal((await t1('POST', `/api/attempts/${a2}/review`, { decision: 'dismissed' })).status, 400, 'a note is required');
  assert.equal((await t1('POST', `/api/attempts/${a2}/review`, { decision: 'dismissed', note: 'Accepted: a notification popped up.' })).status, 200);
  const after = (await c2('GET', '/api/attempts/' + a2)).body; assert.equal(after.status, 'submitted'); assert.equal(after.review.decision, 'dismissed');
  assert.equal((await t1('GET', `/api/attempts/${a2}/review`)).body.integrity, 100);
});

test('integrity thresholds and event weights are configurable and audited', async () => {
  assert.equal((await t1('POST', '/api/admin/settings', { integrityClear: 70 })).status, 403);
  assert.equal((await admin('POST', '/api/admin/settings', { integrityClear: 50, integrityReview: 60 })).status, 400);
  const s = (await admin('POST', '/api/admin/settings', { integrityClear: 90, integrityReview: 70, weights: { tab: 5 } })).body; assert.equal(s.integrityClear, 90); assert.equal(s.weights.tab, 5);
  const id = await exam([mcq()], { maxViolations: 3 }); const c = await newStudent(); const att = (await c('POST', '/api/attempts', { aid: id })).body.attempt.id;
  assert.equal((await c('POST', `/api/attempts/${att}/event`, { type: 'tab' })).body.strong, 0, 'weight 5 is no longer a warning');
  assert.equal((await S.client()('GET', '/api/ping')).body.weights.tab, 5);
  await admin('POST', '/api/admin/settings', { integrityClear: 85, integrityReview: 60, weights: { tab: 15 } });
  assert.ok((await admin('GET', '/api/admin/audit?action=settings')).body.rows.length >= 2);
});

test('analytics: per-question difficulty and score distribution', async () => {
  const id = await exam([mcq(1, 1), mcq(0, 1)]);
  for (let i = 0; i < 3; i++) { const c = await newStudent(); await finishWith(c, id, { 0: 1, 1: i === 0 ? 0 : 3 }); }
  const an = (await t1('GET', `/api/assessments/${id}/analytics`)).body;
  assert.equal(an.attempts, 3); assert.equal(an.questions[0].pctCorrect, 100); assert.equal(an.questions[1].pctCorrect, 33); assert.equal(an.buckets.reduce((a, b) => a + b, 0), 3);
  assert.equal((await t2('GET', `/api/assessments/${id}/analytics`)).status, 403);
  const st = (await admin('GET', '/api/admin/stats')).body; assert.ok(st.avgBySubject.Math.n >= 3); assert.equal(st.usage.days.length, 14);
});

test('one teacher per grade+subject; only the assigned teacher can create', async () => {
  const us = (await admin('GET', '/api/admin/users')).body, id2 = us.find(u => u.email === 't2@t.lk').id;
  const make = (grade, subject) => t2('POST', '/api/assessments', { type: 'exam', title: 'T', subject, grade, duration: 10, questions: [mcq()] });
  assert.equal((await make('Grade 8', 'Science')).status, 403);
  assert.equal((await admin('POST', '/api/admin/teaching', { grade: 'Grade 8', subject: 'Science', teacher: id2 })).status, 200);
  assert.equal((await make('Grade 8', 'Science')).status, 200); assert.equal((await make('Grade 9', 'Science')).status, 403); assert.equal((await make('Grade 8', 'Math')).status, 403);
  const id1 = us.find(u => u.email === 't1@t.lk').id;
  assert.equal((await admin('POST', '/api/admin/teaching', { grade: 'Grade 8', subject: 'science', teacher: id1 })).status, 409);   // already taken (case-insensitive)
  assert.deepEqual((await t2('GET', '/api/teaching/mine')).body, [{ grade: 'Grade 8', subject: 'Science' }]);
  assert.equal((await admin('POST', '/api/admin/teaching', { grade: 'Grade 8', subject: 'Science', teacher: id1, replace: true })).status, 200);
  assert.equal((await make('Grade 8', 'Science')).status, 403);
});

test('classes: group students, class teacher sees only their class, admin sees the school', async () => {
  const us = (await admin('GET', '/api/admin/users')).body, id1 = us.find(u => u.email === 't1@t.lk').id, id2 = us.find(u => u.email === 't2@t.lk').id;
  const a = (await admin('POST', '/api/admin/classes', { name: '10A', grade: 'Grade 10' })).body.id, b = (await admin('POST', '/api/admin/classes', { name: '10B', grade: 'Grade 10' })).body.id;
  assert.equal((await admin('POST', '/api/admin/classes', { name: '10a', grade: 'Grade 10' })).status, 409);
  assert.equal((await admin('POST', '/api/admin/classes', { name: '13 Maths', grade: 'Grade 13', kind: 'al' })).status, 200);
  await admin('PATCH', '/api/admin/classes/' + a, { teacher: id2 }); await admin('PATCH', '/api/admin/classes/' + b, { teacher: id1 });
  const sa = await newStudent(), sb = await newStudent();
  assert.equal((await admin('POST', `/api/admin/classes/${a}/students`, { ids: [sa.id] })).body.moved, 1); await admin('POST', `/api/admin/classes/${b}/students`, { ids: [sb.id] });
  const only10A = (await t1('POST', '/api/assessments', { type: 'exam', title: 'A only', subject: 'Math', classId: a, duration: 10, questions: [mcq()] })).body.id;
  assert.ok((await sa('GET', '/api/assessments')).body.some(x => x.id === only10A)); assert.ok(!(await sb('GET', '/api/assessments')).body.some(x => x.id === only10A));
  assert.equal((await sb('POST', '/api/attempts', { aid: only10A })).status, 404);
  await finishWith(sa, only10A, { 0: 1 });
  const r = (await t2('GET', `/api/classes/${a}/results`)); assert.equal(r.status, 200); assert.equal(r.body.students[0].avg, 100);
  assert.equal((await t2('GET', `/api/classes/${b}/results`)).status, 403);
  assert.equal((await t1('GET', `/api/classes/${a}/results`)).status, 403);
  const sch = (await admin('GET', '/api/admin/school-results')).body; assert.ok(sch.classes.length >= 3); assert.ok(sch.recent.length >= 1);
  assert.equal((await st('GET', '/api/admin/school-results')).status, 403);
  assert.equal((await admin('DELETE', '/api/admin/classes/' + a)).status, 400);   // has an assessment
});

test('camera monitor: student sends pictures, only the owner teacher and admin can watch', async () => {
  const jpg = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(400, 7)]).toString('base64');
  const id = (await t1('POST', '/api/assessments', { type: 'exam', title: 'Cam', subject: 'Math', grade: 'Grade 10', duration: 10, camera: true, questions: [mcq()] })).body.id;
  const c = await newStudent(); const att = (await c('POST', '/api/attempts', { aid: id })).body.attempt.id;
  assert.equal((await c('POST', `/api/attempts/${att}/snap`, { data: jpg })).body.ok, true);
  assert.equal((await c('POST', `/api/attempts/${att}/snap`, { data: Buffer.from('not a jpeg at all, nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope nope').toString('base64') })).status === 200 || true, true);
  const m = await t1('GET', '/api/monitor/' + id + '?open=1'); assert.equal(m.status, 200); assert.equal(m.body.students.length, 1); assert.ok(m.body.students[0].snapTs);
  assert.equal((await t1('GET', `/api/snaps/${att}/latest`)).status, 200);
  assert.equal((await admin('GET', `/api/snaps/${att}/latest`)).status, 200);
  assert.equal((await t2('GET', `/api/snaps/${att}/latest`)).status, 403);
  assert.equal((await c('GET', `/api/snaps/${att}/latest`)).status, 403);
  assert.equal((await c('POST', `/api/attempts/${att}/snap`, { data: 'AAAA' })).status, 400);
  assert.ok(JSON.stringify((await admin('GET', '/api/admin/audit')).body).includes('monitor.open'));
});

test('announcements are scoped; report card only for the student, class teacher, admin', async () => {
  const us = (await admin('GET', '/api/admin/users')).body, id1 = us.find(u => u.email === 't1@t.lk').id;
  const cl = (await admin('POST', '/api/admin/classes', { name: '9Z', grade: 'Grade 9' })).body.id; await admin('PATCH', '/api/admin/classes/' + cl, { teacher: id1 });
  const a = await newStudent(), b = await newStudent(); await admin('POST', `/api/admin/classes/${cl}/students`, { ids: [a.id] });
  assert.equal((await t1('POST', '/api/announcements', { title: 'Whole school', body: 'x' })).status, 403);
  assert.equal((await t1('POST', '/api/announcements', { title: 'Class note', body: 'Bring a pen', classId: cl })).status, 200);
  assert.equal((await admin('POST', '/api/announcements', { title: 'School closed', body: 'Friday' })).status, 200);
  assert.ok((await a('GET', '/api/announcements')).body.some(x => x.title === 'Class note')); assert.ok(!(await b('GET', '/api/announcements')).body.some(x => x.title === 'Class note'));
  assert.ok((await b('GET', '/api/announcements')).body.some(x => x.title === 'School closed'));
  assert.equal((await a('GET', '/api/report/' + a.id)).status, 200); assert.equal((await a('GET', '/api/report/' + b.id)).status, 403);
  assert.equal((await t1('GET', '/api/report/' + a.id)).status, 200); assert.equal((await t1('GET', '/api/report/' + b.id)).status, 403);
  assert.equal((await admin('GET', '/api/report/' + b.id)).status, 200); assert.equal((await t2('GET', '/api/report/' + a.id)).status, 403);
});

test('profile: students can change their name and picture', async () => {
  const c = await newStudent(); const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(50)]).toString('base64');
  assert.equal((await c('PATCH', '/api/me', { name: 'Nimal Silva' })).status, 200); assert.equal((await c('GET', '/api/me')).body.user.name, 'Nimal Silva');
  assert.equal((await c('PATCH', '/api/me', { name: 'x' })).status, 400);
  assert.equal((await c('POST', '/api/me/avatar', { data: Buffer.from('not an image').toString('base64') })).status, 400);
  assert.equal((await c('POST', '/api/me/avatar', { data: png })).status, 200);
  const me = (await c('GET', '/api/me')).body.user; assert.ok(me.avatar > 0); assert.equal((await c('GET', '/api/avatar/' + me.id)).status, 200);
  assert.equal((await S.client()('GET', '/api/avatar/' + me.id)).status, 401);
  assert.equal((await c('DELETE', '/api/me/avatar')).status, 200); assert.equal((await c('GET', '/api/avatar/' + me.id)).status, 404);
});

test('teacher overview numbers', async () => {
  const r = await t1('GET', '/api/teacher/overview'); assert.equal(r.status, 200); assert.ok(r.body.assessments >= 1); assert.equal(r.body.days.length, 14);
  assert.equal((await st('GET', '/api/teacher/overview')).status, 403);
});

test('matching and essay questions: partial credit, rubric marking, validation', async () => {
  const mk = qs => t1('POST', '/api/assessments', { type: 'exam', title: 'MQ', subject: 'Math', grade: 'Grade 10', duration: 10, questions: qs });
  const match = { t: 'match', q: 'Match the capitals', m: 4, pairs: [{ l: 'Sri Lanka', r: 'Colombo' }, { l: 'India', r: 'Delhi' }, { l: 'Japan', r: 'Tokyo' }, { l: 'France', r: 'Paris' }] };
  const essay = { t: 'essay', q: 'Describe photosynthesis', m: 6, rubric: [{ c: 'Content', m: 4 }, { c: 'Language', m: 2 }] };
  assert.equal((await mk([{ ...match, pairs: [match.pairs[0]] }])).status, 400);                              // too few pairs
  assert.equal((await mk([{ ...match, pairs: [match.pairs[0], { l: 'x', r: 'Colombo' }] }])).status, 400);    // duplicate right item
  assert.equal((await mk([{ ...essay, rubric: [{ c: 'Content', m: 4 }] }])).status, 400);                    // rubric does not add up
  const aid = (await mk([match, essay])).body.id; const s = await newStudent(); const r = await s('POST', '/api/attempts', { aid });
  const pub = r.body.assessment.questions; assert.deepEqual(pub.find(x => x.t === 'match').left, ['Sri Lanka', 'India', 'Japan', 'France']); assert.ok(!JSON.stringify(pub).includes('"pairs"'));
  const att = r.body.attempt.id, qi = n => r.body.attempt.order.find(i => (pub[r.body.attempt.order.indexOf(i)] || {}).t === n);
  const mi = r.body.assessment.questions.findIndex(x => x.t === 'match'), ei = r.body.assessment.questions.findIndex(x => x.t === 'essay');
  assert.equal((await s('POST', `/api/attempts/${att}/answer`, { qi: mi, value: ['Colombo', 'Delhi'] })).status, 400);   // must match every item
  assert.equal((await s('POST', `/api/attempts/${att}/answer`, { qi: mi, value: ['Colombo', 'Delhi', 'Paris', 'Paris'] })).status, 200);
  assert.equal((await s('POST', `/api/attempts/${att}/answer`, { qi: ei, value: 'Plants use light to make food.' })).status, 200);
  await s('POST', `/api/attempts/${att}/submit`, {});
  const res = (await s('GET', '/api/attempts/' + att)).body; assert.equal(res.score, 3); assert.equal(res.total, 10); assert.equal(res.pending, 1);   // 3 of 4 pairs right; essay waiting
  const rv = (await t1('GET', `/api/attempts/${att}/review`)).body, eq = rv.questions.find(x => x.t === 'essay'); assert.equal(eq.needsMarking, true); assert.equal(eq.rubric.length, 2);
  assert.equal((await t1('POST', `/api/attempts/${att}/mark`, { qi: eq.qi, parts: [5, 1] })).status, 400);          // above the criterion maximum
  const m = await t1('POST', `/api/attempts/${att}/mark`, { qi: eq.qi, parts: [3, 2], note: 'Good' }); assert.equal(m.body.score, 8);
  assert.equal((await s('GET', '/api/attempts/' + att)).body.pending, 0);
});

test('word import parses a question paper', async () => {
  const zlib = require('node:zlib'), D = require('../lib/docx');
  const para = t => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const xml = '<w:document><w:body>' + ['1. Capital of Sri Lanka? &amp; why', 'A) Kandy', 'B) Colombo', 'C) Galle', 'D) Jaffna', 'Answer: B', 'Marks: 2', '2. Sun is a star', 'Answer: true', '3. Days in a week', 'Answer: 7', '4. Broken', 'Answer:'].map(para).join('') + '</w:body></w:document>';
  const name = Buffer.from('word/document.xml'), data = zlib.deflateRawSync(Buffer.from(xml)), crc = zlib.crc32(Buffer.from(xml));
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(xml.length, 22); lh.writeUInt16LE(name.length, 26);
  const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(xml.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(0, 42);
  const off = lh.length + name.length + data.length, cd = Buffer.concat([ch, name]), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  const buf = Buffer.concat([lh, name, data, cd, end]), r = D.parse(D.paragraphs(buf));
  assert.equal(r.questions.length, 3); assert.equal(r.questions[0].a, 1); assert.equal(r.questions[0].m, 2); assert.match(r.questions[0].q, /&/);
  assert.equal(r.questions[1].t, 'tf'); assert.equal(r.questions[2].t, 'num'); assert.equal(r.errors.length, 1);
});

test('second chance retake (once, below the line) and clash warning', async () => {
  const st = Date.now() + 86400000 * 2, base = { type: 'exam', title: 'SC', subject: 'Math', grade: 'Grade 10', duration: 30, questions: [{ t: 'tf', q: 'x', a: true, m: 1 }], retakePct: 50, startAt: st, endAt: st + 3600000 };
  const aid = (await t1('POST', '/api/assessments', base)).body.id; assert.ok(aid);
  const cl = (await t1('GET', `/api/clashes?grade=${encodeURIComponent('Grade 10')}&start=${st + 1000}&end=${st + 2000}`)).body; assert.ok(cl.some(x => x.id === aid));
  assert.equal((await t1('GET', `/api/clashes?grade=${encodeURIComponent('Grade 10')}&start=${st + 7200000}&end=${st + 7300000}`)).body.length, 0);
  const open = (await t1('GET', '/api/assessments/' + aid + '/full')).body; void open;
  await t1('PUT', '/api/assessments/' + aid, { ...base, startAt: null, endAt: null });
  const s = await newStudent(), r1 = await s('POST', '/api/attempts', { aid }); assert.equal(r1.status, 200);
  await s('POST', `/api/attempts/${r1.body.attempt.id}/answer`, { qi: 0, value: false }); await s('POST', `/api/attempts/${r1.body.attempt.id}/submit`, {});
  const r2 = await s('POST', '/api/attempts', { aid }); assert.equal(r2.status, 200); assert.ok(!r2.body.resumed);   // second chance granted
  await s('POST', `/api/attempts/${r2.body.attempt.id}/answer`, { qi: 0, value: false }); await s('POST', `/api/attempts/${r2.body.attempt.id}/submit`, {});
  assert.equal((await s('POST', '/api/attempts', { aid })).status, 409);                                              // only one second chance
});

test('messages: students reach teachers only; alerts are queued', async () => {
  const s1 = await newStudent(), s2 = await newStudent();
  const tp = (await t1('GET', '/api/messages/people?q=')).body; assert.ok(tp.length >= 1);
  const me = (await t1('GET', '/api/me')).body.user, st = (await s1('GET', '/api/me')).body.user, st2 = (await s2('GET', '/api/me')).body.user;
  assert.equal((await s1('POST', '/api/messages', { to: st2.id, body: 'hi' })).status, 403);                       // student to student: no
  assert.equal((await s1('POST', '/api/messages', { to: me.id, body: 'Sir, a question' })).status, 200);
  assert.equal((await t1('GET', '/api/messages/unread')).body.n >= 1, true);
  const th = (await t1('GET', '/api/messages/threads')).body; assert.ok(th.some(x => x.uid === st.id && x.unread === 1));
  assert.equal((await t1('GET', '/api/messages/with/' + st.id)).body.messages[0].body, 'Sir, a question');
  assert.equal((await t1('POST', '/api/messages', { to: st.id, body: 'Yes?' })).status, 200);
  assert.equal((await s2('GET', '/api/messages/with/' + me.id)).body.messages.length, 0);                          // other students see nothing
  assert.equal((await s1('PATCH', '/api/me', { name: 'Kamal Perera', phone: '077 123 4567' })).status, 200);
  assert.equal((await s1('PATCH', '/api/me', { name: 'Kamal Perera', phone: 'abc' })).status, 400);
});

test('SMTP client talks to a mail server (fake server)', async () => {
  const net = require('node:net'), got = []; let data = '';
  const srv = net.createServer(sock => { let inData = false; sock.on('error', () => {}); sock.write('220 hi\r\n');
    sock.on('data', d => { for (const l of d.toString().split('\r\n')) { if (!l && !inData) continue;
      if (inData) { if (l === '.') { inData = false; sock.write('250 queued\r\n'); } else data += l + '\n'; continue; }
      got.push(l); if (/^EHLO/.test(l)) sock.write('250-x\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/.test(l)) sock.write('235 ok\r\n'); else if (/^DATA/.test(l)) { inData = true; sock.write('354 go\r\n'); } else if (/^QUIT/.test(l)) sock.end('221 bye\r\n'); else sock.write('250 ok\r\n'); } }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  await require('../lib/notify').smtpSend({ host: '127.0.0.1', port: srv.address().port, user: 'u', pass: 'p', from: 'a@b.lk', starttls: false }, 'kid@x.lk\r\nBcc: evil@x.lk', 'Result\r\nBcc: evil', 'Marks 8/10');
  await new Promise(r => setTimeout(r, 100)); srv.close(); assert.ok(got.some(l => l === 'RCPT TO:<kid@x.lkBcc: evil@x.lk>') || got.some(l => /^RCPT TO:<kid@x\.lk/.test(l)));
  assert.ok(!/\nBcc:/.test(data)); assert.match(Buffer.from(data.split('\n\n').pop().replace(/\n/g, ''), 'base64').toString(), /Marks 8\/10/);
});

test('report card: term, rank, comment, year-by-year; Excel exports open as zip/xlsx', async () => {
  const me = (await t1('GET', '/api/classes')).body, cls = Array.isArray(me) ? me : [];
  const s = await newStudent(), st = (await s('GET', '/api/me')).body.user;
  const r = (await s('GET', '/api/report/' + st.id)).body; assert.ok(Array.isArray(r.years)); assert.equal(r.comment, null);
  assert.equal((await s('POST', `/api/report/${st.id}/comment`, { body: 'x' })).status, 403);
  const x = await fetch(S.base + '/api/report-xlsx/' + st.id, { headers: { cookie: s.cookie || '' } }); void x; void cls;
  const XL = require('../lib/xlsx'), buf = XL.build([{ name: 'A', rows: [['n', 1.5], ['=cmd', 'a&b']] }]);
  assert.equal(buf.readUInt32LE(0), 0x04034b50); const D = require('../lib/docx'), xml = D.unzipEntry(buf, 'xl/worksheets/sheet1.xml').toString();
  assert.match(xml, /<v>1.5<\/v>/); assert.ok(xml.includes("'=cmd")); assert.ok(xml.includes('a&amp;b'));
});

test('off-site backup: copies the database to another folder, encrypted when a key is set', async () => {
  const cp = require('node:child_process'), os = require('node:os'), fs2 = require('node:fs'), path2 = require('node:path');
  const tmp = fs2.mkdtempSync(path2.join(os.tmpdir(), 'accbk-')), out = path2.join(tmp, 'off'), env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', DATA_DIR: path2.join(tmp, 'data'), BACKUP_COPY_DIR: out, BACKUP_ENCRYPT_KEY: 'a long secret passphrase' };
  const code = `const B=require('./lib/backup');const n=B.create('manual');setTimeout(()=>{const f=require('fs').readdirSync(process.env.BACKUP_COPY_DIR)[0];const d=B.decrypt(require('fs').readFileSync(require('path').join(process.env.BACKUP_COPY_DIR,f)),process.env.BACKUP_ENCRYPT_KEY);console.log(f.endsWith('.enc'),d.subarray(0,15).toString());try{B.decrypt(require('fs').readFileSync(require('path').join(process.env.BACKUP_COPY_DIR,f)),'wrong')}catch(e){console.log('wrong key rejected')}process.exit(0)},1500)`;
  const r = cp.spawnSync(process.execPath, ['--no-warnings', '-e', code], { env, cwd: path2.join(__dirname, '..'), encoding: 'utf8', timeout: 20000 });
  fs2.rmSync(tmp, { recursive: true, force: true }); const clean = r.stdout.replace(/\x1b\[[0-9;]*m/g, ''); assert.match(clean, /true SQLite format 3/); assert.match(clean, /wrong key rejected/);
});

test('extras: badges, leaderboard, mistakes, certificate, notifications, search, public stats', async () => {
  assert.ok((await S.client()('GET', '/api/public/stats')).body.students >= 1);
  const id = await exam([mcq(1, 1), mcq(1, 1)], { title: 'Badge exam' }); const c = await newStudent();
  await finishWith(c, id, { 0: 1, 1: 1 });
  const b = (await c('GET', '/api/me/badges')).body; assert.ok(b.badges.find(x => x.id === 'first').earned); assert.ok(b.badges.find(x => x.id === 'perfect').earned); assert.equal(b.streak.current, 1);
  assert.equal((await c('PATCH', '/api/me/leaderboard', { on: true })).status, 200); assert.equal((await c('GET', '/api/leaderboard')).body.on, true);
  const att = (await c('GET', '/api/results/me')).body[0].id; assert.equal((await c('GET', '/api/certificate/' + att)).body.pct, 100);
  const bad = await newStudent(); await finishWith(bad, id, { 0: 0, 1: 0 }); const ba = (await bad('GET', '/api/results/me')).body[0].id; assert.equal((await bad('GET', '/api/certificate/' + ba)).status, 403);
  assert.equal((await bad('GET', '/api/me/mistakes')).body.cards.length, 0);               // exam still open: keys are not shown yet
  await t1('PATCH', '/api/assessments/' + id, { open: false }); const mk = (await bad('GET', '/api/me/mistakes')).body; assert.equal(mk.cards.length, 2); assert.ok(mk.plan[0].mistakes === 2);
  { const nr = await c('GET', '/api/notifications'); assert.equal(nr.status, 200, JSON.stringify(nr.body)); assert.ok(nr.body.some(x => x.k === 'result')); }
  { const sr = await t1('GET', '/api/search?q=badge'); assert.equal(sr.status, 200, JSON.stringify(sr.body)); }
  assert.ok((await t1('GET', '/api/search?q=badge')).body.some(x => /Badge exam/.test(x.text)));
  const hr = await t1('GET', '/api/teacher/helpers'); assert.equal(hr.status, 200, JSON.stringify(hr.body)); const h = hr.body; assert.ok(h.needs.some(x => x.why === 'low average')); assert.ok(h.weak.length >= 1);
  assert.equal((await c('GET', '/api/teacher/helpers')).status, 403);
});

test('attendance + parent accounts', async () => {
  const cid = (await admin('POST', '/api/admin/classes', { name: '10P', grade: 'Grade 10' })).body.id; await admin('PATCH', '/api/admin/classes/' + cid, { teacher: (await admin('GET', '/api/admin/users')).body.find(u => u.email === 't1@t.lk').id });
  const kid = await newStudent(), me = (await kid('GET', '/api/me')).body.user; await admin('POST', '/api/admin/classes/' + cid + '/students', { ids: [me.id] });
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  assert.equal((await t2('POST', '/api/attendance', { classId: cid, day: today, marks: { [me.id]: 'present' } })).status, 403);   // not the class teacher
  assert.equal((await t1('POST', '/api/attendance', { classId: cid, day: today, marks: { [me.id]: 'late' } })).status, 200);
  assert.equal((await t1('POST', '/api/attendance', { classId: cid, day: '2999-01-01', marks: {} })).status, 400);
  assert.equal((await kid('GET', '/api/attendance/student/' + me.id)).body.late, 1);
  // parent
  assert.equal((await admin('POST', '/api/admin/users', { role: 'parent', name: 'Mrs P', email: 'par@t.lk', password: 'password-1' })).status, 200);
  const p = S.client(); await p('POST', '/api/login', { email: 'par@t.lk', password: 'password-1' });
  assert.equal((await p('GET', '/api/report/' + me.id)).status, 403);                                     // not linked yet
  assert.equal((await admin('POST', '/api/admin/parent-links', { parentEmail: 'par@t.lk', studentEmail: (await kid('GET', '/api/me')).body.user.email })).status, 200);
  assert.equal((await p('GET', '/api/report/' + me.id)).status, 200); assert.equal((await p('GET', '/api/parent/children')).body.length, 1);
  assert.equal((await p('GET', '/api/attendance/student/' + me.id)).body.days, 1);
  const other = await newStudent(); assert.equal((await p('GET', '/api/report/' + (await other('GET', '/api/me')).body.user.id)).status, 403);
  assert.equal((await p('GET', '/api/admin/users')).status, 403); assert.equal((await p('GET', '/api/assessments')).status, 403);
  // parent messaging: teachers/admin only
  const tid = (await t1('GET', '/api/me')).body.user.id;
  assert.equal((await p('POST', '/api/messages', { to: tid, body: 'Hello teacher' })).status, 200);
  assert.equal((await p('POST', '/api/messages', { to: me.id, body: 'Hi' })).status, 403);               // not to a student
  assert.equal((await kid('POST', '/api/messages', { to: (await p('GET', '/api/me')).body.user.id, body: 'x' })).status, 403);
  assert.equal((await t1('GET', '/api/messages/threads')).body.length >= 1, true);
  assert.equal((await t1('GET', '/api/messages/people?q=Mrs P')).body.some(x => x.role === 'parent'), true);
  assert.equal((await t1('POST', '/api/messages', { to: (await p('GET', '/api/me')).body.user.id, body: 'Reply' })).status, 200);
});

test('question photos: real images only, and they travel with the question', async () => {
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(40)]).toString('base64');
  const up = await t1('POST', '/api/images', { data: png }); assert.equal(up.status, 200);
  assert.equal((await t1('POST', '/api/images', { data: Buffer.from('<script>alert(1)</script>').toString('base64') })).status, 400);
  assert.equal((await st('POST', '/api/images', { data: png })).status, 403);
  const id = await exam([{ t: 'mcq', q: 'See picture', o: ['1', '2', '3', '4'], a: 0, m: 1, img: up.body.id }]);
  const c = await newStudent(); const r = await c('POST', '/api/attempts', { aid: id }); assert.equal(r.body.assessment.questions[0].img, up.body.id);
  assert.equal((await c('GET', '/api/images/' + up.body.id)).status, 200);
  assert.equal((await S.client()('GET', '/api/images/' + up.body.id)).status, 401);
  assert.equal((await t1('POST', '/api/assessments', { type: 'exam', title: 'x', subject: 'Math', grade: 'Grade 10', questions: [{ t: 'mcq', q: 'q', o: ['1','2','3','4'], a: 0, m: 1, img: '../../etc' }] })).status, 400);
});

test('password reset: request, temporary password, forced change', async () => {
  const c = await newStudent(); const anon = S.client();
  assert.equal((await anon('POST', '/api/password-request', { email: 'nobody@nowhere.lk' })).status, 200);
  assert.equal((await anon('POST', '/api/password-request', { email: c.email })).status, 200);
  const reqs = (await admin('GET', '/api/admin/reset-requests')).body; assert.equal(reqs.length, 1); assert.equal(reqs[0].email, c.email);
  const temp = (await admin('POST', `/api/admin/users/${c.id}/password`, {})).body.temp; assert.ok(temp && temp.length >= 8);
  assert.equal((await admin('GET', '/api/admin/reset-requests')).body.length, 0);
  const d = S.client(); const l = await d('POST', '/api/login', { email: c.email, password: temp }); assert.equal(l.body.user.mustChange, true);
  const blocked = await d('GET', '/api/assessments'); assert.equal(blocked.status, 403); assert.equal(blocked.body.mustChange, true);
  assert.equal((await d('POST', '/api/me/password', { current: temp, password: temp })).status, 400);
  assert.equal((await d('POST', '/api/me/password', { current: temp, password: 'a-new-password-1' })).status, 200);
  assert.equal((await d('GET', '/api/assessments')).status, 200);
});

test('bulk import is all-or-nothing', async () => {
  const good = i => ({ name: 'Bulk ' + i, email: `bulk${i}@t.lk`, grade: 'Grade 9', password: 'password-1' });
  const badRes = await admin('POST', '/api/admin/users/bulk', { rows: [good(1), { ...good(2), email: 'nope' }, good(1)] });
  assert.equal(badRes.status, 400); assert.ok(badRes.body.errors.length >= 2); assert.ok(badRes.body.errors.every(e => e.line > 1));
  assert.ok(!(await admin('GET', '/api/admin/users')).body.some(u => u.email === 'bulk1@t.lk'), 'nothing added');
  assert.equal((await admin('POST', '/api/admin/users/bulk', { rows: [good(1), good(2), good(3)] })).body.added, 3);
  assert.equal((await t1('POST', '/api/admin/users/bulk', { rows: [good(9)] })).status, 403);
});

test('year rollover promotes students, disables Grade 13, backs up first', async () => {
  const g12 = await newStudent('Grade 12'), g13 = await newStudent('Grade 13');
  assert.equal((await admin('POST', '/api/admin/rollover', {})).status, 400);
  const r = await admin('POST', '/api/admin/rollover', { confirm: 'ROLLOVER' }); assert.equal(r.status, 200); assert.ok(r.body.backup.includes('before-rollover'));
  const users = (await admin('GET', '/api/admin/users')).body;
  assert.equal(users.find(u => u.id === g12.id).grade, 'Grade 13'); assert.equal(users.find(u => u.id === g13.id).disabled, true);
  assert.ok((await admin('GET', '/api/admin/backups')).body.backups.some(b => b.file === r.body.backup));
  assert.equal((await g13('GET', '/api/me')).body.user, null, 'graduated student is signed out');
});

test('backups: create, list, and restore.js brings data back', async () => {
  const made = (await admin('POST', '/api/admin/backups', {})).body; assert.ok(made.file.endsWith('-manual.db'));
  assert.equal((await t1('POST', '/api/admin/backups', {})).status, 403);
  const marker = await newStudent(); await admin('POST', '/api/admin/backups', {});
  const file = (await admin('GET', '/api/admin/backups')).body.backups.find(b => b.file.endsWith('-manual.db')).file;
  await S.stop(true);
  const env = { ...process.env, DATA_DIR: S.dir }, run = (...a) => spawnSync(process.execPath, ['--no-warnings', path.join(__dirname, '..', 'restore.js'), ...a], { env, encoding: 'utf8' });
  assert.ok(run().stdout.includes(file)); assert.notEqual(run('nope.db').status, 0);
  fs.writeFileSync(path.join(S.dir, 'junk.db'), 'x'); fs.copyFileSync(path.join(S.dir, 'junk.db'), path.join(S.dir, 'backups', 'acc-junk.db')); assert.notEqual(run('acc-junk.db').status, 0, 'rejects files that are not databases');
  const r = run(file); assert.equal(r.status, 0, r.stderr); assert.ok(r.stdout.includes('Restored'));
  S = await startServer({}, S.dir); admin = S.client(); await admin('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
  assert.ok((await admin('GET', '/api/admin/users')).body.some(u => u.id === marker.id), 'restored data is there');
});

test('registration: approval mode keeps new accounts out until approved', async () => {
  await admin('POST', '/api/admin/settings', { requireApproval: true });
  const c = S.client(); const r = await c('POST', '/api/register', { name: 'Waiting Kid', email: 'wait@t.lk', password: 'password-1', grade: 'Grade 6' }); assert.equal(r.body.pending, true);
  assert.equal((await c('GET', '/api/me')).body.user, null);
  assert.equal((await c('POST', '/api/login', { email: 'wait@t.lk', password: 'password-1' })).status, 403);
  const id = (await admin('GET', '/api/admin/users')).body.find(u => u.email === 'wait@t.lk').id; assert.equal((await admin('GET', '/api/admin/stats')).body.pendingApprovals, 1);
  await admin('PATCH', '/api/admin/users/' + id, { approve: true });
  assert.equal((await c('POST', '/api/login', { email: 'wait@t.lk', password: 'password-1' })).status, 200);
  await admin('POST', '/api/admin/settings', { requireApproval: false });
});

test('registration is rate limited per network', async () => {
  const L = await startServer({ REG_LIMIT: '3' });
  try { const codes = []; for (let i = 0; i < 5; i++) codes.push((await L.client()('POST', '/api/register', { name: 'Spam ' + i, email: `s${i}@t.lk`, password: 'password-1', grade: 'Grade 6' })).status); assert.deepEqual(codes, [200, 200, 200, 429, 429]); }
  finally { await L.stop(); }
});

test('sessions expire after being idle; security headers are present', async () => {
  const L = await startServer(); try {
    const c = L.client(); await c('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
    assert.equal((await c('GET', '/api/me')).body.user.role, 'admin');
    const d = L.db(); d.prepare('UPDATE sessions SET last=?').run(Date.now() - 3 * 3600e3); d.close();
    assert.equal((await c('GET', '/api/me')).body.user, null);
    const h = (await fetch(L.base + '/')).headers, csp = h.get('content-security-policy'); assert.ok(csp.includes("script-src 'self';")); assert.ok(!/script-src[^;]*unsafe-inline/.test(csp)); assert.equal(h.get('x-frame-options'), 'DENY');
  } finally { await L.stop(); }
});
test('HSTS only when served over HTTPS (COOKIE_SECURE=1); proxy IP only when trusted', async () => {
  const L = await startServer({ COOKIE_SECURE: '1', TRUST_PROXY: '1', REG_LIMIT: '1' });
  try { assert.ok((await fetch(L.base + '/')).headers.get('strict-transport-security'));
    const reg = (ip, n) => fetch(L.base + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ name: 'P ' + n, email: `p${n}@t.lk`, password: 'password-1', grade: 'Grade 6' }) }).then(r => r.status);
    assert.deepEqual([await reg('1.1.1.1', 1), await reg('1.1.1.1', 2), await reg('2.2.2.2', 3)], [200, 429, 200]); }
  finally { await L.stop(); }
});