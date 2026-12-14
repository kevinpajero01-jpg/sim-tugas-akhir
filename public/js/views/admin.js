import { api } from '../api.js';
import { icon } from '../icons.js';
import { html, raw, on, toast, openModal, confirmBox, showFormError, fmtDateTime, pill, emptyState, readForm, esc } from '../ui.js';

const I = (n, s = 20) => raw(icon(n, s));
const ROLE = { mahasiswa: 'Mahasiswa', dosen: 'Dosen PA', kaprodi: 'Kaprodi', admin: 'Admin' };
const ROLE_CLS = { mahasiswa: 'info', dosen: 'ok', kaprodi: 'warn', admin: '' };

async function dashboard(ctx) {
  const { el, user } = ctx;
  const d = await api.get('/api/admin/stats');
  el.innerHTML = html`
    <div class="page-head"><div><h1>Dashboard Admin</h1><p>Selamat datang, <b>${user.nama}</b>. Akun hanya dibuat dan dikelola oleh admin.</p></div><a class="btn primary" href="#/akun?new=1">${I('userplus', 18)} Tambah Akun</a></div>
    <div class="grid g4" style="margin-bottom:20px">
      <div class="card stat"><div class="tile blue">${I('cap', 22)}</div><div class="lbl">Mahasiswa</div><div class="num">${d.mahasiswa}</div></div>
      <div class="card stat"><div class="tile green">${I('user', 22)}</div><div class="lbl">Dosen PA</div><div class="num">${d.dosen}</div></div>
      <div class="card stat"><div class="tile amber">${I('users', 22)}</div><div class="lbl">Kaprodi</div><div class="num">${d.kaprodi}</div></div>
      <div class="card stat"><div class="tile red">${I('ban', 22)}</div><div class="lbl">Akun nonaktif</div><div class="num">${d.nonaktif}</div></div>
    </div>
    <div class="card"><div class="card-head"><h3>Akun Terbaru</h3><a class="link-all" href="#/akun">Kelola Akun ${I('chevron', 14)}</a></div>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Dibuat</th></tr></thead><tbody>
      ${d.recent.map(u => html`<tr><td class="bold">${u.nama}</td><td>${u.username}</td><td>${pill(ROLE_CLS[u.role], ROLE[u.role])}</td><td class="nowrap">${fmtDateTime(u.created_at)}</td></tr>`)}</tbody></table></div></div>`.toString();
}

function showCredential(title, user, password) {
  openModal({
    title, body: html`<div class="alert warn" style="margin-bottom:14px">${I('warn')}<div>Catat dan serahkan kredensial ini kepada pemilik akun. <b>Password hanya ditampilkan sekali</b> dan tidak dapat dilihat lagi.</div></div>
      <dl class="kv"><dt>Nama</dt><dd>${user.nama}</dd><dt>Peran</dt><dd>${ROLE[user.role]}</dd><dt>Username</dt><dd><b>${user.username}</b></dd>
      <dt>Password</dt><dd><code id="pw" style="font-size:16px;font-weight:700;background:var(--primary-50);padding:4px 10px;border-radius:8px">${password}</code></dd></dl>`.toString(),
    actions: [{ label: 'Salin Kredensial', cls: 'soft', onClick: async () => {
      try { await navigator.clipboard.writeText(`Username: ${user.username}\nPassword: ${password}`); toast('Kredensial disalin.'); } catch { toast('Tidak dapat menyalin otomatis. Salin manual.', 'bad'); }
    } }, { label: 'Selesai', cls: 'primary' }]
  });
}

