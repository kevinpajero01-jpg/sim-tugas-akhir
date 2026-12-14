// Halaman yang sama untuk semua peran: Notifikasi dan Profil
import { api } from '../api.js';
import { icon } from '../icons.js';
import { html, raw, on, toast, ago, fmtDate, emptyState, readForm, initials } from '../ui.js';
import { setTheme } from '../app.js';

const NOTIF_ICON = {
  judul: ['edit', ''], bimbingan: ['users', 'info'], jadwal: ['calendar', 'info'], dokumen: ['file', 'ok'], revisi: ['pencil', 'warn'],
  tenggat: ['clock', 'bad'], seminar: ['trophy', 'ok'], selesai: ['checkcircle', 'ok'], risiko: ['warn', 'bad'], pengumuman: ['megaphone', ''], info: ['info', '']
};

async function notifikasi(ctx) {
  const { el } = ctx;
  const draw = async () => {
    const d = await api.get('/api/notifications');
    ctx.setUnread(d.unread);
    el.innerHTML = html`
      <div class="page-head"><div><h1>Notifikasi</h1><p>Informasi terbaru untuk Anda</p></div>
        <button class="btn outline" data-act="all" ${d.unread ? '' : 'disabled'}>${raw(icon('check', 18))} Tandai Semua Dibaca</button></div>
      <div class="card">${d.items.length ? d.items.map(n => {
        const [ic, cls] = NOTIF_ICON[n.type] || NOTIF_ICON.info;
        return html`<div class="notif ${n.is_read ? '' : 'unread'}" data-id="${n.id}" data-link="${n.link || ''}" role="link" tabindex="0">
          <span class="ico ${cls}">${raw(icon(ic, 20))}</span>
          <div class="body"><div class="ttl">${n.title}</div>${n.message ? html`<div class="msg">${n.message}</div>` : ''}</div>
          <span class="time">${ago(n.created_at)}</span></div>`;
      }) : emptyState('Belum ada notifikasi.', 'bell')}</div>`.toString();
  };
  await draw();
  el.onclick = async ev => {
    const all = ev.target.closest('[data-act=all]');
    if (all) { await api.post('/api/notifications/read-all'); toast('Semua notifikasi ditandai dibaca.'); return draw(); }
    const n = ev.target.closest('.notif');
    if (n) {
      await api.post(`/api/notifications/${n.dataset.id}/read`).catch(() => {});
      if (n.dataset.link) location.hash = n.dataset.link; else draw();
    }
  };
  el.onkeydown = ev => { if (ev.key === 'Enter' && ev.target.classList.contains('notif')) ev.target.click(); };
}

