// Dosen PA / pembimbing
const express = require('express');
const { db, now, ymd, addDays } = require('../lib/db');
const A = require('../lib/auth');
const U = require('../lib/util');
const W = require('../lib/workflow');
const settings = require('../lib/settings');
const { notify, kaprodiIds } = require('../lib/notify');

const r = express.Router();
r.use(A.auth, A.requireRole('dosen'));

const nowHHMM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

// ---------- ringkasan ----------
r.get('/overview', (req, res) => {
  const me = req.user;
  const c = (sql, ...a) => db.prepare(sql).get(...a).c;
  const today = ymd();
  const stats = {
    judulMenunggu: c(`SELECT COUNT(*) c FROM thesis t JOIN users s ON s.id=t.student_id WHERE s.pa_id=? AND t.status='diajukan'`, me.id),
    seminarMenunggu: c("SELECT COUNT(*) c FROM thesis WHERE pembimbing_id=? AND status='seminar_diajukan'", me.id),
    bimbinganTotal: c("SELECT COUNT(*) c FROM bimbingan WHERE dosen_id=? AND status!='dibatalkan'", me.id),
    bimbinganPerlu: c("SELECT COUNT(*) c FROM bimbingan WHERE dosen_id=? AND status='diajukan'", me.id),
    revisiPeriksa: c("SELECT COUNT(*) c FROM documents d JOIN thesis t ON t.id=d.thesis_id WHERE t.pembimbing_id=? AND d.status='menunggu'", me.id),
    mahasiswa: c(`SELECT COUNT(DISTINCT s.id) c FROM users s LEFT JOIN thesis t ON t.student_id=s.id AND t.pembimbing_id=?
                  WHERE s.role='mahasiswa' AND s.active=1 AND (s.pa_id=? OR t.id IS NOT NULL)`, me.id, me.id),
    kuota: me.kuota, beban: W.loadOf(me.id)
  };
  const recent = db.prepare(`SELECT b.id,b.tanggal,b.jam,b.materi,b.status,s.nama mahasiswa FROM bimbingan b JOIN users s ON s.id=b.student_id
      WHERE b.dosen_id=? AND b.status!='dibatalkan' ORDER BY b.tanggal DESC, b.jam DESC LIMIT 5`).all(me.id);
  const agenda = db.prepare(`SELECT b.id,b.tanggal,b.jam,b.materi,s.nama mahasiswa FROM bimbingan b JOIN users s ON s.id=b.student_id
      WHERE b.dosen_id=? AND b.status='dijadwalkan' AND b.tanggal>=? ORDER BY b.tanggal,b.jam LIMIT 6`).all(me.id, today);
  res.json({ stats, recent, agenda, today });
});

// ---------- mahasiswa ----------
r.get('/students', (req, res) => {
  const me = req.user;
  const rows = db.prepare(`SELECT DISTINCT s.* FROM users s LEFT JOIN thesis t ON t.student_id=s.id AND t.pembimbing_id=?
      WHERE s.role='mahasiswa' AND s.active=1 AND (s.pa_id=? OR t.id IS NOT NULL) ORDER BY s.nama`).all(me.id, me.id);
  const items = rows.map(s => {
    const sum = W.summarize(s);
    return { ...sum, sebagai: [s.pa_id === me.id ? 'Dosen PA' : null, sum.pembimbing && sum.pembimbing.id === me.id ? 'Pembimbing' : null].filter(Boolean) };
  });
  res.json({ items });
});

// ---------- persetujuan judul (sebagai Dosen PA) ----------
r.get('/titles', (req, res) => {
  const items = db.prepare(`SELECT t.id,t.judul,t.deskripsi,t.status,t.similarity,t.similar_to,t.submitted_at,t.catatan_pa,s.nama mahasiswa,s.username nim,s.angkatan
      FROM thesis t JOIN users s ON s.id=t.student_id WHERE s.pa_id=? ORDER BY (t.status='diajukan') DESC, t.id DESC`).all(req.user.id)
    .map(x => ({ ...x, label: W.STATUS_LABEL[x.status] }));
  res.json({ items });
});

