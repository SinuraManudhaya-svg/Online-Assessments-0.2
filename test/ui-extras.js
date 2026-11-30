'use strict';
// Browser check of the extras: bell, "/" search, achievements, study, parent page, landing counters. Needs CHROME_PATH.
const { startServer } = require('./helper');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
(async () => {
  const S = await startServer(), br = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }), ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  const errs = [];
  try {
    const a = S.client(); await a('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
    await a('POST', '/api/admin/users', { role: 'student', name: 'Anu Perera', email: 'anu@t.lk', password: 'password-1', grade: 'Grade 8' });
    await a('POST', '/api/admin/users', { role: 'parent', name: 'Mr Perera', email: 'par@t.lk', password: 'password-1' });
    await a('POST', '/api/admin/parent-links', { parentEmail: 'par@t.lk', studentEmail: 'anu@t.lk' });
    await a('POST', '/api/announcements', { title: 'Open day', body: 'Welcome everyone', public: true });
    const login = async (email) => { const ctx = await br.newContext(), p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => sessionStorage.setItem('acc_seen', '1'));
      await p.goto(S.base + '/login.html'); await p.fill('#le', email); await p.fill('#lp', 'password-1'); await p.click('#loginBtn'); await p.waitForURL(/dashboard|parent|teacher|admin/); return p; };
    const lp = await (await br.newContext()).newPage(); lp.on('pageerror', e => errs.push(e.message)); await lp.addInitScript(() => sessionStorage.setItem('acc_seen', '1'));
    await lp.goto(S.base + '/index.html'); await lp.waitForSelector('#newsList .card', { timeout: 8000 }).catch(() => {});
    ok(!!(await lp.$('#newsList .card')) && (await lp.textContent('#newsSec')).includes('Open day'), 'public news shows on the home page');
    const st = await login('anu@t.lk'); await st.waitForSelector('#bellBtn');
    ok(!!(await st.$('#srchBtn')), 'bell and search buttons are in the header');
    await st.click('#bellBtn'); await st.waitForSelector('#bellPanel:not([hidden])'); ok((await st.textContent('#bellPanel')).includes('Notifications'), 'bell opens');
    await st.keyboard.press('Escape'); await st.keyboard.press('/'); await st.waitForSelector('#srchDlg[open]'); await st.fill('#srchQ', 'ach'); await st.waitForTimeout(500);
    ok((await st.textContent('#srchR')).includes('Achievements'), '"/" search finds pages'); await st.keyboard.press('Escape');
    await st.goto(S.base + '/achievements.html'); await st.waitForSelector('#bd .badge'); ok((await st.$$('#bd .badge')).length >= 8, 'achievements shows badges');
    await st.check('#lbOn'); await st.waitForTimeout(500); ok((await st.textContent('#lb')).length > 0, 'leaderboard opt-in works');
    await st.goto(S.base + '/study.html'); await st.waitForSelector('#pl'); ok((await st.textContent('#fc')).length > 0, 'study page loads');
    await st.goto(S.base + '/dashboard.html'); await st.waitForSelector('#heat'); ok(!!(await st.$('#heat')), 'strengths map section is on the dashboard');
    const pp = await login('par@t.lk'); await pp.waitForSelector('#kids .card'); ok((await pp.textContent('#kids')).includes('Anu Perera'), 'parent sees the linked child');
    await pp.click('#kids a.btn'); await pp.waitForURL(/report\.html/); await pp.waitForFunction(() => document.querySelector('#rc') && document.querySelector('#rc').textContent.includes('Anu'), null, { timeout: 8000 }).catch(() => {}); ok((await pp.textContent('#rc')).includes('Anu Perera'), 'parent opens the child\'s report card');
    // pages not meant for a role send the person home instead of showing failed requests
    await pp.goto(S.base + '/calendar.html'); await pp.waitForURL(/parent\.html/, { timeout: 8000 }).catch(() => {}); ok(/parent\.html/.test(pp.url()), 'parent opening the calendar is sent to the parent home');
    for (const w of [1280, 1024, 768, 390]) {
      await st.setViewportSize({ width: w, height: 800 }); await st.goto(S.base + '/dashboard.html'); await st.waitForSelector('.subnav:not([hidden]) a'); await st.waitForTimeout(600);
      const r = await st.evaluate(() => { const n = [...document.querySelectorAll('.subnav')].find(x => !x.hidden), row = n.querySelector('.subnav-in'), more = row.querySelector('.more'), vis = [...row.querySelectorAll('a')].filter(a => a.style.display !== 'none').length;
        return { fits: row.scrollWidth <= row.clientWidth + 1, hasMore: !!more, vis, total: row.querySelectorAll('a').length, cur: !!row.querySelector('a[aria-current="page"]:not([style*="none"])') }; });
      ok(r.fits && r.cur && (r.vis === r.total || r.hasMore), `menu fits at ${w}px (${r.vis} of ${r.total} shown${r.hasMore ? ', rest under More' : ''})`);
      if (r.hasMore) { await st.click('.subnav:not([hidden]) .more'); const n = await st.$$eval('#morePanel a', a => a.length); ok(n === r.total - r.vis, `More menu lists the ${n} other pages at ${w}px`); await st.keyboard.press('Escape'); }
    }
    ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  } catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await br.close(); S.stop && S.stop(); }
})();
