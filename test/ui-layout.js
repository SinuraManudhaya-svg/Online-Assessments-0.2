'use strict';
// Browser check: no sideways scrolling on phones, wrong-role pages redirect cleanly, no failed requests. node test/ui-layout.js
const { startServer } = require('./helper');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
(async () => {
  const S = await startServer(), br = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }), ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  try {
    const a = S.client(); await a('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
    await a('POST', '/api/admin/users', { role: 'student', name: 'Kid', email: 'kid@t.lk', password: 'password-1', grade: 'Grade 8' });
    const sid = (await a('GET', '/api/admin/users')).body.find(u => u.email === 'kid@t.lk').id;
    const sess = async (email, pw, w) => { const ctx = await br.newContext({ viewport: { width: w, height: 800 } }), p = await ctx.newPage(); p.bad = []; p.on('pageerror', e => p.bad.push(e.message)); p.on('response', r => { if (new URL(r.url()).origin === S.base && r.status() >= 400) p.bad.push(r.status() + ' ' + new URL(r.url()).pathname); });
      await p.addInitScript(() => sessionStorage.setItem('acc_seen', '1')); await p.goto(S.base + '/login.html'); await p.fill('#le', email); await p.fill('#lp', pw); await p.click('#loginBtn'); await p.waitForURL(/dashboard|admin/); return p; };
    const wide = p => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    const ad = await sess('admin@test.lk', 'admin-pass-1', 390);
    for (const pg of ['admin.html', 'admin-audit.html', 'admin-classes.html', 'admin-users.html', 'admin-settings.html', 'report.html?sid=' + sid]) { await ad.goto(S.base + '/' + pg); await ad.waitForTimeout(1200); ok(!(await wide(ad)), 'no sideways scroll on a phone: ' + pg); }
    await ad.goto(S.base + '/teacher.html'); await ad.waitForURL(/admin\.html/, { timeout: 8000 }).catch(() => {}); ok(/admin\.html/.test(ad.url()), 'administrator opening the teacher page is sent to the admin page'); ok(!ad.bad.length, 'no failed requests or script errors as admin: ' + ad.bad.join(' | '));
    const st = await sess('kid@t.lk', 'password-1', 390);
    for (const pg of ['dashboard.html', 'report.html', 'results.html', 'achievements.html', 'study.html', 'account.html']) { await st.goto(S.base + '/' + pg); await st.waitForTimeout(1000); ok(!(await wide(st)), 'no sideways scroll on a phone: ' + pg); }
    await st.goto(S.base + '/certificate.html?id=none'); await st.waitForTimeout(1000); ok((await st.textContent('#cert')).includes('No certificate yet'), 'certificate page explains when there is no certificate');
  } catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await br.close(); S.stop && S.stop(); }
})();
