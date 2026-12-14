const express = require('express');
const { db, now, ymd } = require('../lib/db');
const A = require('../lib/auth');
const U = require('../lib/util');
const W = require('../lib/workflow');
const settings = require('../lib/settings');
const { notify } = require('../lib/notify');

const r = express.Router();
r.use(A.auth, A.requireRole('kaprodi'));

function dosenLoads() {
  return db.prepare("SELECT id,nama,kuota FROM users WHERE role='dosen' AND active=1 ORDER BY nama").all().map(d => {
    const kuota = d.kuota || settings.get('kuota_default');
    const aktif = W.loadOf(d.id);
    return { id: d.id, nama: d.nama, kuota, aktif, sisa: Math.max(0, kuota - aktif), penuh: aktif >= kuota };
  });
}

r.get('/overview', (req, res) => {
  const students = db.prepare("SELECT * FROM users WHERE role='mahasiswa' AND active=1").all();
  const stage = { belum: 0, judul: 0, bimbingan: 0, seminar: 0, selesai: 0 };
  let risiko = 0;
  for (const s of students) {
    const t = W.activeThesis(s.id);
    stage[W.stageOf(t)]++;
    if (W.riskOf(t).risk) risiko++;
  }
  const c = (sql) => db.prepare(sql).get().c;
  const stats = {
    mahasiswa: students.length,
    menungguKaprodi: c("SELECT COUNT(*) c FROM thesis WHERE status='rekomendasi_pa'"),
    menungguPA: c("SELECT COUNT(*) c FROM thesis WHERE status='diajukan'"),
    bimbinganBulanIni: c(`SELECT COUNT(*) c FROM bimbingan WHERE status='selesai' AND tanggal>='${ymd().slice(0, 8)}01'`),
    seminar: stage.seminar, selesai: stage.selesai, risiko
  };
  const waiting = db.prepare(`SELECT t.id,t.judul,t.similarity,t.submitted_at,s.nama mahasiswa FROM thesis t JOIN users s ON s.id=t.student_id
      WHERE t.status='rekomendasi_pa' ORDER BY t.id LIMIT 5`).all();
  res.json({ stats, stage, dosen: dosenLoads(), waiting });
});

// ---------- judul & penetapan pembimbing ----------
r.get('/titles', (req, res) => {
  const items = db.prepare(`SELECT t.id,t.judul,t.deskripsi,t.status,t.similarity,t.similar_to,t.submitted_at,t.catatan_pa,t.catatan_kaprodi,t.pembimbing_id,
      s.nama mahasiswa,s.username nim,s.angkatan, pa.nama pa, p.nama pembimbing
      FROM thesis t JOIN users s ON s.id=t.student_id LEFT JOIN users pa ON pa.id=s.pa_id LEFT JOIN users p ON p.id=t.pembimbing_id
      ORDER BY CASE t.status WHEN 'rekomendasi_pa' THEN 0 WHEN 'diajukan' THEN 1 ELSE 2 END, t.id DESC LIMIT 300`).all()
    .map(x => ({ ...x, label: W.STATUS_LABEL[x.status] }));
  res.json({ items, dosen: dosenLoads() });
});

r.post('/titles/:id/decision', (req, res) => {
  const t = db.prepare('SELECT t.*, s.nama snama, s.pa_id FROM thesis t JOIN users s ON s.id=t.student_id WHERE t.id=?').get(U.intId(req.params.id));
  if (!t) throw U.httpError(404, 'Pengajuan judul tidak ditemukan.');
  const decision = U.oneOf(req.body.decision, ['setuju', 'tolak'], 'Keputusan');
  const catatan = U.text(req.body.catatan, { min: decision === 'tolak' ? 5 : 0, max: 600, label: 'Catatan', required: decision === 'tolak' });
  if (!['diajukan', 'rekomendasi_pa'].includes(t.status)) throw U.httpError(409, 'Judul ini sudah diputuskan.');
  if (decision === 'setuju') {
    const did = U.intId(req.body.pembimbing_id, 'Dosen pembimbing');
    const d = db.prepare("SELECT * FROM users WHERE id=? AND role='dosen' AND active=1").get(did);
    if (!d) throw U.httpError(400, 'Dosen pembimbing tidak valid.');
    const kuota = d.kuota || settings.get('kuota_default');
    if (W.loadOf(d.id) >= kuota) throw U.httpError(409, `Kuota bimbingan ${d.nama} sudah penuh (${kuota} mahasiswa). Pilih dosen lain.`);
    W.moveThesis(t, 'disetujui', { pembimbing_id: d.id, catatan_kaprodi: catatan || null, kaprodi_decided_at: now() });
    notify(t.student_id, { type: 'judul', title: 'Judul Anda telah disetujui', message: `Dosen pembimbing: ${d.nama}. Anda dapat mulai mengajukan bimbingan.`, link: '#/dashboard' });
    notify(d.id, { type: 'judul', title: 'Anda ditetapkan sebagai pembimbing', message: `${t.snama} · ${t.judul}`, link: '#/mahasiswa' });
    if (t.pa_id && t.pa_id !== d.id) notify(t.pa_id, { type: 'judul', title: 'Judul mahasiswa PA disetujui', message: `${t.snama} dibimbing oleh ${d.nama}.`, link: '#/mahasiswa' });
  } else {
    W.moveThesis(t, 'ditolak', { catatan_kaprodi: catatan, kaprodi_decided_at: now() });
    notify(t.student_id, { type: 'judul', title: 'Judul ditolak Kaprodi', message: catatan, link: '#/judul' });
  }
  res.json({ ok: true });
});

