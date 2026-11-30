'use strict';
/** Consistent online backups of the SQLite database (VACUUM INTO), automatic daily copy, pruning. */
const A = require('./app');
const { fs, path, db, DATA_DIR, now } = A;
const DIR = path.join(DATA_DIR, 'backups');
const KEEP = Math.max(3, +process.env.BACKUP_KEEP || 14);
const stamp = () => new Date(now() + 5.5 * 3600e3).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);   // Sri Lanka time

function list() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter(f => /^acc-.*\.db$/.test(f)).map(f => { const s = fs.statSync(path.join(DIR, f)); return { file: f, size: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at);
}
function create(label = 'auto') {
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  let name = `acc-${stamp()}-${label.replace(/[^\w-]/g, '')}.db`, n = 1;
  while (fs.existsSync(path.join(DIR, name))) name = `acc-${stamp()}-${n++}-${label.replace(/[^\w-]/g, '')}.db`;      // never overwrite an existing backup
  const full = path.join(DIR, name);
  db.exec(`VACUUM INTO '${full.replace(/'/g, "''")}'`);          // a clean, consistent copy even while the site is in use
  try { fs.chmodSync(full, 0o600); } catch {}
  // keep the newest KEEP automatic backups; manual / safety copies are never pruned automatically
  list().filter(b => /-auto\.db$/.test(b.file)).slice(KEEP).forEach(b => { try { fs.unlinkSync(path.join(DIR, b.file)); } catch {} });
  offsite(full, name).catch(() => {});                                 // off-site copy runs in the background; its result is shown in the admin settings
  return name;
}
/**
 * Off-site copy. Set either or both:
 *   BACKUP_COPY_DIR   a folder on another disk / network share / synced cloud folder
 *   BACKUP_UPLOAD_URL  an https address that accepts PUT (WebDAV, S3 pre-signed URL pattern, a school server); optional BACKUP_UPLOAD_AUTH header value
 * BACKUP_ENCRYPT_KEY (any long passphrase) encrypts the copy with AES-256-GCM, because a backup holds personal data and password hashes.
 */
const crypto = require('node:crypto');
function encrypt(buf, pass) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = crypto.scryptSync(pass, salt, 32), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(buf), c.final()]); return Buffer.concat([Buffer.from('ACCBK1'), salt, iv, c.getAuthTag(), body]);
}
function decrypt(buf, pass) {
  if (buf.subarray(0, 6).toString() !== 'ACCBK1') throw new Error('Not an encrypted ACC backup.');
  const salt = buf.subarray(6, 22), iv = buf.subarray(22, 34), tag = buf.subarray(34, 50), d = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(pass, salt, 32), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(buf.subarray(50)), d.final()]);
}
async function offsite(full, name) {
  const dir = process.env.BACKUP_COPY_DIR || '', url = process.env.BACKUP_UPLOAD_URL || '', pass = process.env.BACKUP_ENCRYPT_KEY || '';
  if (!dir && !url) return null;
  let data = fs.readFileSync(full), fname = name; if (pass) { data = encrypt(data, pass); fname += '.enc'; }
  const done = [], errs = [];
  if (dir) try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, fname), data, { mode: 0o600 }); done.push('folder'); } catch (e) { errs.push('folder: ' + e.message); }
  if (url) try { const h = { 'Content-Type': 'application/octet-stream' }; if (process.env.BACKUP_UPLOAD_AUTH) h.Authorization = process.env.BACKUP_UPLOAD_AUTH;
    const r = await fetch(url.replace(/\/?$/, '/') + encodeURIComponent(fname), { method: 'PUT', headers: h, body: data, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error('HTTP ' + r.status); done.push('upload'); } catch (e) { errs.push('upload: ' + e.message); }
  A.setSetting('backupOffsite', JSON.stringify({ at: now(), file: fname, ok: !errs.length, done, errs, encrypted: !!pass }));
  if (errs.length) console.error('off-site backup problem:', errs.join('; '));
  return { done, errs };
}
function status() { const c = { folder: !!process.env.BACKUP_COPY_DIR, upload: !!process.env.BACKUP_UPLOAD_URL, encrypted: !!process.env.BACKUP_ENCRYPT_KEY }; return { configured: c.folder || c.upload, ...c, last: A.getJson('backupOffsite', null) }; }
function startSchedule() {
  const tick = () => { try { const last = list().find(b => /-auto\.db$/.test(b.file)); if (!last || now() - last.at > 24 * 3600e3) create('auto'); } catch (e) { console.error('backup failed:', e.message); } };
  setTimeout(tick, 5000).unref(); setInterval(tick, 6 * 3600e3).unref();
}
module.exports = { list, create, startSchedule, DIR, offsite, status, encrypt, decrypt };
