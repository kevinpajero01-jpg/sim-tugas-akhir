// Helper tampilan: templating aman (auto-escape), modal, toast, format tanggal, pill status.
import { icon } from './icons.js';

const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => MAP[c]);

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(String(s));
function val(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(val).join('');
  if (v === false || v === null || v === undefined) return '';
  return esc(v);
}
// Tagged template: semua nilai di-escape kecuali hasil html`` lain atau raw()
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += val(vals[i]); });
  return new Raw(out);
}

// ----- tanggal -----
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BLN_L = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
function toDate(s) {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  const d = new Date(s); return isNaN(d) ? null : d;
}
const p2 = n => String(n).padStart(2, '0');
export const fmtDate = s => { const d = toDate(s); return d ? `${p2(d.getDate())} ${BLN[d.getMonth()]} ${d.getFullYear()}` : '—'; };
export const fmtDateLong = s => { const d = toDate(s); return d ? `${d.getDate()} ${BLN_L[d.getMonth()]} ${d.getFullYear()}` : '—'; };
export const fmtDay = s => { const d = toDate(s); return d ? `${HARI[d.getDay()]}, ${d.getDate()} ${BLN_L[d.getMonth()]} ${d.getFullYear()}` : '—'; };
export const fmtDateTime = s => { const d = toDate(s); return d ? `${fmtDate(s)}, ${p2(d.getHours())}.${p2(d.getMinutes())}` : '—'; };
export function ago(s) {
  const d = toDate(s); if (!d) return '';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} hari lalu`;
  return fmtDate(s);
}
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export function plusDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
export const fmtSize = b => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;
export const initials = n => String(n || '?').replace(/^(Dr|Ir|Prof)\.?\s+/i, '').trim().charAt(0).toUpperCase();

// ----- pill status -----
const THESIS_PILL = { diajukan: ['warn', 'Menunggu Dosen PA'], rekomendasi_pa: ['info', 'Menunggu Kaprodi'], disetujui: ['ok', 'Dalam Bimbingan'], ditolak: ['bad', 'Ditolak'], seminar_diajukan: ['warn', 'Seminar Diajukan'], seminar_disetujui: ['info', 'Seminar Disetujui'], selesai: ['ok', 'Selesai'] };
const BIM_PILL = { diajukan: ['warn', 'Menunggu Dosen'], dijadwalkan: ['info', 'Dijadwalkan'], selesai: ['ok', 'Selesai'], dibatalkan: ['muted', 'Dibatalkan'] };
const DOC_PILL = { menunggu: ['warn', 'Menunggu Review'], valid: ['ok', 'Valid'], revisi: ['bad', 'Perlu Revisi'] };
export const pill = (cls, text) => html`<span class="pill ${cls}">${text}</span>`;
export const thesisPill = s => { const [c, t] = THESIS_PILL[s] || ['muted', s]; return pill(c, t); };
export const bimPill = s => { const [c, t] = BIM_PILL[s] || ['muted', s]; return pill(c, t); };
export const docPill = s => { const [c, t] = DOC_PILL[s] || ['muted', s]; return pill(c, t); };

// ----- toast -----
export function toast(msg, type = 'ok') {
  const box = document.getElementById('toasts'); if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = icon(type === 'ok' ? 'checkcircle' : 'alert', 18) + '<span></span>';
  el.lastChild.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, type === 'ok' ? 3200 : 5200);
}

// ----- modal -----
// open({title, body (html), actions:[{label, cls, onClick(close, modalEl) }], wide})
export function openModal({ title, body, actions = [], wide = false, onMount, onClose }) {
  const prev = document.activeElement;
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Tutup">${icon('x', 20)}</button></div>
      <div class="modal-body">${body}</div>
      <div class="modal-foot"></div></div>`;
  document.body.appendChild(ov);
  const modal = ov.firstElementChild, foot = modal.querySelector('.modal-foot');
  let closed = false;
  const close = () => { if (closed) return; closed = true; ov.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus(); if (onClose) onClose(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  modal.querySelector('[data-close]').addEventListener('click', close);
  actions.forEach(a => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `btn ${a.cls || 'outline'}`; b.textContent = a.label;
    b.addEventListener('click', async () => {
      if (!a.onClick) return close();
      b.disabled = true;
      try { await a.onClick(close, modal, b); } finally { if (document.body.contains(b)) b.disabled = false; }
    });
    foot.appendChild(b);
  });
  if (!actions.length) foot.remove();
  const first = modal.querySelector('input:not([type=hidden]),textarea,select');
  (first || modal.querySelector('[data-close]')).focus();
  if (onMount) onMount(modal, close);
  return { close, modal };
}
export function confirmBox({ title, message, okLabel = 'Ya, lanjutkan', danger = false }) {
  return new Promise(res => {
    let result = false;
    openModal({
      title, body: `<p>${esc(message)}</p>`,
      onClose: () => res(result),
      actions: [
        { label: 'Batal', cls: 'outline', onClick: c => c() },
        { label: okLabel, cls: danger ? 'danger' : 'primary', onClick: c => { result = true; c(); } }
      ]
    });
  });
}
export const showFormError = (modalEl, msg) => {
  let e = modalEl.querySelector('.form-error');
  if (!e) { e = document.createElement('div'); e.className = 'form-error'; e.setAttribute('role', 'alert'); modalEl.querySelector('.modal-body').prepend(e); }
  e.innerHTML = icon('alert', 18) + '<span></span>'; e.lastChild.textContent = msg;
  e.scrollIntoView({ block: 'nearest' });
};

export const emptyState = (text, ic = 'file') => html`<div class="empty">${raw(icon(ic, 40))}<div>${text}</div></div>`;
export const loadingHtml = '<div class="loading"><div class="spinner"></div><div>Memuat…</div></div>';

// delegasi event: on(root, 'click', '[data-act]', (el, ev) => ...)
// Satu listener per (root, type, selector); pemanggilan ulang hanya mengganti handler (tidak menumpuk).
const REG = new WeakMap();
export function on(root, type, selector, fn) {
  let m = REG.get(root);
  if (!m) { m = new Map(); REG.set(root, m); }
  const key = type + '|' + selector;
  if (!m.has(key)) {
    root.addEventListener(type, ev => {
      const el = ev.target.closest(selector);
      if (el && root.contains(el)) m.get(key)(el, ev);
    });
  }
  m.set(key, fn);
}
export function readForm(root) {
  const o = {};
  root.querySelectorAll('[name]').forEach(el => {
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  });
  return o;
}