r.post('/titles/:id/decision', (req, res) => {
  const me = req.user;
  const t = db.prepare(`SELECT t.*, s.nama snama, s.pa_id FROM thesis t JOIN users s ON s.id=t.student_id WHERE t.id=?`).get(U.intId(req.params.id));
  if (!t || t.pa_id !== me.id) throw U.httpError(404, 'Pengajuan judul tidak ditemukan.');
  if (t.status !== 'diajukan') throw U.httpError(409, 'Judul ini sudah diputuskan oleh Dosen PA.');
  const decision = U.oneOf(req.body.decision, ['setuju', 'tolak'], 'Keputusan');
  const catatan = U.text(req.body.catatan, { min: decision === 'tolak' ? 5 : 0, max: 600, label: 'Catatan', required: decision === 'tolak' });
  if (decision === 'setuju') {
    W.moveThesis(t, 'rekomendasi_pa', { catatan_pa: catatan || null, pa_decided_at: now() });
    notify(t.student_id, { type: 'judul', title: 'Judul direkomendasikan Dosen PA', message: 'Menunggu penetapan pembimbing oleh Kaprodi.', link: '#/judul' });
    for (const k of kaprodiIds()) notify(k, { type: 'judul', title: 'Judul menunggu penetapan pembimbing', message: `${t.snama}: ${t.judul}`, link: '#/persetujuan', refKey: `judul:${t.id}:kap` });
  } else {
    W.moveThesis(t, 'ditolak', { catatan_pa: catatan, pa_decided_at: now() });
    notify(t.student_id, { type: 'judul', title: 'Judul ditolak Dosen PA', message: catatan, link: '#/judul' });
  }
  res.json({ ok: true });
});

// ---------- bimbingan ----------
r.get('/bimbingan', (req, res) => {
  const items = db.prepare(`SELECT b.id,b.tanggal,b.jam,b.materi,b.catatan_mhs,b.catatan_dosen,b.status,s.nama mahasiswa,s.username nim,t.judul
      FROM bimbingan b JOIN users s ON s.id=b.student_id JOIN thesis t ON t.id=b.thesis_id
      WHERE b.dosen_id=? ORDER BY b.tanggal DESC, b.jam DESC, b.id DESC LIMIT 300`).all(req.user.id);
  res.json({ items, today: ymd() });
});

r.post('/bimbingan/:id', (req, res) => {
  const me = req.user;
  const b = db.prepare('SELECT * FROM bimbingan WHERE id=? AND dosen_id=?').get(U.intId(req.params.id), me.id);
  if (!b) throw U.httpError(404, 'Data bimbingan tidak ditemukan.');
  const action = U.oneOf(req.body.action, ['jadwalkan', 'selesai', 'batal'], 'Aksi');
  const to = { jadwalkan: 'dijadwalkan', selesai: 'selesai', batal: 'dibatalkan' }[action];
  if (!W.canBimTransition(b.status, to)) throw U.httpError(409, `Status bimbingan tidak dapat diubah dari "${b.status}" ke "${to}".`);

  if (action === 'jadwalkan') {
    const tanggal = req.body.tanggal ? U.dateStr(req.body.tanggal) : b.tanggal;
    const jam = req.body.jam ? U.timeStr(req.body.jam) : b.jam;
    if (!U.slotList().includes(jam)) throw U.httpError(400, 'Jam di luar jam bimbingan (08.00–16.00).');
    if (tanggal < ymd() || (tanggal === ymd() && jam <= nowHHMM())) throw U.httpError(400, 'Waktu bimbingan tidak boleh di masa lalu.');
    if (U.isSunday(tanggal)) throw U.httpError(400, 'Bimbingan tidak dapat dijadwalkan pada hari Minggu.');
    const clash = db.prepare("SELECT jam FROM bimbingan WHERE dosen_id=? AND tanggal=? AND status='dijadwalkan' AND id!=?").all(me.id, tanggal, b.id);
    if (clash.some(x => U.overlap(x.jam, jam))) throw U.httpError(409, 'Bentrok dengan jadwal bimbingan lain pada jam tersebut.');
    const sClash = db.prepare("SELECT jam FROM bimbingan WHERE student_id=? AND tanggal=? AND status IN ('diajukan','dijadwalkan') AND id!=?").all(b.student_id, tanggal, b.id);
    if (sClash.some(x => U.overlap(x.jam, jam))) throw U.httpError(409, 'Mahasiswa sudah memiliki bimbingan lain pada jam tersebut.');
    const changed = tanggal !== b.tanggal || jam !== b.jam;
    db.prepare("UPDATE bimbingan SET status='dijadwalkan', tanggal=?, jam=?, updated_at=? WHERE id=?").run(tanggal, jam, now(), b.id);
    notify(b.student_id, {
      type: 'bimbingan', title: changed ? 'Jadwal bimbingan diubah' : 'Bimbingan dijadwalkan',
      message: `${tanggal} pukul ${jam} · ${b.materi}`, link: '#/bimbingan', refKey: `bim:${b.id}:sched:${tanggal}${jam}`
    });
  } else if (action === 'selesai') {
    const catatan = U.text(req.body.catatan, { min: 5, max: 1000, label: 'Catatan dosen' });
    if (b.tanggal > ymd()) throw U.httpError(409, 'Bimbingan yang belum berlangsung belum dapat ditandai selesai.');
    db.prepare("UPDATE bimbingan SET status='selesai', catatan_dosen=?, updated_at=? WHERE id=?").run(catatan, now(), b.id);
    notify(b.student_id, { type: 'bimbingan', title: 'Dosen memberikan catatan bimbingan', message: catatan.slice(0, 140), link: '#/bimbingan', refKey: `bim:${b.id}:done` });
  } else {
    const catatan = U.text(req.body.catatan, { max: 400, label: 'Alasan', required: false });
    db.prepare("UPDATE bimbingan SET status='dibatalkan', catatan_dosen=?, updated_at=? WHERE id=?").run(catatan || null, now(), b.id);
    notify(b.student_id, { type: 'bimbingan', title: 'Bimbingan dibatalkan dosen', message: catatan || `${b.tanggal} ${b.jam}`, link: '#/bimbingan', refKey: `bim:${b.id}:dbatal` });
  }
  res.json({ ok: true });
});

