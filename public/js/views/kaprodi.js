import { api } from '../api.js';
import { icon } from '../icons.js';
import { html, raw, on, toast, openModal, confirmBox, showFormError, fmtDate, fmtDateLong, fmtDateTime, todayStr,
  thesisPill, pill, emptyState, readForm } from '../ui.js';

const I = (n, s = 20) => raw(icon(n, s));
const STAGE = [['belum', 'Belum mengajukan'], ['judul', 'Pengajuan judul'], ['bimbingan', 'Bimbingan'], ['seminar', 'Seminar'], ['selesai', 'Selesai']];

const loadBar = d => {
  const pct = Math.min(100, Math.round((d.aktif / d.kuota) * 100));
  return html`<div class="bar-row"><span class="bold">${d.nama.replace(/,.*$/, '')}</span><div class="track"><i class="${d.penuh ? 'full' : pct >= 75 ? 'warn' : ''}" style="width:${pct}%"></i></div><span class="val">${d.aktif}/${d.kuota}</span></div>`;
};

// ================= DASHBOARD =================
async function dashboard(ctx) {
  const { el, user } = ctx;
  const d = await api.get('/api/kap/overview');
  const s = d.stats, max = Math.max(1, ...Object.values(d.stage));
  el.innerHTML = html`
    <div class="page-head"><div><h1>Dashboard Kaprodi</h1><p>Selamat datang, <b>${user.nama}</b>! Program Studi Teknologi Informasi</p></div></div>
    <div class="grid g4" style="margin-bottom:20px">
      <a class="card stat" href="#/monitoring" style="text-decoration:none"><div class="tile">${I('cap', 22)}</div><div class="lbl">Mahasiswa</div><div class="num">${s.mahasiswa}</div><div class="cap">Akun mahasiswa aktif</div></a>
      <a class="card stat" href="#/persetujuan" style="text-decoration:none"><div class="tile amber">${I('clipboard', 22)}</div><div class="lbl">Menunggu Anda</div><div class="num">${s.menungguKaprodi}</div><div class="cap">Judul perlu penetapan pembimbing${s.menungguPA ? ` · ${s.menungguPA} di Dosen PA` : ''}</div></a>
      <div class="card stat"><div class="tile blue">${I('trophy', 22)}</div><div class="lbl">Seminar / Selesai</div><div class="num">${s.seminar} / ${s.selesai}</div><div class="cap">Tahap akhir</div></div>
      <a class="card stat" href="#/monitoring?risk=1" style="text-decoration:none"><div class="tile red">${I('warn', 22)}</div><div class="lbl">Berisiko Terlambat</div><div class="num">${s.risiko}</div><div class="cap">Tanpa bimbingan melewati batas</div></a>
    </div>
    <div class="grid g2" style="margin-bottom:20px">
      <div class="card"><div class="card-head"><h3>Sebaran Tahap Mahasiswa</h3></div>
        ${STAGE.map(([k, l]) => html`<div class="bar-row"><span>${l}</span><div class="track"><i style="width:${(d.stage[k] / max) * 100}%"></i></div><span class="val">${d.stage[k]}</span></div>`)}</div>
      <div class="card"><div class="card-head"><h3>Beban Dosen Pembimbing</h3><a class="link-all" href="#/dosen">Detail ${I('chevron', 14)}</a></div>
        ${d.dosen.length ? d.dosen.map(loadBar) : emptyState('Belum ada dosen.', 'users')}<p class="small muted" style="margin-top:8px">Merah = kuota penuh.</p></div>
    </div>
    <div class="card"><div class="card-head"><h3>Judul Menunggu Persetujuan Anda</h3><a class="link-all" href="#/persetujuan">Lihat Semua ${I('chevron', 14)}</a></div>
      ${d.waiting.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Mahasiswa</th><th>Judul</th><th>Kemiripan</th><th>Diajukan</th></tr></thead><tbody>
        ${d.waiting.map(w => html`<tr><td class="bold">${w.mahasiswa}</td><td>${w.judul}</td><td>${w.similarity}%</td><td class="nowrap">${fmtDate(w.submitted_at)}</td></tr>`)}</tbody></table></div>` : emptyState('Tidak ada judul yang menunggu.', 'checkcircle')}</div>`.toString();
}

// ================= PERSETUJUAN JUDUL =================
async function persetujuan(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/kap/titles');
  let tab = ctx.params.tab || 'menunggu';
  const wait = d.items.filter(x => x.status === 'rekomendasi_pa');
  const list = tab === 'menunggu' ? wait : d.items;
  el.innerHTML = html`
    <div class="page-head"><div><h1>Persetujuan Judul</h1><p>Setujui judul yang direkomendasikan Dosen PA dan tetapkan dosen pembimbing</p></div></div>
    <div class="card"><div class="tabs"><button class="tab" role="tab" data-tab="menunggu" aria-selected="${tab === 'menunggu'}">Menunggu Anda ${wait.length ? html`<span class="count">${wait.length}</span>` : ''}</button>
      <button class="tab" role="tab" data-tab="semua" aria-selected="${tab === 'semua'}">Semua Pengajuan</button></div>
      ${list.length ? list.map(x => html`<div class="card flat" style="margin-bottom:14px">
        <div class="card-head" style="margin-bottom:8px"><div><div class="bold" style="font-size:16px">${x.judul}</div><div class="small muted">${x.mahasiswa} · ${x.nim} · angkatan ${x.angkatan} · PA: ${x.pa || '—'}</div></div>${thesisPill(x.status)}</div>
        <p class="small" style="margin-bottom:10px">${x.deskripsi}</p>
        ${x.similarity >= 30 ? html`<div class="alert ${x.similarity >= 50 ? 'warn' : 'info'}" style="margin-bottom:10px">${I('search', 18)}<div>Kemiripan tertinggi <b>${x.similarity}%</b> dengan “${x.similar_to}”.</div></div>` : ''}
        ${x.catatan_pa ? html`<div class="quote small" style="margin-bottom:10px"><b>Catatan Dosen PA:</b> ${x.catatan_pa}</div>` : ''}
        ${x.pembimbing ? html`<p class="small" style="margin-bottom:10px"><b>Pembimbing:</b> ${x.pembimbing}</p>` : ''}
        ${x.status === 'rekomendasi_pa' ? html`<div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary sm" data-act="setuju" data-id="${x.id}">${I('check', 16)} Setujui & Tetapkan Pembimbing</button><button class="btn danger sm" data-act="tolak" data-id="${x.id}">${I('x', 16)} Tolak</button></div>` : ''}
      </div>`) : emptyState(tab === 'menunggu' ? 'Tidak ada judul yang menunggu persetujuan.' : 'Belum ada pengajuan.', 'clipboard')}</div>`.toString();
  on(el, 'click', '[data-tab]', b => persetujuan({ ...ctx, params: { tab: b.dataset.tab } }));
  const find = id => d.items.find(i => i.id === Number(id));

  on(el, 'click', '[data-act=setuju]', btn => {
    const x = find(btn.dataset.id);
    openModal({ title: 'Setujui Judul & Tetapkan Pembimbing', body: html`<p class="small muted" style="margin-bottom:12px">${x.mahasiswa} — ${x.judul}</p>
      <div class="field"><label for="pb">Dosen pembimbing *</label><select class="input" id="pb"><option value="">— Pilih dosen —</option>
        ${d.dosen.map(o => html`<option value="${o.id}" ${o.penuh ? 'disabled' : ''}>${o.nama} — terisi ${o.aktif}/${o.kuota}${o.penuh ? ' (PENUH)' : ''}</option>`)}</select>
        <div class="hint">Dosen yang kuotanya penuh tidak dapat dipilih.</div></div>
      <div class="field"><label for="cn">Catatan (opsional)</label><input class="input" id="cn" maxlength="600"></div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: 'Setujui', cls: 'primary', onClick: async (close, m) => {
        const v = m.querySelector('#pb').value; if (!v) return showFormError(m, 'Pilih dosen pembimbing.');
        try { await api.post(`/api/kap/titles/${x.id}/decision`, { decision: 'setuju', pembimbing_id: Number(v), catatan: m.querySelector('#cn').value }); close(); toast('Judul disetujui dan pembimbing ditetapkan.'); await persetujuan(ctx); }
        catch (e) { showFormError(m, e.message); } } }] });
  });
  on(el, 'click', '[data-act=tolak]', btn => {
    const x = find(btn.dataset.id);
    openModal({ title: 'Tolak Judul', body: html`<p class="small muted" style="margin-bottom:12px">${x.mahasiswa} — ${x.judul}</p><div class="field"><label for="cn">Alasan penolakan *</label><textarea class="input" id="cn" maxlength="600" style="min-height:90px"></textarea></div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: 'Tolak Judul', cls: 'danger', onClick: async (close, m) => {
        try { await api.post(`/api/kap/titles/${x.id}/decision`, { decision: 'tolak', catatan: m.querySelector('#cn').value }); close(); toast('Judul ditolak.'); await persetujuan(ctx); }
        catch (e) { showFormError(m, e.message); } } }] });
  });
}

