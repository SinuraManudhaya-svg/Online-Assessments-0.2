'use strict';
/** Administrator tools: users, approvals, bulk import, year rollover, settings, audit log, backups, statistics, feedback. */
const A = require('../lib/app');
const { fs, path, crypto, DATA_DIR, db, now, uid, q, q1, run, tx, route, HttpError, bad, forbidden, notFound, text, intIn, GRADES, hashPw, hashPwAsync, getSetting, setSetting, getJson, parseScope,
  audit, archiveAttempt, archiveSubmission, integrity, thresholds, weights, DEFAULT_WEIGHT } = A;
const backup = require('../lib/backup');

const ROLES = ['admin', 'teacher', 'student', 'parent'], EMAIL = /^\S+@\S+\.\S+$/;
const req_classId = c => c.body.classId || null;
const tempPassword = () => crypto.randomBytes(8).toString('base64url');

/* ---------------- users ---------------- */
route('GET', '/api/admin/users', ['admin'], () => q('SELECT id,role,name,email,grade,class_id AS classId,disabled,pending,must_change,scope,created,last_login,logins FROM users ORDER BY role,grade,name')
  .map(u => ({ ...u, disabled: !!u.disabled, pending: !!u.pending, mustChange: !!u.must_change, scope: u.role === 'teacher' ? parseScope(u) : null, must_change: undefined })));
