// Admin: kelola akun. Hanya admin yang dapat membuat akun & mengatur password.
const express = require('express');
const { db, now } = require('../lib/db');
const A = require('../lib/auth');
const U = require('../lib/util');
const settings = require('../lib/settings');

const r = express.Router();
r.use(A.auth, A.requireRole('admin'));

const ROLES = ['mahasiswa', 'dosen', 'kaprodi', 'admin'];

r.get('/stats', (req, res) => {
  const c = role => db.prepare('SELECT COUNT(*) c FROM users WHERE role=? AND active=1').get(role).c;
  res.json({
    mahasiswa: c('mahasiswa'), dosen: c('dosen'), kaprodi: c('kaprodi'), admin: c('admin'),
    nonaktif: db.prepare('SELECT COUNT(*) c FROM users WHERE active=0').get().c,
    recent: db.prepare('SELECT id,username,nama,role,created_at FROM users ORDER BY id DESC LIMIT 6').all()
  });
});

r.get('/users', (req, res) => {
  const role = req.query.role && ROLES.includes(req.query.role) ? req.query.role : null;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 50) : '';
  const rows = db.prepare(`SELECT * FROM users WHERE (? IS NULL OR role=?) AND (?='' OR nama LIKE ? OR username LIKE ?)
                           ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'kaprodi' THEN 1 WHEN 'dosen' THEN 2 ELSE 3 END, nama`)
    .all(role, role, q, `%${q}%`, `%${q}%`);
  res.json({ items: rows.map(u => A.publicUser(u)) });
});

r.get('/dosen-options', (req, res) => {
  res.json({ items: db.prepare("SELECT id,nama FROM users WHERE role='dosen' AND active=1 ORDER BY nama").all() });
});

function readUserBody(b, { creating, existing }) {
  const role = creating ? U.oneOf(b.role, ROLES, 'Peran') : existing.role;
  const nama = U.str(b.nama, { min: 3, max: 100, label: 'Nama lengkap' });
  const email = U.email(b.email);
  const phone = U.phone(b.phone);
  const out = { role, nama, email: email || null, phone: phone || null, angkatan: null, pa_id: null, kuota: null };
  if (creating) {
    const username = U.str(b.username, { min: 3, max: 30, label: 'Username' });
    if (!/^[A-Za-z0-9._-]+$/.test(username)) throw U.httpError(400, 'Username hanya boleh huruf, angka, titik, strip, dan garis bawah.');
    out.username = username;
  }
  if (role === 'mahasiswa') {
    out.angkatan = U.str(b.angkatan, { max: 4, label: 'Angkatan' });
    if (!/^\d{4}$/.test(out.angkatan)) throw U.httpError(400, 'Angkatan harus 4 digit (contoh 2022).');
    const pa = db.prepare("SELECT id FROM users WHERE id=? AND role='dosen' AND active=1").get(U.intId(b.pa_id, 'Dosen PA'));
    if (!pa) throw U.httpError(400, 'Dosen PA tidak valid.');
    out.pa_id = pa.id;
  }
  if (role === 'dosen') {
    const k = Number(b.kuota ?? settings.get('kuota_default'));
    if (!Number.isInteger(k) || k < 1 || k > 30) throw U.httpError(400, 'Kuota bimbingan harus 1–30.');
    out.kuota = k;
  }
  return out;
}
function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 100) throw U.httpError(400, 'Password minimal 8 karakter.');
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw U.httpError(400, 'Password harus mengandung huruf dan angka.');
}

r.post('/users', (req, res) => {
  const d = readUserBody(req.body, { creating: true });
  if (db.prepare('SELECT 1 FROM users WHERE username=?').get(d.username)) throw U.httpError(409, 'Username sudah dipakai.');
  let password = req.body.password;
  if (password === undefined || password === '') password = A.randomPassword(); else checkPassword(password);
  const id = db.prepare(`INSERT INTO users(username,password_hash,role,nama,email,phone,prodi,angkatan,pa_id,kuota,active,created_at)
                         VALUES(?,?,?,?,?,?,?,?,?,?,1,?)`)
    .run(d.username, A.hashPassword(password), d.role, d.nama, d.email, d.phone, 'Teknologi Informasi', d.angkatan, d.pa_id, d.kuota, now()).lastInsertRowid;
  // password ditampilkan SEKALI agar admin bisa menyerahkannya ke pemilik akun
  res.status(201).json({ user: A.publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)), password });
});

r.put('/users/:id', (req, res) => {
  const id = U.intId(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!u) throw U.httpError(404, 'Akun tidak ditemukan.');
  const d = readUserBody(req.body, { creating: false, existing: u });
  db.prepare('UPDATE users SET nama=?,email=?,phone=?,angkatan=?,pa_id=?,kuota=? WHERE id=?')
    .run(d.nama, d.email, d.phone, d.angkatan, d.pa_id, d.kuota, id);
  res.json({ user: A.publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)) });
});

r.post('/users/:id/reset-password', (req, res) => {
  const id = U.intId(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!u) throw U.httpError(404, 'Akun tidak ditemukan.');
  let password = req.body.password;
  if (password === undefined || password === '') password = A.randomPassword(); else checkPassword(password);
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(A.hashPassword(password), id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); // paksa login ulang
  res.json({ password });
});

r.post('/users/:id/toggle-active', (req, res) => {
  const id = U.intId(req.params.id);
  if (id === req.user.id) throw U.httpError(400, 'Anda tidak dapat menonaktifkan akun sendiri.');
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!u) throw U.httpError(404, 'Akun tidak ditemukan.');
  const active = u.active ? 0 : 1;
  if (!active && u.role === 'dosen') {
    const n = db.prepare(`SELECT COUNT(*) c FROM thesis WHERE pembimbing_id=? AND status IN ('disetujui','seminar_diajukan','seminar_disetujui')`).get(id).c
      + db.prepare('SELECT COUNT(*) c FROM users WHERE pa_id=? AND active=1').get(id).c;
    if (n > 0) throw U.httpError(409, `Dosen ini masih terhubung dengan ${n} mahasiswa (PA/pembimbing). Pindahkan dulu sebelum menonaktifkan.`);
  }
  db.prepare('UPDATE users SET active=? WHERE id=?').run(active, id);
  if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  res.json({ active: !!active });
});

module.exports = r;
module.exports.settings = settings;
