// Restore a backup:  node --no-warnings scripts/restore-backup.js data/backups/acc-20261101-120000.db
// STOP THE SERVER FIRST. The current database is kept next to it as acc.db.before-restore-<time>.
const fs = require('node:fs'), path = require('node:path');
const src = process.argv[2];
if (!src || !fs.existsSync(src)) { console.log('Usage: node --no-warnings scripts/restore-backup.js <backup file>'); process.exit(1); }
const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data'), dest = path.join(dir, 'acc.db');
if (fs.existsSync(dest)) fs.copyFileSync(dest, dest + '.before-restore-' + Date.now());
for (const ext of ['-wal', '-shm']) fs.rmSync(dest + ext, { force: true });
fs.copyFileSync(src, dest);
console.log('Restored', src, '->', dest, '\nStart the server again.');
