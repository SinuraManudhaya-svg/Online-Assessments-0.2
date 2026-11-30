'use strict';
/** Taking exams, results, manual marking, integrity review and appeals. */
const A = require('../lib/app');
const { now, uid, q, q1, run, route, HttpError, bad, forbidden, notFound, intIn, audit, archiveAttempt, publicAssessment, ownAssessment, ownAttempt, eligible, shuffle,
  finishAttempt, addEvent, gradeAttempt, isCorrect, credit, displayAnswer, displayKey, integrity, thresholds, strongCount, STRONG } = A;

const attemptPayload = att => {
  const d = JSON.parse(att.data);
  return { id:att.id, aid:att.aid, now:now(), endsAt:att.ends_at, status:att.status, order:d.order, opt:d.opt, answers:d.answers,
    violations: q('SELECT type,at,w,detail FROM events WHERE att=? ORDER BY id', att.id) };
};

route('POST', '/api/attempts', ['student'], (c) => {
  const a = q1('SELECT * FROM assessments WHERE id=?', c.body.aid);
  if (!a || a.type === 'assignment' || !eligible(a, c.user)) throw notFound();
  if (a.practice) throw bad('This is a practice quiz. Open it from the quizzes page.');
  let att = q1('SELECT * FROM attempts WHERE aid=? AND sid=?', a.id, c.user.id);
  if (att && att.status !== 'in-progress' && a.retake_pct && att.total > 0 && (att.score || 0) / att.total * 100 < a.retake_pct
      && !q1("SELECT 1 FROM archive WHERE kind='attempt' AND aid=? AND sid=? AND reason='second chance'", a.id, c.user.id)) {      // "second chance": one automatic retake below the pass line; the first try stays in the archive
    A.tx(() => { archiveAttempt(att, 'second chance', null); run('DELETE FROM attempts WHERE id=?', att.id); }); audit(c.user, 'attempt.secondchance', att.id, 'automatic retake below ' + a.retake_pct + '%'); att = null;
  }
  if (att && att.status !== 'in-progress') throw new HttpError(409, 'You have already completed this.');
  if (att) {
    if (now() >= att.ends_at) { att = finishAttempt(att, 'submitted'); return { finished: true, attemptId: att.id }; }
    const r = addEvent(att, 'reload', 'Page reloaded or reopened');
    if (r.terminated) return { finished: true, attemptId: att.id };
    att = q1('SELECT * FROM attempts WHERE id=?', att.id);
    return { attempt: attemptPayload(att), assessment: publicAssessment(a), resumed: true };
  }
  if (!a.open) throw forbidden('This is closed.');
  if (a.start_at && now() < a.start_at) throw forbidden('This has not opened yet.');
  if (a.end_at && now() > a.end_at) throw forbidden('This is closed.');
  const qs = JSON.parse(a.questions);
  const data = { order: shuffle(qs.map((_, i) => i)).slice(0, a.pick_n || qs.length), opt: {}, answers: {} };
  qs.forEach((x, i) => { if (x.t === 'mcq') data.opt[i] = shuffle([0,1,2,3]); });
  const id = uid(), t = now();
  run('INSERT INTO attempts(id,aid,sid,start,ends_at,status,data) VALUES(?,?,?,?,?,?,?)', id, a.id, c.user.id, t, t + a.duration * 60000, 'in-progress', JSON.stringify(data));
  return { attempt: attemptPayload(q1('SELECT * FROM attempts WHERE id=?', id)), assessment: publicAssessment(a) };
});

