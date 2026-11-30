'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { startServer } = require('./helper');
const WORDS = 'one two three four five six seven eight nine ten eleven';
const QS = [{ t: 'mcq', q: '1+1?', o: ['1', '2', '3', '4'], a: 1, m: 2 }, { t: 'short', q: 'Capital?', a: 'Colombo, Kotte', m: 1 }];
let S, admin, t1, t2, s10, s6;

test.before(async () => {
  S = await startServer(); admin = S.client(); t1 = S.client(); t2 = S.client(); s10 = S.client(); s6 = S.client();
  assert.equal((await admin('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' })).status, 200);
  for (const e of ['t1@test.lk', 't2@test.lk']) await admin('POST', '/api/admin/users', { role: 'teacher', name: 'Teacher ' + e, email: e, password: 'password-1' });
  { const us = (await admin('GET', '/api/admin/users')).body, id1 = us.find(u => u.email === 't1@test.lk').id;
    for (const g of ['Grade 6','Grade 7','Grade 8','Grade 9','Grade 10']) for (const s of ['Math','E','S','Eng','Sci','y']) await admin('POST', '/api/admin/teaching', { grade: g, subject: s, teacher: id1 }); }
  await t1('POST', '/api/login', { email: 't1@test.lk', password: 'password-1' }); await t2('POST', '/api/login', { email: 't2@test.lk', password: 'password-1' });
  await s10('POST', '/api/register', { name: 'Ten Student', email: 's10@test.lk', password: 'password-1', grade: 'Grade 10' });
  await s6('POST', '/api/register', { name: 'Six Student', email: 's6@test.lk', password: 'password-1', grade: 'Grade 6' });
});
test.after(() => S.stop());
const mkExam = async (over = {}) => (await t1('POST', '/api/assessments', { type: 'exam', title: 'Exam', subject: 'Math', grade: 'Grade 10', duration: 30, maxViolations: 3, questions: QS, ...over })).body.id;

