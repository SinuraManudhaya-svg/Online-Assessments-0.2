'use strict';
/**
 * Email + SMS alerts. Everything goes through an outbox table so a slow or broken mail server never slows the site.
 * Configure with environment variables (secrets stay out of the database):
 *   SMTP_HOST, SMTP_PORT (587 default; 465 = TLS from the start), SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_STARTTLS=0 to turn STARTTLS off (testing only)
 *   SMS_WEBHOOK_URL  – the school's SMS gateway: we POST JSON {to, text} (optional header SMS_WEBHOOK_AUTH)
 * With nothing configured, alerts are recorded as "skipped" and the website works as before.
 */
const net = require('node:net'), tls = require('node:tls');
const A = require('./app');
const { now, uid, q, q1, run, getSetting } = A;

A.db.exec(`CREATE TABLE IF NOT EXISTS outbox(
  id TEXT PRIMARY KEY, uid TEXT, channel TEXT NOT NULL, to_addr TEXT NOT NULL, subject TEXT, body TEXT NOT NULL, kind TEXT, status TEXT NOT NULL DEFAULT 'queued',
  tries INTEGER DEFAULT 0, err TEXT, at INTEGER NOT NULL, sent_at INTEGER);
  CREATE INDEX IF NOT EXISTS outbox_s ON outbox(status, at);`);
