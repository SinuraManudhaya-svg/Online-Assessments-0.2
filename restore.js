'use strict';
// Restore the database from a backup.   STOP THE SERVER FIRST.
//   node --no-warnings restore.js                      (lists backups)
//   node --no-warnings restore.js acc-20261101-...db   (restores that one)
// The current database is copied to backups/ first, so a restore can itself be undone.
const fs = require('node:fs'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data'), DIR = path.join(DATA, 'backups'), LIVE = path.join(DATA, 'acc.db');
const list = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(f => /^acc-.*\.db$/.test(f)).sort().reverse() : [];
const arg = process.argv[2];
if (!arg) { console.log(list.length ? 'Backups (newest first):\n  ' + list.join('\n  ') + '\n\nRestore one with: node --no-warnings restore.js <file name>' : 'No backups found in ' + DIR); process.exit(0); }
const src = path.join(DIR, path.basename(arg));
if (!fs.existsSync(src)) { console.error('Not found: ' + src); process.exit(1); }
try { const t = new DatabaseSync(src, { readOnly: true }); t.prepare('SELECT COUNT(*) FROM users').get(); t.close(); } catch (e) { console.error('That file is not a valid ACC database: ' + e.message); process.exit(1); }
if (fs.existsSync(LIVE)) { const keep = path.join(DIR, 'acc-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '-before-restore.db'); fs.copyFileSync(LIVE, keep); console.log('Current database saved as ' + path.basename(keep)); }
for (const x of ['-wal', '-shm']) fs.rmSync(LIVE + x, { force: true });
fs.copyFileSync(src, LIVE);
console.log('Restored ' + path.basename(src) + '. Start the server again.');
