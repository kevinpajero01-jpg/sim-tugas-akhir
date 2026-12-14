const express = require('express');
const path = require('path');
const { db, now, ymd } = require('../lib/db');
const A = require('../lib/auth');
const U = require('../lib/util');
const W = require('../lib/workflow');
const S = require('../lib/similarity');
const settings = require('../lib/settings');
const { notify, notifyMany, kaprodiIds } = require('../lib/notify');

const r = express.Router();
r.use(A.auth, A.requireRole('mahasiswa'));

const JENIS = ['Proposal', 'Bab I - Pendahuluan', 'Bab II - Tinjauan Pustaka', 'Bab III - Metode Penelitian',
  'Bab IV - Hasil dan Pembahasan', 'Bab V - Penutup', 'Naskah Lengkap', 'Lampiran', 'Lainnya'];

const nowHHMM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

function seminarReadiness(t, st) {
  const min = settings.get('min_bimbingan');
  const reasons = [];
  if (!t || t.status !== 'disetujui') reasons.push('Judul harus sudah disetujui dan berstatus Dalam Bimbingan.');
  if (st.bimbinganSelesai < min) reasons.push(`Bimbingan selesai baru ${st.bimbinganSelesai} dari minimal ${min}.`);
  if (st.dokumenValid < 1) reasons.push('Belum ada dokumen yang divalidasi dosen pembimbing.');
  if (st.revisiTerbuka > 0) reasons.push(`Masih ada ${st.revisiTerbuka} catatan revisi yang belum diselesaikan.`);
  return { ok: reasons.length === 0, reasons };
}

// ---------- ringkasan dashboard ----------
r.get('/overview', (req, res) => {
  const me = req.user;
  const t = W.activeThesis(me.id);
  const st = W.studentStats(me.id, t && t.id);
  const pr = W.progressOf(t, st);
  const pembimbing = t && t.pembimbing_id ? db.prepare('SELECT id,nama FROM users WHERE id=?').get(t.pembimbing_id) : null;
  const next = t ? db.prepare(`SELECT b.*, u.nama dosen FROM bimbingan b JOIN users u ON u.id=b.dosen_id
      WHERE b.student_id=? AND b.status IN ('diajukan','dijadwalkan') AND b.tanggal>=? ORDER BY b.tanggal,b.jam LIMIT 1`).get(me.id, ymd()) : null;
  const catatan = t ? db.prepare(`SELECT b.catatan_dosen teks, b.tanggal, u.nama dosen FROM bimbingan b JOIN users u ON u.id=b.dosen_id
      WHERE b.thesis_id=? AND b.status='selesai' AND b.catatan_dosen IS NOT NULL ORDER BY b.tanggal DESC, b.id DESC LIMIT 1`).get(t.id) : null;
  const pengumuman = db.prepare(`SELECT a.id,a.title,a.body,a.event_date,a.created_at FROM announcements a ORDER BY a.id DESC LIMIT 1`).get() || null;
  const thesisCount = db.prepare('SELECT COUNT(*) c FROM thesis WHERE student_id=?').get(me.id).c;
  res.json({
    thesis: t && { id: t.id, judul: t.judul, status: t.status, label: W.STATUS_LABEL[t.status], seminar_date: t.seminar_date, seminar_time: t.seminar_time, catatan_kaprodi: t.catatan_kaprodi, catatan_pa: t.catatan_pa },
    thesisCount, pembimbing, pa: me.pa_id ? db.prepare('SELECT id,nama FROM users WHERE id=?').get(me.pa_id) : null,
    stats: st, progress: pr, next, catatan, pengumuman, risk: W.riskOf(t),
    seminar: seminarReadiness(t, st), minBimbingan: settings.get('min_bimbingan')
  });
});

// ---------- judul ----------
r.get('/thesis', (req, res) => {
  const items = db.prepare(`SELECT t.id,t.judul,t.deskripsi,t.status,t.catatan_pa,t.catatan_kaprodi,t.similarity,t.similar_to,t.submitted_at,
      t.pa_decided_at,t.kaprodi_decided_at, p.nama pembimbing FROM thesis t LEFT JOIN users p ON p.id=t.pembimbing_id
      WHERE t.student_id=? ORDER BY t.id DESC`).all(req.user.id)
    .map(x => ({ ...x, label: W.STATUS_LABEL[x.status] }));
  const active = W.activeThesis(req.user.id);
  res.json({ items, canSubmit: !active || active.status === 'ditolak' });
});

