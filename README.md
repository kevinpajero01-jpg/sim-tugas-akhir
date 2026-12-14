# TA Bimbingan — Sistem Manajemen Tugas Akhir dan Bimbingan Mahasiswa

Proyek RPL Kelompok 2 · Program Studi Teknologi Informasi, Fakultas Sains dan Teknologi, Universitas Nias.
Web ini membantu mahasiswa mengajukan judul, bimbingan, mengunggah dokumen, merevisi, dan mengajukan seminar; dosen PA/pembimbing dan kaprodi memantau seluruh prosesnya.

## Cara menjalankan (kurang dari 5 menit)
Butuh **Node.js 18 atau lebih baru** (https://nodejs.org).

```bash
npm install
npm start
# buka http://localhost:3000
```
Pertama kali dijalankan, database dibuat otomatis di folder `data/` beserta akun dan data contoh.

Perintah lain: `npm test` (74 skenario uji otomatis) · `npm run reset` (hapus semua data, kembali ke data contoh) · `npm run seed:clean` (mulai bersih: hanya akun admin, password acak ditampilkan di terminal; atau set `ADMIN_PASSWORD`).

## Akun contoh (data demo)
| Peran | Username | Password |
|---|---|---|
| Admin | `admin` | `Admin#2026` |
| Kaprodi | `kaprodi` | `Demo#2026` |
| Dosen PA / Pembimbing | `dosen1`, `dosen2`, `dosen3` | `Demo#2026` |
| Mahasiswa | `252301056` (Lisnawati), `252301012`, `252301034`, `252301077`, `252301088`, `252301099`, `252201005` | `Demo#2026` |

**Tidak ada pendaftaran mandiri.** Semua akun dibuat admin (menu *Kelola Akun*): admin mengisi data, sistem membuat password acak yang ditampilkan sekali, lalu diserahkan ke pemilik. Admin juga dapat reset password dan menonaktifkan akun. Pengguna dapat mengganti password sendiri di menu Profil.
Sebelum dipakai sungguhan: jalankan `npm run reset` lalu `npm run seed:clean`, atau ganti/nonaktifkan semua akun demo.

## Alur status tugas akhir (state machine)
Diajukan → (Dosen PA merekomendasikan) → (Kaprodi menyetujui + menetapkan pembimbing, cek kuota) → Dalam Bimbingan → Seminar diajukan → Seminar disetujui → Selesai. Penolakan di tahap judul mengakhiri pengajuan itu (mahasiswa bisa mengajukan judul baru). Loncatan status ditolak server.

## Fitur
- **Mahasiswa**: dashboard progres, pengajuan judul + cek kemiripan, bimbingan (pilih jam kosong tanpa bentrok), upload berkas (PDF/DOC/DOCX maks 10 MB, riwayat versi), catatan revisi per bagian + tenggat, ajukan seminar, notifikasi, profil.
- **Dosen PA / pembimbing**: dashboard, daftar mahasiswa + indikator risiko, rekomendasi judul, atur jadwal/catatan bimbingan, review dokumen (valid / revisi per bagian), persetujuan seminar.
- **Kaprodi**: dashboard (sebaran tahap, beban dosen), persetujuan judul + penetapan pembimbing dengan kuota, pemantauan (filter, risiko > 30 hari), ganti pembimbing, tandai selesai, pengumuman, pengaturan parameter alur.
- **Admin**: kelola akun (buat, edit, reset password, nonaktifkan).
- **Pengingat otomatis** (tiap 30 menit): bimbingan hari ini/besok, tenggat revisi (H-2 & terlambat), seminar, mahasiswa berisiko terlambat.
- Tema terang/gelap, responsif (ponsel & desktop).

## Keamanan
Password di-hash bcrypt · sesi cookie httpOnly + SameSite · pembatasan percobaan login (5x → kunci 10 menit) · hak akses per peran di setiap endpoint · pemeriksaan kepemilikan data & unduhan berkas · validasi input & isi berkas (bukan hanya ekstensi) · query terparameter (anti SQL injection) · output di-escape (anti XSS) · CSP & header keamanan (helmet) · cek Origin (anti CSRF). Untuk produksi: pakai HTTPS dan set `COOKIE_SECURE=true`.

## Struktur proyek
```
server.js          titik masuk
lib/               db, auth, workflow (state machine), similarity, reminders, seed
routes/            API per peran (common, admin, mahasiswa, dosen, kaprodi)
public/            halaman depan, login, app (SPA), css, js/views per peran
test/flow.test.js  uji alur end-to-end
data/              database & berkas unggahan (dibuat otomatis, jangan di-commit)
```
Data struktur pejabat ada di `public/js/struktur.js`. Parameter alur (minimal bimbingan, batas risiko, ambang kemiripan, kuota) dapat diubah kaprodi di menu *Pengaturan Alur*.

## Catatan & batasan
- Notifikasi berupa notifikasi dalam aplikasi (belum email).
- Akun demo memakai nama contoh; hanya nama Kaprodi dan struktur pejabat yang diambil dari data kelompok.
- Font Plus Jakarta Sans (SIL OFL) dan ikon Lucide (ISC) disertakan secara lokal.
