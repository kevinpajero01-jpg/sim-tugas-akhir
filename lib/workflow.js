// Mesin status (state machine) tugas akhir + perhitungan progres.
const { db, now, ymd, daysBetween } = require('./db');
const settings = require('./settings');

const STATUS_LABEL = {
  diajukan: 'Menunggu Dosen PA',
  rekomendasi_pa: 'Menunggu Kaprodi',
  disetujui: 'Dalam Bimbingan',
  ditolak: 'Judul Ditolak',
  seminar_diajukan: 'Menunggu Persetujuan Seminar',
  seminar_disetujui: 'Seminar Disetujui',
  selesai: 'Selesai'
};

// Transisi yang sah. Selain ini ditolak dengan error (tidak ada loncat status).
const TRANSITIONS = {
  diajukan: ['rekomendasi_pa', 'ditolak'],
  rekomendasi_pa: ['disetujui', 'ditolak'],
  disetujui: ['seminar_diajukan'],
  seminar_diajukan: ['seminar_disetujui', 'disetujui'],
  seminar_disetujui: ['selesai'],
  selesai: [],
  ditolak: []
};
const BIM_TRANSITIONS = {
  diajukan: ['dijadwalkan', 'dibatalkan'],
  dijadwalkan: ['dijadwalkan', 'selesai', 'dibatalkan'],
  selesai: [],
  dibatalkan: []
};

function canTransition(from, to) { return (TRANSITIONS[from] || []).includes(to); }
function canBimTransition(from, to) { return (BIM_TRANSITIONS[from] || []).includes(to); }

class FlowError extends Error {
  constructor(message, status = 409) { super(message); this.status = status; }
}

function moveThesis(thesis, to, fields = {}) {
  if (!canTransition(thesis.status, to)) {
    throw new FlowError(`Perubahan status tidak valid: ${STATUS_LABEL[thesis.status]} → ${STATUS_LABEL[to]}.`);
  }
  const cols = { status: to, updated_at: now(), ...fields };
  const keys = Object.keys(cols);
  db.prepare(`UPDATE thesis SET ${keys.map(k => `${k}=@${k}`).join(',')} WHERE id=@id`).run({ ...cols, id: thesis.id });
  return db.prepare('SELECT * FROM thesis WHERE id=?').get(thesis.id);
}

function activeThesis(studentId) {
  return db.prepare("SELECT * FROM thesis WHERE student_id=? AND status!='ditolak' ORDER BY id DESC LIMIT 1").get(studentId)
    || db.prepare('SELECT * FROM thesis WHERE student_id=? ORDER BY id DESC LIMIT 1').get(studentId)
    || null;
}

// Kuota: jumlah mahasiswa aktif yang sedang dibimbing dosen (judul sudah disetujui, belum selesai)
function loadOf(dosenId) {
  return db.prepare(`SELECT COUNT(*) c FROM thesis WHERE pembimbing_id=? AND status IN ('disetujui','seminar_diajukan','seminar_disetujui')`).get(dosenId).c;
}

function studentStats(studentId, thesisId) {
  const q = (sql, ...a) => db.prepare(sql).get(...a).c;
  return {
    bimbinganSelesai: thesisId ? q("SELECT COUNT(*) c FROM bimbingan WHERE thesis_id=? AND status='selesai'", thesisId) : 0,
    bimbinganTotal: thesisId ? q("SELECT COUNT(*) c FROM bimbingan WHERE thesis_id=? AND status!='dibatalkan'", thesisId) : 0,
    dokumenTotal: thesisId ? q('SELECT COUNT(*) c FROM documents WHERE thesis_id=?', thesisId) : 0,
    dokumenValid: thesisId ? q("SELECT COUNT(*) c FROM documents WHERE thesis_id=? AND status='valid'", thesisId) : 0,
    dokumenMenunggu: thesisId ? q("SELECT COUNT(*) c FROM documents WHERE thesis_id=? AND status='menunggu'", thesisId) : 0,
    revisiTerbuka: thesisId ? q("SELECT COUNT(*) c FROM revisions WHERE thesis_id=? AND status='terbuka'", thesisId) : 0
  };
}