// ---------- dokumen & revisi ----------
r.get('/documents', (req, res) => {
  const items = db.prepare(`SELECT d.id,d.jenis,d.version,d.parent_id,d.original_name,d.size,d.keterangan,d.status,d.catatan,d.uploaded_at,d.reviewed_at,
      s.nama mahasiswa,s.username nim FROM documents d JOIN thesis t ON t.id=d.thesis_id JOIN users s ON s.id=d.student_id
      WHERE t.pembimbing_id=? ORDER BY (d.status='menunggu') DESC, d.id DESC LIMIT 300`).all(req.user.id);
  const revs = db.prepare(`SELECT r.id,r.document_id,r.bagian,r.catatan,r.tenggat,r.status FROM revisions r WHERE r.dosen_id=?`).all(req.user.id);
  for (const d of items) d.revisi = revs.filter(x => x.document_id === d.id);
  res.json({ items });
});

r.post('/documents/:id/review', (req, res) => {
  const me = req.user;
  const d = db.prepare(`SELECT d.*, t.pembimbing_id FROM documents d JOIN thesis t ON t.id=d.thesis_id WHERE d.id=?`).get(U.intId(req.params.id));
  if (!d || d.pembimbing_id !== me.id) throw U.httpError(404, 'Dokumen tidak ditemukan.');
  if (d.status !== 'menunggu') throw U.httpError(409, 'Dokumen ini sudah direview.');
  const decision = U.oneOf(req.body.decision, ['valid', 'revisi'], 'Keputusan');
  const catatan = U.text(req.body.catatan, { max: 800, label: 'Catatan', required: false });

  const tx = db.transaction(() => {
    if (decision === 'valid') {
      db.prepare("UPDATE documents SET status='valid', catatan=?, reviewed_by=?, reviewed_at=? WHERE id=?").run(catatan || null, me.id, now(), d.id);
      if (d.parent_id) db.prepare("UPDATE revisions SET status='selesai' WHERE document_id=? AND status='dikirim'").run(d.parent_id);
    } else {
      const items = Array.isArray(req.body.items) ? req.body.items : [];
      if (!items.length) throw U.httpError(400, 'Tambahkan minimal satu catatan revisi.');
      if (items.length > 12) throw U.httpError(400, 'Maksimal 12 catatan revisi per dokumen.');
      const tenggat = req.body.tenggat ? U.dateStr(req.body.tenggat, 'Tenggat') : addDays(ymd(), settings.get('revisi_hari'));
      if (tenggat < ymd()) throw U.httpError(400, 'Tenggat revisi tidak boleh di masa lalu.');
      db.prepare("UPDATE documents SET status='revisi', catatan=?, reviewed_by=?, reviewed_at=? WHERE id=?").run(catatan || null, me.id, now(), d.id);
      if (d.parent_id) db.prepare("UPDATE revisions SET status='selesai' WHERE document_id=? AND status='dikirim'").run(d.parent_id);
      const ins = db.prepare(`INSERT INTO revisions(document_id,thesis_id,student_id,dosen_id,bagian,catatan,tenggat,status,created_at)
                              VALUES(?,?,?,?,?,?,?,'terbuka',?)`);
      for (const it of items) {
        ins.run(d.id, d.thesis_id, d.student_id, me.id, U.str(it && it.bagian, { max: 80, label: 'Bagian', required: false }) || null,
          U.text(it && it.catatan, { min: 3, max: 800, label: 'Catatan revisi' }), tenggat, now());
      }
    }
  });
  tx();
  if (decision === 'valid') {
    notify(d.student_id, { type: 'dokumen', title: 'Dokumen Anda telah diverifikasi', message: `${d.jenis} (v${d.version}) dinyatakan valid.`, link: '#/berkas', refKey: `doc:${d.id}:rev` });
  } else {
    notify(d.student_id, { type: 'revisi', title: 'Dosen memberikan catatan revisi', message: `${d.jenis} (v${d.version}) perlu diperbaiki.`, link: '#/revisi', refKey: `doc:${d.id}:rev` });
  }
  res.json({ ok: true });
});