route('POST', '/api/admin/users', ['admin'], (c) => {
  const { role, name, email, password, grade } = c.body;
  if (!ROLES.includes(role)) throw bad('Choose a role.');
  if (!name || !EMAIL.test(email || '')) throw bad('Enter a name and valid email.');
  if (!password || String(password).length < 8) throw bad('Password must be at least 8 characters.');
  if (role === 'student' && grade && !GRADES.includes(grade)) throw bad('Choose a valid class.');
  if (q1('SELECT 1 FROM users WHERE email=?', String(email).toLowerCase())) throw new HttpError(409, 'That email is already registered.');
  const cls = role === 'student' && req_classId(c) ? q1('SELECT * FROM classes WHERE id=?', req_classId(c)) : null;
  run('INSERT INTO users(id,role,name,email,pw,grade,created,class_id) VALUES(?,?,?,?,?,?,?,?)', uid(), role, String(name).trim(), String(email).toLowerCase(), hashPw(String(password)), role === 'student' ? (cls ? cls.grade : (grade || '')) : '', now(), cls ? cls.id : null);
  audit(c.user, 'user.create', String(email).toLowerCase(), role); return { ok: true };
});
route('PATCH', '/api/admin/users/:id', ['admin'], (c) => {
  const u = q1('SELECT * FROM users WHERE id=?', c.params.id); if (!u) throw notFound();
  const b = c.body, notes = [];
  if (u.id === c.user.id && (b.disabled || (b.role && b.role !== 'admin'))) throw bad("You can't disable or demote your own account.");
  if (b.role && !ROLES.includes(b.role)) throw bad('Bad role.');
  if (b.grade !== undefined && b.grade !== '' && !GRADES.includes(b.grade)) throw bad('Choose a valid class.');
  const role = b.role || u.role;
  if (u.role === 'admin' && role !== 'admin' && q1("SELECT COUNT(*) c FROM users WHERE role='admin' AND disabled=0").c <= 1) throw bad('There must be at least one active administrator.');
  let scope = u.scope;
  if (b.scope !== undefined) {
    const g = (Array.isArray(b.scope.grades) ? b.scope.grades : []).filter(x => GRADES.includes(x)), s = (Array.isArray(b.scope.subjects) ? b.scope.subjects : []).map(x => String(x).trim()).filter(Boolean).slice(0, 30);
    scope = JSON.stringify({ grades: g, subjects: s }); notes.push('teaching scope');
  }
  run('UPDATE users SET role=?,name=?,grade=?,disabled=?,pending=?,scope=? WHERE id=?', role, b.name ? String(b.name).trim().slice(0, 100) : u.name, b.grade !== undefined ? b.grade : u.grade,
    b.disabled === undefined ? u.disabled : (b.disabled ? 1 : 0), b.approve ? 0 : u.pending, scope, u.id);
  if (b.disabled) run('DELETE FROM sessions WHERE uid=?', u.id);
  if (b.approve) notes.push('approved'); if (b.disabled !== undefined && !!b.disabled !== !!u.disabled) notes.push(b.disabled ? 'disabled' : 'enabled'); if (b.role && b.role !== u.role) notes.push('role → ' + b.role); if (b.grade !== undefined && b.grade !== u.grade) notes.push('class → ' + b.grade);
  audit(c.user, 'user.update', u.email, notes.join(', ')); return { ok: true };
});
/* set a password. Leave `password` out to get a random temporary one; the person must change it at next sign-in. */
route('POST', '/api/admin/users/:id/password', ['admin'], (c) => {
  const u = q1('SELECT * FROM users WHERE id=?', c.params.id); if (!u) throw notFound();
  const given = c.body.password; if (given && String(given).length < 8) throw bad('Password must be at least 8 characters.');
  const pw = given ? String(given) : tempPassword();
  run('UPDATE users SET pw=?, must_change=1 WHERE id=?', hashPw(pw), u.id); run('DELETE FROM sessions WHERE uid=?', u.id);
  run('UPDATE resetreq SET handled=1 WHERE email=?', u.email);
  try { require('../lib/notify').queue(u.id, 'Your ACC password was reset', 'The administrator reset your password. Temporary password: ' + pw + '\nYou must choose a new one when you sign in.', 'reset'); } catch {}
  audit(c.user, 'user.password_reset', u.email, 'must change at next sign-in'); return given ? { ok: true } : { ok: true, temp: pw };
});
route('DELETE', '/api/admin/users/:id', ['admin'], (c) => {
  if (c.params.id === c.user.id) throw bad("You can't delete your own account.");
  const u = q1('SELECT * FROM users WHERE id=?', c.params.id); if (!u) throw notFound();
  if (q1('SELECT 1 FROM assessments WHERE by=?', u.id)) throw bad('This teacher owns assessments. Disable the account instead.');
  tx(() => {
    q('SELECT * FROM attempts WHERE sid=?', u.id).forEach(t => archiveAttempt(t, 'account deleted: ' + u.email, c.user));
    q('SELECT * FROM submissions WHERE sid=?', u.id).forEach(s => archiveSubmission(s, 'account deleted: ' + u.email, c.user));
    run('DELETE FROM users WHERE id=?', u.id);
  });
  audit(c.user, 'user.delete', u.email, u.role); return { ok: true };
});
route('GET', '/api/admin/reset-requests', ['admin'], () => q('SELECT r.id,r.email,r.at,u.id AS uid,u.name,u.role FROM resetreq r JOIN users u ON u.id=r.uid WHERE r.handled=0 ORDER BY r.at DESC'));
route('POST', '/api/admin/reset-requests/:id/dismiss', ['admin'], (c) => { run('UPDATE resetreq SET handled=1 WHERE id=?', c.params.id); return { ok: true }; });

/* all-or-nothing bulk import: if any row is wrong nothing is added */
route('POST', '/api/admin/users/bulk', ['admin'], async (c) => {
  const rows = Array.isArray(c.body.rows) ? c.body.rows : []; if (!rows.length) throw bad('Nothing to import.'); if (rows.length > 1000) throw bad('Import at most 1000 accounts at a time.');
  const errors = [], seen = new Set();
  rows.forEach((r, i) => {
    const line = i + 1, err = m => errors.push({ line, message: m }), email = String(r.email || '').trim().toLowerCase(), role = r.role || 'student';
    if (!r.name || String(r.name).trim().length < 2) err('Name is missing.');
    if (!EMAIL.test(email)) err('Email is not valid.'); else if (seen.has(email)) err('Email appears twice in this file.'); else if (q1('SELECT 1 FROM users WHERE email=?', email)) err('Email is already registered.');
    seen.add(email);
    if (!ROLES.includes(role)) err('Role must be student, teacher or admin.');
    if (role === 'student' && !GRADES.includes(r.grade)) err('Class must be like "Grade 8".');
    if (!r.password || String(r.password).length < 8) err('Password must be at least 8 characters.');
  });
  if (errors.length) throw bad(`Nothing was imported: ${errors.length} problem${errors.length === 1 ? '' : 's'} found.`, { errors: errors.slice(0, 100) });
  const hashes = await Promise.all(rows.map(r => hashPwAsync(String(r.password))));      // hashed in parallel, off the main thread
  tx(() => rows.forEach((r, i) => run('INSERT INTO users(id,role,name,email,pw,grade,created) VALUES(?,?,?,?,?,?,?)', uid(), r.role || 'student', String(r.name).trim().slice(0, 100), String(r.email).trim().toLowerCase(), hashes[i], (r.role || 'student') === 'student' ? r.grade : '', now())));
  audit(c.user, 'user.bulk_import', `${rows.length} accounts`, ''); return { added: rows.length };
});

