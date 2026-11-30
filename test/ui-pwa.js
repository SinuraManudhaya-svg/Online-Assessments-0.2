'use strict';
// PWA check: manifest, icons, service worker registers, an opened page still loads offline: node test/ui-pwa.js
const { startServer } = require('./helper');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
(async () => {
  const S = await startServer(), br = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }), ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  try {
    const m = await (await fetch(S.base + '/manifest.webmanifest')).json(); ok(m.display === 'standalone' && m.icons.length === 2, 'manifest is valid');
    for (const i of m.icons) ok((await fetch(S.base + '/' + i.src)).status === 200, 'icon ' + i.src);
    const ctx = await br.newContext(), p = await ctx.newPage(); await p.goto(S.base + '/login.html');
    await p.waitForTimeout(3000); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(800);
    ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page');
    await ctx.setOffline(true); await p.goto(S.base + '/login.html'); ok(!!(await p.$('#loginBtn')), 'a visited page opens offline');
    ok(await p.evaluate(async () => !!(await caches.match('/offline.html')) && !!(await caches.match('/css/base.css'))), 'the offline page and styles are stored for offline use');  // (Playwright cannot cut a service worker's own network, so the fallback is checked in the cache)
    // the language is a school setting: only the administrator can change it
    const adm = S.client(); await adm('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
    await adm('POST', '/api/admin/users', { role: 'student', name: 'Kid', email: 'kid@t.lk', password: 'password-1', grade: 'Grade 8' });
    const kid = S.client(); await kid('POST', '/api/login', { email: 'kid@t.lk', password: 'password-1' });
    ok((await kid('POST', '/api/admin/settings', { language: 'si' })).status === 403, 'a student cannot change the school language');
    ok((await kid('PATCH', '/api/me', { name: 'Kid', language: 'si' })).status !== 500 && (await (await fetch(S.base + '/api/public/config')).json()).lang === 'en', 'profile changes do not change the language');
    for (const [code, word] of [['si', 'පිවිසෙන්න'], ['ta', 'உள்நுழை']]) {
      ok((await adm('POST', '/api/admin/settings', { language: code })).status === 200, 'administrator sets ' + code);
      const lc = await br.newContext(), lp = await lc.newPage(), errs = []; lp.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | '))); await lp.addInitScript(() => sessionStorage.setItem('acc_seen', '1'));
      await lp.goto(S.base + '/login.html', { waitUntil: 'domcontentloaded' }); await lp.waitForFunction(w => document.body && document.body.textContent.includes(w), word, { timeout: 8000 }).catch(() => {});
      ok((await lp.textContent('body')).includes(word) && (await lp.getAttribute('html', 'lang')) === code, 'whole website switches to ' + code + ' for everyone'); ok(!errs.length, 'no page errors in ' + code + ' ' + errs.join(' / '));
    }
    await adm('POST', '/api/admin/settings', { language: 'en' });
  } catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await br.close(); S.stop && S.stop(); }
})();
