// Konfigurasi dasar aplikasi. Modul ini harus di-require paling awal (mengatur zona waktu).
process.env.TZ = process.env.TZ || 'Asia/Jakarta';
const path = require('path');

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  DATA_DIR: process.env.DATA_DIR || path.join(__dirname, '..', 'data'),
  SESSION_HOURS: 8,
  MAX_UPLOAD_MB: 10,
  COOKIE_SECURE: process.env.COOKIE_SECURE === 'true',
  // Parameter alur yang dapat diubah kaprodi lewat halaman Pengaturan (nilai awal)
  DEFAULT_SETTINGS: {
    min_bimbingan: 3,   // jumlah bimbingan selesai sebelum boleh mengajukan seminar
    risk_days: 30,      // tanpa bimbingan selama N hari = berisiko terlambat
    sim_block: 85,      // kemiripan judul >= nilai ini ditolak otomatis (%)
    sim_warn: 50,       // kemiripan judul >= nilai ini diberi peringatan (%)
    kuota_default: 8,   // kuota bimbingan default untuk dosen baru
    revisi_hari: 7      // tenggat revisi default (hari)
  },
  JAM_MULAI: 8,
  JAM_SELESAI: 16, // slot terakhir mulai 16:00
  DURASI_MENIT: 60
};
