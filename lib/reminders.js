// Penjadwal pengingat: jadwal bimbingan, tenggat revisi, seminar, dan risiko keterlambatan.
// Setiap pengingat memakai ref_key unik sehingga tidak terkirim dua kali.
const { db, ymd, addDays } = require('./db');
const { notify, notifyMany, kaprodiIds } = require('./notify');
const W = require('./workflow');

function run() {
  const today = ymd(), tomorrow = addDays(today, 1), in2 = addDays(today, 2);
  let created = 0;
  const n = (ok) => { if (ok) created++; };

  // 1. Bimbingan terjadwal hari ini / besok
  const bims = db.prepare(`SELECT b.*, s.nama snama, d.nama dnama FROM bimbingan b JOIN users s ON s.id=b.student_id JOIN users d ON d.id=b.dosen_id
                           WHERE b.status='dijadwalkan' AND b.tanggal IN (?,?)`).all(today, tomorrow);
  for (const b of bims) {
    const when = b.tanggal === today ? 'hari ini' : 'besok';
    const k = `bim:${b.id}:${b.tanggal === today ? 'h0' : 'h1'}:${b.tanggal}${b.jam}`;
    n(notify(b.student_id, { type: 'jadwal', title: `Pengingat bimbingan ${when}`, message: `Pukul ${b.jam} dengan ${b.dnama} · ${b.materi}`, link: '#/bimbingan', refKey: k }));
    n(notify(b.dosen_id, { type: 'jadwal', title: `Pengingat bimbingan ${when}`, message: `Pukul ${b.jam} dengan ${b.snama} · ${b.materi}`, link: '#/bimbingan', refKey: k }));
  }

  // 2. Tenggat revisi (H-2 dan terlambat)
  const revs = db.prepare(`SELECT r.document_id, r.student_id, r.dosen_id, MIN(r.tenggat) tenggat, d.jenis, d.version, s.nama snama
                           FROM revisions r JOIN documents d ON d.id=r.document_id JOIN users s ON s.id=r.student_id
                           WHERE r.status='terbuka' AND r.tenggat IS NOT NULL GROUP BY r.document_id`).all();
  for (const r of revs) {
    if (r.tenggat < today) {
      n(notify(r.student_id, { type: 'tenggat', title: 'Tenggat revisi terlewat', message: `${r.jenis} (v${r.version}) seharusnya selesai ${r.tenggat}.`, link: '#/revisi', refKey: `rev:${r.document_id}:late:${r.tenggat}` }));
      n(notify(r.dosen_id, { type: 'tenggat', title: 'Revisi mahasiswa terlambat', message: `${r.snama} · ${r.jenis} (tenggat ${r.tenggat})`, link: '#/revisi', refKey: `rev:${r.document_id}:late:${r.tenggat}` }));
    } else if (r.tenggat <= in2) {
      n(notify(r.student_id, { type: 'tenggat', title: 'Tenggat revisi segera tiba', message: `${r.jenis} (v${r.version}) · tenggat ${r.tenggat}.`, link: '#/revisi', refKey: `rev:${r.document_id}:h2:${r.tenggat}` }));
    }
  }

  // 3. Seminar hari ini / besok
  const sems = db.prepare(`SELECT t.*, s.nama snama FROM thesis t JOIN users s ON s.id=t.student_id
                           WHERE t.status='seminar_disetujui' AND t.seminar_date IN (?,?)`).all(today, tomorrow);
  for (const t of sems) {
    const k = `sem:${t.id}:${t.seminar_date}:${t.seminar_date === today ? 'h0' : 'h1'}`;
    const when = t.seminar_date === today ? 'hari ini' : 'besok';
    n(notify(t.student_id, { type: 'jadwal', title: `Seminar ${when}`, message: `Pukul ${t.seminar_time}`, link: '#/dashboard', refKey: k }));
    n(notify(t.pembimbing_id, { type: 'jadwal', title: `Seminar mahasiswa ${when}`, message: `${t.snama} · pukul ${t.seminar_time}`, link: '#/mahasiswa', refKey: k }));
  }

  // 4. Risiko keterlambatan (tanpa bimbingan melebihi batas hari)
  const active = db.prepare("SELECT t.*, s.nama snama FROM thesis t JOIN users s ON s.id=t.student_id WHERE t.status IN ('disetujui','seminar_diajukan')").all();
  for (const t of active) {
    const rk = W.riskOf(t);
    if (!rk.risk) continue;
    const k = `risk:${t.id}:${rk.last}`;
    n(notify(t.student_id, { type: 'risiko', title: 'Anda belum bimbingan cukup lama', message: `Sudah ${rk.days} hari sejak aktivitas bimbingan terakhir. Segera ajukan jadwal bimbingan.`, link: '#/bimbingan', refKey: k }));
    n(notify(t.pembimbing_id, { type: 'risiko', title: 'Mahasiswa berisiko terlambat', message: `${t.snama} · ${rk.days} hari tanpa bimbingan.`, link: '#/mahasiswa', refKey: k }));
    for (const kid of kaprodiIds()) n(notify(kid, { type: 'risiko', title: 'Mahasiswa berisiko terlambat', message: `${t.snama} · ${rk.days} hari tanpa bimbingan.`, link: '#/monitoring', refKey: k }));
  }
  return created;
}

function start(intervalMs = 30 * 60e3) {
  try { run(); } catch (e) { console.error('Pengingat gagal:', e); }
  const t = setInterval(() => { try { run(); } catch (e) { console.error('Pengingat gagal:', e); } }, intervalMs);
  t.unref();
  return t;
}

module.exports = { run, start };
