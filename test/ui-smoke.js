'use strict';
// Optional browser smoke test (not part of `npm test`): node test/ui-smoke.js   (needs playwright + chromium)
const { startServer } = require('./helper');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
(async () => {
  const S = await startServer(), exe = process.env.CHROME_PATH || undefined;
  const br = await chromium.launch({ executablePath: exe }), errs = [], ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  try {
    const ctx = await br.newContext(), pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && !/fonts|ERR_|Failed to load resource/.test(m.text()) && errs.push(m.text()));
    await pg.goto(S.base + '/login.html'); await pg.click('#tabReg');
    await pg.fill('#rn', 'Smoke Student'); await pg.fill('#re', 'smoke@test.lk'); await pg.fill('#rp', 'password-1'); await pg.selectOption('#rg', 'Grade 10'); await pg.click('#regBtn');
    await pg.waitForURL('**/dashboard.html'); ok(true, 'register -> student dashboard');
    await pg.click('.subnav:not([hidden]) .more'); await pg.click('#morePanel a[href="feedback.html"]'); await pg.waitForURL('**/feedback.html');
    await pg.fill('#fm', 'The exam timer is easy to read.'); await pg.selectOption('#fr', '5'); await pg.click('#fbtn'); await pg.waitForSelector('.toast');
    ok((await pg.textContent('.toast')).includes('Thank you'), 'feedback sent from the page');
    const ctx2 = await br.newContext(), a = await ctx2.newPage(); a.on('pageerror', e => errs.push(e.message));
    await a.goto(S.base + '/login.html'); await a.fill('#le', 'admin@test.lk'); await a.fill('#lp', 'admin-pass-1'); await a.click('#loginBtn'); await a.waitForURL('**/admin.html');
    await a.click('.subnav:not([hidden]) .more'); await a.click('#morePanel a[href="admin-feedback.html"]'); await a.waitForSelector('#fbList article');
    ok((await a.textContent('#fbList')).includes('exam timer'), 'admin sees the feedback');
    await a.click('#fbList [data-id]'); await a.waitForFunction(() => document.querySelector('#fbList [data-r="0"]')); ok(true, 'admin marks it done');
    ok(await pg.evaluate(() => !document.querySelector('#langBtn')), 'no language switch on the page');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } finally { await br.close(); await S.stop(); }
})().catch(e => { console.error(e); process.exit(1); });
