import { icon } from './icons.js';
import { STRUKTUR, HIGHLIGHT } from './struktur.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

$('loginIcon').innerHTML = icon('user', 18);
$('startIcon').innerHTML = icon('arrow', 18);
$('troIcon').innerHTML = icon('trophy', 28);
$('chev').innerHTML = icon('chevron', 18);
$('cBuilding').innerHTML = icon('building', 24);
$('cKey').innerHTML = icon('key', 24);
$('cShield').innerHTML = icon('shield', 24);

const FEATURES = [
  ['user', 'Login', 'Masuk sesuai hak akses'],
  ['edit', 'Pengajuan Judul', 'Ajukan judul tugas akhir Anda'],
  ['users', 'Bimbingan', 'Catat kegiatan bimbingan'],
  ['upload', 'Upload Berkas', 'Kirim dokumen tugas akhir'],
  ['bell', 'Notifikasi', 'Dapatkan informasi terbaru'],
  ['chart', 'Pantau Progres', 'Lihat perkembangan tugas akhir Anda']
];
$('features').innerHTML = FEATURES.map(([ic, t, d]) => `
  <a class="feat" href="/login">
    <span class="circ">${icon(ic, 30)}</span>
    <h3>${esc(t)}</h3><p>${esc(d)}</p>
    <span class="go">${icon('arrow', 16)}</span>
  </a>`).join('');

$('leaders').innerHTML = STRUKTUR.filter(r => HIGHLIGHT.includes(r[0])).map(([jab, nama, fst]) => `
  <div class="leader ${fst ? 'hl' : ''}"><div class="r">${esc(jab)}</div><div class="n">${esc(nama)}</div></div>`).join('');

$('struktur').innerHTML = STRUKTUR.map(([jab, nama], i) => `<tr><td>${i + 1}</td><td>${esc(jab)}</td><td>${esc(nama)}</td></tr>`).join('');

// Tandai menu aktif saat menggulir
const links = [...document.querySelectorAll('.site-nav a')];
const targets = links.map(a => document.querySelector(a.getAttribute('href')));
function onScroll() {
  const y = window.scrollY + 140;
  let idx = 0;
  targets.forEach((t, i) => { if (t && t.offsetTop <= y) idx = i; });
  links.forEach((a, i) => a.classList.toggle('active', i === idx));
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Jika sudah login, tombol langsung ke aplikasi
fetch('/api/me').then(r => r.ok ? r.json() : null).then(d => {
  if (!d) return;
  $('loginBtn').href = '/app';
  $('loginBtn').lastChild.textContent = ' Masuk ke Aplikasi';
}).catch(() => {});