async function profil(ctx) {
  const { el, user } = ctx;
  let u = (await api.get('/api/me')).user;
  const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
  let tab = ctx.params.tab || 'akun';

  const idLabel = u.role === 'mahasiswa' ? 'NIM' : 'Username';
  const draw = () => {
    el.innerHTML = html`
      <div class="page-head"><div><h1>Profil Saya</h1><p>Kelola informasi akun Anda</p></div></div>
      <div class="grid" style="grid-template-columns:minmax(220px,300px) minmax(0,1fr);align-items:start" id="pgrid">
        <div class="card" style="text-align:center">
          <div style="display:flex;justify-content:center;margin-bottom:14px">${raw(ctx.avatarHtml(u, 'xl'))}</div>
          <div class="bold">${u.nama}</div>
          <div class="small muted">${{ mahasiswa: 'Mahasiswa', dosen: 'Dosen PA', kaprodi: 'Kaprodi', admin: 'Admin' }[u.role]} · ${u.prodi}</div>
          <label class="btn outline sm" style="margin-top:14px;cursor:pointer">${raw(icon('camera', 16))} Ubah Foto
            <input type="file" id="foto" accept="image/png,image/jpeg,image/webp" hidden></label>
          <div class="hint small muted" style="margin-top:8px">PNG/JPG/WEBP, maks 1 MB</div>
        </div>
        <div class="card">
          <div class="tabs" role="tablist">
            ${[['akun', 'Pengaturan Akun'], ['password', 'Ubah Password'], ['preferensi', 'Preferensi']].map(([k, l]) =>
              html`<button class="tab" role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`)}
          </div>
          <div id="tabBody"></div>
        </div>
      </div>`.toString();
    if (window.innerWidth < 760) el.querySelector('#pgrid').style.gridTemplateColumns = '1fr';
    drawTab();
  };

  const drawTab = () => {
    const b = el.querySelector('#tabBody');
    if (tab === 'akun') {
      b.innerHTML = html`<form id="fAkun" novalidate>
        <div class="row cols-2">
          <div class="field"><label for="nama">Nama Lengkap</label><input class="input" id="nama" name="nama" value="${u.nama}" maxlength="100" required></div>
          <div class="field"><label>${idLabel}</label><input class="input" value="${u.username}" readonly></div>
        </div>
        <div class="row cols-2">
          <div class="field"><label>Program Studi</label><input class="input" value="${u.prodi || ''}" readonly></div>
          <div class="field"><label for="email">Email</label><input class="input" id="email" name="email" type="email" value="${u.email || ''}" maxlength="120"></div>
        </div>
        <div class="row cols-2">
          <div class="field"><label for="phone">No. HP</label><input class="input" id="phone" name="phone" value="${u.phone || ''}" maxlength="20" inputmode="tel"></div>
          ${u.role === 'mahasiswa' ? html`<div class="field"><label>Dosen PA</label><input class="input" value="${u.pa ? u.pa.nama : '—'}" readonly></div>` : u.role === 'dosen' ? html`<div class="field"><label>Kuota Bimbingan</label><input class="input" value="${u.kuota} mahasiswa" readonly></div>` : ''}
        </div>
        <div id="akunErr"></div>
        <div style="text-align:right"><button class="btn primary" type="submit">Simpan Perubahan</button></div></form>`.toString();
      b.querySelector('#fAkun').onsubmit = async ev => {
        ev.preventDefault();
        try {
          const d = await api.put('/api/me', readForm(ev.target));
          u = d.user; toast('Profil diperbarui.'); await ctx.refreshMe();
        } catch (e) { b.querySelector('#akunErr').innerHTML = html`<div class="form-error">${e.message}</div>`.toString(); }
      };
    } else if (tab === 'password') {
      b.innerHTML = html`<form id="fPw" novalidate style="max-width:440px">
        <div class="alert info" style="margin-bottom:16px">${raw(icon('info', 18))}<div>Password baru minimal 8 karakter dan mengandung huruf serta angka. Sesi di perangkat lain akan diakhiri.</div></div>
        <div class="field"><label for="cur">Password saat ini</label><input class="input" id="cur" name="current" type="password" autocomplete="current-password" required></div>
        <div class="field"><label for="nw">Password baru</label><input class="input" id="nw" name="next" type="password" autocomplete="new-password" minlength="8" required></div>
        <div class="field"><label for="nw2">Ulangi password baru</label><input class="input" id="nw2" name="again" type="password" autocomplete="new-password" required></div>
        <div id="pwErr"></div>
        <button class="btn primary" type="submit">Ubah Password</button></form>`.toString();
      b.querySelector('#fPw').onsubmit = async ev => {
        ev.preventDefault();
        const f = readForm(ev.target), err = b.querySelector('#pwErr');
        if (f.next !== f.again) { err.innerHTML = '<div class="form-error">Konfirmasi password tidak sama.</div>'; return; }
        try {
          await api.post('/api/me/password', { current: f.current, next: f.next });
          ev.target.reset(); err.innerHTML = ''; toast('Password berhasil diubah.');
        } catch (e) { err.innerHTML = html`<div class="form-error">${e.message}</div>`.toString(); }
      };
    } else {
      b.innerHTML = html`<div style="max-width:440px">
        <div class="field"><label for="tema">Mode Tampilan</label>
          <select class="input" id="tema"><option value="light" ${isDark() ? '' : 'selected'}>Terang</option><option value="dark" ${isDark() ? 'selected' : ''}>Gelap</option></select>
          <div class="hint">Pengaturan ini disimpan di peramban ini.</div></div>
        <p class="small muted">Notifikasi ditampilkan di dalam aplikasi (ikon lonceng) dan diperbarui otomatis.</p></div>`.toString();
      b.querySelector('#tema').onchange = e => setTheme(e.target.value, () => {
        const tb = document.getElementById('themeBtn'); if (tb) tb.innerHTML = icon(e.target.value === 'dark' ? 'sun' : 'moon', 20);
      });
    }
  };

  draw();
  on(el, 'click', '[data-tab]', b => { tab = b.dataset.tab; el.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', String(x === b))); drawTab(); });
  on(el, 'change', '#foto', async inp => {
    const f = inp.files[0]; if (!f) return;
    const fd = new FormData(); fd.append('foto', f);
    try { await api.upload('/api/me/avatar', fd); toast('Foto profil diperbarui.'); location.reload(); }
    catch (e) { toast(e.message, 'bad'); inp.value = ''; }
  });
  void user; void fmtDate; void initials;
}

export const common = { notifikasi, profil };