// ================= PEMANTAUAN =================
async function monitoring(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/kap/monitoring');
  const f = { q: '', stage: '', risk: ctx.params.risk === '1' };
  const stageOf = s => !s.thesis || s.thesis.status === 'ditolak' ? 'belum' : ['diajukan', 'rekomendasi_pa'].includes(s.thesis.status) ? 'judul' : s.thesis.status === 'disetujui' ? 'bimbingan' : s.thesis.status === 'selesai' ? 'selesai' : 'seminar';

  el.innerHTML = html`
    <div class="page-head"><div><h1>Pemantauan Mahasiswa</h1><p>Pantau tahap, progres, dan risiko keterlambatan tugas akhir</p></div></div>
    <div class="card"><div class="filters">
      <input class="input" id="q" placeholder="Cari nama / NIM…" aria-label="Cari">
      <select class="input" id="st" aria-label="Filter tahap"><option value="">Semua tahap</option>${STAGE.map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select>
      <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="rk" ${f.risk ? 'checked' : ''}> Hanya yang berisiko terlambat</label></div>
      <div id="tb"></div></div>`.toString();

  const draw = () => {
    const rows = d.items.filter(s => (!f.q || (s.nama + s.username).toLowerCase().includes(f.q)) && (!f.stage || stageOf(s) === f.stage) && (!f.risk || s.risk));
    el.querySelector('#tb').innerHTML = (rows.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Mahasiswa</th><th>Judul</th><th>Pembimbing</th><th>Progres</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
      ${rows.map(s => html`<tr><td><span class="bold">${s.nama}</span><span class="sub">${s.username} · PA: ${s.pa ? s.pa.nama.replace(/,.*$/, '') : '—'}</span></td>
        <td style="max-width:280px">${s.thesis ? s.thesis.judul : html`<span class="muted">Belum mengajukan</span>`}</td><td>${s.pembimbing ? s.pembimbing.nama.replace(/,.*$/, '') : '—'}</td>
        <td style="min-width:120px"><div class="progress"><i style="width:${s.percent}%"></i></div><span class="small muted">${s.percent}% · ${s.stats.bimbinganSelesai} bimbingan</span></td>
        <td>${s.thesis ? thesisPill(s.thesis.status) : pill('muted', 'Belum mulai')}${s.risk ? html`<span class="sub" style="color:var(--bad)">${I('warn', 13)} ${s.days} hari tanpa bimbingan</span>` : ''}${s.thesis && s.thesis.seminar_date && s.thesis.status === 'seminar_disetujui' ? html`<span class="sub">Seminar ${fmtDate(s.thesis.seminar_date)}</span>` : ''}</td>
        <td><div class="actions">${s.thesis && ['disetujui', 'seminar_diajukan', 'seminar_disetujui'].includes(s.thesis.status) ? html`<button class="btn outline sm" data-act="ganti" data-id="${s.thesis.id}" data-n="${s.nama}">Ganti Pembimbing</button>` : ''}
          ${s.thesis && s.thesis.status === 'seminar_disetujui' ? html`<button class="btn primary sm" data-act="selesai" data-id="${s.thesis.id}" data-n="${s.nama}">Tandai Selesai</button>` : ''}</div></td></tr>`)}</tbody></table></div>` : emptyState('Tidak ada data yang cocok.', 'search')).toString();
  };
  draw();
  el.querySelector('#q').addEventListener('input', e => { f.q = e.target.value.trim().toLowerCase(); draw(); });
  el.querySelector('#st').addEventListener('change', e => { f.stage = e.target.value; draw(); });
  el.querySelector('#rk').addEventListener('change', e => { f.risk = e.target.checked; draw(); });

  on(el, 'click', '[data-act=selesai]', async b => {
    if (!(await confirmBox({ title: 'Tandai selesai?', message: `Tugas akhir ${b.dataset.n} akan dinyatakan selesai. Tindakan ini tidak dapat dibatalkan.`, okLabel: 'Tandai Selesai' }))) return;
    try { await api.post(`/api/kap/thesis/${b.dataset.id}/selesai`); toast('Tugas akhir dinyatakan selesai.'); await monitoring(ctx); } catch (e) { toast(e.message, 'bad'); }
  });
  on(el, 'click', '[data-act=ganti]', b => {
    openModal({ title: `Ganti Pembimbing — ${b.dataset.n}`, body: html`<div class="field"><label for="pb">Dosen pembimbing baru</label><select class="input" id="pb"><option value="">— Pilih dosen —</option>
      ${d.dosen.map(o => html`<option value="${o.id}" ${o.penuh ? 'disabled' : ''}>${o.nama} — terisi ${o.aktif}/${o.kuota}${o.penuh ? ' (PENUH)' : ''}</option>`)}</select>
      <div class="hint">Jadwal bimbingan yang belum berlangsung ikut dipindahkan.</div></div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: 'Simpan', cls: 'primary', onClick: async (close, m) => {
        const v = m.querySelector('#pb').value; if (!v) return showFormError(m, 'Pilih dosen.');
        try { await api.post(`/api/kap/thesis/${b.dataset.id}/pembimbing`, { pembimbing_id: Number(v) }); close(); toast('Pembimbing diganti.'); await monitoring(ctx); } catch (e) { showFormError(m, e.message); } } }] });
  });
}

