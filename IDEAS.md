# Ideas and status

| Idea | Status |
|---|---|
| Teachers created only by admin; one teacher per grade + subject | done, tested |
| Classes (6A, 10B, A-Level), class teachers, class results, school-wide admin results | done, tested |
| Photos in questions | done, tested |
| Live camera monitor for teacher/admin (pictures every 12 s, retention, audit) | done, tested (fake camera) |
| Attempt review: timeline, per-question marking, camera pictures, appeals + decisions | done, tested |
| Saving answers when the connection drops, with visible indicator | done, tested |
| Audit log, backups, registration approval, password reset, settings, rollover screens | done, tested |
| Question bank, CSV import, practice mode | done, tested |
| Reminders, score trend, announcements, calendar, printable report card | done, tested |
| Edit assessments, late policy, file upload for assignments | done, tested |
| Analytics (histogram, per-question) | done |
| Accessibility checks (labels, alt, contrast light/dark) | done, 0 issues in 50 page views |
| Load test (300 students) | done, 0 errors |
| Fonts: Montserrat + Roboto; fixed green/yellow; school logo; new loading screen; Settings page (name, picture, theme, text size); teacher/admin dashboard charts | done |
| Matching + essay questions with a marking rubric (partial credit, hand marking per criterion) | done, tested (server + browser) |
| Word (.docx) import of question papers (numbered questions, A–D, "Answer: B") | done, tested (parser) |
| Random questions per student ("show each student N of the paper's questions") | done (shuffled subset); a cross-paper bank pool is not built |
| Timetable clash warning; "second chance" automatic retake below a pass mark | done, tested |
| Messages teacher/admin <-> student (students cannot message each other) | done, tested |
| Email / SMS alerts: results, deadline reminders, password resets, new messages | built and tested against a fake mail server; **not tested with a real mail server or SMS gateway** |
| Term report cards: term filter, class rank, teacher comment, year-by-year | done, tested |
| Excel (.xlsx) export: report card, class results, all results, school summary | done; file opens in a real spreadsheet reader |
| True live video from the camera (WebRTC), pictures kept as fallback | done, tested in a real browser on one machine; **school networks may need a TURN server** |
| Install on a phone (PWA) + visited pages work offline | done, tested in a real browser |
| Sinhala and Tamil for the main screens (Settings -> Language) | done for ~110 key texts; **needs a native speaker to review**; the rest shows English |
| Off-site backups: copy to another folder and/or upload to a URL, optional AES-256 encryption | done, tested (folder + encryption); **upload URL not tested against a real service** |
| Notification bell (messages, results, deadlines, news, things to mark) | done, tested |
| "/" search (pages, students, exams), countdown to next exam, read-aloud button in exams | done; search + bell tested in a browser; read-aloud depends on the device having a voice (Sinhala/Tamil voices are often missing) |
| Badges, streaks, opt-in class leaderboard, profile cover colour | done, tested |
| Mistakes -> flashcards + study planner (only from closed exams, so keys are never leaked) | done, tested |
| Certificates (80%+ by default), confetti on good results (respects "reduce motion") | done |
| Strengths heat-map, page fade/transition, hover tooltips on bar charts, live school numbers + public news on the home page | done |
| Teacher dashboard: students who may need help, questions many got wrong, deadlines, my-class card, quick actions | done, tested |
| Attendance (class teacher/admin) | done, tested |
| Parent accounts (admin links a parent to a child; parent sees report card, attendance, news) | done, tested (server + browser) |

## Not done
- Firebase: a one-way Firestore mirror is built (lib/firestore.js) but not yet tried against a real Firebase project; using Firestore as the only database is not done.
- **School photo gallery / video on the home page** — needs real photos or a video from the school; tell me where they are and I will add them.
- **Screen reader**: only automated checks (66 page views, 0 issues). A real test with NVDA/JAWS/TalkBack by a person has **not** been done.
- Email/SMS, TURN servers, off-site upload URL and Sinhala/Tamil wording: see the table above (built, but need real-world setup/review).
- CSV import now reads matching and essay rows (checked with a small script, not a browser upload test).
- Parents can now message teachers and the administrator (not students); the leaderboard is class-only and opt-in by design. The parent messaging page was tested through the API only, not clicked through in a browser.
- Subtle animations (card rise-in, button press, dialogs, progress bars); all disabled by the reduce-motion setting.
- Front-end polish (js/polish.js + css/polish.css): stat numbers count up, header shadow on scroll, back-to-top button, progress bars fill from empty. All off for reduce-motion.