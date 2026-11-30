# Architecture

Plain HTML/CSS/vanilla JS in `public/` (one script per page, no build step). Node.js 22.13+ server with the built-in `node:sqlite`; no npm packages.

```
server.js            HTTP server: security headers, CSRF check, static files, route dispatch
lib/app.js           database + additive migrations, sessions, grading, audit log, settings, helpers
lib/backup.js        database backups (VACUUM INTO), daily schedule
routes/auth.js       sign-in, sign-up, sessions, password reset requests
routes/assessments.js create/edit/delete, question bank, practice mode, analytics
routes/attempts.js   exam taking, results, marking, integrity review, appeals
routes/assignments.js assignments, late policy, file uploads
routes/classes.js    classes, one-teacher-per-grade+subject, question photos, class/school results, announcements, report cards
routes/monitor.js    live camera pictures for teachers/admin
routes/admin.js      users, import, rollover, settings, audit, backups, statistics, feedback
public/js/api-remote.js   the only place the browser talks to the server (swap this/the storage layer to change database)
```
Data lives in `DATA_DIR` (default `./data`): `acc.db`, `uploads/` (assignment files, question photos, camera pictures), `backups/`.

Storage is concentrated in `lib/app.js` (`q`, `q1`, `run`, `tx`). A later move to Firebase means replacing that layer and keeping the API unchanged.
