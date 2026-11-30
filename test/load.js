'use strict';
// Load test: N students sit one exam at the same time. node test/load.js [students]   (default 300)
const { startServer } = require('./helper');
const N = +process.argv[2] || 300, Q = 20;
const pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
(async () => {
  const S = await startServer(), adm = S.client(); await adm('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
  await adm('POST', '/api/admin/users', { role: 'teacher', name: 'T', email: 't@l.lk', password: 'password-1' });
  const tid = (await adm('GET', '/api/admin/users')).body.find(u => u.email === 't@l.lk').id;
  await adm('POST', '/api/admin/teaching', { grade: 'Grade 10', subject: 'Math', teacher: tid });
  const t = S.client(); await t('POST', '/api/login', { email: 't@l.lk', password: 'password-1' });
  const questions = Array.from({ length: Q }, (_, i) => ({ t: 'mcq', q: 'Question ' + i, o: ['a', 'b', 'c', 'd'], a: i % 4, m: 1 }));
  const aid = (await t('POST', '/api/assessments', { type: 'exam', title: 'Load', subject: 'Math', grade: 'Grade 10', duration: 60, camera: true, questions })).body.id;
  const lat = {}, errs = {}; const timed = async (k, f) => { const s = performance.now(); const r = await f(); (lat[k] ||= []).push(performance.now() - s); if (r.status >= 400) errs[k + ' ' + r.status] = (errs[k + ' ' + r.status] || 0) + 1; return r; };
  const jpg = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(8000, 7)]).toString('base64');
  const t0 = performance.now();
  await Promise.all(Array.from({ length: N }, async (_, i) => {
    const c = S.client(); const email = `s${i}@l.lk`;
    await timed('register', () => c('POST', '/api/register', { name: 'Student ' + i, email, password: 'password-1', grade: 'Grade 10' }));
    const a = await timed('start exam', () => c('POST', '/api/attempts', { aid })); const att = a.body.attempt; if (!att) return;
    const order = a.body.assessment.questions;
    for (let k = 0; k < Q; k++) { await timed('save answer', () => c('POST', `/api/attempts/${att.id}/answer`, { qi: k, value: k % 3 })); if (k % 5 === 0) await timed('camera picture', () => c('POST', `/api/attempts/${att.id}/snap`, { data: jpg })); }
    await timed('submit', () => c('POST', `/api/attempts/${att.id}/submit`, {})); await timed('view result', () => c('GET', `/api/attempts/${att.id}`));
  }));
  const secs = (performance.now() - t0) / 1000, rows = Object.entries(lat).map(([k, v]) => ({ step: k, calls: v.length, 'median ms': Math.round(pct(v, .5)), 'p95 ms': Math.round(pct(v, .95)), 'max ms': Math.round(Math.max(...v)) }));
  console.table(rows); const total = rows.reduce((s, r) => s + r.calls, 0);
  console.log(`${N} students, ${total} requests in ${secs.toFixed(1)} s (${Math.round(total / secs)} requests/s). Errors:`, Object.keys(errs).length ? errs : 'none');
  const res = (await t('GET', `/api/assessments/${aid}/results`)).body; console.log('finished attempts recorded on the server:', (res.rows || []).length);
  await S.stop(); process.exitCode = Object.keys(errs).length ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
