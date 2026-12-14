// Data awal. Akun hanya dibuat oleh admin; seed membuat admin + (opsional) data contoh untuk demo.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, ymd, addDays } = require('./db');
const A = require('./auth');
const S = require('./similarity');
const U = require('./util');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo#2026';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const idDate = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

// PDF minimal berisi satu baris teks (berkas contoh agar tombol unduh dapat dicoba)
function tinyPdf(text) {
  const t = text.replace(/[()\\]/g, '');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  const stream = `BT /F1 16 Tf 60 780 Td (${t}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

function seedIfEmpty() {
  if (db.prepare('SELECT COUNT(*) c FROM users').get().c > 0) return false;
  const iso = (d, h = 9) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).toISOString();
  const today = ymd();
  const day = n => addDays(today, n);
  const insU = db.prepare(`INSERT INTO users(username,password_hash,role,nama,email,phone,prodi,angkatan,pa_id,kuota,active,created_at)
                           VALUES(@username,@hash,@role,@nama,@email,NULL,'Teknologi Informasi',@angkatan,@pa_id,@kuota,1,@created_at)`);
  const mk = (o) => insU.run({ email: null, angkatan: null, pa_id: null, kuota: null, created_at: new Date().toISOString(), ...o, hash: A.hashPassword(o.password) }).lastInsertRowid;

  if (process.env.SEED_DEMO === 'false') {
    const pw = ADMIN_PASSWORD || A.randomPassword();
    mk({ username: 'admin', password: pw, role: 'admin', nama: 'Administrator Sistem' });
    console.log('\n  Akun admin dibuat. Username: admin');
    if (!ADMIN_PASSWORD) console.log(`  Password awal (catat sekarang, tidak ditampilkan lagi): ${pw}\n`);
    return true;
  }

  const adm = ADMIN_PASSWORD || 'Admin#2026';
  mk({ username: 'admin', password: adm, role: 'admin', nama: 'Administrator Sistem', email: 'admin@univ-nias.example' });
  mk({ username: 'kaprodi', password: DEMO_PASSWORD, role: 'kaprodi', nama: 'Nov Elhan Gea, S.E., M.M.', email: 'kaprodi.ti@univ-nias.example' });
  const d1 = mk({ username: 'dosen1', password: DEMO_PASSWORD, role: 'dosen', nama: 'Dr. Maria Sihombing, S.Kom., M.Kom.', kuota: 8 });
  const d2 = mk({ username: 'dosen2', password: DEMO_PASSWORD, role: 'dosen', nama: 'Rudi Hartono, S.Kom., M.T.', kuota: 2 });
  const d3 = mk({ username: 'dosen3', password: DEMO_PASSWORD, role: 'dosen', nama: 'Sri Wahyuni, S.T., M.Kom.', kuota: 6 });

  const m = (username, nama, pa, angkatan = '2022') => mk({ username, password: DEMO_PASSWORD, role: 'mahasiswa', nama, pa_id: pa, angkatan, email: `${username}@mhs.example` });
  const lis = m('252301056', 'Lisnawati Telaumbanua', d1);
  const dew = m('252301012', 'Dewi Lestari', d1);
  const fah = m('252301034', 'Fahmi Ramansyah', d2);
  const yoh = m('252301077', 'Yohana Putri', d2);
  const bim = m('252301088', 'Bima Saputra', d2);
  const cit = m('252301099', 'Citra Anggraini', d3);
  const eko = m('252201005', 'Eko Wijaya', d3, '2021');

  const insT = db.prepare(`INSERT INTO thesis(student_id,judul,deskripsi,status,pembimbing_id,catatan_pa,catatan_kaprodi,similarity,similar_to,submitted_at,pa_decided_at,kaprodi_decided_at,
      seminar_requested_at,seminar_date,seminar_time,seminar_note,completed_at,updated_at) VALUES(@student_id,@judul,@deskripsi,@status,@pembimbing_id,@catatan_pa,@catatan_kaprodi,@similarity,@similar_to,@submitted_at,@pa_decided_at,@kaprodi_decided_at,
      @seminar_requested_at,@seminar_date,@seminar_time,@seminar_note,@completed_at,@updated_at)`);
  const base = { pembimbing_id: null, catatan_pa: null, catatan_kaprodi: null, similarity: 0, similar_to: null, pa_decided_at: null, kaprodi_decided_at: null, seminar_requested_at: null, seminar_date: null, seminar_time: null, seminar_note: null, completed_at: null };
  const titles = [];
  const mkT = o => {
    const sim = S.findSimilar(o.judul, o.student_id, 1)[0];
    const row = { ...base, similarity: sim ? sim.score : 0, similar_to: sim ? sim.judul : null, updated_at: o.submitted_at, ...o };
    const id = insT.run(row).lastInsertRowid; titles.push(id); return id;
  };
  const tLis = mkT({ student_id: lis, judul: 'Sistem Informasi Pengelolaan Inventaris Laboratorium Komputer Berbasis Web', deskripsi: 'Membangun aplikasi web untuk mencatat aset, peminjaman, dan kondisi perangkat laboratorium komputer agar riwayat pemakaian dapat ditelusuri.', status: 'disetujui', pembimbing_id: d1, catatan_pa: 'Topik relevan dengan kebutuhan fakultas.', catatan_kaprodi: 'Disetujui.', submitted_at: iso(day(-40)), pa_decided_at: iso(day(-38)), kaprodi_decided_at: iso(day(-36)) });
  mkT({ student_id: dew, judul: 'Analisis Data Penjualan UMKM Menggunakan Algoritma K-Means Clustering', deskripsi: 'Mengelompokkan pola penjualan produk UMKM lokal dengan K-Means untuk membantu penentuan stok dan promosi.', status: 'diajukan', submitted_at: iso(day(-1), 14) });
  mkT({ student_id: fah, judul: 'Aplikasi Mobile Pembelajaran Bahasa Inggris Dasar untuk Siswa SMP Berbasis Android', deskripsi: 'Mengembangkan aplikasi pembelajaran interaktif kosakata dan percakapan dasar bagi siswa SMP.', status: 'rekomendasi_pa', catatan_pa: 'Ruang lingkup jelas, layak dilanjutkan.', submitted_at: iso(day(-4)), pa_decided_at: iso(day(-2)) });
  const tYoh = mkT({ student_id: yoh, judul: 'Rancang Bangun Sistem Presensi Mahasiswa Menggunakan QR Code Dinamis', deskripsi: 'Sistem presensi kuliah berbasis kode QR yang berubah berkala untuk mengurangi titip absen.', status: 'disetujui', pembimbing_id: d2, catatan_kaprodi: 'Disetujui.', submitted_at: iso(day(-70)), pa_decided_at: iso(day(-68)), kaprodi_decided_at: iso(day(-65)) });
  mkT({ student_id: bim, judul: 'Penerapan Metode Simple Additive Weighting untuk Sistem Pendukung Keputusan Penerima Beasiswa', deskripsi: 'Membangun sistem pendukung keputusan seleksi penerima beasiswa dengan metode SAW.', status: 'disetujui', pembimbing_id: d2, catatan_kaprodi: 'Disetujui.', submitted_at: iso(day(-14)), pa_decided_at: iso(day(-12)), kaprodi_decided_at: iso(day(-9)) });
  const tEko = mkT({ student_id: eko, judul: 'Implementasi Chatbot Layanan Informasi Akademik Menggunakan Natural Language Processing', deskripsi: 'Chatbot untuk menjawab pertanyaan akademik mahasiswa secara otomatis.', status: 'seminar_diajukan', pembimbing_id: d3, catatan_kaprodi: 'Disetujui.', submitted_at: iso(day(-150)), pa_decided_at: iso(day(-148)), kaprodi_decided_at: iso(day(-145)), seminar_requested_at: iso(day(-1)) });

  const insB = db.prepare(`INSERT INTO bimbingan(thesis_id,student_id,dosen_id,tanggal,jam,materi,catatan_mhs,catatan_dosen,status,created_at,updated_at)
                           VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
  const bm = (t, s, d, off, jam, materi, status, cm = null, cd = null) => insB.run(t, s, d, day(off), jam, materi, cm, cd, status, iso(day(off - 2)), iso(day(off)));
  bm(tLis, lis, d1, -24, '09:00', 'Pembahasan Judul', 'selesai', 'Konsultasi ruang lingkup dan rumusan masalah.', 'Judul sudah sesuai. Lanjutkan penyusunan Bab I.');
  bm(tLis, lis, d1, -12, '10:00', 'Konsultasi Metode', 'selesai', 'Pilihan metode pengembangan sistem.', 'Gunakan metode waterfall dan jelaskan tahapan pengujiannya.');
  bm(tLis, lis, d1, -1, '09:00', 'Revisi Bab I', 'selesai', 'Membawa draft Bab I.', 'Silakan perbaiki latar belakang dan tambahkan referensi terbaru.');
  bm(tLis, lis, d1, 2, '10:00', 'Bimbingan Bab II', 'dijadwalkan', 'Landasan teori dan penelitian terkait.');
  bm(tLis, lis, d1, 5, '09:00', 'Diskusi rancangan database', 'diajukan', 'Ingin mendiskusikan ERD.');
  for (let i = 0; i < 3; i++) bm(tEko, eko, d3, -40 + i * 8, '13:00', ['Bab I dan II', 'Bab III dan IV', 'Pengujian dan Bab V'][i], 'selesai', null, 'Lanjutkan ke tahap berikutnya.');
  bm(tYoh, yoh, d2, -40, '10:00', 'Konsultasi Proposal', 'selesai', null, 'Perbaiki rumusan masalah.');

  const insD = db.prepare(`INSERT INTO documents(thesis_id,student_id,jenis,version,parent_id,original_name,stored_name,size,keterangan,status,catatan,reviewed_by,reviewed_at,uploaded_at)
                           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const doc = (t, s, jenis, ver, parent, name, status, up, rv, dosen, catatan = null) => {
    const stored = crypto.randomBytes(16).toString('hex') + '.pdf';
    const buf = tinyPdf(`Contoh berkas: ${jenis} v${ver} - ${name}`);
    fs.writeFileSync(path.join(U.uploadDir, stored), buf);
    return insD.run(t, s, jenis, ver, parent, name, stored, buf.length, null, status, catatan, status === 'menunggu' ? null : dosen, rv ? iso(rv) : null, iso(up)).lastInsertRowid;
  };
  const insR = db.prepare(`INSERT INTO revisions(document_id,thesis_id,student_id,dosen_id,bagian,catatan,tenggat,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)`);
  const dp1 = doc(tLis, lis, 'Proposal', 1, null, 'Proposal_TA.pdf', 'revisi', day(-14), day(-10), d1, 'Perbaiki beberapa bagian sebelum lanjut.');
  insR.run(dp1, tLis, lis, d1, 'Bab III', 'Jelaskan metode pengumpulan data lebih rinci.', day(-3), 'selesai', iso(day(-10)));
  insR.run(dp1, tLis, lis, d1, 'Daftar Pustaka', 'Gunakan format sitasi sesuai pedoman penulisan.', day(-3), 'selesai', iso(day(-10)));
  doc(tLis, lis, 'Proposal', 2, dp1, 'Proposal_TA_revisi.pdf', 'valid', day(-8), day(-6), d1);
  const db1 = doc(tLis, lis, 'Bab I - Pendahuluan', 1, null, 'Bab_I_Pendahuluan.pdf', 'revisi', day(-3), day(-1), d1, 'Perbaiki latar belakang dan rumusan masalah.');
  insR.run(db1, tLis, lis, d1, 'Latar Belakang', 'Perbaiki latar belakang dan tambahkan referensi terbaru.', day(4), 'terbuka', iso(day(-1)));
  insR.run(db1, tLis, lis, d1, 'Rumusan Masalah', 'Rumusan masalah belum selaras dengan tujuan penelitian.', day(4), 'terbuka', iso(day(-1)));
  doc(tEko, eko, 'Naskah Lengkap', 1, null, 'Naskah_TA_Eko.pdf', 'valid', day(-10), day(-8), d3);
  doc(tEko, eko, 'Naskah Lengkap', 2, null, 'Naskah_TA_Eko_final.pdf', 'valid', day(-3), day(-2), d3);
  doc(tLis, lis, 'Lampiran', 1, null, 'Lampiran_Kuesioner.pdf', 'menunggu', day(0), null, d1);

  db.prepare('INSERT INTO announcements(title,body,event_date,created_by,created_at) VALUES(?,?,?,?,?)')
    .run('Jadwal Seminar Proposal', `Seminar proposal tugas akhir Program Studi Teknologi Informasi dilaksanakan pada ${idDate(day(8))}. Mahasiswa yang telah mengajukan seminar harap menyiapkan bahan presentasi.`, day(8),
      db.prepare("SELECT id FROM users WHERE role='kaprodi'").get().id, iso(day(-1)));

  const insN = db.prepare('INSERT INTO notifications(user_id,type,title,message,link,is_read,created_at) VALUES(?,?,?,?,?,?,?)');
  insN.run(lis, 'revisi', 'Dosen memberikan catatan revisi', 'Bab I - Pendahuluan (v1) perlu diperbaiki.', '#/revisi', 0, iso(day(-1), 15));
  insN.run(lis, 'jadwal', 'Jadwal bimbingan dikonfirmasi', `${day(2)} pukul 10:00 · Bimbingan Bab II`, '#/bimbingan', 0, iso(day(-1), 11));
  insN.run(lis, 'pengumuman', 'Pengumuman: Jadwal Seminar Proposal', `Seminar proposal pada ${idDate(day(8))}.`, '#/dashboard', 1, iso(day(-1), 9));
  insN.run(lis, 'dokumen', 'Dokumen Anda telah diverifikasi', 'Proposal (v2) dinyatakan valid.', '#/berkas', 1, iso(day(-6), 14));
  insN.run(lis, 'judul', 'Judul Anda telah disetujui', 'Dosen pembimbing: Dr. Maria Sihombing, S.Kom., M.Kom.', '#/dashboard', 1, iso(day(-36), 10));
  insN.run(d1, 'judul', 'Pengajuan judul baru', 'Dewi Lestari mengajukan judul tugas akhir.', '#/persetujuan', 0, iso(day(-1), 14));
  insN.run(d1, 'bimbingan', 'Permintaan bimbingan baru', `Lisnawati Telaumbanua · ${day(5)} 09:00`, '#/bimbingan', 0, iso(day(-1), 16));
  insN.run(d1, 'dokumen', 'Dokumen baru diunggah', 'Lisnawati Telaumbanua · Lampiran (v1)', '#/revisi', 0, iso(day(0), 8));
  insN.run(d3, 'seminar', 'Pengajuan seminar', 'Eko Wijaya mengajukan seminar.', '#/persetujuan', 0, iso(day(-1), 10));
  const kap = db.prepare("SELECT id FROM users WHERE role='kaprodi'").get().id;
  insN.run(kap, 'judul', 'Judul menunggu penetapan pembimbing', 'Fahmi Ramansyah: Aplikasi Mobile Pembelajaran Bahasa Inggris Dasar...', '#/persetujuan', 0, iso(day(-2), 13));
  insN.run(kap, 'risiko', 'Mahasiswa berisiko terlambat', 'Yohana Putri · 40 hari tanpa bimbingan.', '#/monitoring', 0, iso(day(-1), 8));

  console.log('\n  Data contoh dibuat. Lihat README untuk daftar akun demo.\n');
  return true;
}

module.exports = { seedIfEmpty, idDate };
