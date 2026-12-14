import { api } from './api.js';
import { icon } from './icons.js';
import { html, esc, raw, loadingHtml, toast, initials, confirmBox } from './ui.js';
import { common } from './views/common.js';
import { mahasiswa } from './views/mahasiswa.js';
import { dosen } from './views/dosen.js';
import { kaprodi } from './views/kaprodi.js';
import { admin } from './views/admin.js';

const ROLE_LABEL = { mahasiswa: 'Mahasiswa', dosen: 'Dosen PA', kaprodi: 'Kaprodi', admin: 'Admin' };
const MENUS = {
  mahasiswa: [['dashboard', 'Dashboard', 'home'], ['judul', 'Pengajuan Judul', 'edit'], ['bimbingan', 'Bimbingan', 'users'], ['berkas', 'Upload Berkas', 'upload'], ['revisi', 'Revisi', 'pencil'], ['notifikasi', 'Notifikasi', 'bell'], ['profil', 'Profil', 'user']],
  dosen: [['dashboard', 'Dashboard', 'home'], ['mahasiswa', 'Mahasiswa', 'users'], ['bimbingan', 'Bimbingan', 'calendar'], ['persetujuan', 'Persetujuan', 'clipboard'], ['revisi', 'Revisi', 'pencil'], ['notifikasi', 'Notifikasi', 'bell'], ['profil', 'Profil', 'user']],
  kaprodi: [['dashboard', 'Dashboard', 'home'], ['persetujuan', 'Persetujuan Judul', 'clipboard'], ['monitoring', 'Pemantauan', 'gauge'], ['dosen', 'Beban Dosen', 'users'], ['pengumuman', 'Pengumuman', 'megaphone'], ['pengaturan', 'Pengaturan Alur', 'sliders'], ['notifikasi', 'Notifikasi', 'bell'], ['profil', 'Profil', 'user']],
  admin: [['dashboard', 'Dashboard', 'home'], ['akun', 'Kelola Akun', 'users'], ['profil', 'Profil', 'user']]
};
const MODS = { mahasiswa, dosen, kaprodi, admin };

const state = { user: null, unread: 0 };
let root, view, renderToken = 0;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, q] = h.split('?');
  return { name: path || 'dashboard', params: Object.fromEntries(new URLSearchParams(q || '')) };
}
export const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };

function avatarHtml(u, cls = '') {
  return u.hasAvatar
    ? `<span class="avatar ${cls}"><img src="/api/users/${u.id}/avatar?v=${Date.now() % 100000}" alt=""></span>`
    : `<span class="avatar ${cls}" aria-hidden="true">${esc(initials(u.nama))}</span>`;
}

