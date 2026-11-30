'use strict';
/** Assignments: submitting (text and optional file), late policy, marking, file download. */
const A = require('../lib/app');
const { fs, path, DATA_DIR, now, uid, q1, run, route, HttpError, bad, forbidden, notFound, audit, archiveSubmission, ownAssessment, eligible } = A;

const LATE_WINDOW = 14 * 864e5;           // late work is accepted for 14 days when the policy allows it
const MAX_FILE = 2 * 1024 * 1024;
/* only these kinds of file are accepted, and the bytes must really look like the claimed kind */
const FILE_TYPES = {
  pdf: { mime: 'application/pdf', ok: b => b.slice(0, 5).toString() === '%PDF-' },
  png: { mime: 'image/png', ok: b => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  jpg: { mime: 'image/jpeg', ok: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', ok: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ok: b => b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4 },
  txt: { mime: 'text/plain; charset=utf-8', ok: b => !b.includes(0) }
};
const safeName = n => String(n || 'file').replace(/[^\w.\- ]+/g, '_').replace(/\.{2,}/g, '.').replace(/^\.+/, '').slice(0, 80) || 'file';

route('POST', '/api/assessments/:id/submission', ['student'], (c) => {
  const a = q1("SELECT * FROM assessments WHERE id=? AND type='assignment'", c.params.id);
  if (!a || !eligible(a, c.user)) throw notFound();
  if (!a.open) throw forbidden('This assignment is closed.');
  let late = 0;
  if (a.due && now() > a.due) {
    if ((a.late_policy || 'block') === 'block') throw forbidden('The due date has passed.');
    if (now() > a.due + LATE_WINDOW) throw forbidden('The due date passed too long ago to accept this.');
    late = 1;
  }
  if (q1('SELECT 1 FROM submissions WHERE aid=? AND sid=?', a.id, c.user.id)) throw new HttpError(409, 'Already submitted.');
  const body = String(c.body.text || '').trim().slice(0, 20000), words = body ? body.split(/\s+/).length : 0;
  let file = null;
  if (c.body.file) {
    if (!a.allow_file) throw bad('This assignment does not accept files.');
    const name = safeName(c.body.file.name), ext = (name.split('.').pop() || '').toLowerCase(), t = FILE_TYPES[ext];
    if (!t) throw bad('Allowed files: PDF, PNG, JPG, DOCX or TXT.');
    let buf; try { buf = Buffer.from(String(c.body.file.data || ''), 'base64'); } catch { throw bad('The file could not be read.'); }
    if (!buf.length) throw bad('The file is empty.');
    if (buf.length > MAX_FILE) throw bad('The file is larger than 2 MB.');
    if (!t.ok(buf)) throw bad('That file does not look like a real .' + ext + ' file.');
    file = { id: uid(), name, mime: t.mime, buf };
  }
  if (!file && words < 10) throw bad('Write at least 10 words.');
  if (file && words > 0 && words < 3) throw bad('Add a short note, or leave the text empty.');
  if (file) fs.writeFileSync(path.join(DATA_DIR, 'uploads', file.id), file.buf, { mode: 0o600 });
  try {
    run('INSERT INTO submissions(id,aid,sid,text,pasted,at,late,file_id,file_name,file_mime) VALUES(?,?,?,?,?,?,?,?,?,?)', uid(), a.id, c.user.id, body || '(file only)', Math.max(0, +c.body.pasted || 0), now(), late, file && file.id, file && file.name, file && file.mime);
  } catch (e) { if (file) try { fs.unlinkSync(path.join(DATA_DIR, 'uploads', file.id)); } catch {} throw e; }
  return { ok: true, late: !!late };
}, { maxBody: 3.2e6 });
route('GET', '/api/assessments/:id/submission', ['student'], (c) => ({
  submission: q1('SELECT text,at,marks,feedback,late,file_name,raw_marks FROM submissions WHERE aid=? AND sid=?', c.params.id, c.user.id) || null }));

/* download: the student who sent it, the teacher who owns the assignment, or an administrator */
route('GET', '/api/submissions/:id/file', ['student', 'teacher', 'admin'], (c) => {
  const s = q1('SELECT * FROM submissions WHERE id=?', c.params.id); if (!s || !s.file_id) throw notFound();
  if (c.user.role === 'student' ? s.sid !== c.user.id : false) throw notFound();
  if (c.user.role === 'teacher') ownAssessment(c.user, s.aid);
  const p = path.join(DATA_DIR, 'uploads', path.basename(s.file_id)); if (!fs.existsSync(p)) throw notFound('The file is missing.');
  return { binary: { data: fs.readFileSync(p), mime: s.file_mime || 'application/octet-stream', name: s.file_name || 'file' } };
});

route('POST', '/api/submissions/:id/grade', ['teacher', 'admin'], (c) => {
  const s = q1('SELECT * FROM submissions WHERE id=?', c.params.id); if (!s) throw notFound();
  const a = ownAssessment(c.user, s.aid), m = +c.body.marks;
  if (!(m >= 0)) throw bad('Enter marks.');
  const raw = Math.min(m, a.max_marks);
  const final = s.late && a.late_policy === 'penalty' ? Math.round(raw * (100 - (a.late_pct || 0))) / 100 : raw;     // late penalty applied automatically
  run('UPDATE submissions SET marks=?,raw_marks=?,feedback=? WHERE id=?', final, raw, String(c.body.feedback || '').slice(0, 500), s.id);
  audit(c.user, 'submission.grade', s.id, `${raw}/${a.max_marks}${final !== raw ? ' → ' + final + ' after late penalty' : ''}`);
  return { ok: true, marks: final };
});
