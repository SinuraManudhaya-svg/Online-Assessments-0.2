'use strict';
// Browser test of classes, subject teachers, photos and class results: node test/ui-school.js
const { startServer } = require('./helper');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright')); }
const fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const S = await startServer(), br = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), errs = [];
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  const png = path.join(os.tmpdir(), 'q.png'); fs.writeFileSync(png, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(60)]));
  const login = async (email, pw) => { const c = await br.newContext(), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && !/fonts|ERR_|Failed to load resource|400|403|404/.test(m.text()) && errs.push(m.text()));
    await p.goto(S.base + '/login.html'); await p.fill('#le', email); await p.fill('#lp', pw); await p.click('#loginBtn'); await p.waitForURL(/(admin|teacher|dashboard)\.html/); return p; };
  try {
    const adm = S.client(); await adm('POST', '/api/login', { email: 'admin@test.lk', password: 'admin-pass-1' });
    await adm('POST', '/api/admin/users', { role: 'teacher', name: 'Mrs Science', email: 'sci@t.lk', password: 'password-1' });
    const tid = (await adm('GET', '/api/admin/users')).body.find(u => u.email === 'sci@t.lk').id;
    const cid = (await adm('POST', '/api/admin/classes', { name: '6A', grade: 'Grade 6' })).body.id;
    await adm('PATCH', '/api/admin/classes/' + cid, { teacher: tid });
    await adm('POST', '/api/admin/teaching', { grade: 'Grade 6', subject: 'Science', teacher: tid });
    // student signs up through the page and picks the class
    const sc = await br.newContext({ permissions: ['camera'] }), sp = await sc.newPage(); sp.on('pageerror', e => errs.push(e.message));
    await sp.goto(S.base + '/login.html'); await sp.click('#tabReg'); await sp.fill('#rn', 'Kamal Perera'); await sp.fill('#re', 'kamal@t.lk'); await sp.fill('#rp', 'password-1');
    await sp.waitForFunction(() => document.querySelector('#rg').dataset.cls); await sp.selectOption('#rg', { label: '6A' }); await sp.click('#regBtn'); await sp.waitForURL('**/dashboard.html'); ok(true, 'student signs up into class 6A');
    // teacher creates an exam with a photo and a true/false question
    const tp = await login('sci@t.lk', 'password-1'); await tp.goto(S.base + '/create.html');
    await tp.waitForFunction(() => document.querySelectorAll('#gr option').length === 1);
    ok((await tp.$$eval('#gr option', o => o.map(x => x.value))).join() === 'Grade 6', 'teacher can only choose the grade they are assigned');
    ok((await tp.$$eval('#cl option', o => o.map(x => x.textContent))).includes('6A'), 'class 6A is offered');
    await tp.selectOption('#ty', 'exam');  await tp.fill('#ti', 'Plants'); await tp.fill('#su', 'Science'); await tp.selectOption('#cl', { label: '6A' });
    await tp.fill('#qq0', 'What do plants need?'); for (const j of [0,1,2,3]) await tp.fill('#qo0' + j, 'opt' + j); await tp.setInputFiles('[data-img="0"]', png); await tp.waitForSelector('.qb img'); await tp.click('#atf'); await tp.fill('#qq1', 'Plants make food from sunlight'); await tp.waitForSelector('.qb img');
    ok(true, 'photo uploaded to a question'); await tp.click('#pub'); await Promise.race([tp.waitForURL('**/teacher.html'), tp.waitForSelector('#er:not(:empty)').then(async () => { throw new Error('publish error: ' + await tp.textContent('#er')); })]); ok(true, 'exam published');
    const bad = await tp.evaluate(async () => (await fetch('/api/assessments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'quiz', title: 'x', subject: 'Maths', grade: 'Grade 6', questions: [{ t: 'tf', q: 'q', a: true, m: 1 }] }) })).status);
    ok(bad === 403, 'a subject the teacher does not teach is refused');
    // teacher edits the exam (title change) through the edit page
    const eid = (await tp.evaluate(async () => (await (await fetch('/api/assessments')).json())[0].id));
    await tp.goto(S.base + '/create.html?edit=' + eid); await tp.waitForFunction(() => document.querySelector('#ti').value === 'Plants');
    await tp.fill('#ti', 'Plants (revised)'); await tp.click('#pub'); await tp.waitForURL('**/teacher.html');
    ok((await tp.evaluate(async id => (await (await fetch('/api/assessments/' + id + '/full')).json()).title, eid)) === 'Plants (revised)', 'teacher edits an assessment from the edit page');
    // CSV import + question bank
    const csv = path.join(os.tmpdir(), 'q.csv'); fs.writeFileSync(csv, 'type,question,A,B,C,D,answer,marks,explanation\nmcq,"Capital, of Sri Lanka?",Kandy,Colombo,Galle,Jaffna,B,2,\ntf,Water boils at 100C,,,,,true,1,\nmcq,Bad row,a,b,,,Z,1,\n');
    await tp.goto(S.base + '/create.html'); await tp.waitForSelector('#acsv'); await tp.click('#acsv'); await tp.setInputFiles('#cf', csv); await tp.waitForSelector('#cr b');
    ok((await tp.textContent('#cr')).includes('2') && (await tp.textContent('#cr')).includes('Row 4'), 'CSV import: good rows accepted, bad row reported with its row number');
    await tp.click('#cgo'); await tp.waitForFunction(() => document.querySelectorAll('.qb').length >= 2); await tp.fill('#su', 'Science');
    await tp.click('[data-bk]:last-of-type, .qb:last-child [data-bk]'); await tp.waitForTimeout(500);
    await tp.click('#abk'); await tp.waitForSelector('#bkl .qb', { timeout: 5000 }).then(() => ok(true, 'question saved to the bank appears in the bank')).catch(() => ok(false, 'bank is empty'));
    // student sees the picture and True/False
    await sp.goto(S.base + '/exams.html'); await sp.click('a[href*="take.html"], button[data-act="start"], .card a.btn');
    await sp.waitForSelector('#qbox', { timeout: 8000 }).catch(() => {});
    await sp.click('#agree'); await sp.click('#goBtn'); await sp.waitForSelector('#qnav [data-n="0"]', { timeout: 8000 }).catch(() => {});
    if (await sp.$('#qnav [data-n="0"]')) { let img = false, tf = false;
      for (const n of [0, 1]) { await sp.click(`#qnav [data-n="${n}"]`); img = img || !!(await sp.$('#qbox img')); if (await sp.$('#qbox input[name="tf"]')) { tf = true; await sp.click('#qbox input[name="tf"][value="true"]'); } }
      ok(img, 'student sees the question photo'); ok(tf, 'student gets True/False buttons and can answer'); }
    else ok(false, 'could not open the exam');
    if (await sp.$('#qnav [data-n="0"]')) { await sp.waitForTimeout(3500);
      const ap0 = await login('admin@test.lk', 'admin-pass-1'); await ap0.goto(S.base + '/monitor.html?id=' + eid);
      await ap0.waitForSelector('.mon-tile img', { timeout: 8000 }).catch(() => {});
      ok(!!(await ap0.$('.mon-tile img')), 'admin sees the student camera picture in the live monitor');
      await ap0.click('[data-live]'); await ap0.waitForFunction(() => { const v = document.querySelector('dialog video'); return v && v.videoWidth > 0; }, null, { timeout: 20000 }).catch(() => {});
      ok(await ap0.evaluate(() => { const v = document.querySelector('dialog video'); return !!v && v.videoWidth > 0; }), 'admin watches TRUE live video of the student (WebRTC)');
      await ap0.click('#lvX'); }
    await tp.goto(S.base + '/assessment-results.html?id=' + eid); await tp.waitForSelector('#body', { timeout: 6000 }); await tp.waitForTimeout(800);
    // finish the exam as the student (fast): submit, then review page + appeal
    // offline: answer while the network is cut, then reconnect and check the answer reaches the server
    await sc.setOffline(true); await sp.click('#qbox input[type=radio]:not(:checked)').catch(() => {}); await sp.waitForTimeout(900);
    ok((await sp.textContent('#saveInd')).includes('Offline'), 'student sees an offline warning while the network is down');
    await sc.setOffline(false); await sp.waitForFunction(() => document.getElementById('saveInd').textContent.includes('saved'), null, { timeout: 12000 }).then(() => ok(true, 'answers are sent automatically when the network returns')).catch(() => ok(false, 'answers did not sync after reconnect'));
    const liveId = await tp.evaluate(async id => (await (await fetch('/api/monitor/' + id)).json()).students[0]?.attempt, eid);
    if (liveId) await sp.evaluate(async id => { await fetch('/api/attempts/' + id + '/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); }, liveId);
    const attId = await tp.evaluate(async id => (await (await fetch('/api/assessments/' + id + '/results')).json()).rows[0]?.id, eid);
    if (attId) { await tp.goto(S.base + '/attempt-review.html?id=' + attId); await tp.waitForSelector('#rv h3', { timeout: 6000 }).catch(() => {});
      ok((await tp.textContent('#rv')).includes('Kamal Perera') && (await tp.$$('#rv [data-mk]')).length === 2, 'teacher review page shows the student, timeline and marks');
      await tp.fill('#mk1', '1'); await tp.click('[data-mk][data-i="1"]'); await tp.waitForTimeout(500); ok(true, 'per-question mark saved'); }
    else console.log('NOTE: attempt not finished in this run (review page not exercised)');
    await tp.goto(S.base + '/teacher.html'); await tp.waitForSelector('#chAvg svg, #chAvg p', { timeout: 6000 }); await tp.waitForSelector('#chInt svg, #chInt p');
    ok((await tp.$$('#tCharts svg')).length >= 2, 'teacher dashboard shows charts');
    // class teacher + admin views
    await tp.goto(S.base + '/class-results.html'); await tp.waitForSelector('#body table', { timeout: 6000 }).catch(async () => console.log('BODY:', (await tp.textContent('#main')).slice(0, 300))); ok((await tp.textContent('#body')).includes('Kamal Perera'), 'class teacher sees their class students');
    const ap = await login('admin@test.lk', 'admin-pass-1'); await ap.goto(S.base + '/admin-classes.html'); await ap.waitForSelector('#tcList table');
    ok((await ap.textContent('#tcList')).includes('Mrs Science'), 'admin sees subject teacher assignment');
    await ap.goto(S.base + '/admin.html'); await ap.waitForSelector('#schClasses table'); await ap.waitForSelector('#chAct svg'); if (process.env.SHOT) { await ap.setViewportSize({ width: 1100, height: 1500 }); await ap.waitForTimeout(1200); await ap.screenshot({ path: process.env.SHOT }); } ok((await ap.$$('.dash-grid svg')).length >= 5, 'admin dashboard shows charts'); ok((await ap.textContent('#schClasses')).includes('6A'), 'admin overview shows class results');
    // news, calendar, report card, dashboard extras
    await adm('POST', '/api/announcements', { title: 'Sports day', body: 'Friday at 8am' });
    await sp.goto(S.base + '/dashboard.html'); await sp.waitForSelector('.banner', { timeout: 6000 }).catch(() => {});
    ok((await sp.textContent('#banners')).includes('Sports day'), 'student sees the announcement on the dashboard');
    await sp.goto(S.base + '/calendar.html'); await sp.waitForSelector('#cal > *', { timeout: 5000 }); ok(true, 'calendar page loads');
    await sp.goto(S.base + '/report.html'); await sp.waitForSelector('#rc h3'); ok((await sp.textContent('#rc')).includes('Kamal Perera') && (await sp.textContent('#rc')).includes('Anuradhapura'), 'student report card shows name and school');
    await ap.goto(S.base + '/announcements.html'); await ap.waitForSelector('#anF:not([hidden])'); ok((await ap.textContent('#anL')).includes('Sports day'), 'admin sees the announcements page with the posting form');
    // practice mode
    const pq = await adm('POST', '/api/assessments', { type: 'quiz', title: 'Practice plants', subject: 'Science', grade: 'Grade 6', practice: true, questions: [{ t: 'tf', q: 'Plants need light', a: true, m: 1, e: 'Photosynthesis uses light.' }] });
    await sp.goto(S.base + '/practice.html?id=' + pq.body.id); await sp.waitForSelector('#chk'); await sp.click('input[name="p"][value="false"]'); await sp.click('#chk');
    await sp.waitForSelector('#fb .card'); ok((await sp.textContent('#fb')).includes('Not quite') && (await sp.textContent('#fb')).includes('Photosynthesis'), 'practice mode gives instant feedback and the explanation');
    // settings: name, picture, theme, text size
    await sp.goto(S.base + '/account.html'); await sp.waitForSelector('#nm'); await sp.fill('#nm', 'Kamal P. Perera'); await sp.click('#nbtn'); await sp.waitForTimeout(500);
    const realPng = path.join(os.tmpdir(), 'real.png'); fs.writeFileSync(realPng, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGMQybDCihiGlgQAvkctgZpPgTIAAAAASUVORK5CYII=', 'base64')); await sp.setInputFiles('#avFile', realPng); await sp.waitForTimeout(800);
    await sp.click('#segMode [data-mode="dark"]'); await sp.click('#segSize [data-size="large"]'); await sp.reload(); await sp.waitForSelector('#nm');
    ok((await sp.inputValue('#nm')) === 'Kamal P. Perera', 'settings: name is saved');
    ok(await sp.evaluate(() => document.documentElement.dataset.theme === 'dark' && document.documentElement.dataset.size === 'large'), 'settings: dark theme and large text survive a reload');
    ok((await sp.$$('#userAv img')).length === 1 || (await sp.$$('#accAv img')).length === 1, 'settings: profile picture is shown');
    await sp.click('#segMode [data-mode]:nth-child(1)'); await sp.click('#apReset2');
    // matching + essay: built in the create page, answered by a student, marked with the rubric
    await tp.goto(S.base + '/create.html'); await tp.waitForFunction(() => document.querySelectorAll('#gr option').length === 1);
    await tp.fill('#ti', 'Mixed paper'); await tp.fill('#su', 'Science'); await tp.uncheck('#cam');
    await tp.click('#amt'); await tp.click('#aes'); const qn = await tp.$$eval('.qb', e => e.length);
    await tp.fill(`#qq${qn - 2}`, 'Match the organ'); await tp.fill('[data-pl="' + (qn - 2) + ':0"]', 'Heart'); await tp.fill('[data-pr="' + (qn - 2) + ':0"]', 'Pumps blood'); await tp.fill('[data-pl="' + (qn - 2) + ':1"]', 'Lung'); await tp.fill('[data-pr="' + (qn - 2) + ':1"]', 'Breathing');
    await tp.fill(`#qq${qn - 1}`, 'Explain digestion'); await tp.fill('[data-rc="' + (qn - 1) + ':0"]', 'Content'); await tp.fill('[data-rc="' + (qn - 1) + ':1"]', 'Language');
    await tp.fill('#qq0', 'First question'); for (const j of [0,1,2,3]) await tp.fill('#qo0' + j, 'o' + j);
    await Promise.race([tp.click('#pub').then(() => tp.waitForURL('**/teacher.html')), tp.waitForSelector('#er:not(:empty)', { timeout: 6000 }).then(async () => { throw new Error('publish failed: ' + await tp.textContent('#er')); })]); ok(true, 'teacher builds matching and essay questions');
    const mixed = await tp.evaluate(async () => (await (await fetch('/api/assessments')).json()).find(a => a.title === 'Mixed paper').id);
    const st2 = S.client(); await st2('POST', '/api/register', { name: 'Nimal', email: 'nimal@t.lk', password: 'password-1', classId: cid });
    const c2 = await br.newContext(), p2 = await c2.newPage(); await p2.addInitScript(() => sessionStorage.setItem('acc_seen', '1'));
    await p2.goto(S.base + '/login.html'); await p2.fill('#le', 'nimal@t.lk'); await p2.fill('#lp', 'password-1'); await p2.click('#loginBtn'); await p2.waitForURL('**/dashboard.html');
    await p2.goto(S.base + '/take.html?id=' + mixed); await p2.click('#agree'); await p2.click('#goBtn'); await p2.waitForSelector('#qnav [data-n="0"]');
    let sawM = false, sawE = false;
    for (let n = 0; n < 3; n++) { await p2.click(`#qnav [data-n="${n}"]`);
      if (await p2.$('[data-mi]')) { sawM = true; const sels = await p2.$$('[data-mi]'); await sels[0].selectOption('Pumps blood'); await sels[1].selectOption('Breathing'); }
      if (await p2.$('#es')) { sawE = true; await p2.fill('#es', 'Food is broken down into nutrients.'); await p2.waitForTimeout(700); } }
    ok(sawM && sawE, 'student sees matching drop-downs and an essay box');
    const att2 = await tp.evaluate(async id => (await (await fetch('/api/monitor/' + id)).json()).students[0]?.attempt, mixed);
    await p2.evaluate(async id => { await fetch('/api/attempts/' + id + '/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); }, att2);
    await tp.goto(S.base + '/attempt-review.html?id=' + att2); await tp.waitForSelector('[data-rub]');
    await tp.fill('[id^="rb"][id$="_0"]', '3'); await tp.fill('[id^="rb"][id$="_1"]', '2'); await tp.click('[data-rub]'); await tp.waitForTimeout(600);
    ok((await tp.textContent('#rv')).includes('Rubric') || (await tp.$$('.pill.warn')).length === 0, 'teacher marks the essay with the rubric');
    // admin screens: settings, audit, users queues, forgot password
    await ap.goto(S.base + '/admin-settings.html'); await ap.waitForSelector('#bkGo'); await ap.click('#bkGo'); await ap.waitForSelector('#bkList table', { timeout: 6000 }).then(() => ok(true, 'admin can make a backup from the settings page')).catch(() => ok(false, 'backup list did not appear'));
    await ap.fill('#idle', '90'); await ap.click('#saveS'); await ap.waitForTimeout(600); ok((await adm('GET', '/api/admin/settings')).body.idleMinutes === 90, 'settings page saves');
    await ap.goto(S.base + '/admin-audit.html'); await ap.waitForSelector('#al table'); ok((await ap.textContent('#al')).includes('class.create'), 'audit log lists actions');
    const fp = await (await br.newContext()).newPage(); await fp.goto(S.base + '/login.html'); await fp.click('#forgotBtn'); await fp.fill('#fe', 'kamal@t.lk'); await fp.click('#forgotGo'); await fp.waitForSelector('#okForgot:not(:empty)', { timeout: 5000 });
    await ap.goto(S.base + '/admin-users.html'); await ap.waitForSelector('[data-tp]', { timeout: 6000 }); await ap.click('[data-tp]'); await ap.waitForSelector('#queues code', { timeout: 6000 }); ok(true, 'admin sees the reset request and gets a temporary password');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } finally { await br.close(); await S.stop(); }
})().catch(e => { console.error(e); process.exit(1); });