/* school-year rollover: every student moves up one class; Grade 13 students are disabled (kept, not deleted) */
route('GET', '/api/admin/rollover', ['admin'], () => ({ counts: Object.fromEntries(GRADES.map(g => [g, q1("SELECT COUNT(*) c FROM users WHERE role='student' AND grade=? AND disabled=0", g).c])) }));
route('POST', '/api/admin/rollover', ['admin'], (c) => {
  if (c.body.confirm !== 'ROLLOVER') throw bad('Type ROLLOVER to confirm.');
  const file = backup.create('before-rollover');
  const moved = tx(() => { let n = 0, g13 = 0;
    for (const [i, g] of [...GRADES].reverse().entries()) {          // from the top down so nobody is moved twice
      const idx = GRADES.length - 1 - i;
      if (idx === GRADES.length - 1) g13 = run("UPDATE users SET disabled=1 WHERE role='student' AND grade=? AND disabled=0", g).changes;
      else n += run("UPDATE users SET grade=? WHERE role='student' AND grade=?", GRADES[idx + 1], g).changes;
    }
    run("DELETE FROM sessions WHERE uid IN (SELECT id FROM users WHERE disabled=1)"); return { promoted: n, graduated: g13 }; });
  audit(c.user, 'school.rollover', `${moved.promoted} promoted, ${moved.graduated} Grade 13 accounts disabled`, 'backup: ' + file);
  return { ...moved, backup: file };
});

/* ---------------- settings ---------------- */
const readSettings = () => ({ allowRegistration: getSetting('allowRegistration', '1') === '1', requireApproval: getSetting('requireApproval', '0') === '1', idleMinutes: +getSetting('idleMinutes', 120),
  snapRetainDays: +getSetting('snapRetainDays', 30), language: getSetting('language', 'en'), integrityClear: thresholds().clear, integrityReview: thresholds().review, weights: weights(), defaultWeights: DEFAULT_WEIGHT, subjects: getJson('subjects', []) });
