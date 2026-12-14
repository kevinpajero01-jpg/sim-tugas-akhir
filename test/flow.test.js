// Uji alur end-to-end lewat HTTP. Jalankan: npm test
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-'));
const PORT = 3200 + Math.floor(Math.random() * 500), B = `http://localhost:${PORT}`;
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗ GAGAL:', name); } };

class Client {
  constructor() { this.cookie = ''; }
  async req(method, url, body, form) {
    const h = { Origin: B }; if (this.cookie) h.Cookie = this.cookie;
    let b; if (form) b = form; else if (body) { h['Content-Type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(B + url, { method, headers: h, body: b, redirect: 'manual' });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { s: r.status, d: ct.includes('json') ? await r.json() : await r.text() };
  }
  get(u) { return this.req('GET', u); } post(u, b) { return this.req('POST', u, b || {}); } put(u, b) { return this.req('PUT', u, b); }
  async login(u, p, role) { const r = await this.post('/api/auth/login', { username: u, password: p, role }); return r; }
}
const pdf = (n = 'x') => new Blob([`%PDF-1.4\n${n}\n%%EOF`], { type: 'application/pdf' });
const tgl = (n) => { const d = new Date(); d.setDate(d.getDate() + n); if (d.getDay() === 0) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

(async () => {
  const srv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, DATA_DIR: dir }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/settings'); break; } catch { await new Promise(r => setTimeout(r, 150)); } }
  try {
    console.log('Autentikasi & hak akses');
    const anon = new Client();
    ok((await anon.get('/api/mhs/overview')).s === 401, 'API tanpa login ditolak (401)');
    ok((await anon.login('252301056', 'salah', 'mahasiswa')).s === 401, 'password salah ditolak');
    ok((await anon.login('252301056', 'Demo#2026', 'dosen')).s === 401, 'peran tidak cocok ditolak');
    ok((await anon.post('/api/auth/login', { username: "' OR 1=1 --", password: 'x', role: 'mahasiswa' })).s === 401, 'SQL injection pada login ditolak');
    const mhs = new Client(), dsn = new Client(), kap = new Client(), adm = new Client(), other = new Client();
    ok((await mhs.login('252301056', 'Demo#2026', 'mahasiswa')).s === 200, 'login mahasiswa');
    ok((await dsn.login('dosen1', 'Demo#2026', 'dosen')).s === 200, 'login dosen PA');
    ok((await kap.login('kaprodi', 'Demo#2026', 'kaprodi')).s === 200, 'login kaprodi');
    ok((await adm.login('admin', 'Admin#2026', 'admin')).s === 200, 'login admin');
    ok((await mhs.get('/api/dsn/overview')).s === 403, 'mahasiswa tidak bisa akses API dosen');
    ok((await dsn.get('/api/kap/overview')).s === 403, 'dosen tidak bisa akses API kaprodi');
    ok((await kap.get('/api/admin/users')).s === 403, 'kaprodi tidak bisa akses API admin');
    ok(JSON.stringify((await adm.get('/api/admin/users')).d).indexOf('password_hash') < 0, 'hash password tidak bocor');
    const csrf = await fetch(B + '/api/mhs/seminar', { method: 'POST', headers: { Origin: 'http://evil.example', Cookie: mhs.cookie } });
    ok(csrf.status === 403, 'origin asing ditolak (CSRF)');
    for (let i = 0; i < 5; i++) await other.login('252301012', 'salah', 'mahasiswa');
    ok((await other.login('252301012', 'Demo#2026', 'mahasiswa')).s === 429, 'akun terkunci setelah 5 kali gagal');

    console.log('Admin: akun');
    const nu = await adm.post('/api/admin/users', { role: 'mahasiswa', username: 'uji001', nama: 'Mahasiswa Uji', angkatan: '2022', pa_id: 3 });
    ok(nu.s === 201 && nu.d.password.length >= 10, 'admin membuat akun dengan password otomatis');
    ok((await adm.post('/api/admin/users', { role: 'mahasiswa', username: 'uji001', nama: 'Dobel', angkatan: '2022', pa_id: 3 })).s === 409, 'username ganda ditolak');
    ok((await adm.post('/api/admin/users', { role: 'mahasiswa', username: 'uji002', nama: 'Tanpa PA', angkatan: '2022' })).s === 400, 'mahasiswa tanpa Dosen PA ditolak');
    const uji = new Client();
    ok((await uji.login('uji001', nu.d.password, 'mahasiswa')).s === 200, 'akun baru bisa login dengan password dari admin');
    ok((await adm.post(`/api/admin/users/${nu.d.user.id}/toggle-active`)).d.active === false, 'admin menonaktifkan akun');
    ok((await uji.get('/api/me')).s === 401, 'sesi akun nonaktif langsung berakhir');
    ok((await new Client().login('uji001', nu.d.password, 'mahasiswa')).s === 403, 'akun nonaktif tidak bisa login');

    console.log('Judul & kemiripan');
    const dewi = new Client(); await dewi.login('252301012', 'Demo#2026', 'mahasiswa').catch(() => {});
    const cit = new Client(); ok((await cit.login('252301099', 'Demo#2026', 'mahasiswa')).s === 200, 'login mahasiswa tanpa judul');
    ok((await cit.post('/api/mhs/bimbingan', { tanggal: tgl(3), jam: '09:00', materi: 'Tes bimbingan' })).s === 409, 'bimbingan sebelum judul disetujui ditolak');
    const dup = await cit.post('/api/mhs/thesis', { judul: 'Aplikasi Mobile Pembelajaran Bahasa Inggris Dasar untuk Siswa SMP Berbasis Android', deskripsi: 'Deskripsi cukup panjang untuk lolos validasi.' });
    ok(dup.s === 422 && dup.d.similar.length > 0, 'judul nyaris sama diblok otomatis');
    ok((await cit.post('/api/mhs/thesis', { judul: 'Pendek', deskripsi: 'x' })).s === 400, 'validasi panjang judul');
    const sub = await cit.post('/api/mhs/thesis', { judul: 'Sistem Pakar Diagnosis Penyakit Tanaman Padi Menggunakan Forward Chaining', deskripsi: 'Sistem pakar berbasis web untuk membantu petani mendiagnosis penyakit padi.' });
    ok(sub.s === 201, 'pengajuan judul baru berhasil');
    ok((await cit.post('/api/mhs/thesis', { judul: 'Judul kedua yang cukup panjang untuk diuji', deskripsi: 'Deskripsi kedua yang cukup panjang.' })).s === 409, 'tidak boleh dua judul aktif');
    const tid = sub.d.id;
    const dsn3 = new Client(); await dsn3.login('dosen3', 'Demo#2026', 'dosen');
    ok((await dsn.post(`/api/dsn/titles/${tid}/decision`, { decision: 'setuju' })).s === 404, 'dosen non-PA tidak bisa memutuskan judul');
    ok((await kap.post(`/api/kap/titles/${tid}/decision`, { decision: 'setuju', pembimbing_id: 5 })).s === 409, 'loncat status (kaprodi sebelum Dosen PA) ditolak');
    ok((await dsn3.post(`/api/dsn/titles/${tid}/decision`, { decision: 'setuju', catatan: 'Layak' })).s === 200, 'Dosen PA merekomendasikan');
    ok((await dsn3.post(`/api/dsn/titles/${tid}/decision`, { decision: 'tolak', catatan: 'Ubah pikiran' })).s === 409, 'keputusan ganda ditolak (state machine)');
    console.log('Kuota pembimbing');
    ok((await kap.post(`/api/kap/titles/${tid}/decision`, { decision: 'setuju', pembimbing_id: 4 })).s === 409, 'kuota dosen penuh ditolak (Rudi 2/2)');
    ok((await kap.post(`/api/kap/titles/${tid}/decision`, { decision: 'setuju', pembimbing_id: 5, catatan: 'OK' })).s === 200, 'kaprodi menetapkan pembimbing');
    ok((await cit.get('/api/mhs/overview')).d.thesis.status === 'disetujui', 'status mahasiswa menjadi Dalam Bimbingan');
    ok(((await cit.get('/api/notifications')).d.items.some(n => n.title.includes('disetujui'))), 'notifikasi persetujuan diterima mahasiswa');

    console.log('Bimbingan & bentrok jadwal');
    const d1 = tgl(3);
    ok((await cit.post('/api/mhs/bimbingan', { tanggal: '2020-01-01', jam: '09:00', materi: 'Masa lalu' })).s === 400, 'jadwal masa lalu ditolak');
    const b1 = await cit.post('/api/mhs/bimbingan', { tanggal: d1, jam: '09:00', materi: 'Konsultasi Bab I', catatan_mhs: 'Draft awal' });
    ok(b1.s === 201, 'mahasiswa mengajukan bimbingan');
    ok((await cit.post('/api/mhs/bimbingan', { tanggal: d1, jam: '09:00', materi: 'Duplikat jam' })).s === 409, 'bentrok jadwal mahasiswa ditolak');
    ok((await dsn3.post(`/api/dsn/bimbingan/${b1.d.id}`, { action: 'selesai', catatan: 'Terlalu dini' })).s === 409, 'tidak bisa selesai sebelum dijadwalkan (state machine)');
    ok((await dsn3.post(`/api/dsn/bimbingan/${b1.d.id}`, { action: 'jadwalkan' })).s === 200, 'dosen mengonfirmasi jadwal');
    const slots = (await cit.get(`/api/mhs/slots?tanggal=${d1}`)).d.slots.find(s => s.jam === '09:00');
    ok(slots.busy, 'slot terisi ditandai sibuk');
    const lis = new Client(); await lis.login('252301056', 'Demo#2026', 'mahasiswa');
    ok((await lis.get(`/api/mhs/slots?tanggal=${d1}`)).d.slots.length > 0, 'slot jadwal dapat dilihat');
    ok((await dsn3.post(`/api/dsn/bimbingan/${b1.d.id}`, { action: 'selesai', catatan: 'Lanjutkan bab berikutnya' })).s === 409, 'bimbingan masa depan belum bisa diselesaikan');

    console.log('Dokumen, revisi & versi');
    const up = async (c, jenis, extra = {}, blob = pdf()) => { const f = new FormData(); f.append('jenis', jenis); for (const [k, v] of Object.entries(extra)) f.append(k, v); f.append('file', blob, 'naskah.pdf'); return c.req('POST', '/api/mhs/documents', null, f); };
    const u1 = await up(cit, 'Bab I - Pendahuluan');
    ok(u1.s === 201 && u1.d.version === 1, 'unggah dokumen versi 1');
    const exe = await cit.req('POST', '/api/mhs/documents', null, (() => { const f = new FormData(); f.append('jenis', 'Lainnya'); f.append('file', new Blob(['MZ bad']), 'virus.exe'); return f; })());
    ok(exe.s === 400, 'berkas .exe ditolak');
    const fake = await up(cit, 'Lainnya', {}, new Blob(['bukan pdf sungguhan']));
    ok(fake.s === 400, 'isi berkas palsu (ekstensi PDF) ditolak');
    const big = await cit.req('POST', '/api/mhs/documents', null, (() => { const f = new FormData(); f.append('jenis', 'Lainnya'); f.append('file', new Blob(['%PDF' + 'a'.repeat(11 * 1048576)]), 'besar.pdf'); return f; })());
    ok(big.s === 400, 'berkas > 10 MB ditolak');
    ok((await lis.req('GET', `/api/documents/${u1.d.id}/download`)).s === 403, 'mahasiswa lain tidak bisa mengunduh berkas');
    ok((await cit.req('GET', `/api/documents/${u1.d.id}/download`)).s === 200, 'pemilik dapat mengunduh');
    ok((await dsn3.req('GET', `/api/documents/${u1.d.id}/download`)).s === 200, 'pembimbing dapat mengunduh');
    ok((await dsn.post(`/api/dsn/documents/${u1.d.id}/review`, { decision: 'valid' })).s === 404, 'dosen lain tidak bisa mereview');
    ok((await dsn3.post(`/api/dsn/documents/${u1.d.id}/review`, { decision: 'revisi', items: [] })).s === 400, 'revisi tanpa catatan ditolak');
    ok((await dsn3.post(`/api/dsn/documents/${u1.d.id}/review`, { decision: 'revisi', catatan: 'Perbaiki', tenggat: tgl(5), items: [{ bagian: 'Latar Belakang', catatan: 'Tambah referensi' }, { bagian: 'Rumusan', catatan: 'Perjelas' }] })).s === 200, 'dosen memberi 2 catatan revisi per bagian');
    ok((await cit.get('/api/mhs/revisions')).d.groups[0].items.length === 2, 'mahasiswa melihat catatan revisi');
    ok((await dsn3.post(`/api/dsn/documents/${u1.d.id}/review`, { decision: 'valid' })).s === 409, 'review ganda ditolak');
    const rv = await up(cit, 'Lainnya', { replaces: u1.d.id });
    ok(rv.s === 201 && rv.d.version === 2, 'unggah revisi menjadi versi 2');
    ok((await cit.get('/api/mhs/revisions')).d.groups.length === 0, 'catatan revisi berstatus dikirim setelah unggah');
    ok((await dsn3.post(`/api/dsn/documents/${rv.d.id}/review`, { decision: 'valid' })).s === 200, 'dosen memvalidasi versi 2');

    console.log('Seminar & penyelesaian');
    ok((await cit.post('/api/mhs/seminar')).s === 409, 'seminar ditolak bila bimbingan belum cukup');
    const eko = new Client(); await eko.login('252201005', 'Demo#2026', 'mahasiswa');
    ok((await eko.post('/api/mhs/seminar')).s === 409, 'pengajuan seminar ganda ditolak (sudah diajukan)');
    ok((await dsn3.post(`/api/dsn/seminar/${(await eko.get('/api/mhs/overview')).d.thesis.id}`, { decision: 'setuju', tanggal: tgl(7), jam: '10:00' })).s === 200, 'pembimbing menyetujui seminar + jadwal');
    const ekoT = (await eko.get('/api/mhs/overview')).d.thesis;
    ok(ekoT.status === 'seminar_disetujui', 'status seminar disetujui');
    ok((await kap.post(`/api/kap/thesis/${ekoT.id}/selesai`)).s === 200, 'kaprodi menandai selesai');
    ok((await kap.post(`/api/kap/thesis/${ekoT.id}/selesai`)).s === 409, 'status selesai tidak bisa diubah lagi');
    ok((await eko.get('/api/mhs/overview')).d.progress.percent === 100, 'progres 100%');

    console.log('Notifikasi & pengingat');
    const { run } = require('../lib/reminders');
    const n0 = (await lis.get('/api/notifications')).d.unread;
    ok(n0 > 0, 'notifikasi belum dibaca tersedia');
    ok((await lis.post('/api/notifications/read-all')).s === 200 && (await lis.get('/api/notifications')).d.unread === 0, 'tandai semua dibaca');
    const yoh = new Client(); await yoh.login('252301077', 'Demo#2026', 'mahasiswa');
    ok((await yoh.get('/api/mhs/overview')).d.risk.risk === true, 'indikator risiko keterlambatan (>30 hari tanpa bimbingan)');
    ok((await kap.get('/api/kap/overview')).d.stats.risiko >= 1, 'dashboard kaprodi menghitung risiko');
    void run;

    console.log('Kaprodi: pengaturan');
    ok((await kap.put('/api/kap/settings', { sim_warn: 90, sim_block: 80 })).s === 400, 'validasi parameter alur');
    ok((await kap.put('/api/kap/settings', { min_bimbingan: 2 })).s === 200, 'kaprodi mengubah parameter');
    console.log('Profil');
    ok((await mhs.post('/api/me/password', { current: 'Demo#2026', next: 'pendek' })).s === 400, 'password baru lemah ditolak');
    ok((await mhs.post('/api/me/password', { current: 'Demo#2026', next: 'PasswordBaru2026' })).s === 200, 'ganti password');
    ok((await new Client().login('252301056', 'PasswordBaru2026', 'mahasiswa')).s === 200, 'login dengan password baru');
  } catch (e) { fail++; console.error('ERROR TAK TERDUGA:', e); }
  srv.kill();
  console.log(`\nHasil: ${pass} lulus, ${fail} gagal`);
  process.exit(fail ? 1 : 0);
})();