r.post('/thesis/check', (req, res) => {
  const judul = U.str(req.body.judul, { min: 5, max: 250, label: 'Judul' });
  const similar = S.findSimilar(judul, req.user.id);
  const max = similar.length ? similar[0].score : 0;
  res.json({ similar, max, level: S.level(max), warn: settings.get('sim_warn'), block: settings.get('sim_block') });
});

r.post('/thesis', (req, res) => {
  const me = req.user;
  const active = W.activeThesis(me.id);
  if (active && active.status !== 'ditolak') throw U.httpError(409, 'Anda sudah memiliki judul yang sedang diproses atau disetujui.');
  const judul = U.str(req.body.judul, { min: 15, max: 250, label: 'Judul tugas akhir' });
  const deskripsi = U.text(req.body.deskripsi, { min: 20, max: 1500, label: 'Deskripsi singkat' });
  if (!me.pa_id) throw U.httpError(409, 'Akun Anda belum memiliki Dosen PA. Hubungi admin.');

  const similar = S.findSimilar(judul, me.id);
  const max = similar.length ? similar[0].score : 0;
  if (S.level(max) === 'blok') {
    const e = U.httpError(422, `Judul terlalu mirip (${max}%) dengan judul yang sudah ada. Ubah fokus atau objek penelitian Anda.`);
    e.extra = { similar, max };
    throw e;
  }
  const id = db.prepare(`INSERT INTO thesis(student_id,judul,deskripsi,status,similarity,similar_to,submitted_at,updated_at)
                         VALUES(?,?,?,?,?,?,?,?)`)
    .run(me.id, judul, deskripsi, 'diajukan', max, similar[0] ? similar[0].judul : null, now(), now()).lastInsertRowid;
  notify(me.pa_id, { type: 'judul', title: 'Pengajuan judul baru', message: `${me.nama} mengajukan judul: ${judul}`, link: '#/persetujuan', refKey: `judul:${id}:pa` });
  res.status(201).json({ id, similar, max, level: S.level(max) });
});

// ---------- bimbingan ----------
function dosenBusy(dosenId, tanggal, excludeId = 0) {
  return db.prepare(`SELECT jam FROM bimbingan WHERE dosen_id=? AND tanggal=? AND status='dijadwalkan' AND id!=?`).all(dosenId, tanggal, excludeId).map(x => x.jam);
}
function studentBusy(studentId, tanggal, excludeId = 0) {
  return db.prepare(`SELECT jam FROM bimbingan WHERE student_id=? AND tanggal=? AND status IN ('diajukan','dijadwalkan') AND id!=?`).all(studentId, tanggal, excludeId).map(x => x.jam);
}

r.get('/slots', (req, res) => {
  const tanggal = U.dateStr(req.query.tanggal);
  const t = W.activeThesis(req.user.id);
  if (!t || !t.pembimbing_id) throw U.httpError(409, 'Pembimbing belum ditetapkan.');
  const dBusy = dosenBusy(t.pembimbing_id, tanggal), sBusy = studentBusy(req.user.id, tanggal);
  const today = ymd();
  const slots = U.slotList().map(jam => {
    let reason = null;
    if (tanggal < today || (tanggal === today && jam <= nowHHMM())) reason = 'lewat';
    else if (U.isSunday(tanggal)) reason = 'libur';
    else if (dBusy.some(b => U.overlap(b, jam))) reason = 'dosen';
    else if (sBusy.some(b => U.overlap(b, jam))) reason = 'anda';
    return { jam, busy: !!reason, reason };
  });
  res.json({ slots });
});

r.get('/bimbingan', (req, res) => {
  const items = db.prepare(`SELECT b.id,b.tanggal,b.jam,b.materi,b.catatan_mhs,b.catatan_dosen,b.status,u.nama dosen
      FROM bimbingan b JOIN users u ON u.id=b.dosen_id WHERE b.student_id=? ORDER BY b.tanggal DESC, b.jam DESC, b.id DESC`).all(req.user.id);
  const t = W.activeThesis(req.user.id);
  res.json({ items, canRequest: !!t && t.status === 'disetujui', pembimbing: t && t.pembimbing_id ? db.prepare('SELECT nama FROM users WHERE id=?').get(t.pembimbing_id).nama : null });
});

