const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db, now } = require('./db');
const cfg = require('./config');

const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const COOKIE = 'ta_session';

function hashPassword(pw) { return bcrypt.hashSync(pw, 10); }
// hash palsu agar waktu respons sama baik user ada maupun tidak
const DUMMY_HASH = bcrypt.hashSync('tidak-dipakai', 10);

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)')
    .run(sha(token), userId, Date.now() + cfg.SESSION_HOURS * 3600e3, now());
  return token;
}
function destroySession(token) { if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token)); }
function purgeSessions() { db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now()); }

function setCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: cfg.COOKIE_SECURE, maxAge: cfg.SESSION_HOURS * 3600e3, path: '/'
  });
}
function clearCookie(res) { res.clearCookie(COOKIE, { path: '/' }); }

function auth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE];
  if (!token) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
  const user = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
                           WHERE s.token_hash=? AND s.expires_at>? AND u.active=1`).get(sha(token), Date.now());
  if (!user) { clearCookie(res); return res.status(401).json({ error: 'Sesi berakhir. Silakan login kembali.' }); }
  req.user = user;
  req.token = token;
  next();
}
const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Anda tidak memiliki akses ke fitur ini.' });

// Batasi percobaan login: 5 kali gagal per (IP + username) => kunci 10 menit
const attempts = new Map();
const MAX_FAIL = 5, LOCK_MS = 10 * 60e3;
function lockInfo(key) {
  const a = attempts.get(key);
  if (a && a.until && a.until > Date.now()) return Math.ceil((a.until - Date.now()) / 60e3);
  if (a && a.until && a.until <= Date.now()) attempts.delete(key);
  return 0;
}
function recordFail(key) {
  const a = attempts.get(key) || { n: 0, until: 0 };
  a.n += 1;
  if (a.n >= MAX_FAIL) { a.until = Date.now() + LOCK_MS; a.n = 0; }
  attempts.set(key, a);
}
function clearFails(key) { attempts.delete(key); }

function publicUser(u) {
  if (!u) return null;
  const pa = u.pa_id ? db.prepare('SELECT id,nama FROM users WHERE id=?').get(u.pa_id) : null;
  return {
    id: u.id, username: u.username, role: u.role, nama: u.nama, email: u.email, phone: u.phone,
    prodi: u.prodi, angkatan: u.angkatan, kuota: u.kuota, active: !!u.active, hasAvatar: !!u.avatar,
    pa, last_login: u.last_login, created_at: u.created_at
  };
}

function randomPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  const bytes = crypto.randomBytes(10);
  for (const b of bytes) s += abc[b % abc.length];
  return s + '#' + (crypto.randomInt(10, 99));
}

module.exports = {
  COOKIE, hashPassword, DUMMY_HASH, createSession, destroySession, purgeSessions, setCookie, clearCookie,
  auth, requireRole, lockInfo, recordFail, clearFails, publicUser, randomPassword, bcrypt
};
