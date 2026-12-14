import { api } from '../api.js';
import { icon } from '../icons.js';
import { html, raw, on, toast, openModal, showFormError, fmtDate, fmtDay, fmtDateTime, fmtSize, todayStr, plusDays,
  thesisPill, bimPill, docPill, pill, emptyState, esc } from '../ui.js';

const I = (n, s = 20) => raw(icon(n, s));
const HOURS = Array.from({ length: 9 }, (_, i) => String(8 + i).padStart(2, '0') + ':00');
const hourOptions = sel => HOURS.map(h => `<option ${h === sel ? 'selected' : ''}>${h}</option>`).join('');

// ================= DASHBOARD =================
async function dashboard(ctx) {
  const { el, user } = ctx;
  const d = await api.get('/api/dsn/overview');
  const s = d.stats;
  const today = d.agenda.filter(a => a.tanggal === d.today);
  const next = today[0] || d.agenda[0];
  el.innerHTML = html`
    <div class="page-head"><div><h1>Dashboard Dosen</h1><p>Selamat datang, <b>${user.nama}</b>!</p></div></div>
    <div class="grid g4" style="margin-bottom:20px">
      <a class="card stat" href="#/persetujuan" style="text-decoration:none"><div class="tile">${I('edit', 22)}</div><div class="lbl">Pengajuan Judul</div><div class="num">${s.judulMenunggu}</div><div class="cap">Menunggu${s.seminarMenunggu ? ` · ${s.seminarMenunggu} seminar` : ''}</div></a>
      <a class="card stat" href="#/bimbingan" style="text-decoration:none"><div class="tile blue">${I('users', 22)}</div><div class="lbl">Bimbingan</div><div class="num">${s.bimbinganTotal}</div><div class="cap">Total Bimbingan${s.bimbinganPerlu ? ` · ${s.bimbinganPerlu} perlu konfirmasi` : ''}</div></a>
      <a class="card stat" href="#/revisi" style="text-decoration:none"><div class="tile green">${I('pencil', 22)}</div><div class="lbl">Revisi</div><div class="num">${s.revisiPeriksa}</div><div class="cap">Perlu Diperiksa</div></a>
      <a class="card stat" href="#/mahasiswa" style="text-decoration:none"><div class="tile amber">${I('cap', 22)}</div><div class="lbl">Mahasiswa</div><div class="num">${s.mahasiswa}</div><div class="cap">Kuota pembimbing ${s.beban}/${s.kuota}</div></a>
    </div>
    <div class="grid main-side">
      <div class="card">
        <div class="card-head"><h3>Data Bimbingan Terbaru</h3><a class="link-all" href="#/bimbingan">Lihat Semua ${I('chevron', 14)}</a></div>
        ${d.recent.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Nama Mahasiswa</th><th>Judul/Materi</th><th>Tanggal</th><th>Status</th></tr></thead><tbody>
          ${d.recent.map(b => html`<tr><td class="bold">${b.mahasiswa}</td><td>${b.materi}</td><td class="nowrap">${fmtDate(b.tanggal)}</td><td>${bimPill(b.status)}</td></tr>`)}</tbody></table></div>` : emptyState('Belum ada data bimbingan.', 'users')}
      </div>
      <div class="card" style="background:var(--primary-50)">
        <div class="card-head"><h3>${I('calendar')} Agenda Hari Ini</h3></div>
        <div class="bold" style="margin-bottom:10px">${fmtDay(d.today)}</div>
        ${next ? html`<div class="alert info" style="margin-bottom:14px">${I('clock')}<div>Bimbingan dengan <b>${next.mahasiswa}</b><br>${next.tanggal === d.today ? 'Hari ini' : fmtDate(next.tanggal)} · ${next.jam} · ${next.materi}</div></div>`
          : html`<p class="muted" style="margin-bottom:14px">Tidak ada jadwal bimbingan yang akan datang.</p>`}
        <a class="btn primary block" href="#/bimbingan?tab=agenda">Lihat Jadwal</a>
      </div>
    </div>`.toString();
}

// ================= MAHASISWA =================
async function mahasiswa(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/dsn/students');
  el.innerHTML = html`
    <div class="page-head"><div><h1>Mahasiswa</h1><p>Mahasiswa PA dan bimbingan Anda</p></div></div>
    <div class="card">${d.items.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Mahasiswa</th><th>Peran Anda</th><th>Judul</th><th>Progres</th><th>Bimbingan</th><th>Status</th></tr></thead><tbody>
      ${d.items.map(s => html`<tr><td><span class="bold">${s.nama}</span><span class="sub">${s.username} · angkatan ${s.angkatan}</span></td><td>${s.sebagai.map(x => pill(x === 'Pembimbing' ? 'ok' : 'info', x))}</td>
        <td style="max-width:300px">${s.thesis ? s.thesis.judul : html`<span class="muted">Belum mengajukan</span>`}</td>
        <td style="min-width:120px"><div class="progress"><i style="width:${s.percent}%"></i></div><span class="small muted">${s.percent}%</span></td>
        <td>${s.stats.bimbinganSelesai} selesai${s.risk ? html`<span class="sub" style="color:var(--bad)">${I('warn', 13)} ${s.days} hari tanpa bimbingan</span>` : ''}</td>
        <td>${s.thesis ? thesisPill(s.thesis.status) : pill('muted', 'Belum mulai')}</td></tr>`)}</tbody></table></div>` : emptyState('Belum ada mahasiswa.', 'users')}</div>`.toString();
}

