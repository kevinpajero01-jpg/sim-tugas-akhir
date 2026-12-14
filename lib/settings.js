const { db } = require('./db');
const { DEFAULT_SETTINGS } = require('./config');

function get(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  const v = row ? Number(row.value) : DEFAULT_SETTINGS[key];
  return Number.isFinite(v) ? v : DEFAULT_SETTINGS[key];
}
function all() {
  const out = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) out[k] = get(k);
  return out;
}
// batas nilai yang masuk akal untuk tiap parameter
const LIMITS = {
  min_bimbingan: [1, 30], risk_days: [7, 120], sim_block: [60, 100],
  sim_warn: [20, 99], kuota_default: [1, 30], revisi_hari: [1, 60]
};
function update(patch) {
  const errors = [];
  const clean = {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    if (patch[k] === undefined) continue;
    const n = Number(patch[k]);
    if (!Number.isInteger(n) || n < lo || n > hi) errors.push(`${k} harus bilangan bulat ${lo}–${hi}`);
    else clean[k] = n;
  }
  const warn = clean.sim_warn ?? get('sim_warn');
  const block = clean.sim_block ?? get('sim_block');
  if (warn >= block) errors.push('Batas peringatan kemiripan harus lebih kecil dari batas penolakan.');
  if (errors.length) return { errors };
  const up = db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  for (const [k, v] of Object.entries(clean)) up.run(k, String(v));
  return { settings: all() };
}

module.exports = { get, all, update };
