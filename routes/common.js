// Login/logout, profil, notifikasi, pengumuman, unduh berkas (semua peran)
const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, now } = require('../lib/db');
const A = require('../lib/auth');
const U = require('../lib/util');
const { unreadCount, notifyMany } = require('../lib/notify');
const settings = require('../lib/settings');

const r = express.Router();

// ---------- login ----------
r.post('/auth/login', async (req, res) => {
  const username = U.str(req.body.username, { max: 40, label: 'Username' });
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const role = U.oneOf(req.body.role, ['mahasiswa', 'dosen', 'kaprodi', 'admin'], 'Peran');
  if (!password || password.length > 200) throw U.httpError(400, 'Password wajib diisi.');

  const key = `${req.ip}|${username.toLowerCase()}`;
  const locked = A.lockInfo(key);
  if (locked) throw U.httpError(429, `Terlalu banyak percobaan gagal. Coba lagi dalam ${locked} menit.`);

  const user = db.prepare('SELECT * FROM users WHERE username=?').get(username);
  const ok = await A.bcrypt.compare(password, user ? user.password_hash : A.DUMMY_HASH);
  if (!user || !ok || user.role !== role) {
    A.recordFail(key);
    throw U.httpError(401, 'Username, password, atau peran tidak sesuai.');
  }
  if (!user.active) throw U.httpError(403, 'Akun Anda dinonaktifkan. Hubungi admin.');

  A.clearFails(key);
  db.prepare('UPDATE users SET last_login=? WHERE id=?').run(now(), user.id);
  A.setCookie(res, A.createSession(user.id));
  res.json({ user: A.publicUser(user) });
});

r.post('/auth/logout', (req, res) => {
  A.destroySession(req.cookies && req.cookies[A.COOKIE]);
  A.clearCookie(res);
  res.json({ ok: true });
});

// ---------- semua rute di bawah wajib login ----------
r.use(A.auth);

r.get('/me', (req, res) => {
  res.json({ user: A.publicUser(req.user), unread: unreadCount(req.user.id) });
});

r.put('/me', (req, res) => {
  const nama = U.str(req.body.nama, { min: 3, max: 100, label: 'Nama' });
  const email = U.email(req.body.email);
  const phone = U.phone(req.body.phone);
  db.prepare('UPDATE users SET nama=?, email=?, phone=? WHERE id=?').run(nama, email || null, phone || null, req.user.id);
  res.json({ user: A.publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)) });
});

r.post('/me/password', async (req, res) => {
  const cur = typeof req.body.current === 'string' ? req.body.current : '';
  const next = typeof req.body.next === 'string' ? req.body.next : '';
  if (!(await A.bcrypt.compare(cur, req.user.password_hash))) throw U.httpError(400, 'Password saat ini salah.');
  if (next.length < 8 || next.length > 100) throw U.httpError(400, 'Password baru minimal 8 karakter.');
  if (!/[A-Za-z]/.test(next) || !/\d/.test(next)) throw U.httpError(400, 'Password baru harus mengandung huruf dan angka.');
  if (next === cur) throw U.httpError(400, 'Password baru harus berbeda dari password lama.');
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(A.hashPassword(next), req.user.id);
  // akhiri sesi lain, pertahankan sesi ini
  const crypto = require('crypto');
  const keep = crypto.createHash('sha256').update(req.token).digest('hex');
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash!=?').run(req.user.id, keep);
  res.json({ ok: true });
});

r.post('/me/avatar', (req, res, next) => {
  U.avatarUpload.single('foto')(req, res, err => {
    if (err) return next(err.status ? err : U.httpError(400, err.code === 'LIMIT_FILE_SIZE' ? 'Ukuran foto maksimal 1 MB.' : 'Gagal mengunggah foto.'));
    if (!req.file) return next(U.httpError(400, 'Pilih foto terlebih dahulu.'));
    const kind = U.sniff(req.file.path);
    if (!['png', 'jpg', 'webp'].includes(kind)) { U.safeUnlink(req.file.path); return next(U.httpError(400, 'Isi berkas bukan gambar yang valid.')); }
    if (req.user.avatar) U.safeUnlink(path.join(U.avatarDir, req.user.avatar));
    db.prepare('UPDATE users SET avatar=? WHERE id=?').run(req.file.filename, req.user.id);
    res.json({ ok: true });
  });
});