// ---------- seminar (sebagai pembimbing) ----------
r.get('/seminar', (req, res) => {
  const items = db.prepare(`SELECT t.id,t.judul,t.status,t.seminar_requested_at,t.seminar_date,t.seminar_time,t.seminar_note,s.nama mahasiswa,s.username nim
      FROM thesis t JOIN users s ON s.id=t.student_id WHERE t.pembimbing_id=? AND t.status IN ('seminar_diajukan','seminar_disetujui','selesai')
      ORDER BY (t.status='seminar_diajukan') DESC, t.seminar_requested_at DESC`).all(req.user.id)
    .map(x => ({ ...x, label: W.STATUS_LABEL[x.status] }));
  res.json({ items });
});

r.post('/seminar/:thesisId', (req, res) => {
  const me = req.user;
  const t = db.prepare('SELECT t.*, s.nama snama FROM thesis t JOIN users s ON s.id=t.student_id WHERE t.id=? AND t.pembimbing_id=?').get(U.intId(req.params.thesisId), me.id);
  if (!t) throw U.httpError(404, 'Pengajuan seminar tidak ditemukan.');
  const decision = U.oneOf(req.body.decision, ['setuju', 'tolak'], 'Keputusan');
  if (decision === 'setuju') {
    const tanggal = U.dateStr(req.body.tanggal, 'Tanggal seminar');
    const jam = U.timeStr(req.body.jam, 'Jam seminar');
    if (tanggal < ymd()) throw U.httpError(400, 'Tanggal seminar tidak boleh di masa lalu.');
    const catatan = U.text(req.body.catatan, { max: 400, label: 'Catatan', required: false });
    W.moveThesis(t, 'seminar_disetujui', { seminar_date: tanggal, seminar_time: jam, seminar_note: catatan || null });
    notify(t.student_id, { type: 'seminar', title: 'Seminar disetujui', message: `Jadwal seminar: ${tanggal} pukul ${jam}.`, link: '#/dashboard' });
    for (const k of kaprodiIds()) notify(k, { type: 'seminar', title: 'Seminar disetujui pembimbing', message: `${t.snama} · ${tanggal} ${jam}`, link: '#/monitoring' });
  } else {
    const catatan = U.text(req.body.catatan, { min: 5, max: 400, label: 'Alasan penolakan' });
    W.moveThesis(t, 'disetujui', { seminar_note: catatan });
    notify(t.student_id, { type: 'seminar', title: 'Pengajuan seminar belum disetujui', message: catatan, link: '#/dashboard' });
  }
  res.json({ ok: true });
});

module.exports = r;