route('POST', '/api/attempts/:id/answer', ['student'], (c) => {
  const att = ownAttempt(c.user, c.params.id);
  if (att.status !== 'in-progress') throw new HttpError(409, 'Already submitted.');
  if (now() > att.ends_at + 3000) { finishAttempt(att, 'submitted'); throw new HttpError(409, 'Time is up.'); }
  const a = q1('SELECT * FROM assessments WHERE id=?', att.aid), qs = JSON.parse(a.questions), i = c.body.qi;
  const d = JSON.parse(att.data);
  if (!Number.isInteger(i) || i < 0 || i >= qs.length || !d.order.includes(i)) throw bad('Bad question.');
  let v = c.body.value;
  switch (qs[i].t) {
    case 'mcq': if (![0,1,2,3].includes(v)) throw bad('Bad option.'); break;
    case 'tf': if (typeof v !== 'boolean') throw bad('Choose true or false.'); break;
    case 'num': v = String(v ?? '').slice(0, 40); break;
    case 'match': if (!Array.isArray(v) || v.length !== qs[i].pairs.length) throw bad('Match every item.'); v = v.map(x => x === null || x === '' ? null : String(x).slice(0, 120)); break;
    case 'essay': v = String(v ?? '').slice(0, 8000); break;
    default: v = String(v ?? '').slice(0, 500);
  }
  d.answers[i] = v;     // synchronous read-modify-write: nothing can interleave inside one handler
  run('UPDATE attempts SET data=? WHERE id=?', JSON.stringify(d), att.id); return { ok: true, savedAt: now() };
});
route('POST', '/api/attempts/:id/event', ['student'], (c) => {
  const att = ownAttempt(c.user, c.params.id);
  if (att.status !== 'in-progress') return { strong: 0, terminated: true };
  return addEvent(att, String(c.body.type), c.body.detail);
});
route('POST', '/api/attempts/:id/submit', ['student'], (c) => {
  const att = finishAttempt(ownAttempt(c.user, c.params.id), 'submitted');
  return { id: att.id, status: att.status, score: att.score, total: att.total, end: att.end };
});
route('GET', '/api/attempts/:id', ['student'], (c) => {
  const att = ownAttempt(c.user, c.params.id);
  if (att.status === 'in-progress') throw new HttpError(409, 'Not finished.');
  const a = q1('SELECT title,type,questions FROM assessments WHERE id=?', att.aid), th = thresholds(), integ = integrity(att.id);
  const d = JSON.parse(att.data), qs = JSON.parse(a.questions), pending = d.order.filter(i => qs[i].t === 'essay' && !(d.adj && d.adj[i])).length;
  return { pending, id:att.id, aid:att.aid, title:a.title, type:a.type, status:att.status, score:att.score, total:att.total, end:att.end,
    nEvents: q1('SELECT COUNT(*) c FROM events WHERE att=?', att.id).c, flagged: integ < th.clear || att.status === 'terminated',
    appeal: att.appeal ? { message: att.appeal, at: att.appeal_at } : null,
    review: att.review ? { decision: att.review, note: att.review_note || '', at: att.reviewed_at } : null };
});
/* a student may ask staff to look again at a flag or an automatic end — once */
route('POST', '/api/attempts/:id/appeal', ['student'], (c) => {
  const att = ownAttempt(c.user, c.params.id);
  if (att.status === 'in-progress') throw new HttpError(409, 'Finish the exam first.');
  if (att.appeal) throw new HttpError(409, 'You have already sent an appeal for this.');
  if (integrity(att.id) >= thresholds().clear && att.status !== 'terminated') throw bad('Nothing was flagged on this attempt.');
  const m = String(c.body.message || '').trim(); if (m.length < 10 || m.length > 1000) throw bad('Explain what happened in 10 to 1000 characters.');
  run('UPDATE attempts SET appeal=?, appeal_at=? WHERE id=?', m, now(), att.id);
  audit(c.user, 'attempt.appeal', att.id, ''); return { ok: true };
});
route('GET', '/api/results/me', ['student'], (c) => {
  const atts = q("SELECT t.*,a.title,a.type,a.subject FROM attempts t JOIN assessments a ON a.id=t.aid WHERE t.sid=? AND t.status!='in-progress' ORDER BY t.end DESC", c.user.id)
    .map(t => ({ kind:'attempt', id:t.id, aid:t.aid, title:t.title, type:t.type, subject:t.subject, status:t.status, score:t.score, total:t.total, when:t.end }));
  const subs = q('SELECT s.*,a.title,a.type,a.subject,a.max_marks FROM submissions s JOIN assessments a ON a.id=s.aid WHERE s.sid=? ORDER BY s.at DESC', c.user.id)
    .map(s => ({ kind:'submission', id:s.id, aid:s.aid, title:s.title, type:s.type, subject:s.subject, marks:s.marks, maxMarks:s.max_marks, feedback:s.feedback, late:!!s.late, when:s.at }));
  return [...atts, ...subs].sort((x, y) => y.when - x.when);
});