function shell() {
  const u = state.user;
  const menu = MENUS[u.role];
  root.innerHTML = `
  <div class="app">
    <aside class="sidebar" id="sidebar" aria-label="Menu samping">
      <a class="brand" href="#/dashboard"><img src="/img/logo.svg" alt=""><span><span class="t1">TA Bimbingan</span><span class="t2">Universitas</span></span></a>
      <div class="role-tag">${esc(ROLE_LABEL[u.role])}</div>
      <nav class="nav" id="nav">
        ${menu.map(([k, label, ic]) => `<a href="#/${k}" data-k="${k}">${icon(ic, 20)}<span>${esc(label)}</span>${k === 'notifikasi' ? '<span class="badge" id="navBadge" hidden></span>' : ''}</a>`).join('')}
      </nav>
      <button class="logout" id="logout">${icon('logout', 20)}<span>Keluar</span></button>
    </aside>
    <div class="scrim" id="scrim"></div>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" id="menuBtn" aria-label="Buka menu">${icon('menu', 22)}</button>
        <span class="spacer"></span>
        <button class="icon-btn" id="themeBtn" aria-label="Ganti tema terang/gelap" title="Ganti tema"></button>
        ${u.role === 'admin' ? '' : `<a class="icon-btn" href="#/notifikasi" aria-label="Notifikasi" id="bell">${icon('bell', 22)}<span class="notif-dot" id="bellDot" hidden></span></a>`}
        <a href="#/profil" aria-label="Profil saya" title="${esc(u.nama)}">${avatarHtml(u)}</a>
      </header>
      <main class="content" id="view" tabindex="-1"></main>
    </div>
  </div>`;
  view = root.querySelector('#view');
  const sb = root.querySelector('#sidebar'), scrim = root.querySelector('#scrim');
  const toggle = open => { sb.classList.toggle('open', open); scrim.classList.toggle('show', open); };
  root.querySelector('#menuBtn').addEventListener('click', () => toggle(!sb.classList.contains('open')));
  scrim.addEventListener('click', () => toggle(false));
  root.querySelector('#nav').addEventListener('click', e => { if (e.target.closest('a')) toggle(false); });
  root.querySelector('#logout').addEventListener('click', async () => {
    if (!(await confirmBox({ title: 'Keluar dari akun?', message: 'Anda harus login kembali untuk mengakses sistem.', okLabel: 'Keluar' }))) return;
    await api.post('/api/auth/logout').catch(() => {});
    location.href = '/login';
  });
  const tb = root.querySelector('#themeBtn');
  const paintTheme = () => { tb.innerHTML = icon(document.documentElement.getAttribute('data-theme') === 'dark' ? 'sun' : 'moon', 20); };
  tb.addEventListener('click', () => setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', paintTheme));
  paintTheme();
  paintBadges();
}

export function setTheme(t, cb) {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('ta_theme', t); } catch { /* abaikan */ }
  if (cb) cb();
}

function paintBadges() {
  const n = state.unread;
  const nb = document.getElementById('navBadge'), bd = document.getElementById('bellDot');
  if (nb) { nb.hidden = !n; nb.textContent = n > 99 ? '99+' : n; }
  if (bd) { bd.hidden = !n; bd.textContent = n > 99 ? '99+' : n; }
}
export function setUnread(n) { state.unread = n; paintBadges(); }
export async function refreshMe() {
  try { const d = await api.get('/api/me'); state.user = d.user; state.unread = d.unread; paintBadges(); } catch { /* abaikan */ }
}

async function route() {
  const { name, params } = parseHash();
  const token = ++renderToken;
  const u = state.user;
  const mods = { ...MODS[u.role], ...common };
  const fn = mods[name];
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.dataset.k === name));
  if (!fn || (name === 'notifikasi' && u.role === 'admin')) { location.hash = '#/dashboard'; return; }
  // elemen baru tiap navigasi agar event listener halaman sebelumnya tidak menumpuk
  const fresh = document.createElement('main');
  fresh.className = 'content'; fresh.id = 'view'; fresh.tabIndex = -1;
  view.replaceWith(fresh); view = fresh;
  view.innerHTML = loadingHtml;
  const ctx = { el: view, user: u, params, go, setUnread, refreshMe, state, isCurrent: () => token === renderToken, avatarHtml };
  try {
    await fn(ctx);
    if (token === renderToken) { window.scrollTo({ top: 0 }); }
  } catch (e) {
    if (token !== renderToken) return;
    view.innerHTML = html`<div class="card"><div class="alert bad">${raw(icon('alert', 20))}<div><b>Halaman tidak dapat dimuat.</b><br>${e.message || 'Terjadi kesalahan.'}</div></div></div>`.toString();
  }
}

async function boot() {
  root = document.getElementById('root');
  try {
    const d = await api.get('/api/me');
    state.user = d.user; state.unread = d.unread;
  } catch { location.href = '/login'; return; }
  document.title = `${ROLE_LABEL[state.user.role]} — TA Bimbingan`;
  shell();
  window.addEventListener('hashchange', route);
  route();
  setInterval(async () => { if (document.visibilityState === 'visible') await refreshMe(); }, 60000);
}
boot();
export { toast };