test('authentication', async () => {
  assert.equal((await S.client()('GET', '/api/assessments')).status, 401);
  assert.equal((await S.client()('POST', '/api/login', { email: 's10@test.lk', password: 'wrong' })).status, 401);
  assert.equal((await s10('GET', '/api/me')).body.user.role, 'student');
  const c = S.client(); await c('POST', '/api/login', { email: 's10@test.lk', password: 'password-1' }); await c('POST', '/api/logout', {});
  assert.equal((await c('GET', '/api/me')).body.user, null);
});
test('login is throttled after repeated failures', async () => {
  const c = S.client(); let last;
  for (let i = 0; i < 10; i++) last = (await c('POST', '/api/login', { email: 'nobody@test.lk', password: 'x' })).status;
  assert.equal(last, 429);
});
test('roles and ownership', async () => {
  const id = await mkExam();
  assert.equal((await s10('GET', `/api/assessments/${id}/full`)).status, 403);
  assert.equal((await t2('GET', `/api/assessments/${id}/results`)).status, 403);
  assert.equal((await t2('DELETE', `/api/assessments/${id}`)).status, 403);
  assert.equal((await t1('GET', '/api/admin/users')).status, 403);
  assert.equal((await s10('GET', '/api/admin/feedback')).status, 403);
});
test('disabled accounts lose their session', async () => {
  const c = S.client(); await c('POST', '/api/register', { name: 'Temp Kid', email: 'tmp@test.lk', password: 'password-1', grade: 'Grade 7' });
  const id = (await admin('GET', '/api/admin/users')).body.find(u => u.email === 'tmp@test.lk').id;
  await admin('PATCH', '/api/admin/users/' + id, { disabled: true });
  assert.equal((await c('GET', '/api/me')).body.user, null);
});
test('grade eligibility is enforced by the server', async () => {
  const id = await mkExam();
  assert.equal((await s6('POST', '/api/attempts', { aid: id })).status, 404);
  assert.equal((await s10('POST', '/api/attempts', { aid: id })).status, 200);
  assert.ok(!(await s6('GET', '/api/assessments')).body.some(a => a.id === id));
});
test('answer keys are never sent to students', async () => {
  const id = await mkExam(); const r = await s10('POST', '/api/attempts', { aid: id });
  assert.ok(!JSON.stringify(r.body).includes('"a":'));
});
test('creation validation', async () => {
  const bad = async o => (await t1('POST', '/api/assessments', { type: 'exam', title: 'T', subject: 'S', duration: 30, questions: QS, ...o })).status;
  assert.equal(await bad({ duration: -5 }), 400); assert.equal(await bad({ grade: 'Grade 99' }), 400);
  assert.equal(await bad({ title: '' }), 400); assert.equal(await bad({ questions: [] }), 400);
  assert.equal(await bad({ questions: [{ ...QS[0], m: 1e9 }] }), 400); assert.equal(await bad({ maxViolations: 0 }), 400);
  assert.equal(await bad({}), 403); assert.equal(await bad({ grade: 'Grade 10' }), 200);   // a teacher must name the grade
});
test('refresh does not end an exam; deadline and double submit are enforced', async () => {
  const c = S.client(); await c('POST', '/api/register', { name: 'Refresh Kid', email: 'rk@test.lk', password: 'password-1', grade: 'Grade 10' });
  const id = await mkExam({ maxViolations: 3 }); const first = await c('POST', '/api/attempts', { aid: id }); const att = first.body.attempt.id;
  for (let i = 0; i < 6; i++) assert.ok(!(await c('POST', '/api/attempts', { aid: id })).body.finished, 'refresh #' + i);
  const qi = first.body.attempt.order.find(i => QS[i].t === 'mcq');
  assert.equal((await c('POST', `/api/attempts/${att}/answer`, { qi, value: 1 })).status, 200);
  const r = await c('POST', `/api/attempts/${att}/submit`, {}); assert.equal(r.body.score, 2);
  assert.equal((await c('POST', `/api/attempts/${att}/answer`, { qi, value: 0 })).status, 409);
  assert.equal((await c('POST', '/api/attempts', { aid: id })).status, 409);
  // expired clock: move the deadline into the past directly in the test database
  const d = S.db(), c2 = S.client(); await c2('POST', '/api/register', { name: 'Late Kid', email: 'lk@test.lk', password: 'password-1', grade: 'Grade 10' });
  const a2 = (await c2('POST', '/api/attempts', { aid: id })).body.attempt.id; d.prepare('UPDATE attempts SET ends_at=? WHERE id=?').run(Date.now() - 60000, a2); d.close();
  assert.equal((await c2('POST', `/api/attempts/${a2}/answer`, { qi, value: 1 })).status, 409);
});
test('strong violations end the attempt', async () => {
  const c = S.client(); await c('POST', '/api/register', { name: 'Cheat Kid', email: 'ck@test.lk', password: 'password-1', grade: 'Grade 10' });
  const id = await mkExam({ maxViolations: 2 }); const att = (await c('POST', '/api/attempts', { aid: id })).body.attempt.id;
  assert.equal((await c('POST', `/api/attempts/${att}/event`, { type: 'tab' })).body.terminated, false);
  assert.equal((await c('POST', `/api/attempts/${att}/event`, { type: 'tab' })).body.terminated, true);
  assert.equal((await c('POST', `/api/attempts/${att}/event`, { type: 'bogus' })).body.terminated, true);   // already ended: no further events accepted
});
test('other students cannot read an attempt', async () => {
  const id = await mkExam(); const att = (await s10('POST', '/api/attempts', { aid: id })).body.attempt.id;
  await s10('POST', `/api/attempts/${att}/submit`, {});
  assert.equal((await s6('GET', '/api/attempts/' + att)).status, 404);
  assert.equal((await s10('GET', '/api/attempts/' + att)).status, 200);
});
test('short answers: whole key and comma alternatives both score', async () => {
  const mk = async (email, ans) => { const c = S.client(); await c('POST', '/api/register', { name: 'Short ' + email, email, password: 'password-1', grade: 'Grade 10' });
    const id = await mkExam({ questions: [QS[1]] }); const a = (await c('POST', '/api/attempts', { aid: id })).body.attempt.id;
    await c('POST', `/api/attempts/${a}/answer`, { qi: 0, value: ans }); return (await c('POST', `/api/attempts/${a}/submit`, {})).body.score; };
  assert.equal(await mk('sa1@test.lk', ' colombo,  KOTTE '), 1); assert.equal(await mk('sa2@test.lk', 'Kotte'), 1); assert.equal(await mk('sa3@test.lk', 'Galle'), 0);
});
test('assignments: due date, grade, duplicates, marking', async () => {
  const mk = async due => (await t1('POST', '/api/assessments', { type: 'assignment', title: 'Essay', subject: 'Eng', grade: 'Grade 10', instructions: 'Write.', due, maxMarks: 20 })).body.id;
  const late = await mk(Date.now() - 864e5), ok = await mk(Date.now() + 864e5);
  assert.equal((await s10('POST', `/api/assessments/${late}/submission`, { text: WORDS })).status, 403);
  assert.equal((await s6('POST', `/api/assessments/${ok}/submission`, { text: WORDS })).status, 404);
  assert.equal((await s10('POST', `/api/assessments/${ok}/submission`, { text: 'too short' })).status, 400);
  assert.equal((await s10('POST', `/api/assessments/${ok}/submission`, { text: WORDS })).status, 200);
  assert.equal((await s10('POST', `/api/assessments/${ok}/submission`, { text: WORDS })).status, 409);
  const sub = (await t1('GET', `/api/assessments/${ok}/results`)).body.rows[0];
  assert.equal((await t2('POST', `/api/submissions/${sub.id}/grade`, { marks: 10 })).status, 403);
  assert.equal((await t1('POST', `/api/submissions/${sub.id}/grade`, { marks: 99, feedback: 'Good' })).status, 200);
  assert.equal((await s10('GET', '/api/results/me')).body.find(r => r.aid === ok).marks, 20);
});
test('feedback: validation, rate limit, admin-only reading', async () => {
  const c = S.client(); await c('POST', '/api/register', { name: 'Fb Kid', email: 'fb@test.lk', password: 'password-1', grade: 'Grade 8' });
  assert.equal((await c('POST', '/api/feedback', { category: 'nope', message: 'hello there' })).status, 400);
  assert.equal((await c('POST', '/api/feedback', { category: 'problem', message: 'hi' })).status, 400);
  assert.equal((await c('POST', '/api/feedback', { category: 'problem', message: 'hello there', rating: 9 })).status, 400);
  for (let i = 0; i < 5; i++) assert.equal((await c('POST', '/api/feedback', { category: 'suggestion', message: 'message number ' + i, rating: 4 })).status, 200);
  assert.equal((await c('POST', '/api/feedback', { category: 'other', message: 'one too many' })).status, 429);
  const rows = (await admin('GET', '/api/admin/feedback')).body.rows; assert.ok(rows.length >= 5); assert.ok(!('email' in rows[0]));
  assert.equal((await admin('PATCH', '/api/admin/feedback/' + rows[0].id, { resolved: true })).status, 200);
  assert.equal((await c('GET', '/api/admin/feedback')).status, 403);
});
test('malformed input gives 4xx, never 500', async () => {
  assert.equal((await S.client()('GET', '/api/me', null, { cookie: 'acc_sid=%E0%A4%A' })).status, 200);
  assert.equal((await S.client()('POST', '/api/login', { email: 'x', password: 'y' }, { Origin: 'null' })).status, 403);
  assert.equal((await S.client()('POST', '/api/login', { email: 'x', password: 'y' }, { Origin: 'https://evil.example' })).status, 403);
  const r = await fetch(S.base + '/%E0%A4%A'); assert.equal(r.status, 400);
  assert.equal((await S.client()('POST', '/api/login', undefined)).status, 401);
});
test('CSV export neutralises formulas', async () => {
  const c = S.client(); await c('POST', '/api/register', { name: '=HYPERLINK("x")', email: 'csv@test.lk', password: 'password-1', grade: 'Grade 10' });
  const id = await mkExam(); const a = (await c('POST', '/api/attempts', { aid: id })).body.attempt.id; await c('POST', `/api/attempts/${a}/submit`, {});
  const csv = (await admin('GET', '/api/admin/export.csv')).body; assert.ok(csv.includes(`"'=HYPERLINK`)); assert.ok(!csv.includes(',"=HYPERLINK'));
});
