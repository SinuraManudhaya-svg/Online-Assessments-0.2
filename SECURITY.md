# Security notes
- Passwords: scrypt, hashed off the main thread. Sessions: random token, only its hash stored; HttpOnly, SameSite=Strict cookie; 12 h limit plus an idle timeout (Settings).
- Teachers are created only by the administrator; temporary passwords force a change at next sign-in.
- Same-origin check on all writes; strict Content-Security-Policy (`script-src 'self'`, no inline scripts); HSTS when `COOKIE_SECURE=1`.
- Uploads (assignment files, question photos, camera pictures) are checked by size and file signature, stored outside `public/`, served only to people allowed to see them, with a sandboxing header.
- Camera pictures: only the exam's teacher and the administrator can view them; each viewing is audited; pictures are deleted after a retention period (Settings, default 30 days). Students are told before the exam. Please tell parents and have the principal approve camera use.
- Sign-in and sign-up are rate limited. Every important action is in the audit log.
- Report problems to the school administrator, not publicly.

## Added in this round
- Messages: students can only write to teachers/administrators; 30 messages per hour per person; text is escaped on display.
- Alerts: SMTP password and SMS key come from environment variables; header injection (CR/LF) is stripped; a password-reset alert contains the temporary password (it must be changed at first sign-in) — turn email/SMS off if you do not want this.
- Live video: server only relays signalling; nothing is recorded; only the exam's own teacher or the administrator can start it, and it is written to the audit log.
- Backups: copies hold personal data and password hashes — set `BACKUP_ENCRYPT_KEY` for any off-site copy.
- Excel exports neutralise cells starting with = + - @ so they cannot run as formulas.
- Service worker never caches `/api/` data.

- Parent accounts can only read data of children the administrator linked to them (report card, attendance, news); every other staff/student route returns 403 (tested).
- The users table was rebuilt once to allow the parent role; the upgrade saves `acc-before-parent-upgrade.db` in the data folder first.
- Flashcards/mistakes only use exams that are closed, so answer keys of running exams are never shown.

- The website language is stored as a school setting; only `POST /api/admin/settings` (administrator) can change it (tested: a student gets 403).
