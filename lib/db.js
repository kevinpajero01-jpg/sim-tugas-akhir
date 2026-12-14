const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const cfg = require('./config');

fs.mkdirSync(cfg.DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(cfg.DATA_DIR, 'uploads'), { recursive: true });
fs.mkdirSync(path.join(cfg.DATA_DIR, 'avatars'), { recursive: true });

const db = new Database(process.env.DB_FILE || path.join(cfg.DATA_DIR, 'app.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','mahasiswa','dosen','kaprodi')),
  nama TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  prodi TEXT DEFAULT 'Teknologi Informasi',
  angkatan TEXT,
  pa_id INTEGER REFERENCES users(id),
  kuota INTEGER,
  avatar TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS thesis (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id),
  judul TEXT NOT NULL,
  deskripsi TEXT,
  status TEXT NOT NULL CHECK (status IN ('diajukan','rekomendasi_pa','disetujui','ditolak','seminar_diajukan','seminar_disetujui','selesai')),
  pembimbing_id INTEGER REFERENCES users(id),
  catatan_pa TEXT,
  catatan_kaprodi TEXT,
  similarity INTEGER DEFAULT 0,
  similar_to TEXT,
  submitted_at TEXT NOT NULL,
  pa_decided_at TEXT,
  kaprodi_decided_at TEXT,
  seminar_requested_at TEXT,
  seminar_date TEXT,
  seminar_time TEXT,
  seminar_note TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_thesis_student ON thesis(student_id);
CREATE INDEX IF NOT EXISTS idx_thesis_pembimbing ON thesis(pembimbing_id);

CREATE TABLE IF NOT EXISTS bimbingan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thesis_id INTEGER NOT NULL REFERENCES thesis(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  dosen_id INTEGER NOT NULL REFERENCES users(id),
  tanggal TEXT NOT NULL,
  jam TEXT NOT NULL,
  materi TEXT NOT NULL,
  catatan_mhs TEXT,
  catatan_dosen TEXT,
  status TEXT NOT NULL CHECK (status IN ('diajukan','dijadwalkan','selesai','dibatalkan')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bim_student ON bimbingan(student_id);
CREATE INDEX IF NOT EXISTS idx_bim_dosen ON bimbingan(dosen_id, tanggal);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thesis_id INTEGER NOT NULL REFERENCES thesis(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  jenis TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  parent_id INTEGER REFERENCES documents(id),
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  size INTEGER NOT NULL,
  keterangan TEXT,
  status TEXT NOT NULL CHECK (status IN ('menunggu','valid','revisi')),
  catatan TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  uploaded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_doc_student ON documents(student_id, jenis);

CREATE TABLE IF NOT EXISTS revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id),
  thesis_id INTEGER NOT NULL REFERENCES thesis(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  dosen_id INTEGER NOT NULL REFERENCES users(id),
  bagian TEXT,
  catatan TEXT NOT NULL,
  tenggat TEXT,
  status TEXT NOT NULL CHECK (status IN ('terbuka','dikirim','selesai')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rev_student ON revisions(student_id, status);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT,
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  ref_key TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, ref_key)
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read, id);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT,
  event_date TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
`);

const now = () => new Date().toISOString();

function pad(n) { return String(n).padStart(2, '0'); }
// Tanggal lokal (zona waktu server) format YYYY-MM-DD
function ymd(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return ymd(new Date(y, m - 1, d + n));
}
function daysBetween(a, b) { // b - a dalam hari (YYYY-MM-DD)
  const A = a.split('-').map(Number), B = b.split('-').map(Number);
  return Math.round((Date.UTC(B[0], B[1] - 1, B[2]) - Date.UTC(A[0], A[1] - 1, A[2])) / 86400000);
}

module.exports = { db, now, ymd, addDays, daysBetween };
