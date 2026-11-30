'use strict';
// Browser test: light/dark theme and other appearance choices live in Settings (account.html), not in the header: node test/ui-theme.js
const { startServer } = require('./helper');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
(async () => {
  const S = await startServer(), br = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }), errs = [];
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  try {
    const a = S.client(); await a('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
    await a('POST', '/api/admin/users', { role: 'student', name: 'Kid', email: 'kid@t.lk', password: 'password-1', grade: 'Grade 8' });
    const pg = await (await br.newContext({ colorScheme: 'light' })).newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.addInitScript(() => sessionStorage.setItem('acc_seen', '1'));
    await pg.goto(S.base + '/login.html'); await pg.waitForSelector('#loginBtn'); ok(!(await pg.$('#themeBtn')) && !(await pg.$('#langBtn')), 'no theme or language button in the header');
    await pg.fill('#le', 'kid@t.lk'); await pg.fill('#lp', 'password-1'); await pg.click('#loginBtn'); await pg.waitForURL('**/dashboard.html'); ok(!(await pg.$('#themeBtn')), 'dashboard header has no theme button');
    const css = n => pg.evaluate(n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), n);
    await pg.goto(S.base + '/account.html'); await pg.waitForSelector('#segMode'); const bg0 = await css('--bg'); ok(await css('--green') === '#14683a', 'school green is fixed');
    await pg.click('#segMode [data-mode="dark"]'); const bgD = await css('--bg'); ok(bgD !== bg0 && bgD === '#070b08', 'dark mode applied from Settings');
    await pg.click('#segMode [data-mode="light"]'); ok(await css('--bg') !== '#070b08', 'light mode applied from Settings');
    await pg.click('#segMode [data-mode="dark"]'); await pg.reload(); await pg.waitForSelector('#segMode'); ok(await pg.evaluate(() => document.documentElement.dataset.theme === 'dark'), 'choice survives a reload');
    await pg.click('#segSize [data-size="large"]'); ok(await pg.evaluate(() => document.documentElement.dataset.size === 'large'), 'text size changes from Settings');
    ok(!(await pg.$('#segLang')) && (await pg.textContent('#langName')).includes('English'), 'students see the language as read-only text (no switch)');
    await pg.click('#apReset2'); ok(await pg.evaluate(() => !document.documentElement.dataset.theme), 'reset returns to automatic');
    ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  } finally { await br.close(); await S.stop(); }
})().catch(e => { console.error(e); process.exit(1); });