route('GET', '/api/admin/settings', ['admin'], () => readSettings());
route('POST', '/api/admin/settings', ['admin'], (c) => {
  const b = c.body, ch = [];
  if (b.allowRegistration !== undefined) { setSetting('allowRegistration', b.allowRegistration ? '1' : '0'); ch.push('registration ' + (b.allowRegistration ? 'open' : 'closed')); }
  if (b.requireApproval !== undefined) { setSetting('requireApproval', b.requireApproval ? '1' : '0'); ch.push('approval ' + (b.requireApproval ? 'on' : 'off')); }
  if (b.idleMinutes !== undefined) { setSetting('idleMinutes', Math.round(intIn(b.idleMinutes, 5, 600, 'Idle time (minutes)'))); ch.push('idle ' + b.idleMinutes + ' min'); }
  if (b.language !== undefined) { if (!['en', 'si', 'ta'].includes(b.language)) throw bad('Choose English, Sinhala or Tamil.'); setSetting('language', b.language); ch.push('school language ' + b.language); }
  if (b.snapRetainDays !== undefined) { const d = Math.round(intIn(b.snapRetainDays, 1, 365, 'Keep camera pictures for (days)')); setSetting('snapRetainDays', d); ch.push('camera picture retention ' + d + ' days'); }
  if (b.integrityClear !== undefined || b.integrityReview !== undefined) {
    const cl = Math.round(intIn(b.integrityClear ?? thresholds().clear, 10, 100, '"Clear" score')), rv = Math.round(intIn(b.integrityReview ?? thresholds().review, 0, 100, '"Review" score'));
    if (rv > cl) throw bad('The "review" score must not be higher than the "clear" score.');
    setSetting('integrityClear', cl); setSetting('integrityReview', rv); ch.push(`integrity thresholds ${cl}/${rv}`);
  }
  if (b.weights !== undefined) {
    const w = {}; for (const k in DEFAULT_WEIGHT) if (b.weights[k] !== undefined) w[k] = Math.round(intIn(b.weights[k], 0, 100, 'Event weight'));
    setSetting('weights', JSON.stringify(w)); ch.push('event weights ' + JSON.stringify(w));
  }
  if (b.subjects !== undefined) { const s = [...new Set((Array.isArray(b.subjects) ? b.subjects : []).map(x => String(x).trim().slice(0, 100)).filter(Boolean))].slice(0, 100); setSetting('subjects', JSON.stringify(s)); ch.push(`${s.length} subjects`); }
  audit(c.user, 'settings.change', '', ch.join('; ')); return readSettings();
});

/* ---------------- statistics and usage ---------------- */
route('GET', '/api/admin/stats', ['admin'], () => {
  const finished = q("SELECT t.id,t.score,t.total,t.status,t.end,u.grade,a.subject FROM attempts t JOIN users u ON u.id=t.sid JOIN assessments a ON a.id=t.aid WHERE t.status!='in-progress'");
  const th = thresholds(), flagged = finished.filter(t => integrity(t.id) < th.review).length;
  const pct = finished.filter(t => t.total > 0).map(t => t.score / t.total), avg = a => a.length ? Math.round(100 * a.reduce((x, y) => x + y, 0) / a.length) : null;
  const group = key => { const m = {}; finished.filter(t => t.total > 0 && t[key]).forEach(t => (m[t[key]] = m[t[key]] || []).push(t.score / t.total)); return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { avg: avg(v), n: v.length }])); };
  const day = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10), days = [], t0 = now();
  for (let i = 13; i >= 0; i--) days.push(day(t0 - i * 864e5));
  const logins = Object.fromEntries(days.map(d => [d, 0])), exams = { ...logins };
  q("SELECT at FROM audit WHERE action='auth.login' AND at>?", t0 - 15 * 864e5).forEach(r => { const d = day(r.at); if (d in logins) logins[d]++; });
  finished.forEach(t => { const d = day(t.end); if (d in exams) exams[d]++; });
  return {
    users: Object.fromEntries(q('SELECT role,COUNT(*) c FROM users GROUP BY role').map(r => [r.role, r.c])),
    byGrade: Object.fromEntries(q("SELECT grade,COUNT(*) c FROM users WHERE role='student' GROUP BY grade").map(r => [r.grade || '-', r.c])),
    assessments: Object.fromEntries(q('SELECT type,COUNT(*) c FROM assessments GROUP BY type').map(r => [r.type, r.c])),
    attempts: finished.length, terminated: finished.filter(t => t.status === 'terminated').length, flagged,
    submissions: q1('SELECT COUNT(*) c FROM submissions').c, ungraded: q1('SELECT COUNT(*) c FROM submissions WHERE marks IS NULL').c,
    avgPct: avg(pct), avgByGrade: group('grade'), avgBySubject: group('subject'),
    pendingApprovals: q1('SELECT COUNT(*) c FROM users WHERE pending=1').c, resetRequests: q1('SELECT COUNT(*) c FROM resetreq WHERE handled=0').c,
    openAppeals: q1("SELECT COUNT(*) c FROM attempts WHERE appeal IS NOT NULL AND review IS NULL").c,
    active7: q1('SELECT COUNT(*) c FROM users WHERE last_login>?', t0 - 7 * 864e5).c, usage: { days, logins: days.map(d => logins[d]), exams: days.map(d => exams[d]) },
    allowRegistration: getSetting('allowRegistration', '1') === '1', requireApproval: getSetting('requireApproval', '0') === '1', backups: backup.list().length, lastBackup: (backup.list()[0] || {}).at || null
  };
});
route('GET', '/api/admin/flagged', ['admin'], () => {
  const th = thresholds();
  return q("SELECT t.id,t.aid,t.status,t.score,t.total,t.end,t.appeal,t.appeal_at,t.review,u.name,u.grade,a.title,a.type FROM attempts t JOIN users u ON u.id=t.sid JOIN assessments a ON a.id=t.aid WHERE t.status!='in-progress' ORDER BY t.end DESC")
    .map(t => ({ ...t, integrity: integrity(t.id), appeal: t.appeal ? { message: t.appeal, at: t.appeal_at } : null, appeal_at: undefined, events: q('SELECT type,at,w,detail FROM events WHERE att=? ORDER BY id', t.id) }))
    .filter(t => t.integrity < th.clear || t.appeal);
});