// ================= BIMBINGAN =================
async function bimbingan(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/dsn/bimbingan');
  let tab = ctx.params.tab || 'perlu';
  const perlu = d.items.filter(b => b.status === 'diajukan');
  const agenda = d.items.filter(b => b.status === 'dijadwalkan').sort((a, b) => (a.tanggal + a.jam).localeCompare(b.tanggal + b.jam));
  const riwayat = d.items.filter(b => ['selesai', 'dibatalkan'].includes(b.status));

  const row = (b, actions) => html`<tr><td><span class="bold">${b.mahasiswa}</span><span class="sub">${b.nim}</span></td><td class="nowrap">${fmtDate(b.tanggal)}<span class="sub">${b.jam}</span></td>
    <td>${b.materi}${b.catatan_mhs ? html`<span class="sub">${b.catatan_mhs}</span>` : ''}</td><td>${bimPill(b.status)}</td><td><div class="actions">${actions}</div></td></tr>`;
  const table = (rows, empty) => rows.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Mahasiswa</th><th>Jadwal</th><th>Materi</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyState(empty, 'calendar');

  const draw = () => {
    const body = tab === 'perlu'
      ? table(perlu.map(b => row(b, html`<button class="btn primary sm" data-act="jadwal" data-id="${b.id}">Atur Jadwal</button><button class="btn danger sm" data-act="batal" data-id="${b.id}">Tolak</button>`)), 'Tidak ada permintaan bimbingan baru.')
      : tab === 'agenda'
        ? (agenda.length ? Object.entries(agenda.reduce((m, b) => ((m[b.tanggal] = m[b.tanggal] || []).push(b), m), {})).map(([tgl, list]) => html`
            <div class="agenda-day">${fmtDay(tgl)}${tgl === d.today ? ' · Hari ini' : ''}</div>
            ${list.map(b => html`<div class="agenda-item"><span class="jam">${b.jam}</span><div style="flex:1"><div class="bold">${b.mahasiswa}</div><div class="small muted">${b.materi}</div></div>
              <div class="actions"><button class="btn soft sm" data-act="jadwal" data-id="${b.id}">Ubah</button>
              <button class="btn primary sm" data-act="selesai" data-id="${b.id}" ${b.tanggal > d.today ? 'disabled title="Belum berlangsung"' : ''}>Catat & Selesai</button>
              <button class="btn danger sm" data-act="batal" data-id="${b.id}">Batalkan</button></div></div>`)}`)
          : emptyState('Belum ada jadwal bimbingan.', 'calendar'))
        : table(riwayat.map(b => row(b, html`<button class="btn outline sm" data-act="detail" data-id="${b.id}">Detail</button>`)), 'Belum ada riwayat bimbingan.');
    el.querySelector('#tbody').innerHTML = body.toString();
    el.querySelectorAll('[data-tab]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === tab)));
  };

  el.innerHTML = html`
    <div class="page-head"><div><h1>Bimbingan</h1><p>Kelola permintaan, jadwal, dan catatan bimbingan mahasiswa</p></div></div>
    <div class="card"><div class="tabs" role="tablist">
      <button class="tab" role="tab" data-tab="perlu">Perlu Tindakan ${perlu.length ? html`<span class="count">${perlu.length}</span>` : ''}</button>
      <button class="tab" role="tab" data-tab="agenda">Agenda ${agenda.length ? html`<span class="count">${agenda.length}</span>` : ''}</button>
      <button class="tab" role="tab" data-tab="riwayat">Riwayat</button></div><div id="tbody"></div></div>`.toString();
  draw();
  on(el, 'click', '[data-tab]', b => { tab = b.dataset.tab; draw(); });
  const find = id => d.items.find(x => x.id === Number(id));
  const act = async (id, body, msg) => { await api.post(`/api/dsn/bimbingan/${id}`, body); toast(msg); await bimbingan({ ...ctx, params: { tab } }); };

  on(el, 'click', '[data-act=jadwal]', btn => {
    const b = find(btn.dataset.id);
    openModal({ title: 'Atur Jadwal Bimbingan', body: html`<p class="small muted" style="margin-bottom:12px">${b.mahasiswa} — ${b.materi}</p>
      <div class="row cols-2"><div class="field"><label for="jt">Tanggal</label><input class="input" id="jt" type="date" min="${todayStr()}" value="${b.tanggal < todayStr() ? todayStr() : b.tanggal}"></div>
      <div class="field"><label for="jj">Jam</label><select class="input" id="jj">${raw(hourOptions(b.jam))}</select></div></div>
      <div class="hint">Sistem menolak jadwal yang bentrok dengan bimbingan lain (durasi 60 menit).</div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: 'Konfirmasi Jadwal', cls: 'primary', onClick: async (close, m) => {
        try { await act(b.id, { action: 'jadwalkan', tanggal: m.querySelector('#jt').value, jam: m.querySelector('#jj').value }, 'Jadwal dikonfirmasi.'); close(); }
        catch (e) { showFormError(m, e.message); } } }] });
  });
  on(el, 'click', '[data-act=selesai]', btn => {
    const b = find(btn.dataset.id);
    openModal({ title: 'Catatan Bimbingan', body: html`<p class="small muted" style="margin-bottom:12px">${b.mahasiswa} — ${b.materi} (${fmtDate(b.tanggal)})</p>
      <div class="field"><label for="cn">Catatan / arahan dosen *</label><textarea class="input" id="cn" maxlength="1000" placeholder="Hasil pembahasan dan hal yang harus dikerjakan mahasiswa"></textarea></div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: 'Simpan & Tandai Selesai', cls: 'primary', onClick: async (close, m) => {
        try { await act(b.id, { action: 'selesai', catatan: m.querySelector('#cn').value }, 'Bimbingan dicatat selesai.'); close(); } catch (e) { showFormError(m, e.message); } } }] });
  });
  on(el, 'click', '[data-act=batal]', btn => {
    const b = find(btn.dataset.id);
    openModal({ title: 'Batalkan / Tolak Bimbingan', body: html`<p class="small muted" style="margin-bottom:12px">${b.mahasiswa} — ${b.materi}</p>
      <div class="field"><label for="al">Alasan (opsional)</label><input class="input" id="al" maxlength="400"></div>`.toString(),
      actions: [{ label: 'Kembali', cls: 'outline' }, { label: 'Batalkan Bimbingan', cls: 'danger', onClick: async (close, m) => {
        try { await act(b.id, { action: 'batal', catatan: m.querySelector('#al').value }, 'Bimbingan dibatalkan.'); close(); } catch (e) { showFormError(m, e.message); } } }] });
  });
  on(el, 'click', '[data-act=detail]', btn => {
    const b = find(btn.dataset.id);
    openModal({ title: 'Detail Bimbingan', body: html`<dl class="kv"><dt>Mahasiswa</dt><dd>${b.mahasiswa} (${b.nim})</dd><dt>Tanggal</dt><dd>${fmtDay(b.tanggal)} · ${b.jam}</dd><dt>Materi</dt><dd>${b.materi}</dd>
      <dt>Judul TA</dt><dd>${b.judul}</dd><dt>Catatan mahasiswa</dt><dd>${b.catatan_mhs || '—'}</dd><dt>Catatan dosen</dt><dd>${b.catatan_dosen || '—'}</dd></dl>`.toString(), actions: [{ label: 'Tutup', cls: 'outline' }] });
  });
}

