'use strict';
/** Sign-in, registration, sessions, password change and password-reset requests. */
const A = require('../lib/app');
const { overLimit, hit, clearLimit, crypto, now, uid, q1, run, route, HttpError, bad, forbidden, GRADES, hashPw, hashPwAsync, checkPw, checkPwAsync, sha, getSetting, cleanUser, audit, limit, SECURE_COOKIE, TRUST_PROXY, weights, thresholds } = A;

const clientIp = req => {
  if (TRUST_PROXY) { const x = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean); if (x.length) return x[x.length - 1]; }   // the entry our own proxy appended
  return req.socket.remoteAddress;
};

/* first run: create the administrator */
if (!q1("SELECT 1 FROM users WHERE role='admin'")) {
  const email = (process.env.ADMIN_EMAIL || 'admin@school.local').toLowerCase();
  const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  run('INSERT INTO users(id,role,name,email,pw,created) VALUES(?,?,?,?,?,?)', uid(), 'admin', 'School Administrator', email, hashPw(pw), now());
  console.log('\n=== First run: administrator account created ===');
  console.log('  Email:    ' + email);
  console.log('  Password: ' + pw + (process.env.ADMIN_PASSWORD ? '' : '   <-- write this down, it is shown only once'));
  console.log('================================================\n');
}

/* ---------------- sessions ---------------- */
function parseCookies(req) {
  const o = {}; (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) { const v = p.slice(i+1).trim(); try { o[p.slice(0,i).trim()] = decodeURIComponent(v); } catch { o[p.slice(0,i).trim()] = v; } } });
  return o;
}
const SESSION_HOURS = 12;
function startSession(res, userId) {
  const tok = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions(tok,uid,expires,last) VALUES(?,?,?,?)', sha(tok), userId, now() + SESSION_HOURS * 3600e3, now());
  res.setHeader('Set-Cookie', `acc_sid=${tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS*3600}${SECURE_COOKIE ? '; Secure' : ''}`);
}
function currentUser(req) {
  const tok = parseCookies(req).acc_sid; if (!tok) return null;
  const s = A.q1('SELECT * FROM sessions WHERE tok=?', sha(tok));
  if (!s) return null;
  const idle = Math.max(5, +getSetting('idleMinutes', 120)) * 60e3, t = now();
  if (s.expires < t || (s.last && t - s.last > idle)) { run('DELETE FROM sessions WHERE tok=?', s.tok); return null; }
  if (!s.last || t - s.last > 60e3) run('UPDATE sessions SET last=? WHERE tok=?', t, s.tok);
  const u = q1('SELECT * FROM users WHERE id=?', s.uid);
  return u && !u.disabled && !u.pending ? u : null;
}
setInterval(() => run('DELETE FROM sessions WHERE expires<?', now()), 3600e3).unref();

const REG_LIMIT = +process.env.REG_LIMIT || 60;      // sign-ups per IP per hour (a whole class may share one school IP)

route('GET', '/api/ping', null, () => ({ ok: true, allowRegistration: getSetting('allowRegistration', '1') === '1', requireApproval: getSetting('requireApproval', '0') === '1', weights: weights(), thresholds: thresholds() }));