/* ---------------- audit log ---------------- */
route('GET', '/api/admin/audit', ['admin'], (c) => {
  const k = (c.query.q || '').trim().toLowerCase(), act = (c.query.action || '').trim();
  const rows = q('SELECT id,at,name,role,action,target,detail FROM audit ORDER BY id DESC LIMIT 2000')
    .filter(r => (!act || r.action.startsWith(act)) && (!k || `${r.name} ${r.action} ${r.target} ${r.detail}`.toLowerCase().includes(k))).slice(0, 300);
  return { rows, archived: q1('SELECT COUNT(*) c FROM archive').c };
});
route('GET', '/api/admin/archive', ['admin'], () => q('SELECT id,at,by_name,reason,kind,student,title FROM archive ORDER BY at DESC LIMIT 300'));
route('GET', '/api/admin/archive/:id', ['admin'], (c) => { const r = q1('SELECT * FROM archive WHERE id=?', c.params.id); if (!r) throw notFound(); return { ...r, payload: JSON.parse(r.payload) }; });

/* ---------------- backups ---------------- */
route('GET', '/api/admin/firebase', ['admin'], () => require('../lib/firestore').status());
route('POST', '/api/admin/firebase/sync', ['admin'], async (c) => { const f = require('../lib/firestore'); if (!f.enabled()) throw bad('Firebase is not set up on the server yet.'); try { const r = await f.syncNow(); audit(c.user, 'firebase.sync', String(r.written), ''); return r; } catch (e) { throw bad(e.message); } });
route('GET', '/api/admin/backups', ['admin'], () => ({ backups: backup.list() }));
route('POST', '/api/admin/backups', ['admin'], (c) => { const f = backup.create('manual'); audit(c.user, 'backup.create', f, ''); return { ok: true, file: f, backups: backup.list() }; });

/* ---------------- export ---------------- */
route('GET', '/api/admin/export.csv', ['admin'], (c) => {
  const safe = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const rows = [['Student','Class','Email','Assessment','Type','Score','Total','Status','Integrity','Events','Finished']];
  q("SELECT t.*,u.name,u.grade,u.email,a.title,a.type FROM attempts t JOIN users u ON u.id=t.sid JOIN assessments a ON a.id=t.aid WHERE t.status!='in-progress' ORDER BY t.end DESC").forEach(t =>
    rows.push([t.name, t.grade, t.email, t.title, t.type, t.score, t.total, t.status, integrity(t.id), q1('SELECT COUNT(*) c FROM events WHERE att=?', t.id).c, new Date(t.end).toISOString()]));
  q('SELECT s.*,u.name,u.grade,u.email,a.title,a.max_marks FROM submissions s JOIN users u ON u.id=s.sid JOIN assessments a ON a.id=s.aid ORDER BY s.at DESC').forEach(s =>
    rows.push([s.name, s.grade, s.email, s.title, 'assignment', s.marks ?? '', s.max_marks, s.marks == null ? 'ungraded' : 'graded', '', '', new Date(s.at).toISOString()]));
  audit(c.user, 'export.csv', 'all results', `${rows.length - 1} rows`);
  return { csv: '﻿' + rows.map(r => r.map(safe).join(',')).join('\r\n') };
});

