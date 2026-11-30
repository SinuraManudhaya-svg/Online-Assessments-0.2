# ACC Online Assessments — Anuradhapura Central College

A complete multi-page website for online quizzes, assignments and exams, with anti-cheating
monitoring, student progress dashboards, and a school-wide admin panel.

Plain HTML + CSS + JavaScript. **No React, no frameworks, no build step, no npm install.**

**Appearance:** the 🎨 button in the header opens a panel with Light / Dark / Auto mode and five colour themes (School, Ocean, Royal, Sunset, Rose). The choice is saved in the browser. Palettes live in `public/css/theme.css`; add a theme by copying one `:root[data-accent="…"]` block and adding it to `ACCENTS` in `public/js/core.js`.

See also: DEVELOPMENT.md, TESTING.md, SECURITY.md, ARCHITECTURE.md, ROADMAP.md.

## Try it in 10 seconds (demo mode)

Double-click `public/index.html`. With no server running, the site switches to a **demo mode**
that keeps data inside your browser, so you can show every page. Demo accounts (also shown as
buttons on the sign-in page):

| Role | Email | Password |
|---|---|---|
| Student | student@acc.lk | student123 |
| Teacher | teacher@acc.lk | teacher123 |
| Administrator | admin@acc.lk | admin123 |

(For the exam camera check, open the site through the server below, `http://localhost:3000`.)

## Run the real server

Needs **Node.js 22.13 or newer**. Nothing to install.

```bash
node --no-warnings server.js
```

The first run prints the administrator email and password **once**. To choose your own:

```bash
ADMIN_EMAIL=principal@yourschool.lk ADMIN_PASSWORD='a-long-password' node --no-warnings server.js
```

Then open http://localhost:3000.

| Environment variable | Meaning | Default |
|---|---|---|
| `PORT` | Port to listen on | 3000 |
| `DATA_DIR` | Where the database lives | `./data` |
| `COOKIE_SECURE=1` | Mark login cookies Secure (set behind HTTPS) | off |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First-run administrator | `admin@school.local`, random |

## The files

```
server.js                 the school server (accounts, grading, clock, database)
package.json
public/
  index.html              landing page (hero, features, live integrity demo, FAQ)
  login.html              sign in / create student account
  dashboard.html          student home            quizzes.html  exams.html  assignments.html
  results.html            student results         assignment.html  take.html (exam room)  result.html
  account.html            profile + change password (all roles)
  teacher.html            teacher dashboard       create.html  assessment-results.html
  admin.html              admin overview          admin-users.html  admin-integrity.html
  admin-assessments.html  admin-settings.html     404.html
  feedback.html           send feedback           admin-feedback.html  feedback inbox (admin)
  css/
    theme.css             the school colours (black, green, yellow) — edit here
    base.css              layout, header, navigation, buttons, forms, cards
    loaders.css           ALL loading screens
    app.css               dashboards, exam room, builder, admin
    landing.css           landing page and sign-in page
  js/
    core.js               shared helpers, page boot, loaders control
    i18n.js               every visible string (English)
    api-remote.js         talks to server.js           api-local.js  demo engine (no server)
    ui.js                 cards, meters, count-up numbers
    exam.js               the exam room and anti-cheating guards
    pages/                one small script per page
  img/favicon.svg
```

## Loading screens

1. **Main loading screen** – full-screen splash, once per browser session (`#splash`).
2. **Page loader** – gold bar + spinner while moving between pages (`#subload`).
3. **Skeleton placeholders** – shimmering cards while a page's data loads.
4. **Button loaders** – spinner inside a button while it works.
5. **Exam "getting ready" and "submitting" screens.**

All animations switch off for visitors who have "reduce motion" enabled.

## Colours

Open `public/css/theme.css`. The palette is black, dark / normal / light green, dark / normal /
light yellow, plus a dark mode. Change a value and the whole site follows.

## Language

Every word is in `public/js/i18n.js` as `["English"]`; Sinhala and Tamil are in the `TR` table at the bottom. The language is a **school-wide setting chosen only by the administrator** (Administration -> Settings -> School language); students, teachers and parents cannot change it. Static page text is typed in the
HTML with `data-i18n="key"`.

