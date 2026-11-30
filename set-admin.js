// Usage: node --no-warnings set-admin.js            (stop the server first)
const { DatabaseSync } = require('node:sqlite'), crypto = require('node:crypto'), path = require('node:path');
const EMAIL = 'centralcollege@gmail.com', PASSWORD = '20110915';
const db = new DatabaseSync(path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'acc.db'));
const salt = crypto.randomBytes(16), pw = salt.toString('hex') + ':' + crypto.scryptSync(PASSWORD, salt, 64).toString('hex');
const admin = db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY created LIMIT 1").get();
if (!admin) { console.log('No admin found. Just start the server once and it will create one.'); process.exit(1); }
const clash = db.prepare('SELECT id FROM users WHERE email=? AND id!=?').get(EMAIL, admin.id);
if (clash) { console.log('Another account already uses ' + EMAIL + '. Delete or rename it first.'); process.exit(1); }
db.prepare('UPDATE users SET email=?, pw=?, disabled=0 WHERE id=?').run(EMAIL, pw, admin.id);
db.prepare('DELETE FROM sessions WHERE uid=?').run(admin.id);
console.log('Done. Sign in with ' + EMAIL + ' and your new password.');