for (const [t, c, d] of [['users', 'phone', 'TEXT'], ['users', 'notify', "INTEGER DEFAULT 1"]]) { try { A.db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${d}`); } catch {} }

const cfg = () => ({ host: process.env.SMTP_HOST || '', port: +process.env.SMTP_PORT || 587, user: process.env.SMTP_USER || '', pass: process.env.SMTP_PASS || '',
  from: process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@localhost', starttls: process.env.SMTP_STARTTLS !== '0' });
const smsUrl = () => process.env.SMS_WEBHOOK_URL || '';
const configured = () => ({ email: !!cfg().host, sms: !!smsUrl() });
const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').trim();
const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
const wrap = s => s.replace(/(.{76})/g, '$1\r\n');

/** Queue an alert for a user (email and/or SMS, depending on what they have and what is configured). */
function queue(uidv, subject, body, kind) {
  const u = q1('SELECT id,email,phone,notify,disabled FROM users WHERE id=?', uidv); if (!u || u.disabled || u.notify === 0) return;
  const k = configured(), t = now();
  if (u.email && /@/.test(u.email) && !/@(student|demo)\.local$/i.test(u.email)) run('INSERT INTO outbox(id,uid,channel,to_addr,subject,body,kind,status,at) VALUES(?,?,?,?,?,?,?,?,?)', uid(), u.id, 'email', u.email, clean(subject).slice(0, 200), String(body).slice(0, 5000), kind || '', k.email ? 'queued' : 'skipped', t);
  if (u.phone) run('INSERT INTO outbox(id,uid,channel,to_addr,subject,body,kind,status,at) VALUES(?,?,?,?,?,?,?,?,?)', uid(), u.id, 'sms', u.phone, '', (clean(subject) + ': ' + String(body)).slice(0, 300), kind || '', k.sms ? 'queued' : 'skipped', t);
}

/* ---- tiny SMTP client ---- */
function smtpSend(c, to, subject, body) {
  return new Promise((resolve, reject) => {
    let sock = net.connect(c.port, c.host), buf = '', waiter = null, done = false;
    const fail = e => { if (!done) { done = true; try { sock.destroy(); } catch {} reject(e instanceof Error ? e : new Error(String(e))); } };
    const timer = setTimeout(() => fail(new Error('SMTP timeout')), 20000);
    const attach = s => { sock = s; s.on('data', d => { buf += d.toString('utf8'); pump(); }); s.on('error', fail); s.on('close', () => fail(new Error('connection closed'))); };
    const pump = () => { if (!waiter) return; const lines = buf.split('\r\n'); if (lines.length < 2) return; const full = lines.slice(0, -1);
      const last = full[full.length - 1]; if (!/^\d{3} /.test(last)) return; buf = lines[lines.length - 1]; const w = waiter; waiter = null; w(full.join('\n')); };
    const read = () => new Promise(r => { waiter = r; pump(); });
    const cmd = async (line, ok) => { if (line) sock.write(line + '\r\n'); const r = await read(); if (!ok.test(r)) throw new Error('SMTP: ' + r.slice(0, 120)); return r; };
    const upgrade = () => new Promise((res, rej) => { sock.removeAllListeners('data'); sock.removeAllListeners('close'); const s = tls.connect({ socket: sock, servername: c.host }, () => res(s)); s.on('error', rej); });
    (async () => {
      if (c.port === 465) { sock.destroy(); sock = tls.connect({ host: c.host, port: 465, servername: c.host }); }
      attach(sock);
      await cmd('', /^220/); let r = await cmd('EHLO acc.local', /^250/);
      if (c.port !== 465 && c.starttls && /STARTTLS/i.test(r)) { await cmd('STARTTLS', /^220/); const s = await upgrade(); buf = ''; attach(s); r = await cmd('EHLO acc.local', /^250/); }
      if (c.user) await cmd('AUTH PLAIN ' + b64('\0' + c.user + '\0' + c.pass), /^235/);
      await cmd('MAIL FROM:<' + clean(c.from).replace(/[<>]/g, '') + '>', /^250/); await cmd('RCPT TO:<' + clean(to).replace(/[<>]/g, '') + '>', /^25[01]/); await cmd('DATA', /^354/);
      const msg = ['From: ACC Online Assessments <' + clean(c.from).replace(/[<>]/g, '') + '>', 'To: <' + clean(to).replace(/[<>]/g, '') + '>', 'Subject: =?UTF-8?B?' + b64(clean(subject)) + '?=', 'Date: ' + new Date().toUTCString(), 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', wrap(b64(body))].join('\r\n');
      await cmd(msg + '\r\n.', /^250/); try { sock.write('QUIT\r\n'); } catch {}
      done = true; clearTimeout(timer); sock.destroy(); resolve();
    })().catch(e => { clearTimeout(timer); fail(e); });
  });
}
async function smsSend(to, text) {
  const h = { 'Content-Type': 'application/json' }; if (process.env.SMS_WEBHOOK_AUTH) h.Authorization = process.env.SMS_WEBHOOK_AUTH;
  const r = await fetch(smsUrl(), { method: 'POST', headers: h, body: JSON.stringify({ to, text }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('SMS gateway ' + r.status);
}
let busy = false;
async function flush() {
  if (busy) return 0; busy = true; let n = 0;
  try {
    for (const m of q("SELECT * FROM outbox WHERE status='queued' ORDER BY at LIMIT 20")) {
      try { if (m.channel === 'email') await smtpSend(cfg(), m.to_addr, m.subject, m.body); else await smsSend(m.to_addr, m.body);
        run("UPDATE outbox SET status='sent',sent_at=?,tries=tries+1,err=NULL WHERE id=?", now(), m.id); n++; }
      catch (e) { run("UPDATE outbox SET tries=tries+1,err=?,status=CASE WHEN tries+1>=5 THEN 'failed' ELSE 'queued' END WHERE id=?", String(e.message).slice(0, 200), m.id); }
    }
    run("DELETE FROM outbox WHERE at<?", now() - 60 * 86400e3);
  } finally { busy = false; }
  return n;
}
/** reminders for assessments closing within 24 h to students who have not started (once per assessment) */
function deadlines() {
  const t = now();
  for (const a of q("SELECT * FROM assessments WHERE open=1 AND ((type!='assignment' AND end_at BETWEEN ? AND ?) OR (type='assignment' AND due BETWEEN ? AND ?))", t, t + 86400e3, t, t + 86400e3)) {
    if (q1("SELECT 1 FROM outbox WHERE kind=?", 'deadline:' + a.id)) continue;
    const when = new Date((a.end_at || a.due) + 5.5 * 3600e3).toISOString().replace('T', ' ').slice(0, 16) + ' (Sri Lanka time)';
    for (const s of q("SELECT id FROM users WHERE role='student' AND disabled=0 AND (?='' OR grade=?) AND (?='' OR class_id=?)", a.grade || '', a.grade || '', a.class_id || '', a.class_id || '')) {
      const done = a.type === 'assignment' ? q1('SELECT 1 FROM submissions WHERE aid=? AND sid=?', a.id, s.id) : q1('SELECT 1 FROM attempts WHERE aid=? AND sid=?', a.id, s.id);
      if (!done) queue(s.id, 'Reminder: ' + a.title + ' closes soon', a.title + ' (' + a.subject + ') closes on ' + when + '.', 'deadline:' + a.id);
    }
    if (!q1('SELECT 1 FROM outbox WHERE kind=?', 'deadline:' + a.id)) run("INSERT INTO outbox(id,channel,to_addr,subject,body,kind,status,at) VALUES(?,?,?,?,?,?,?,?)", uid(), 'marker', '-', '', '', 'deadline:' + a.id, 'sent', t);   // remember we looked
  }
}
function start() { setInterval(() => { flush().catch(() => {}); }, 30e3).unref(); setInterval(() => { try { deadlines(); } catch {} }, 3600e3).unref(); }
module.exports = { queue, flush, deadlines, start, configured, smtpSend };