## Putting it on the internet

Students must reach it over **HTTPS** (browsers refuse camera access otherwise). Use a small VPS
or a Node host with a reverse proxy, for example Caddy:

```
exams.yourschool.lk {
    reverse_proxy localhost:3000
}
```

Run with `COOKIE_SECURE=1`. Back up the `data/` folder (`acc.db`) every night.

## What the server enforces

- Passwords are hashed with scrypt; sign-in is rate-limited.
- Correct answers never reach the browser. Grading is done on the server.
- The server keeps the exam clock; late answers are rejected.
- Question order and the random question pool are chosen by the server.
- Integrity events are stored with server-set weights; the warning limit ends the exam on the server.
- One attempt per quiz or exam unless a teacher allows a retake.

## Honest limits

Browsers cannot see a phone or a book beside the student. The monitoring makes cheating harder
and gives teachers evidence; a teacher should make the final decision. Camera face checks need a
browser with the FaceDetector API (Chrome/Edge). iPhones cannot enter full screen, so that check
is skipped there.

## Classes, subject teachers and photos (new)
- **Teachers** are created only by the administrator (Users page). Students register themselves and pick their class.
- **Admin → Classes** (`admin-classes.html`): create classes (6A, 10B, 12 Maths…, A-Level), choose each class teacher, move students into classes, and assign **one teacher per grade + subject**. Only that teacher can create quizzes, exams or assignments for it.
- **Class teacher → My class** (`class-results.html`): marks and averages for their own class only.
- **Admin → Overview**: results by class, by subject and grade, and the latest results for the whole school.
- Questions can have a **picture** (PNG/JPG/GIF/WebP, under 1.5 MB, content-checked). Students also get **true/false** and **number** questions.
- Fonts: Montserrat (main) and Roboto (short labels).
- Tests: `npm test` (39) and the browser tests (`npm run test:ui`). Load test: `npm run test:load`. See TESTING.md, HOSTING.md, IDEAS.md.
- The colour theme is fixed to the school's green and yellow (only light / dark mode can be chosen). The school logo is `public/img/logo.png`; replace that file (and `img/favicon.png`) to change it.
- Teachers can **Edit** an assessment (`create.html?edit=ID`); after students start, the questions, time and camera are locked by the server.
- **Live monitor** (`monitor.html`): for exams with the camera on, the teacher and admin see a picture from each student every few seconds. **Review** (`attempt-review.html`): timeline, marks, camera pictures, appeals. **News**, **Calendar**, **Report card** (printable), **Practice** quizzes, **Question bank** and **CSV import** are in the menus.
- **Settings** (`account.html`): profile picture and name for every role, light/dark/auto, text size, reduce animations, loading-screen and reminder switches, password, and "download my results".
- **Dashboards**: teacher and admin dashboards have charts (activity, averages, integrity, people) and "needs attention" tiles. The loading screen shows the crest, a 0–100% counter, "Est. 1947" and the typed motto; the structure follows the college website's loader, the styling is our own.

## New in this round
Matching and essay questions (with rubric), Word import, second-chance retakes, timetable clash warnings, messages, email/SMS alerts, term report cards (rank, comments, year-by-year), Excel exports, live video, install-as-app (PWA), Sinhala/Tamil main screens, off-site backups. See IDEAS.md for what is verified and what still needs real-world testing, and HOSTING.md for the settings.

## Extras
Notification bell, "/" search, badges/streaks/leaderboard, flashcards + study planner, certificates, attendance, parent accounts, teacher "needs help" cards, strengths map, public news and live numbers on the home page. Admin: Users -> role "Parent", then "Link a parent to a child".

## Settings and navigation (latest)
- Light/dark theme, text size, animations and the other personal options are only in **Settings** (account.html), no longer in the header.
- Website language: administrator only (school-wide). Everyone else sees it as read-only text.
- If the menu has more pages than fit, the rest go under a **More** menu (desktop and phone).