// ================= PERSETUJUAN (judul & seminar) =================
async function persetujuan(ctx) {
  const { el } = ctx;
  const [t, s] = await Promise.all([api.get('/api/dsn/titles'), api.get('/api/dsn/seminar')]);
  let tab = ctx.params.tab || 'judul';
  const pend = t.items.filter(x => x.status === 'diajukan'), semPend = s.items.filter(x => x.status === 'seminar_diajukan');

  const draw = () => {
    const body = tab === 'judul'
      ? (t.items.length ? t.items.map(x => html`<div class="card flat" style="margin-bottom:14px">
          <div class="card-head" style="margin-bottom:8px"><div><div class="bold" style="font-size:16px">${x.judul}</div><div class="small muted">${x.mahasiswa} · ${x.nim} · diajukan ${fmtDateTime(x.submitted_at)}</div></div>${thesisPill(x.status)}</div>
          <p class="small" style="margin-bottom:10px">${x.deskripsi}</p>
          ${x.similarity >= 30 ? html`<div class="alert ${x.similarity >= 50 ? 'warn' : 'info'}" style="margin-bottom:10px">${I('search', 18)}<div>Kemiripan tertinggi <b>${x.similarity}%</b> dengan “${x.similar_to}”.</div></div>` : html`<p class="small muted" style="margin-bottom:10px">Tidak ada judul yang mirip.</p>`}
          ${x.catatan_pa ? html`<div class="quote small" style="margin-bottom:10px"><b>Catatan Anda:</b> ${x.catatan_pa}</div>` : ''}
          ${x.status === 'diajukan' ? html`<div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary sm" data-act="setuju" data-id="${x.id}">${I('check', 16)} Rekomendasikan</button><button class="btn danger sm" data-act="tolak" data-id="${x.id}">${I('x', 16)} Tolak</button></div>` : ''}</div>`)
        : emptyState('Belum ada pengajuan judul dari mahasiswa PA Anda.', 'edit'))
      : (s.items.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Mahasiswa</th><th>Judul</th><th>Status</th><th>Jadwal</th><th>Aksi</th></tr></thead><tbody>
          ${s.items.map(x => html`<tr><td><span class="bold">${x.mahasiswa}</span><span class="sub">${x.nim}</span></td><td style="max-width:320px">${x.judul}</td><td>${thesisPill(x.status)}</td>
            <td class="nowrap">${x.seminar_date ? `${fmtDate(x.seminar_date)} · ${x.seminar_time}` : '—'}</td>
            <td>${x.status === 'seminar_diajukan' ? html`<div class="actions"><button class="btn primary sm" data-act="sem-setuju" data-id="${x.id}">Setujui</button><button class="btn danger sm" data-act="sem-tolak" data-id="${x.id}">Tolak</button></div>` : ''}</td></tr>`)}</tbody></table></div>`
        : emptyState('Belum ada pengajuan seminar dari mahasiswa bimbingan Anda.', 'trophy'));
    el.querySelector('#pbody').innerHTML = body.toString();
    el.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  };
  el.innerHTML = html`
    <div class="page-head"><div><h1>Persetujuan</h1><p>Tinjau judul mahasiswa PA dan pengajuan seminar mahasiswa bimbingan</p></div></div>
    <div class="card"><div class="tabs"><button class="tab" role="tab" data-tab="judul">Persetujuan Judul ${pend.length ? html`<span class="count">${pend.length}</span>` : ''}</button>
      <button class="tab" role="tab" data-tab="seminar">Persetujuan Seminar ${semPend.length ? html`<span class="count">${semPend.length}</span>` : ''}</button></div><div id="pbody"></div></div>`.toString();
  draw();
  on(el, 'click', '[data-tab]', b => { tab = b.dataset.tab; draw(); });
  const reload = async () => persetujuan({ ...ctx, params: { tab } });

  const decide = (id, decision) => {
    const x = t.items.find(i => i.id === Number(id));
    const tolak = decision === 'tolak';
    openModal({ title: tolak ? 'Tolak Judul' : 'Rekomendasikan Judul', body: html`<p class="small muted" style="margin-bottom:12px">${x.mahasiswa} — ${x.judul}</p>
      <div class="field"><label for="cn">${tolak ? 'Alasan penolakan *' : 'Catatan (opsional)'}</label><textarea class="input" id="cn" maxlength="600" style="min-height:90px"></textarea></div>
      ${tolak ? '' : html`<p class="small muted">Setelah direkomendasikan, judul diteruskan ke Kaprodi untuk persetujuan dan penetapan pembimbing.</p>`}`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: tolak ? 'Tolak Judul' : 'Rekomendasikan', cls: tolak ? 'danger' : 'primary', onClick: async (close, m) => {
        try { await api.post(`/api/dsn/titles/${id}/decision`, { decision, catatan: m.querySelector('#cn').value }); close(); toast(tolak ? 'Judul ditolak.' : 'Judul direkomendasikan ke Kaprodi.'); await reload(); }
        catch (e) { showFormError(m, e.message); } } }] });
  };
  on(el, 'click', '[data-act=setuju]', b => decide(b.dataset.id, 'setuju'));
  on(el, 'click', '[data-act=tolak]', b => decide(b.dataset.id, 'tolak'));

  on(el, 'click', '[data-act=sem-setuju]', b => {
    const x = s.items.find(i => i.id === Number(b.dataset.id));
    openModal({ title: 'Setujui Seminar', body: html`<p class="small muted" style="margin-bottom:12px">${x.mahasiswa} — ${x.judul}</p>
      <div class="row cols-2"><div class="field"><label for="st">Tanggal seminar</label><input class="input" id="st" type="date" min="${todayStr()}" value="${plusDays(7)}"></div>
      <div class="field"><label for="sj">Jam</label><select class="input" id="sj">${raw(hourOptions('09:00'))}</select></div></div>
      <div class="field"><label for="sc">Catatan (opsional)</label><input class="input" id="sc" maxlength="400"></div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: 'Setujui Seminar', cls: 'primary', onClick: async (close, m) => {
        try { await api.post(`/api/dsn/seminar/${x.id}`, { decision: 'setuju', tanggal: m.querySelector('#st').value, jam: m.querySelector('#sj').value, catatan: m.querySelector('#sc').value }); close(); toast('Seminar disetujui.'); await reload(); }
        catch (e) { showFormError(m, e.message); } } }] });
  });
  on(el, 'click', '[data-act=sem-tolak]', b => {
    const x = s.items.find(i => i.id === Number(b.dataset.id));
    openModal({ title: 'Tolak Pengajuan Seminar', body: html`<p class="small muted" style="margin-bottom:12px">${x.mahasiswa}</p><div class="field"><label for="sa">Alasan *</label><textarea class="input" id="sa" maxlength="400" style="min-height:80px"></textarea></div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: 'Tolak', cls: 'danger', onClick: async (close, m) => {
        try { await api.post(`/api/dsn/seminar/${x.id}`, { decision: 'tolak', catatan: m.querySelector('#sa').value }); close(); toast('Pengajuan seminar dikembalikan.'); await reload(); }
        catch (e) { showFormError(m, e.message); } } }] });
  });
}

// ================= REVISI (review dokumen) =================
async function revisi(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/dsn/documents');
  let tab = ctx.params.tab || 'menunggu';
  const wait = d.items.filter(x => x.status === 'menunggu');
  const list = tab === 'menunggu' ? wait : d.items;
  el.innerHTML = html`
    <div class="page-head"><div><h1>Revisi</h1><p>Periksa dokumen mahasiswa dan berikan catatan revisi per bagian</p></div></div>
    <div class="card"><div class="tabs"><button class="tab" role="tab" data-tab="menunggu" aria-selected="${tab === 'menunggu'}">Perlu Diperiksa ${wait.length ? html`<span class="count">${wait.length}</span>` : ''}</button>
      <button class="tab" role="tab" data-tab="semua" aria-selected="${tab === 'semua'}">Semua Dokumen</button></div>
      ${list.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Mahasiswa</th><th>Dokumen</th><th>Versi</th><th>Diunggah</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
        ${list.map(x => html`<tr><td><span class="bold">${x.mahasiswa}</span><span class="sub">${x.nim}</span></td><td>${x.original_name}<span class="sub">${x.jenis} · ${fmtSize(x.size)}${x.keterangan ? ' · ' + x.keterangan : ''}</span></td><td>v${x.version}</td><td class="nowrap">${fmtDate(x.uploaded_at)}</td>
          <td>${docPill(x.status)}${x.revisi.length ? html`<span class="sub">${x.revisi.filter(r => r.status === 'terbuka').length} revisi terbuka</span>` : ''}</td>
          <td><div class="actions"><a class="btn soft sm" href="/api/documents/${x.id}/download">${I('download', 16)} Unduh</a>
            ${x.status === 'menunggu' ? html`<button class="btn primary sm" data-act="review" data-id="${x.id}">Review</button>` : ''}</div></td></tr>`)}</tbody></table></div>`
        : emptyState(tab === 'menunggu' ? 'Tidak ada dokumen yang menunggu review.' : 'Belum ada dokumen.', 'file')}</div>`.toString();
  on(el, 'click', '[data-tab]', b => revisi({ ...ctx, params: { tab: b.dataset.tab } }));

  on(el, 'click', '[data-act=review]', btn => {
    const x = d.items.find(i => i.id === Number(btn.dataset.id));
    let mode = 'valid';
    const itemRow = (n) => `<div class="row cols-2 rv-item" style="grid-template-columns:1fr 2fr auto;margin-bottom:8px"><input class="input rv-b" placeholder="Bagian (mis. Bab I)" maxlength="80"><input class="input rv-c" placeholder="Catatan revisi" maxlength="800"><button type="button" class="icon-btn" data-rm aria-label="Hapus catatan ${n}">${icon('x', 18)}</button></div>`;
    openModal({
      title: 'Review Dokumen', wide: true,
      body: html`<p class="small muted" style="margin-bottom:12px"><b>${x.mahasiswa}</b> — ${x.jenis} v${x.version} · ${x.original_name}</p>
        <div class="slots" style="margin-bottom:16px"><button type="button" class="slot" data-mode="valid" aria-pressed="true">${I('checkcircle', 16)} Valid</button><button type="button" class="slot" data-mode="revisi" aria-pressed="false">${I('pencil', 16)} Perlu Revisi</button></div>
        <div id="revBox" hidden>
          <div id="items">${raw(itemRow(1))}</div>
          <button type="button" class="btn soft sm" id="addItem">${I('plus', 16)} Tambah catatan</button>
          <div class="field" style="margin-top:14px;max-width:240px"><label for="tg">Tenggat revisi</label><input class="input" id="tg" type="date" min="${todayStr()}" value="${plusDays(7)}"></div></div>
        <div class="field"><label for="gn">Catatan umum (opsional)</label><textarea class="input" id="gn" maxlength="800" style="min-height:70px"></textarea></div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, { label: 'Simpan Review', cls: 'primary', onClick: async (close, m) => {
        const payload = { decision: mode, catatan: m.querySelector('#gn').value };
        if (mode === 'revisi') {
          payload.items = [...m.querySelectorAll('.rv-item')].map(r => ({ bagian: r.querySelector('.rv-b').value, catatan: r.querySelector('.rv-c').value })).filter(i => i.catatan.trim());
          payload.tenggat = m.querySelector('#tg').value;
        }
        try { await api.post(`/api/dsn/documents/${x.id}/review`, payload); close(); toast(mode === 'valid' ? 'Dokumen dinyatakan valid.' : 'Catatan revisi dikirim ke mahasiswa.'); await revisi(ctx); }
        catch (e) { showFormError(m, e.message); } } }],
      onMount: m => {
        m.addEventListener('click', e => {
          const mb = e.target.closest('[data-mode]');
          if (mb) { mode = mb.dataset.mode; m.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === mb))); m.querySelector('#revBox').hidden = mode !== 'revisi'; }
          if (e.target.closest('#addItem')) m.querySelector('#items').insertAdjacentHTML('beforeend', itemRow(m.querySelectorAll('.rv-item').length + 1));
          const rm = e.target.closest('[data-rm]'); if (rm && m.querySelectorAll('.rv-item').length > 1) rm.closest('.rv-item').remove();
        });
      }
    });
  });
  void esc;
}

export const dosen = { dashboard, mahasiswa, bimbingan, persetujuan, revisi };
