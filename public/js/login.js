import { icon } from './icons.js';

const $ = id => document.getElementById(id);
const ROLES = {
  mahasiswa: { label: 'Mahasiswa', icon: 'cap', hint: 'Gunakan NIM sebagai username.', ph: 'Username (NIM)' },
  dosen: { label: 'Dosen PA', icon: 'user', hint: 'Gunakan username dari admin (NIDN/kode dosen).', ph: 'Username (NIDN)' },
  kaprodi: { label: 'Kaprodi', icon: 'users', hint: 'Gunakan username Kaprodi dari admin.', ph: 'Username Kaprodi' },
  admin: { label: 'Admin', icon: 'shield', hint: 'Khusus pengelola sistem.', ph: 'Username admin' }
};
let role = 'mahasiswa';
try { const r = new URLSearchParams(location.search).get('role'); if (ROLES[r]) role = r; } catch { /* abaikan */ }

$('icUser').innerHTML = icon('user', 20);
$('icLock').innerHTML = icon('lock', 20);
$('eye').innerHTML = icon('eye', 20);
document.querySelectorAll('.role-btn').forEach(b => {
  const r = ROLES[b.dataset.role];
  b.innerHTML = `${icon(r.icon, 20)}<span>Login sebagai ${r.label}</span>${icon('check', 18, 'tick')}`;
  b.addEventListener('click', () => setRole(b.dataset.role));
});
$('adminLink').addEventListener('click', e => { e.preventDefault(); setRole('admin'); });

function setRole(r) {
  role = r;
  document.querySelectorAll('.role-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.role === r)));
  $('roleNow').innerHTML = `${icon(ROLES[r].icon, 16)} Masuk sebagai ${ROLES[r].label}`;
  $('username').placeholder = ROLES[r].ph;
  $('userHint').textContent = ROLES[r].hint;
  $('adminLink').textContent = r === 'admin' ? 'Bukan admin? Pilih peran di atas' : 'Login sebagai Admin';
  $('username').focus();
}
setRole(role);

$('eye').addEventListener('click', () => {
  const p = $('password');
  const show = p.type === 'password';
  p.type = show ? 'text' : 'password';
  $('eye').innerHTML = icon(show ? 'eyeoff' : 'eye', 20);
  $('eye').setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
});

function showErr(msg) { const e = $('err'); e.hidden = false; e.innerHTML = icon('alert', 18) + '<span></span>'; e.lastChild.textContent = msg; }

$('form').addEventListener('submit', async ev => {
  ev.preventDefault();
  $('err').hidden = true;
  const username = $('username').value.trim(), password = $('password').value;
  if (!username || !password) return showErr('Username dan password wajib diisi.');
  const btn = $('submit');
  btn.disabled = true; btn.textContent = 'Memeriksa…';
  try {
    const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password, role }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Login gagal.');
    location.href = '/app';
  } catch (e) {
    showErr(e.message || 'Tidak dapat terhubung ke server.');
    $('password').value = '';
    btn.disabled = false; btn.textContent = 'Masuk';
  }
});

// sudah login? langsung ke aplikasi
fetch('/api/me').then(r => { if (r.ok) location.replace('/app'); }).catch(() => {});