route('POST', '/api/login', null, async (c) => {
  const email = String(c.body.email || '').trim().toLowerCase(), key = 'login|' + c.ip + '|' + email;
  if (overLimit(key, 8)) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
  const u = q1('SELECT * FROM users WHERE email=?', email);
  if (!u || u.disabled || !(await checkPwAsync(String(c.body.password || ''), u.pw))) { hit(key, 15 * 60e3); throw new HttpError(401, 'Email or password is incorrect.'); }
  if (u.pending) throw forbidden('Your account is waiting for approval by the school office.');
  clearLimit(key);
  startSession(c.res, u.id);
  run('UPDATE users SET last_login=?, logins=COALESCE(logins,0)+1 WHERE id=?', now(), u.id);
  audit(u, 'auth.login', u.email);
  return { user: cleanUser(u) };
});
route('POST', '/api/register', null, async (c) => {
  if (getSetting('allowRegistration', '1') !== '1') throw forbidden('Registration is closed. Ask the school office for an account.');
  if (limit('reg|' + c.ip, REG_LIMIT, 3600e3)) throw new HttpError(429, 'Too many sign-ups from this network. Please try again later or ask the school office.');
  const b = c.body, { name, email, password } = b;
  if (!name || String(name).trim().length < 2 || String(name).length > 100) throw bad('Enter your full name.');
  if (!/^\S+@\S+\.\S+$/.test(email || '') || String(email).length > 200) throw bad('Enter a valid email.');
  if (!password || String(password).length < 8) throw bad('Password must be at least 8 characters.');
  let grade = b.grade, cls = null;
  if (b.classId) { cls = q1('SELECT * FROM classes WHERE id=?', b.classId); if (!cls) throw bad('Choose your class.'); grade = cls.grade; }
  if (!GRADES.includes(grade)) throw bad('Choose your class.');
  if (q1('SELECT 1 FROM users WHERE email=?', String(email).toLowerCase())) throw new HttpError(409, 'That email is already registered.');
  const hpw = await hashPwAsync(String(password));      // hashed off the main thread
  if (q1('SELECT 1 FROM users WHERE email=?', String(email).toLowerCase())) throw new HttpError(409, 'That email is already registered.');
  const id = uid(), pending = getSetting('requireApproval', '0') === '1' ? 1 : 0;
  run('INSERT INTO users(id,role,name,email,pw,grade,created,pending,class_id) VALUES(?,?,?,?,?,?,?,?,?)', id, 'student', String(name).trim(), String(email).toLowerCase(), hpw, grade, now(), pending, cls ? cls.id : null);
  audit({ id, name: String(name).trim(), role: 'student' }, 'auth.register', String(email).toLowerCase(), pending ? 'waiting for approval' : '');
  if (pending) return { pending: true };
  startSession(c.res, id);
  run('UPDATE users SET last_login=?, logins=1 WHERE id=?', now(), id);
  return { user: cleanUser(q1('SELECT * FROM users WHERE id=?', id)) };
});
route('POST', '/api/logout', null, (c) => {
  const tok = parseCookies(c.req).acc_sid; if (tok) run('DELETE FROM sessions WHERE tok=?', sha(tok));
  c.res.setHeader('Set-Cookie', `acc_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${SECURE_COOKIE ? '; Secure' : ''}`); return { ok: true };
});
route('GET', '/api/me', null, (c) => ({ user: cleanUser(c.user) }));
route('POST', '/api/me/password', ['student','teacher','admin','parent'], async (c) => {
  if (limit('pw|' + c.user.id, 10, 15 * 60e3)) throw new HttpError(429, 'Too many attempts. Try again later.');
  if (!(await checkPwAsync(String(c.body.current || ''), c.user.pw))) throw bad('Current password is incorrect.');
  const pw = String(c.body.password || ''); if (pw.length < 8) throw bad('Password must be at least 8 characters.');
  if (pw === String(c.body.current)) throw bad('Choose a different password from the current one.');
  const npw = await hashPwAsync(pw);
  run('UPDATE users SET pw=?, must_change=0 WHERE id=?', npw, c.user.id);
  run('DELETE FROM sessions WHERE uid=? AND tok!=?', c.user.id, sha(parseCookies(c.req).acc_sid || '')); // sign out other devices
  audit(c.user, 'auth.password_change', c.user.email);
  return { ok: true };
});
/* "Forgot password": records a request for the administrator. It always answers the same way so it cannot be used to find out who has an account. */
route('POST', '/api/password-request', null, (c) => {
  if (limit('pwreq|' + c.ip, 5, 3600e3)) throw new HttpError(429, 'Too many requests. Please try again later.');
  const email = String(c.body.email || '').trim().toLowerCase();
  if (/^\S+@\S+\.\S+$/.test(email) && email.length <= 200) {
    const u = q1('SELECT id FROM users WHERE email=?', email);
    if (u && !q1('SELECT 1 FROM resetreq WHERE email=? AND handled=0', email)) run('INSERT INTO resetreq(id,email,uid,at) VALUES(?,?,?,?)', uid(), email, u.id, now());
  }
  return { ok: true };
});

module.exports = { currentUser, parseCookies, startSession, clientIp };
