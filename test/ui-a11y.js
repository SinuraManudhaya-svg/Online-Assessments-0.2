'use strict';
// Accessibility checks (no external tools): labels, alt text, button names, language, headings, colour contrast in light and dark. node test/ui-a11y.js
const { startServer } = require('./helper');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
const CHECK = () => {
  const out = [], vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const name = e => (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.getAttribute('title') || e.textContent || '').trim();
  if (!document.documentElement.lang) out.push('html has no lang');
  document.querySelectorAll('img').forEach(i => { if (vis(i) && !i.hasAttribute('alt')) out.push('img without alt: ' + i.src.slice(-30)); });
  document.querySelectorAll('button,a[href]').forEach(b => { if (vis(b) && !name(b) && !b.querySelector('img[alt]:not([alt=""])')) out.push('unnamed ' + b.tagName + ' ' + (b.id || b.className)); });
  document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]),select,textarea').forEach(i => {
    if (!vis(i) && i.type !== 'file' && i.type !== 'checkbox') return;
    if (i.type === 'file' && i.closest('label')) return;
    const lab = i.id && document.querySelector(`label[for="${i.id}"]`), wrap = i.closest('label');
    if (!lab && !wrap && !i.getAttribute('aria-label') && !i.getAttribute('aria-labelledby') && !i.getAttribute('title')) out.push('field without label: ' + (i.id || i.name || i.type)); });
  if (!document.querySelector('h1')) out.push('no h1');
  const ids = {}; document.querySelectorAll('[id]').forEach(e => { ids[e.id] = (ids[e.id] || 0) + 1; }); Object.entries(ids).forEach(([k, n]) => n > 1 && out.push('duplicate id ' + k));
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const parse = c => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : null; };
  const bgOf = e => { for (let n = e; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && (c.length < 4 || c[3] > .95)) return c.slice(0, 3); if (getComputedStyle(n).backgroundImage !== 'none') return null; } return [255, 255, 255]; };
  const seen = new Set();
  document.querySelectorAll('body *').forEach(e => {
    if (!vis(e) || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
    const s = getComputedStyle(e), fg = parse(s.color), bg = bgOf(e); if (!fg || !bg) return;
    const a = fg.length > 3 ? fg[3] : 1, mix = fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
    const L1 = lum(mix), L2 = lum(bg), cr = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05), big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700);
    if (cr < (big ? 3 : 4.5)) { const k = e.tagName + '.' + e.className + ' ' + cr.toFixed(1); if (!seen.has(k)) { seen.add(k); out.push('low contrast ' + cr.toFixed(2) + ': <' + e.tagName.toLowerCase() + ' class="' + e.className + '"> "' + e.textContent.trim().slice(0, 30) + '"'); } } });
  return out;
};
(async () => {
  const S = await startServer(), br = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }); let bad = 0, pages = 0;
  const adm = S.client(); await adm('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
  await adm('POST', '/api/admin/users', { role: 'teacher', name: 'T One', email: 't@a.lk', password: 'password-1' });
  await adm('POST', '/api/admin/users', { role: 'student', name: 'S One', email: 's@a.lk', password: 'password-1', grade: 'Grade 6' });
  const roles = { admin: ['admin@test.lk', 'admin-pass-1', ['index', 'login', 'feedback', 'admin', 'admin-users', 'admin-classes', 'admin-settings', 'admin-audit', 'admin-integrity', 'admin-feedback', 'announcements', 'messages', 'account']],
    teacher: ['t@a.lk', 'password-1', ['teacher', 'create', 'class-results', 'announcements', 'messages', 'report', 'attendance']], student: ['s@a.lk', 'password-1', ['dashboard', 'quizzes', 'exams', 'assignments', 'results', 'calendar', 'announcements', 'messages', 'report', 'achievements', 'study', 'feedback', 'account']] };
  for (const [role, [email, pw, list]] of Object.entries(roles)) for (const theme of ['light', 'dark']) {
    const c = await br.newContext({ colorScheme: theme }), p = await c.newPage();
    await p.addInitScript(t => { try { localStorage.setItem('acc_theme', t); sessionStorage.setItem('acc_seen', '1'); } catch (e) {} }, theme);
    await p.goto(S.base + '/login.html'); await p.fill('#le', email); await p.fill('#lp', pw); await p.click('#loginBtn'); await p.waitForURL(/(admin|teacher|dashboard)\.html/);
    for (const pg of list) { await p.goto(S.base + '/' + pg + (pg === 'index' ? '.html' : '.html')); await p.waitForTimeout(900); const r = await p.evaluate(CHECK); pages++;
      if (r.length) { bad += r.length; console.log(`[${role}/${theme}] ${pg}.html`); r.slice(0, 8).forEach(x => console.log('   - ' + x)); } }
    await c.close();
  }
  console.log(`\nchecked ${pages} page views, ${bad} issue(s)`); await br.close(); await S.stop(); process.exitCode = bad ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