async function akun(ctx) {
  const { el } = ctx;
  const [d, dos] = await Promise.all([api.get('/api/admin/users'), api.get('/api/admin/dosen-options')]);
  const f = { q: '', role: '' };
  el.innerHTML = html`
    <div class="page-head"><div><h1>Kelola Akun</h1><p>Buat akun, atur password, dan nonaktifkan pengguna</p></div><button class="btn primary" data-act="new">${I('userplus', 18)} Tambah Akun</button></div>
    <div class="card"><div class="filters"><input class="input" id="q" placeholder="Cari nama / username…" aria-label="Cari">
      <select class="input" id="role" aria-label="Filter peran"><option value="">Semua peran</option>${Object.entries(ROLE).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></div>
      <div id="tb"></div></div>`.toString();

  const draw = () => {
    const rows = d.items.filter(u => (!f.role || u.role === f.role) && (!f.q || (u.nama + u.username).toLowerCase().includes(f.q)));
    el.querySelector('#tb').innerHTML = (rows.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Keterangan</th><th>Login terakhir</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
      ${rows.map(u => html`<tr><td class="bold">${u.nama}</td><td>${u.username}</td><td>${pill(ROLE_CLS[u.role], ROLE[u.role])}</td>
        <td class="small">${u.role === 'mahasiswa' ? `Angkatan ${u.angkatan} · PA: ${u.pa ? u.pa.nama.replace(/,.*$/, '') : '—'}` : u.role === 'dosen' ? `Kuota ${u.kuota}` : '—'}</td>
        <td class="small nowrap">${u.last_login ? fmtDateTime(u.last_login) : 'Belum pernah'}</td><td>${u.active ? pill('ok', 'Aktif') : pill('muted', 'Nonaktif')}</td>
        <td><div class="actions"><button class="btn outline sm" data-act="edit" data-id="${u.id}">Edit</button><button class="btn soft sm" data-act="reset" data-id="${u.id}">${I('key', 14)} Reset Password</button>
          <button class="btn ${u.active ? 'danger' : 'outline'} sm" data-act="toggle" data-id="${u.id}">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button></div></td></tr>`)}</tbody></table></div>` : emptyState('Tidak ada akun yang cocok.', 'users')).toString();
  };
  draw();
  el.querySelector('#q').addEventListener('input', e => { f.q = e.target.value.trim().toLowerCase(); draw(); });
  el.querySelector('#role').addEventListener('change', e => { f.role = e.target.value; draw(); });
  const reload = () => akun({ ...ctx, params: {} });
  const find = id => d.items.find(u => u.id === Number(id));

  const form = (u) => {
    const isNew = !u;
    return html`<form id="fu" novalidate autocomplete="off">
      <div class="row cols-2">
        <div class="field"><label for="role2">Peran *</label><select class="input" id="role2" name="role" ${isNew ? '' : 'disabled'}>${Object.entries(ROLE).map(([k, v]) => html`<option value="${k}" ${u && u.role === k ? 'selected' : ''}>${v}</option>`)}</select></div>
        <div class="field"><label for="un">Username *</label><input class="input" id="un" name="username" value="${u ? u.username : ''}" ${isNew ? '' : 'readonly'} maxlength="30" placeholder="NIM / NIDN / kode"></div>
      </div>
      <div class="field"><label for="nm">Nama lengkap *</label><input class="input" id="nm" name="nama" value="${u ? u.nama : ''}" maxlength="100"></div>
      <div class="row cols-2"><div class="field"><label for="em">Email</label><input class="input" id="em" name="email" type="email" value="${u && u.email || ''}" maxlength="120"></div>
        <div class="field"><label for="hp">No. HP</label><input class="input" id="hp" name="phone" value="${u && u.phone || ''}" maxlength="20"></div></div>
      <div id="mhsBox"><div class="row cols-2"><div class="field"><label for="ang">Angkatan *</label><input class="input" id="ang" name="angkatan" value="${u && u.angkatan || ''}" maxlength="4" placeholder="2022"></div>
        <div class="field"><label for="pa">Dosen PA *</label><select class="input" id="pa" name="pa_id"><option value="">— Pilih —</option>${dos.items.map(o => html`<option value="${o.id}" ${u && u.pa && u.pa.id === o.id ? 'selected' : ''}>${o.nama}</option>`)}</select></div></div></div>
      <div id="dsnBox"><div class="field" style="max-width:220px"><label for="kq">Kuota bimbingan *</label><input class="input" id="kq" name="kuota" type="number" min="1" max="30" value="${u && u.kuota || 8}"><div class="hint">Jumlah mahasiswa aktif yang dapat dibimbing.</div></div></div>
      ${isNew ? html`<div class="field"><label for="pw">Password awal</label><input class="input" id="pw" name="password" type="text" autocomplete="off" placeholder="Kosongkan untuk dibuat otomatis" maxlength="100"><div class="hint">Minimal 8 karakter, huruf dan angka. Pengguna dapat menggantinya di menu Profil.</div></div>` : ''}
    </form>`;
  };
  const syncRole = m => {
    const r = m.querySelector('#role2').value;
    m.querySelector('#mhsBox').hidden = r !== 'mahasiswa'; m.querySelector('#dsnBox').hidden = r !== 'dosen';
  };

  const openForm = u => openModal({
    title: u ? `Edit Akun — ${u.username}` : 'Tambah Akun', wide: true, body: form(u).toString(), onMount: m => { syncRole(m); m.querySelector('#role2').addEventListener('change', () => syncRole(m)); },
    actions: [{ label: 'Batal', cls: 'outline' }, { label: u ? 'Simpan' : 'Buat Akun', cls: 'primary', onClick: async (close, m) => {
      const data = readForm(m.querySelector('#fu'));
      if (u) data.role = u.role;
      if (!data.password) delete data.password;
      if (data.role !== 'mahasiswa') { delete data.angkatan; delete data.pa_id; }
      if (data.role !== 'dosen') delete data.kuota;
      try {
        if (u) { await api.put(`/api/admin/users/${u.id}`, data); close(); toast('Akun diperbarui.'); }
        else { const r = await api.post('/api/admin/users', data); close(); showCredential('Akun Berhasil Dibuat', r.user, r.password); }
        await reload();
      } catch (e) { showFormError(m, e.message); }
    } }]
  });

  on(el, 'click', '[data-act=new]', () => openForm(null));
  on(el, 'click', '[data-act=edit]', b => openForm(find(b.dataset.id)));
  on(el, 'click', '[data-act=reset]', async b => {
    const u = find(b.dataset.id);
    if (!(await confirmBox({ title: 'Atur ulang password?', message: `Password ${u.nama} akan diganti dengan password baru acak dan semua sesi loginnya diakhiri.`, okLabel: 'Reset Password' }))) return;
    try { const r = await api.post(`/api/admin/users/${u.id}/reset-password`, {}); showCredential('Password Baru', u, r.password); } catch (e) { toast(e.message, 'bad'); }
  });
  on(el, 'click', '[data-act=toggle]', async b => {
    const u = find(b.dataset.id);
    if (u.active && !(await confirmBox({ title: 'Nonaktifkan akun?', message: `${u.nama} tidak akan bisa login sampai diaktifkan kembali.`, okLabel: 'Nonaktifkan', danger: true }))) return;
    try { await api.post(`/api/admin/users/${u.id}/toggle-active`); toast(u.active ? 'Akun dinonaktifkan.' : 'Akun diaktifkan.'); await reload(); } catch (e) { toast(e.message, 'bad'); }
  });
  if (ctx.params.new === '1') openForm(null);
  void esc;
}

export const admin = { dashboard, akun };