r.post('/bimbingan', (req, res) => {
  const me = req.user;
  const t = W.activeThesis(me.id);
  if (!t || t.status !== 'disetujui') throw U.httpError(409, 'Bimbingan hanya dapat diajukan setelah judul disetujui dan pembimbing ditetapkan.');
  const tanggal = U.dateStr(req.body.tanggal);
  const jam = U.timeStr(req.body.jam);
  const materi = U.str(req.body.materi, { min: 5, max: 150, label: 'Materi bimbingan' });
  const catatan = U.text(req.body.catatan_mhs, { max: 800, label: 'Catatan', required: false });
  if (!U.slotList().includes(jam)) throw U.httpError(400, 'Jam di luar jam bimbingan (08.00–16.00).');
  if (tanggal < ymd() || (tanggal === ymd() && jam <= nowHHMM())) throw U.httpError(400, 'Waktu bimbingan tidak boleh di masa lalu.');
  if (U.isSunday(tanggal)) throw U.httpError(400, 'Bimbingan tidak dapat dijadwalkan pada hari Minggu.');
  if (dosenBusy(t.pembimbing_id, tanggal).some(b => U.overlap(b, jam))) throw U.httpError(409, 'Jadwal dosen pembimbing pada jam tersebut sudah terisi. Pilih jam lain.');
  if (studentBusy(me.id, tanggal).some(b => U.overlap(b, jam))) throw U.httpError(409, 'Anda sudah memiliki permintaan bimbingan pada jam tersebut.');
  const id = db.prepare(`INSERT INTO bimbingan(thesis_id,student_id,dosen_id,tanggal,jam,materi,catatan_mhs,status,created_at,updated_at)
                         VALUES(?,?,?,?,?,?,?,'diajukan',?,?)`).run(t.id, me.id, t.pembimbing_id, tanggal, jam, materi, catatan, now(), now()).lastInsertRowid;
  notify(t.pembimbing_id, { type: 'bimbingan', title: 'Permintaan bimbingan baru', message: `${me.nama} · ${tanggal} ${jam} · ${materi}`, link: '#/bimbingan', refKey: `bim:${id}:req` });
  res.status(201).json({ id });
});

r.post('/bimbingan/:id/cancel', (req, res) => {
  const b = db.prepare('SELECT * FROM bimbingan WHERE id=? AND student_id=?').get(U.intId(req.params.id), req.user.id);
  if (!b) throw U.httpError(404, 'Data bimbingan tidak ditemukan.');
  if (!W.canBimTransition(b.status, 'dibatalkan')) throw U.httpError(409, 'Bimbingan ini tidak dapat dibatalkan.');
  db.prepare("UPDATE bimbingan SET status='dibatalkan', updated_at=? WHERE id=?").run(now(), b.id);
  notify(b.dosen_id, { type: 'bimbingan', title: 'Bimbingan dibatalkan', message: `${req.user.nama} membatalkan bimbingan ${b.tanggal} ${b.jam}.`, link: '#/bimbingan', refKey: `bim:${b.id}:cancel` });
  res.json({ ok: true });
});

// ---------- dokumen ----------
function docMime(ext, kind) {
  return (ext === '.pdf' && kind === 'pdf') || (ext === '.docx' && kind === 'docx') || (ext === '.doc' && kind === 'doc');
}

r.get('/documents', (req, res) => {
  const t = W.activeThesis(req.user.id);
  const items = db.prepare(`SELECT d.id,d.jenis,d.version,d.parent_id,d.original_name,d.size,d.keterangan,d.status,d.catatan,d.uploaded_at,d.reviewed_at,u.nama reviewer
      FROM documents d LEFT JOIN users u ON u.id=d.reviewed_by WHERE d.student_id=? ORDER BY d.id DESC`).all(req.user.id);
  const revs = db.prepare(`SELECT id,document_id,bagian,catatan,tenggat,status FROM revisions WHERE student_id=? AND status='terbuka'`).all(req.user.id);
  for (const d of items) d.revisi = revs.filter(x => x.document_id === d.id);
  const canUpload = !!t && ['disetujui', 'seminar_diajukan', 'seminar_disetujui'].includes(t.status);
  res.json({ items, jenis: JENIS, canUpload });
});

r.post('/documents', (req, res, next) => {
  U.docUpload.single('file')(req, res, err => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return next(U.httpError(400, `Ukuran berkas maksimal ${require('../lib/config').MAX_UPLOAD_MB} MB.`));
      return next(err.status ? err : U.httpError(400, 'Gagal mengunggah berkas.'));
    }
    try { handleUpload(req, res); } catch (e) { if (req.file) U.safeUnlink(req.file.path); next(e); }
  });
});

