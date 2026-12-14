const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const multer = require('multer');
const cfg = require('./config');

// ---------- validasi ----------
function str(v, { min = 0, max = 500, label = 'Isian', required = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw httpError(400, `${label} wajib diisi.`);
    return '';
  }
  if (typeof v !== 'string') throw httpError(400, `${label} tidak valid.`);
  const s = v.replace(/\s+/g, ' ').trim();
  if (required && !s) throw httpError(400, `${label} wajib diisi.`);
  if (s.length < min) throw httpError(400, `${label} minimal ${min} karakter.`);
  if (s.length > max) throw httpError(400, `${label} maksimal ${max} karakter.`);
  return s;
}
// teks panjang: pertahankan baris baru
function text(v, opts) {
  if (typeof v === 'string') v = v.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  return str(v, opts);
}
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
function intId(v, label = 'ID') {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw httpError(400, `${label} tidak valid.`);
  return n;
}
function dateStr(v, label = 'Tanggal') {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw httpError(400, `${label} tidak valid.`);
  const [y, m, dd] = v.split('-').map(Number);
  const d = new Date(y, m - 1, dd);
  if (d.getFullYear() !== y || d.getMonth() !== m - 1 || d.getDate() !== dd) throw httpError(400, `${label} tidak valid.`);
  return v;
}
function timeStr(v, label = 'Jam') {
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw httpError(400, `${label} tidak valid.`);
  return v;
}
function oneOf(v, list, label = 'Pilihan') {
  if (!list.includes(v)) throw httpError(400, `${label} tidak valid.`);
  return v;
}
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function email(v, required = false) {
  const s = str(v, { max: 120, label: 'Email', required });
  if (s && !emailRe.test(s)) throw httpError(400, 'Format email tidak valid.');
  return s;
}
function phone(v) {
  const s = str(v, { max: 20, label: 'No. HP', required: false });
  if (s && !/^[0-9+\-\s]{6,20}$/.test(s)) throw httpError(400, 'No. HP tidak valid.');
  return s;
}

// ---------- jam ----------
const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
function overlap(t1, t2) { return Math.abs(toMin(t1) - toMin(t2)) < cfg.DURASI_MENIT; }
function isSunday(dateS) { return new Date(dateS + 'T00:00:00').getDay() === 0; }
function slotList() {
  const out = [];
  for (let h = cfg.JAM_MULAI; h <= cfg.JAM_SELESAI; h++) out.push(String(h).padStart(2, '0') + ':00');
  return out;
}

// ---------- upload ----------
const DOC_EXT = new Set(['.pdf', '.doc', '.docx']);
const uploadDir = path.join(cfg.DATA_DIR, 'uploads');
const avatarDir = path.join(cfg.DATA_DIR, 'avatars');

const docUpload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: cfg.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!DOC_EXT.has(ext)) return cb(httpError(400, 'Format berkas harus PDF, DOC, atau DOCX.'));
    cb(null, true);
  }
});
const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: avatarDir,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return cb(httpError(400, 'Foto harus PNG, JPG, atau WEBP (maks 1 MB).'));
    cb(null, true);
  }
});

// Verifikasi isi berkas (magic bytes), bukan hanya ekstensi
function sniff(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(8);
  fs.readSync(fd, buf, 0, 8, 0);
  fs.closeSync(fd);
  if (buf.slice(0, 4).toString() === '%PDF') return 'pdf';
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return 'docx';
  if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) return 'doc';
  if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.slice(0, 4).toString() === 'RIFF') return 'webp';
  return null;
}
function safeUnlink(p) { try { fs.unlinkSync(p); } catch { /* abaikan */ } }
function safeOriginalName(name) {
  const base = path.basename(String(name || 'berkas')).replace(/[^\w.\- ()]/g, '_');
  return base.slice(0, 120);
}

module.exports = {
  str, text, httpError, intId, dateStr, timeStr, oneOf, email, phone,
  toMin, overlap, isSunday, slotList,
  docUpload, avatarUpload, sniff, safeUnlink, safeOriginalName, uploadDir, avatarDir, DOC_EXT
};