/* ---------------- staff: results, retake, review ---------------- */
route('GET', '/api/assessments/:id/results', ['teacher', 'admin'], (c) => {
  const a = ownAssessment(c.user, c.params.id);
  if (a.type === 'assignment') {
    return { kind: 'assignment', assessment: publicAssessment(a),
      rows: q('SELECT s.*,u.name FROM submissions s JOIN users u ON u.id=s.sid WHERE s.aid=? ORDER BY s.at', a.id).map(s => ({ id:s.id, sid:s.sid, name:s.name, text:s.text, pasted:s.pasted, at:s.at, marks:s.marks, rawMarks:s.raw_marks, late:!!s.late, feedback:s.feedback, file: s.file_id ? { name: s.file_name } : null })) };
  }
  return { kind: 'attempts', assessment: publicAssessment(a), thresholds: thresholds(),
    rows: q("SELECT t.*,u.name,u.grade FROM attempts t JOIN users u ON u.id=t.sid WHERE t.aid=? AND t.status!='in-progress' ORDER BY t.end", a.id)
      .map(t => ({ id:t.id, sid:t.sid, name:t.name, status:t.status, score:t.score, total:t.total, end:t.end, integrity:integrity(t.id), review:t.review || null, appeal: t.appeal ? { message:t.appeal, at:t.appeal_at } : null,
        events: q('SELECT type,at,w,detail FROM events WHERE att=? ORDER BY id', t.id) })) };
});
route('POST', '/api/attempts/:id/reset', ['teacher', 'admin'], (c) => {
  const att = q1('SELECT * FROM attempts WHERE id=?', c.params.id); if (!att) throw notFound();
  ownAssessment(c.user, att.aid);
  A.tx(() => { archiveAttempt(att, 'retake allowed', c.user); run('DELETE FROM attempts WHERE id=?', att.id); });   // the old answers and integrity events stay in the archive
  audit(c.user, 'attempt.reset', att.id, 'retake allowed; evidence archived'); return { ok: true };
});

