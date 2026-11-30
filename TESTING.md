# Testing
- `npm test` — 39 server tests (`node --test test/*.test.js`), each against a real server on a temporary database.
- Browser tests (need Playwright + Chromium; set `CHROME_PATH` if needed): `node test/ui-school.js` (classes, teachers, photos, camera monitor, review, offline saving, CSV/bank, settings, news, report, practice), `ui-smoke.js`, `ui-theme.js`, `ui-a11y.js` (labels, alt text, contrast in light and dark on 50 page views).
- Load test: `node test/load.js 300` — 300 students sit one 20-question exam at once.
  Last run on a small cloud machine: 8,400 requests in 13 s (about 640 requests/s), 0 errors, all 300 attempts recorded. Median save time 223 ms, 95th percentile 584 ms. Real exams are gentler (students pause between answers). Test on your school server before an important exam.

## Added in this round
`npm test` (48 tests) now also covers: matching/essay marking, Word import parser, second chance + clash warning, messages, SMTP client (fake server), report cards + xlsx writer, encrypted off-site backup.
Browser tests (need `CHROME_PATH`): `test/ui-school.js` (also builds matching/essay questions, rubric marking and **true live video** with a fake camera), `test/ui-pwa.js` (manifest, service worker, offline, Sinhala/Tamil), `test/ui-a11y.js` (60 page views), `test/load.js` (300 students).
Not testable here: a real mail server / SMS gateway, TURN on a real school network, a human screen-reader session.

## Extras round
`npm test` = 50 tests (badges, leaderboard, mistakes, certificates, notifications, search, helpers, attendance, parent permissions). `test/ui-extras.js` (browser): bell, "/" search, achievements, study, strengths map, parent login and report card, public news. `test/ui-a11y.js` now covers 66 page views.

## Settings/navigation round
`test/ui-theme.js` now checks the theme and text size in Settings (and that the header has no theme/language button); `test/ui-pwa.js` checks that a student cannot change the school language and that the administrator's choice switches the whole site; `test/ui-extras.js` checks the menu at 1280/1024/768/390 px (nothing cut off, More lists the rest).

## Error-hunt round
`test/ui-layout.js`: no sideways scrolling on a 390 px phone (admin audit/classes/users/settings, report cards, student pages), wrong-role pages redirect cleanly, no failed requests, friendly certificate page.
Also done by hand (not kept as tests): every page opened as visitor/student/teacher/parent/admin at 1366 and 390 px; every button clicked on the main pages; ~8,500 malformed requests to all 122 endpoints (0 server errors); HTML tag balance, dead links, missing files and element-id checks.