// ================= BEBAN DOSEN =================
async function dosen(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/kap/dosen');
  el.innerHTML = html`
    <div class="page-head"><div><h1>Beban Dosen Pembimbing</h1><p>Kuota ditetapkan admin per dosen; kuota penuh tidak dapat dipilih saat penetapan</p></div></div>
    <div class="grid g2">${d.items.map(x => html`<div class="card"><div class="card-head"><h3>${x.nama}</h3>${x.penuh ? pill('bad', 'Kuota penuh') : pill('ok', `Sisa ${x.sisa}`)}</div>
      ${loadBar(x)}
      ${x.mahasiswa.length ? html`<ul style="margin:10px 0 0;padding-left:18px">${x.mahasiswa.map(m => html`<li>${m.nama} <span class="small muted">· ${m.label}</span></li>`)}</ul>` : html`<p class="small muted" style="margin-top:8px">Belum membimbing mahasiswa.</p>`}</div>`)}</div>`.toString();
}

// ================= PENGUMUMAN =================
async function pengumuman(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/announcements');
  el.innerHTML = html`
    <div class="page-head"><div><h1>Pengumuman</h1><p>Tampil di dashboard mahasiswa dan dosen, serta dikirim sebagai notifikasi</p></div></div>
    <div class="grid main-side">
      <div class="card"><div class="card-head"><h3>Daftar Pengumuman</h3></div>
        ${d.items.length ? d.items.map(a => html`<div class="quote" style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;gap:10px"><div class="bold">${a.title}</div><button class="btn danger sm" data-act="del" data-id="${a.id}">${I('trash', 14)} Hapus</button></div>
          ${a.event_date ? html`<div class="small" style="color:var(--primary);margin:2px 0">${I('calendar', 14)} ${fmtDateLong(a.event_date)}</div>` : ''}<div class="small">${a.body}</div><cite>Diposting ${fmtDateTime(a.created_at)} oleh ${a.oleh}</cite></div>`) : emptyState('Belum ada pengumuman.', 'megaphone')}</div>
      <div class="card"><div class="card-head"><h3>Buat Pengumuman</h3></div>
        <form id="fa" novalidate>
          <div class="field"><label for="t">Judul *</label><input class="input" id="t" name="title" maxlength="120" placeholder="Contoh: Jadwal Seminar Proposal"></div>
          <div class="field"><label for="dt">Tanggal kegiatan</label><input class="input" id="dt" name="event_date" type="date" min="${todayStr()}"></div>
          <div class="field"><label for="b">Isi pengumuman</label><textarea class="input" id="b" name="body" maxlength="800"></textarea></div>
          <div id="ae"></div><button class="btn primary block" type="submit">${I('megaphone', 18)} Publikasikan</button></form></div>
    </div>`.toString();
  el.querySelector('#fa').addEventListener('submit', async ev => {
    ev.preventDefault();
    const data = readForm(ev.target); if (!data.event_date) delete data.event_date;
    try { await api.post('/api/announcements', data); toast('Pengumuman dipublikasikan.'); await pengumuman(ctx); }
    catch (e) { el.querySelector('#ae').innerHTML = html`<div class="form-error">${e.message}</div>`.toString(); }
  });
  on(el, 'click', '[data-act=del]', async b => {
    if (!(await confirmBox({ title: 'Hapus pengumuman?', message: 'Pengumuman akan hilang dari dashboard.', okLabel: 'Hapus', danger: true }))) return;
    await api.del(`/api/announcements/${b.dataset.id}`); toast('Pengumuman dihapus.'); await pengumuman(ctx);
  });
}