r.get('/users/:id/avatar', (req, res) => {
  const u = db.prepare('SELECT avatar FROM users WHERE id=?').get(U.intId(req.params.id));
  if (!u || !u.avatar) return res.status(404).end();
  const file = path.join(U.avatarDir, path.basename(u.avatar));
  if (!fs.existsSync(file)) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=300');
  res.type(path.extname(file)).sendFile(file);
});

// ---------- notifikasi ----------
r.get('/notifications', (req, res) => {
  const items = db.prepare('SELECT id,type,title,message,link,is_read,created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.id);
  res.json({ items, unread: unreadCount(req.user.id) });
});
r.post('/notifications/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET is_read=1 WHERE user_id=?').run(req.user.id);
  res.json({ ok: true });
});
r.post('/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?').run(U.intId(req.params.id), req.user.id);
  res.json({ ok: true, unread: unreadCount(req.user.id) });
});

// ---------- pengumuman ----------
r.get('/announcements', (req, res) => {
  const items = db.prepare(`SELECT a.id,a.title,a.body,a.event_date,a.created_at,u.nama AS oleh
                            FROM announcements a JOIN users u ON u.id=a.created_by ORDER BY a.id DESC LIMIT 50`).all();
  res.json({ items });
});
r.post('/announcements', A.requireRole('kaprodi', 'admin'), (req, res) => {
  const title = U.str(req.body.title, { min: 5, max: 120, label: 'Judul pengumuman' });
  const body = U.text(req.body.body, { max: 800, label: 'Isi', required: false });
  const event_date = req.body.event_date ? U.dateStr(req.body.event_date, 'Tanggal kegiatan') : null;
  const id = db.prepare('INSERT INTO announcements(title,body,event_date,created_by,created_at) VALUES(?,?,?,?,?)')
    .run(title, body, event_date, req.user.id, now()).lastInsertRowid;
  const ids = db.prepare("SELECT id FROM users WHERE role IN ('mahasiswa','dosen') AND active=1").all().map(x => x.id);
  notifyMany(ids, { type: 'pengumuman', title: `Pengumuman: ${title}`, message: body.slice(0, 140), link: '#/dashboard' });
  res.status(201).json({ id });
});
r.delete('/announcements/:id', A.requireRole('kaprodi', 'admin'), (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id=?').run(U.intId(req.params.id));
  res.json({ ok: true });
});

// ---------- unduh berkas (hanya pihak terkait) ----------
r.get('/documents/:id/download', (req, res) => {
  const d = db.prepare(`SELECT d.*, t.pembimbing_id, u.pa_id FROM documents d
                        JOIN thesis t ON t.id=d.thesis_id JOIN users u ON u.id=d.student_id WHERE d.id=?`).get(U.intId(req.params.id));
  if (!d) throw U.httpError(404, 'Berkas tidak ditemukan.');
  const me = req.user;
  const allowed = me.id === d.student_id || me.id === d.pembimbing_id || me.id === d.pa_id || me.role === 'kaprodi';
  if (!allowed) throw U.httpError(403, 'Anda tidak berhak mengunduh berkas ini.');
  const file = path.join(U.uploadDir, path.basename(d.stored_name));
  if (!fs.existsSync(file)) throw U.httpError(404, 'File sudah tidak tersedia di server.');
  res.download(file, d.original_name);
});

// parameter alur (dibaca semua peran agar UI menampilkan batas yang sama)
r.get('/settings', (req, res) => res.json({ settings: settings.all(), upload: { maxMb: require('../lib/config').MAX_UPLOAD_MB, types: ['PDF', 'DOC', 'DOCX'] } }));

module.exports = r;