/* ---------------- feedback ---------------- */
const FB_CATS = ['suggestion', 'problem', 'question', 'other'];
route('POST', '/api/feedback', ['student', 'teacher', 'admin'], (c) => {
  const b = c.body, message = String(b.message || '').trim();
  if (message.length < 5 || message.length > 2000) throw bad('Write between 5 and 2000 characters.');
  if (!FB_CATS.includes(b.category)) throw bad('Choose a category.');
  let rating = null; if (b.rating !== undefined && b.rating !== null && b.rating !== '') { rating = Number(b.rating); if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw bad('Rating must be 1 to 5.'); }
  if (q1('SELECT COUNT(*) c FROM feedback WHERE uid=? AND at>?', c.user.id, now() - 3600e3).c >= 5) throw new HttpError(429, 'Too much feedback just now. Please try again later.');
  run('INSERT INTO feedback(id,uid,name,role,category,rating,message,at) VALUES(?,?,?,?,?,?,?,?)', uid(), c.user.id, c.user.name, c.user.role, b.category, rating, message, now());
  return { ok: true };
});
route('GET', '/api/admin/feedback', ['admin'], () => ({
  rows: q('SELECT id,name,role,category,rating,message,at,resolved FROM feedback ORDER BY at DESC LIMIT 200').map(f => ({ ...f, resolved: !!f.resolved })) }));
route('PATCH', '/api/admin/feedback/:id', ['admin'], (c) => {
  if (!q1('SELECT 1 FROM feedback WHERE id=?', c.params.id)) throw notFound();
  run('UPDATE feedback SET resolved=? WHERE id=?', c.body.resolved ? 1 : 0, c.params.id); return { ok: true };
});

/* ---- email / SMS alerts: status, recent outbox, send now ---- */
route('GET', '/api/admin/outbox', ['admin'], () => ({ configured: require('../lib/notify').configured(),
  counts: q("SELECT status,COUNT(*) n FROM outbox WHERE channel!='marker' GROUP BY status"),
  recent: q("SELECT id,channel,to_addr,subject,kind,status,tries,err,at FROM outbox WHERE channel!='marker' ORDER BY at DESC LIMIT 40") }));
route('POST', '/api/admin/outbox/flush', ['admin'], async () => ({ sent: await require('../lib/notify').flush() }));

route('GET', '/api/admin/export-xlsx', ['admin'], (c) => {
  const rows = [['Student', 'Class', 'Email', 'Assessment', 'Type', 'Score', 'Total', 'Status', 'Integrity', 'Finished']];
  q("SELECT t.*,u.name,u.grade,u.email,a.title,a.type FROM attempts t JOIN users u ON u.id=t.sid JOIN assessments a ON a.id=t.aid WHERE t.status!='in-progress' ORDER BY t.end DESC").forEach(t => rows.push([t.name, t.grade, t.email, t.title, t.type, t.score, t.total, t.status, integrity(t.id), new Date(t.end).toISOString()]));
  q('SELECT s.*,u.name,u.grade,u.email,a.title,a.max_marks FROM submissions s JOIN users u ON u.id=s.sid JOIN assessments a ON a.id=s.aid ORDER BY s.at DESC').forEach(s => rows.push([s.name, s.grade, s.email, s.title, 'assignment', s.marks ?? '', s.max_marks, s.marks == null ? 'ungraded' : 'graded', '', new Date(s.at).toISOString()]));
  audit(c.user, 'export.xlsx', 'all results', (rows.length - 1) + ' rows');
  return { binary: { mime: require('../lib/xlsx').MIME, name: 'acc-results.xlsx', data: require('../lib/xlsx').build([{ name: 'Results', rows }]) } };
});

route('GET', '/api/admin/backups/offsite', ['admin'], () => backup.status());