r.post('/thesis/:id/pembimbing', (req, res) => {
  const t = db.prepare('SELECT t.*, s.nama snama FROM thesis t JOIN users s ON s.id=t.student_id WHERE t.id=?').get(U.intId(req.params.id));
  if (!t || !['disetujui', 'seminar_diajukan', 'seminar_disetujui'].includes(t.status)) throw U.httpError(409, 'Pembimbing hanya dapat diganti pada judul yang sedang berjalan.');
  const d = db.prepare("SELECT * FROM users WHERE id=? AND role='dosen' AND active=1").get(U.intId(req.body.pembimbing_id, 'Dosen pembimbing'));
  if (!d) throw U.httpError(400, 'Dosen pembimbing tidak valid.');
  if (d.id === t.pembimbing_id) throw U.httpError(400, 'Dosen tersebut sudah menjadi pembimbing.');
  if (W.loadOf(d.id) >= (d.kuota || settings.get('kuota_default'))) throw U.httpError(409, `Kuota bimbingan ${d.nama} sudah penuh.`);
  const tx = db.transaction(() => {
    db.prepare('UPDATE thesis SET pembimbing_id=?, updated_at=? WHERE id=?').run(d.id, now(), t.id);
    // bimbingan yang belum berlangsung ikut dipindahkan
    db.prepare("UPDATE bimbingan SET dosen_id=? WHERE thesis_id=? AND status IN ('diajukan','dijadwalkan')").run(d.id, t.id);
  });
  tx();
  notify(t.student_id, { type: 'judul', title: 'Dosen pembimbing diganti', message: `Pembimbing baru: ${d.nama}.`, link: '#/dashboard' });
  notify(d.id, { type: 'judul', title: 'Anda ditetapkan sebagai pembimbing', message: t.snama, link: '#/mahasiswa' });
  if (t.pembimbing_id) notify(t.pembimbing_id, { type: 'judul', title: 'Pembimbing mahasiswa dialihkan', message: `${t.snama} dialihkan ke ${d.nama}.`, link: '#/mahasiswa' });
  res.json({ ok: true });
});

r.post('/thesis/:id/selesai', (req, res) => {
  const t = db.prepare('SELECT t.*, s.nama snama FROM thesis t JOIN users s ON s.id=t.student_id WHERE t.id=?').get(U.intId(req.params.id));
  if (!t) throw U.httpError(404, 'Data tidak ditemukan.');
  W.moveThesis(t, 'selesai', { completed_at: now() });
  notify(t.student_id, { type: 'selesai', title: 'Tugas akhir dinyatakan selesai', message: 'Selamat! Tugas akhir Anda telah diselesaikan.', link: '#/dashboard' });
  if (t.pembimbing_id) notify(t.pembimbing_id, { type: 'selesai', title: 'Tugas akhir mahasiswa selesai', message: t.snama, link: '#/mahasiswa' });
  res.json({ ok: true });
});

// ---------- pemantauan ----------
r.get('/monitoring', (req, res) => {
  const students = db.prepare("SELECT * FROM users WHERE role='mahasiswa' AND active=1 ORDER BY nama").all();
  res.json({ items: students.map(W.summarize), dosen: dosenLoads() });
});

r.get('/dosen', (req, res) => {
  const list = dosenLoads();
  for (const d of list) {
    d.mahasiswa = db.prepare(`SELECT s.nama, t.status FROM thesis t JOIN users s ON s.id=t.student_id
        WHERE t.pembimbing_id=? AND t.status IN ('disetujui','seminar_diajukan','seminar_disetujui') ORDER BY s.nama`).all(d.id)
      .map(x => ({ nama: x.nama, label: W.STATUS_LABEL[x.status] }));
  }
  res.json({ items: list });
});

// ---------- parameter alur ----------
r.get('/settings', (req, res) => res.json({ settings: settings.all() }));
r.put('/settings', (req, res) => {
  const out = settings.update(req.body || {});
  if (out.errors) throw U.httpError(400, out.errors.join(' '));
  res.json(out);
});

module.exports = r;
