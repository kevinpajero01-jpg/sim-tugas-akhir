// Pengecekan kemiripan judul sederhana: gabungan Jaccard kata + Dice trigram karakter.
const { db } = require('./db');
const settings = require('./settings');

const STOP = new Set(['dan', 'di', 'ke', 'dari', 'yang', 'untuk', 'pada', 'dengan', 'dalam', 'oleh', 'atau',
  'serta', 'sebagai', 'terhadap', 'antara', 'the', 'of', 'and', 'in', 'for', 'berbasis', 'menggunakan', 'studi', 'kasus']);

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function tokens(s) { return new Set(norm(s).split(' ').filter(w => w.length > 1 && !STOP.has(w))); }
function trigrams(s) {
  const t = ` ${norm(s)} `;
  const out = new Set();
  for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3));
  return out;
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0; for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}
function dice(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0; for (const x of a) if (b.has(x)) inter++;
  return (2 * inter) / (a.size + b.size);
}
function score(a, b) {
  return Math.round(100 * (0.6 * jaccard(tokens(a), tokens(b)) + 0.4 * dice(trigrams(a), trigrams(b))));
}

// Cari judul mirip milik mahasiswa lain (judul yang ditolak diabaikan).
function findSimilar(judul, excludeStudentId, limit = 5) {
  const rows = db.prepare(`SELECT id, judul, status, submitted_at FROM thesis
                           WHERE student_id != ? AND status != 'ditolak'`).all(excludeStudentId);
  return rows
    .map(r => ({ id: r.id, judul: r.judul, status: r.status, tahun: r.submitted_at.slice(0, 4), score: score(judul, r.judul) }))
    .filter(r => r.score >= 30)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function level(maxScore) {
  if (maxScore >= settings.get('sim_block')) return 'blok';
  if (maxScore >= settings.get('sim_warn')) return 'peringatan';
  return 'aman';
}

module.exports = { score, findSimilar, level };
