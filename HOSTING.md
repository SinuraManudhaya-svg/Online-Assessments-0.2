# Putting the site on the internet (or school network)
1. A small Linux server (or any PC that stays on) with Node.js 22.13+. Copy the folder, run `node --no-warnings server.js` (use `systemd` or `pm2` to keep it running).
2. Put it behind HTTPS (Caddy is the easiest). Caddyfile:
   ```
   exams.yourschool.lk {
     reverse_proxy localhost:3000
   }
   ```
3. Start the server with `COOKIE_SECURE=1 TRUST_PROXY=1 ADMIN_EMAIL=... ADMIN_PASSWORD=... node --no-warnings server.js`.
4. Keep `DATA_DIR` on a disk that is backed up. The server makes a daily backup in `data/backups` (keeps 14); copy them off the machine regularly. Restore with `node restore.js <backup file>` while the server is stopped.
5. Before a big exam: run `node test/load.js 300` against a copy, and check the camera permission on the lab computers.
Note: browsers only allow the camera on HTTPS or localhost.

## Email, SMS, live video and off-site backups (settings are environment variables, never in the code)

| What | Variables |
|---|---|
| Email alerts | `SMTP_HOST`, `SMTP_PORT` (587 or 465), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` |
| SMS alerts | `SMS_WEBHOOK_URL` (your SMS gateway; we POST `{"to","text"}`), optional `SMS_WEBHOOK_AUTH` |
| Live video on strict networks | `ICE_SERVERS` = JSON list, e.g. `[{"urls":"stun:stun.l.google.com:19302"},{"urls":"turn:turn.school.lk:3478","username":"u","credential":"p"}]` |
| Off-site backups | `BACKUP_COPY_DIR` (another disk / synced folder) and/or `BACKUP_UPLOAD_URL` (+ `BACKUP_UPLOAD_AUTH`); `BACKUP_ENCRYPT_KEY` encrypts the copy (keep this passphrase safe — without it the copy cannot be opened) |

Live video, the camera and the "install as an app" feature need **HTTPS** (or localhost). Students add a phone number in Settings to get SMS. With nothing configured the site works as before and alerts are only listed as "skipped" in the outbox (Administration -> Settings).

## Firebase (Firestore cloud copy)
SQLite stays the live database. Setting these environment variables turns on a mirror that copies the data to Firestore every 10 minutes (`lib/firestore.js`):

| Variable | Meaning |
|---|---|
| `FIREBASE_PROJECT_ID` | your Firebase project ID |
| `FIREBASE_SERVICE_ACCOUNT_FILE` | path to the service-account key file (keep it outside the project folder) |
| `FIREBASE_SERVICE_ACCOUNT` | the key JSON as text (instead of the file, e.g. on a host) |
| `FIREBASE_SYNC_MINUTES` | optional, default 10 |
| `FIREBASE_PREFIX` | optional collection prefix, default `acc_` |

Never copied: password hashes, login sessions, camera snapshots, the email/SMS outbox. Admin can check `GET /api/admin/firebase` and force a copy with `POST /api/admin/firebase/sync`.
Limits: it is a one-way copy (SQLite to Firestore). Rows deleted while the server was off are not removed from Firestore until the doc is rewritten. Tested only against a fake Firestore server, not the real Google service.

## Render
1. Put the project on GitHub (private repository). Never commit `data/`, `.env` or a Firebase key.
2. Render: **New → Web Service**, connect the repository. Runtime Node, build command `echo ok`, start command `node --no-warnings server.js`. (Or **New → Blueprint** to use `render.yaml`.)
3. Instance type: **Starter or higher** with a **Disk** mounted at `/var/data`. The free instance has no persistent disk, so the database would be erased on every restart or deploy.
4. Environment: `NODE_VERSION=22.13.0`, `DATA_DIR=/var/data`, `COOKIE_SECURE=1`, `TRUST_PROXY=1`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (first run only), and optionally `FIREBASE_PROJECT_ID` + `FIREBASE_SERVICE_ACCOUNT` (the key JSON pasted as text).
5. Health check path: `/api/ping`. Render serves HTTPS, so the camera, live video and install-as-app work.
Not tested on a real Render account.