const AFTER_APPROVE = ['disetujui', 'seminar_diajukan', 'seminar_disetujui', 'selesai'];

function buildSteps(t, st) {
  const min = settings.get('min_bimbingan');
  const raw = [
    { key: 'judul', label: 'Pengajuan Judul', done: !!t && t.status !== 'ditolak', date: t && t.submitted_at },
    { key: 'pembimbing', label: 'Persetujuan Judul & Pembimbing', done: !!t && AFTER_APPROVE.includes(t.status), date: t && t.kaprodi_decided_at },
    { key: 'bimbingan', label: `Bimbingan Rutin (${st.bimbinganSelesai}/${min})`, done: !!t && (st.bimbinganSelesai >= min || ['seminar_disetujui', 'selesai'].includes(t.status)) },
    { key: 'dokumen', label: 'Dokumen & Revisi', done: !!t && ((st.dokumenValid >= 1 && st.revisiTerbuka === 0) || ['seminar_disetujui', 'selesai'].includes(t.status)) },
    { key: 'seminar', label: 'Persetujuan Seminar', done: !!t && ['seminar_disetujui', 'selesai'].includes(t.status), date: t && t.seminar_date },
    { key: 'selesai', label: 'Tugas Akhir Selesai', done: !!t && t.status === 'selesai', date: t && t.completed_at }
  ];
  let blocked = false;
  const steps = raw.map(s => {
    const done = s.done && !blocked;
    if (!done) blocked = true;
    return { ...s, done };
  });
  const cur = steps.findIndex(s => !s.done);
  steps.forEach((s, i) => { s.state = s.done ? 'done' : (i === cur ? 'current' : 'todo'); });
  return steps;
}

function progressOf(t, st) {
  const steps = buildSteps(t, st);
  return { steps, percent: Math.round((steps.filter(s => s.done).length / steps.length) * 100) };
}

// Tanggal aktivitas terakhir (bimbingan selesai terakhir, atau tanggal judul disetujui)
function lastActivity(t) {
  if (!t || !['disetujui', 'seminar_diajukan'].includes(t.status)) return null;
  const b = db.prepare("SELECT MAX(tanggal) d FROM bimbingan WHERE thesis_id=? AND status='selesai'").get(t.id).d;
  const base = b || (t.kaprodi_decided_at ? ymd(new Date(t.kaprodi_decided_at)) : null);
  return base;
}
function riskOf(t) {
  const last = lastActivity(t);
  if (!last) return { risk: false, days: null, last: null };
  const days = daysBetween(last, ymd());
  return { risk: days > settings.get('risk_days'), days, last };
}

// Ringkasan 1 mahasiswa untuk daftar pemantauan
function summarize(student) {
  const t = activeThesis(student.id);
  const st = studentStats(student.id, t && t.id);
  const pr = progressOf(t, st);
  const dosen = t && t.pembimbing_id ? db.prepare('SELECT id,nama FROM users WHERE id=?').get(t.pembimbing_id) : null;
  const pa = student.pa_id ? db.prepare('SELECT id,nama FROM users WHERE id=?').get(student.pa_id) : null;
  return {
    id: student.id, nama: student.nama, username: student.username, angkatan: student.angkatan, active: !!student.active,
    pa, pembimbing: dosen,
    thesis: t ? { id: t.id, judul: t.judul, status: t.status, label: STATUS_LABEL[t.status], similarity: t.similarity, seminar_date: t.seminar_date } : null,
    percent: pr.percent, stats: st, ...riskOf(t)
  };
}

function stageOf(t) {
  if (!t || t.status === 'ditolak') return 'belum';
  if (['diajukan', 'rekomendasi_pa'].includes(t.status)) return 'judul';
  if (t.status === 'disetujui') return 'bimbingan';
  if (['seminar_diajukan', 'seminar_disetujui'].includes(t.status)) return 'seminar';
  return 'selesai';
}

module.exports = {
  STATUS_LABEL, TRANSITIONS, BIM_TRANSITIONS, FlowError, canTransition, canBimTransition, moveThesis,
  activeThesis, loadOf, studentStats, progressOf, buildSteps, lastActivity, riskOf, summarize, stageOf, AFTER_APPROVE
};