function handleUpload(req, res) {
  const me = req.user;
  if (!req.file) throw U.httpError(400, 'Pilih berkas yang akan diunggah.');
  const t = W.activeThesis(me.id);
  if (!t || !['disetujui', 'seminar_diajukan', 'seminar_disetujui'].includes(t.status)) {
    throw U.httpError(409, 'Unggah berkas dibuka setelah judul disetujui dan pembimbing ditetapkan.');
  }
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!docMime(ext, U.sniff(req.file.path))) throw U.httpError(400, 'Isi berkas tidak sesuai dengan ekstensinya (PDF/DOC/DOCX).');

  let jenis = U.oneOf(req.body.jenis, JENIS, 'Jenis dokumen');
  const keterangan = U.str(req.body.keterangan, { max: 300, label: 'Keterangan', required: false });
  let parent = null;
  if (req.body.replaces) {
    parent = db.prepare("SELECT * FROM documents WHERE id=? AND student_id=?").get(U.intId(req.body.replaces), me.id);
    if (!parent || parent.status !== 'revisi') throw U.httpError(409, 'Dokumen yang direvisi tidak valid.');
    jenis = parent.jenis;
  }
  const last = db.prepare('SELECT MAX(version) v FROM documents WHERE student_id=? AND jenis=?').get(me.id, jenis).v || 0;
  const tx = db.transaction(() => {
    const id = db.prepare(`INSERT INTO documents(thesis_id,student_id,jenis,version,parent_id,original_name,stored_name,size,keterangan,status,uploaded_at)
        VALUES(?,?,?,?,?,?,?,?,?,'menunggu',?)`).run(t.id, me.id, jenis, last + 1, parent ? parent.id : null,
      U.safeOriginalName(req.file.originalname), req.file.filename, req.file.size, keterangan, now()).lastInsertRowid;
    if (parent) db.prepare("UPDATE revisions SET status='dikirim' WHERE document_id=? AND status='terbuka'").run(parent.id);
    return id;
  });
  const id = tx();
  notify(t.pembimbing_id, {
    type: 'dokumen', title: parent ? 'Revisi dokumen diunggah' : 'Dokumen baru diunggah',
    message: `${me.nama} · ${jenis} (v${last + 1})`, link: '#/revisi', refKey: `doc:${id}:new`
  });
  res.status(201).json({ id, version: last + 1 });
}

// ---------- revisi ----------
r.get('/revisions', (req, res) => {
  const me = req.user;
  const docs = db.prepare(`SELECT d.id,d.jenis,d.version,d.original_name,d.catatan,d.reviewed_at,u.nama dosen FROM documents d
      LEFT JOIN users u ON u.id=d.reviewed_by WHERE d.student_id=? AND d.status='revisi' ORDER BY d.reviewed_at DESC`).all(me.id);
  const today = ymd();
  const groups = docs.map(d => {
    const items = db.prepare("SELECT id,bagian,catatan,tenggat,status FROM revisions WHERE document_id=? AND status='terbuka' ORDER BY id").all(d.id);
    const tenggat = items.map(i => i.tenggat).filter(Boolean).sort()[0] || null;
    return { document: d, items, tenggat, overdue: !!tenggat && tenggat < today };
  }).filter(g => g.items.length);
  const history = db.prepare(`SELECT id,jenis,version,original_name,status,uploaded_at,catatan FROM documents
      WHERE student_id=? AND parent_id IS NOT NULL ORDER BY id DESC`).all(me.id);
  res.json({ groups, history });
});

// ---------- seminar ----------
r.post('/seminar', (req, res) => {
  const t = W.activeThesis(req.user.id);
  const st = W.studentStats(req.user.id, t && t.id);
  const ready = seminarReadiness(t, st);
  if (!ready.ok) { const e = U.httpError(409, 'Syarat pengajuan seminar belum terpenuhi.'); e.extra = { reasons: ready.reasons }; throw e; }
  W.moveThesis(t, 'seminar_diajukan', { seminar_requested_at: now(), seminar_note: null });
  notify(t.pembimbing_id, { type: 'seminar', title: 'Pengajuan seminar', message: `${req.user.nama} mengajukan seminar.`, link: '#/persetujuan', refKey: `sem:${t.id}:${Date.now()}` });
  res.json({ ok: true });
});

module.exports = r;