/* the full picture of one finished attempt, for the teacher's review screen */
route('GET', '/api/attempts/:id/review', ['teacher', 'admin'], (c) => {
  const att = q1('SELECT * FROM attempts WHERE id=?', c.params.id); if (!att) throw notFound();
  const a = ownAssessment(c.user, att.aid); if (att.status === 'in-progress') throw new HttpError(409, 'Still in progress.');
  const qs = JSON.parse(a.questions), d = JSON.parse(att.data), adj = d.adj || {}, u = q1('SELECT name,grade FROM users WHERE id=?', att.sid) || {};
  const questions = d.order.map(i => { const x = qs[i], auto = Math.round(x.m * credit(x, d.answers[i]) * 100) / 100, ad = adj[i];
    return { qi: i, t: x.t, q: x.q, max: x.m, rubric: x.rubric || undefined, parts: ad && ad.parts || undefined, needsMarking: x.t === 'essay' && !ad, answer: displayAnswer(x, d.answers[i]), key: displayKey(x), auto, adjusted: ad && Number.isFinite(ad.m) ? ad.m : null, note: ad ? ad.note || '' : '', marks: ad && Number.isFinite(ad.m) ? Math.min(ad.m, x.m) : auto }; });
  return { id: att.id, student: u.name, grade: u.grade, title: a.title, status: att.status, start: att.start, end: att.end, score: att.score, total: att.total, integrity: integrity(att.id), thresholds: thresholds(),
    events: q('SELECT type,at,w,detail FROM events WHERE att=? ORDER BY id', att.id).map(e => ({ ...e, offset: Math.max(0, Math.round((e.at - att.start) / 1000)), strong: e.w >= STRONG })),
    appeal: att.appeal ? { message: att.appeal, at: att.appeal_at } : null, review: att.review ? { decision: att.review, note: att.review_note, by: att.reviewed_by, at: att.reviewed_at } : null, questions };
});
/* manual marking: teacher overrides the marks for one question */
route('POST', '/api/attempts/:id/mark', ['teacher', 'admin'], (c) => {
  const att = q1('SELECT * FROM attempts WHERE id=?', c.params.id); if (!att) throw notFound();
  const a = ownAssessment(c.user, att.aid); if (att.status === 'in-progress') throw new HttpError(409, 'Still in progress.');
  const qs = JSON.parse(a.questions), d = JSON.parse(att.data), i = c.body.qi;
  if (!Number.isInteger(i) || !d.order.includes(i)) throw bad('Bad question.');
  d.adj = d.adj || {};
  if (c.body.marks === null || c.body.marks === '') delete d.adj[i];                         // clear the override
  else if (Array.isArray(c.body.parts) && qs[i].rubric && qs[i].rubric.length) {                    // rubric marking: one mark per criterion
    if (c.body.parts.length !== qs[i].rubric.length) throw bad('Give a mark for every criterion.');
    const parts = c.body.parts.map((v, k) => intIn(v, 0, qs[i].rubric[k].m, qs[i].rubric[k].c));
    d.adj[i] = { m: parts.reduce((a, b) => a + b, 0), parts, note: String(c.body.note || '').slice(0, 300), by: c.user.name, at: now() };
  } else d.adj[i] = { m: intIn(c.body.marks, 0, qs[i].m, 'Marks'), note: String(c.body.note || '').slice(0, 300), by: c.user.name, at: now() };
  const g = gradeAttempt(a, d);
  run('UPDATE attempts SET data=?, score=?, total=? WHERE id=?', JSON.stringify(d), g.score, g.total, att.id);
  audit(c.user, 'attempt.mark', att.id, `question ${i + 1}: ${c.body.marks === null || c.body.marks === '' ? 'override cleared' : c.body.marks + ' marks'}`);
  return { score: g.score, total: g.total };
});
/* decision on an integrity flag: "dismissed" clears it (and restores an auto-ended attempt); "upheld" confirms it */
route('POST', '/api/attempts/:id/review', ['teacher', 'admin'], (c) => {
  const att = q1('SELECT * FROM attempts WHERE id=?', c.params.id); if (!att) throw notFound();
  ownAssessment(c.user, att.aid); if (att.status === 'in-progress') throw new HttpError(409, 'Still in progress.');
  const dec = c.body.decision; if (!['upheld', 'dismissed', 'none'].includes(dec)) throw bad('Choose a decision.');
  const note = String(c.body.note || '').trim().slice(0, 500); if (dec !== 'none' && note.length < 3) throw bad('Write a short note explaining the decision.');
  if (dec === 'none') run('UPDATE attempts SET review=NULL, review_note=NULL, reviewed_by=NULL, reviewed_at=NULL WHERE id=?', att.id);
  else run('UPDATE attempts SET review=?, review_note=?, reviewed_by=?, reviewed_at=?, status=CASE WHEN ?=\'dismissed\' AND status=\'terminated\' THEN \'submitted\' ELSE status END WHERE id=?', dec, note, c.user.name, now(), dec, att.id);
  audit(c.user, 'attempt.review', att.id, `${dec}: ${note}`); return { ok: true };
});

module.exports = { attemptPayload };