// ================= PENGATURAN ALUR =================
async function pengaturan(ctx) {
  const { el } = ctx;
  const { settings: s } = await api.get('/api/kap/settings');
  const F = [
    ['min_bimbingan', 'Minimal bimbingan sebelum seminar', 'kali', 'Bimbingan berstatus selesai yang disyaratkan untuk mengajukan seminar.'],
    ['risk_days', 'Batas risiko keterlambatan', 'hari', 'Mahasiswa tanpa bimbingan selama lebih dari ini ditandai berisiko.'],
    ['revisi_hari', 'Tenggat revisi bawaan', 'hari', 'Dipakai bila dosen tidak mengisi tenggat saat meminta revisi.'],
    ['sim_warn', 'Ambang peringatan kemiripan judul', '%', 'Judul dengan kemiripan ≥ nilai ini diberi peringatan.'],
    ['sim_block', 'Ambang penolakan kemiripan judul', '%', 'Judul dengan kemiripan ≥ nilai ini ditolak otomatis.'],
    ['kuota_default', 'Kuota bimbingan bawaan dosen', 'mahasiswa', 'Dipakai bila kuota dosen tidak diisi.']
  ];
  el.innerHTML = html`
    <div class="page-head"><div><h1>Pengaturan Alur</h1><p>Parameter alur tugas akhir yang dapat disesuaikan prodi</p></div></div>
    <div class="card" style="max-width:720px"><form id="fs" novalidate>
      ${F.map(([k, l, u, h]) => html`<div class="field"><label for="${k}">${l}</label><div style="display:flex;gap:10px;align-items:center"><input class="input" style="max-width:140px" type="number" id="${k}" name="${k}" value="${s[k]}"><span class="muted">${u}</span></div><div class="hint">${h}</div></div>`)}
      <div id="se"></div><button class="btn primary" type="submit">Simpan Pengaturan</button></form></div>`.toString();
  el.querySelector('#fs').addEventListener('submit', async ev => {
    ev.preventDefault();
    try { await api.put('/api/kap/settings', readForm(ev.target)); toast('Pengaturan disimpan.'); el.querySelector('#se').innerHTML = ''; }
    catch (e) { el.querySelector('#se').innerHTML = html`<div class="form-error">${e.message}</div>`.toString(); }
  });
}

export const kaprodi = { dashboard, persetujuan, monitoring, dosen, pengumuman, pengaturan };
