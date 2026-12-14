import { api } from '../api.js';
import { icon } from '../icons.js';
import { html, raw, on, toast, openModal, confirmBox, showFormError, fmtDate, fmtDateLong, fmtDay, fmtDateTime, fmtSize, todayStr,
  thesisPill, bimPill, docPill, pill, emptyState, readForm, esc } from '../ui.js';

const I = (n, s = 20) => raw(icon(n, s));

// ================= DASHBOARD =================
async function dashboard(ctx) {
  const { el, user } = ctx;
  const [d, ann] = await Promise.all([api.get('/api/mhs/overview'), api.get('/api/announcements')]);
  const t = d.thesis, st = d.stats;
  const a = ann.items[0];
  const judulCap = !t ? 'Belum mengajukan' : (t.status === 'diajukan' ? 'Menunggu Dosen PA' : t.status === 'rekomendasi_pa' ? 'Menunggu Kaprodi' : t.status === 'ditolak' ? 'Ditolak — ajukan ulang' : 'Disetujui');
  const sem = d.seminar;

  el.innerHTML = html`
    <div class="page-head"><div><h1>Dashboard Mahasiswa</h1><p>Selamat datang, <b>${user.nama}</b>! 👋</p></div></div>

    ${d.risk.risk ? html`<div class="alert warn" style="margin-bottom:20px">${I('warn')}<div><b>Anda belum bimbingan selama ${d.risk.days} hari.</b> Segera ajukan jadwal bimbingan agar tugas akhir tidak terlambat. <a href="#/bimbingan">Ajukan sekarang</a></div></div>` : ''}
    ${st.revisiTerbuka ? html`<div class="alert bad" style="margin-bottom:20px">${I('alert')}<div><b>Ada ${st.revisiTerbuka} catatan revisi yang belum diselesaikan.</b> <a href="#/revisi">Lihat catatan revisi</a></div></div>` : ''}

    <div class="grid g4" style="margin-bottom:20px">
      <div class="card stat"><div class="tile">${I('edit', 22)}</div><div class="lbl">Pengajuan Judul</div><div class="num">${d.thesisCount}</div><div class="cap">${judulCap}</div></div>
      <div class="card stat"><div class="tile blue">${I('users', 22)}</div><div class="lbl">Bimbingan</div><div class="num">${st.bimbinganTotal}</div><div class="cap">Total Bimbingan (${st.bimbinganSelesai} selesai)</div></div>
      <div class="card stat"><div class="tile green">${I('upload', 22)}</div><div class="lbl">Dokumen</div><div class="num">${st.dokumenTotal}</div><div class="cap">${st.dokumenTotal ? `${st.dokumenValid} valid` : 'Belum diunggah'}</div></div>
      <div class="card stat"><div class="tile amber">${I('checkcircle', 22)}</div><div class="lbl">Status TA</div><div class="num text">${t ? t.label : 'Belum Mulai'}</div><div class="cap">${d.pembimbing ? 'Pembimbing: ' + d.pembimbing.nama : (d.pa ? 'Dosen PA: ' + d.pa.nama : '')}</div></div>
    </div>

    <div class="grid main-side">
      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>Progres Tugas Akhir</h3><span class="bold">${d.progress.percent}%</span></div>
          <div class="progress" role="progressbar" aria-valuenow="${d.progress.percent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${d.progress.percent}%"></i></div>
          <ul class="steps" style="margin-top:12px">
            ${d.progress.steps.map(s => html`<li class="${s.state}"><span class="dot">${s.done ? I('check', 13) : ''}</span><span class="name">${s.label}</span>
              <span class="when">${s.done && s.date ? fmtDate(s.date) : (s.state === 'current' ? 'Sedang berjalan' : 'Menunggu')}</span></li>`)}
          </ul>
        </div>

        <div class="card">
          <div class="card-head"><h3>Seminar</h3></div>
          ${!t || t.status === 'ditolak' ? html`<p class="muted">Seminar dapat diajukan setelah judul disetujui dan bimbingan memenuhi syarat.</p>`
            : t.status === 'selesai' ? html`<div class="alert ok">${I('trophy')}<div><b>Selamat!</b> Tugas akhir Anda telah dinyatakan selesai.</div></div>`
            : t.status === 'seminar_diajukan' ? html`<div class="alert info">${I('clock')}<div>Pengajuan seminar Anda sedang menunggu persetujuan dosen pembimbing.</div></div>`
            : t.status === 'seminar_disetujui' ? html`<div class="alert ok">${I('calendar')}<div><b>Seminar disetujui.</b> Jadwal: ${fmtDay(t.seminar_date)} pukul ${t.seminar_time}.</div></div>`
            : t.status === 'disetujui' ? html`
              ${t.seminar_note ? html`<div class="alert warn" style="margin-bottom:12px">${I('info')}<div><b>Catatan pembimbing:</b> ${t.seminar_note}</div></div>` : ''}
              ${sem.ok ? html`<p style="margin-bottom:12px">Semua syarat terpenuhi. Anda dapat mengajukan seminar.</p>`
                : html`<p style="margin-bottom:6px">Syarat yang belum terpenuhi:</p><ul style="margin:0 0 14px;padding-left:20px">${sem.reasons.map(r => html`<li>${r}</li>`)}</ul>`}
              <button class="btn primary" data-act="seminar" ${sem.ok ? '' : 'disabled'}>${I('send', 18)} Ajukan Seminar</button>`
            : html`<p class="muted">Menunggu proses persetujuan judul.</p>`}
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>Pengumuman</h3></div>
          ${a ? html`<div class="quote"><div class="bold">${a.title}</div>${a.event_date ? html`<div class="small" style="margin:2px 0 6px;color:var(--primary)">${I('calendar', 14)} ${fmtDateLong(a.event_date)}</div>` : ''}<div class="small">${a.body}</div></div>` : emptyState('Belum ada pengumuman.', 'megaphone')}
        </div>
        <div class="card">
          <div class="card-head"><h3>Bimbingan Berikutnya</h3><a class="link-all" href="#/bimbingan">Lihat Semua ${I('chevron', 14)}</a></div>
          ${d.next ? html`<div class="agenda-item"><span class="jam">${d.next.jam}</span><div><div class="bold">${d.next.materi}</div><div class="small muted">${fmtDay(d.next.tanggal)} · ${d.next.dosen}</div></div><span style="margin-left:auto">${bimPill(d.next.status)}</span></div>`
            : html`<p class="muted">${t && t.status === 'disetujui' ? 'Belum ada jadwal bimbingan.' : 'Jadwal bimbingan tersedia setelah judul disetujui.'}</p>`}
        </div>
        ${d.catatan ? html`<div class="card"><div class="card-head"><h3>Catatan Terakhir Dosen</h3></div><div class="quote">“${d.catatan.teks}”<cite>— ${d.catatan.dosen}, ${fmtDate(d.catatan.tanggal)}</cite></div></div>` : ''}
      </div>
    </div>`.toString();

  on(el, 'click', '[data-act=seminar]', async () => {
    if (!(await confirmBox({ title: 'Ajukan seminar?', message: 'Pengajuan akan dikirim ke dosen pembimbing untuk disetujui.', okLabel: 'Ajukan' }))) return;
    try { await api.post('/api/mhs/seminar'); toast('Pengajuan seminar terkirim.'); await dashboard(ctx); }
    catch (e) { toast(e.message, 'bad'); }
  });
}

// ================= PENGAJUAN JUDUL =================
function simList(list) {
  return list.map(s => html`<div class="sim"><span class="pct pill ${s.score >= 85 ? 'bad' : s.score >= 50 ? 'warn' : 'muted'}">${s.score}%</span>
    <div style="flex:1"><div class="bold">${s.judul}</div><div class="small muted">Tahun ${s.tahun}</div></div></div>`);
}

async function judul(ctx) {
  const { el } = ctx;
  const [d, cfg] = await Promise.all([api.get('/api/mhs/thesis'), api.get('/api/settings')]);
  const active = d.items.find(i => i.status !== 'ditolak');
  const last = d.items[0];
  const phase = d.canSubmit ? 1 : (active && ['diajukan', 'rekomendasi_pa'].includes(active.status) ? 3 : 4);
  const stepCls = n => (n < phase ? 'done' : n === phase ? 'current' : '');

  el.innerHTML = html`
    <div class="page-head"><div><h1>Pengajuan Judul Tugas Akhir</h1><p>Ajukan judul tugas akhir Anda di sini</p></div></div>
    <div class="stepper" aria-label="Tahapan">
      <div class="st ${stepCls(1)}"><div class="n">${phase > 1 ? I('check', 16) : '1'}</div>Ajukan Judul</div>
      <div class="st ${stepCls(2)}"><div class="n">${phase > 2 ? I('check', 16) : '2'}</div>Cek Kemiripan</div>
      <div class="st ${stepCls(3)}"><div class="n">${phase > 3 ? I('check', 16) : '3'}</div>Menunggu Persetujuan</div>
    </div>

    ${d.canSubmit ? html`
    ${last && last.status === 'ditolak' ? html`<div class="alert bad" style="margin-bottom:20px">${I('alert')}<div><b>Judul sebelumnya ditolak.</b> ${last.catatan_kaprodi || last.catatan_pa || ''} Silakan ajukan judul baru.</div></div>` : ''}
    <div class="grid main-side" style="margin-bottom:20px">
      <div class="card">
        <div class="card-head"><h3>Form Pengajuan Judul</h3></div>
        <form id="fJudul" novalidate>
          <div class="field"><label for="judul">Judul Tugas Akhir *</label><input class="input" id="judul" name="judul" maxlength="250" placeholder="Masukkan judul yang akan diajukan..." required>
            <div class="hint"><span id="cnt">0</span>/250 karakter · minimal 15 karakter</div></div>
          <div class="field"><label for="desk">Deskripsi Singkat *</label><textarea class="input" id="desk" name="deskripsi" maxlength="1500" placeholder="Jelaskan secara singkat mengenai judul Anda..." required></textarea></div>
          <div id="jErr"></div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn outline" type="button" id="btnCek">${I('search', 18)} Cek Kemiripan</button>
            <button class="btn primary" type="submit">${I('send', 18)} Kirim Pengajuan</button>
          </div>
        </form>
      </div>
      <div class="card" style="background:var(--primary-50)">
        <div class="card-head"><h3>${I('bulb')} Tips</h3></div>
        <div class="tip">${I('checkcircle', 18)}<span>Pastikan judul belum ada yang mirip. Batas penolakan otomatis: ${cfg.settings.sim_block}%.</span></div>
        <div class="tip">${I('checkcircle', 18)}<span>Gunakan bahasa yang baik dan jelas, sesuai Pedoman Penulisan Karya Tulis Ilmiah Universitas Nias.</span></div>
        <div class="tip">${I('checkcircle', 18)}<span>Sebutkan objek, metode, dan lokasi/studi kasus secara spesifik.</span></div>
        <div class="tip">${I('checkcircle', 18)}<span>Judul akan ditinjau Dosen PA, lalu disetujui Kaprodi yang menetapkan pembimbing.</span></div>
      </div>
    </div>
    <div class="card" id="simBox" hidden style="margin-bottom:20px"></div>`
    : html`<div class="card" style="margin-bottom:20px">
        <div class="card-head"><h3>Judul Anda</h3>${thesisPill(active.status)}</div>
        <div class="bold" style="font-size:17px;margin-bottom:6px">${active.judul}</div>
        <p class="small muted" style="margin-bottom:14px">Diajukan ${fmtDateTime(active.submitted_at)}${active.pembimbing ? ' · Pembimbing: ' + active.pembimbing : ''}</p>
        <ul class="steps">
          <li class="done"><span class="dot">${I('check', 13)}</span><span class="name">Diajukan oleh mahasiswa</span><span class="when">${fmtDate(active.submitted_at)}</span></li>
          <li class="${active.pa_decided_at ? 'done' : 'current'}"><span class="dot">${active.pa_decided_at ? I('check', 13) : ''}</span><span class="name">Rekomendasi Dosen PA</span><span class="when">${active.pa_decided_at ? fmtDate(active.pa_decided_at) : 'Menunggu'}</span></li>
          <li class="${active.kaprodi_decided_at ? 'done' : (active.pa_decided_at ? 'current' : 'todo')}"><span class="dot">${active.kaprodi_decided_at ? I('check', 13) : ''}</span><span class="name">Persetujuan Kaprodi & penetapan pembimbing</span><span class="when">${active.kaprodi_decided_at ? fmtDate(active.kaprodi_decided_at) : 'Menunggu'}</span></li>
        </ul>
        ${active.catatan_pa ? html`<div class="quote" style="margin-top:14px"><b>Catatan Dosen PA:</b> ${active.catatan_pa}</div>` : ''}
        ${active.catatan_kaprodi ? html`<div class="quote" style="margin-top:10px"><b>Catatan Kaprodi:</b> ${active.catatan_kaprodi}</div>` : ''}
        ${active.similarity >= cfg.settings.sim_warn ? html`<div class="alert warn" style="margin-top:14px">${I('warn')}<div>Kemiripan tertinggi saat pengajuan: <b>${active.similarity}%</b> dengan “${active.similar_to}”.</div></div>` : ''}
      </div>`}

    <div class="card">
      <div class="card-head"><h3>Riwayat Pengajuan</h3></div>
      ${d.items.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>No</th><th>Judul</th><th>Tanggal</th><th>Kemiripan</th><th>Status</th></tr></thead><tbody>
        ${d.items.map((x, i) => html`<tr><td>${i + 1}</td><td><span class="bold">${x.judul}</span>${x.status === 'ditolak' ? html`<span class="sub">Catatan: ${x.catatan_kaprodi || x.catatan_pa}</span>` : ''}</td><td class="nowrap">${fmtDate(x.submitted_at)}</td><td>${x.similarity}%</td><td>${thesisPill(x.status)}</td></tr>`)}
      </tbody></table></div>` : emptyState('Belum ada pengajuan judul.', 'edit')}
    </div>`.toString();

  if (!d.canSubmit) return;
  const f = el.querySelector('#fJudul'), box = el.querySelector('#simBox');
  const judulIn = f.querySelector('#judul');
  const renderSim = (r) => {
    box.hidden = false;
    const cls = r.level === 'blok' ? 'bad' : r.level === 'peringatan' ? 'warn' : 'ok';
    const msg = r.level === 'blok' ? `Judul terlalu mirip (${r.max}%) — tidak dapat diajukan.` : r.level === 'peringatan' ? `Ada judul yang cukup mirip (${r.max}%). Pastikan fokus penelitian Anda berbeda.` : 'Tidak ditemukan judul yang mirip. Judul Anda aman diajukan.';
    box.innerHTML = html`<div class="card-head"><h3>Hasil Cek Kemiripan</h3></div>
      <div class="alert ${cls}" style="margin-bottom:10px">${I(cls === 'ok' ? 'checkcircle' : 'warn')}<div>${msg}</div></div>
      ${r.similar.length ? simList(r.similar) : ''}`.toString();
  };
  const cek = async () => {
    const v = judulIn.value.trim();
    if (v.length < 5) { toast('Isi judul terlebih dahulu (minimal 5 karakter).', 'bad'); return null; }
    const r = await api.post('/api/mhs/thesis/check', { judul: v });
    renderSim(r); return r;
  };
  judulIn.addEventListener('input', () => { el.querySelector('#cnt').textContent = judulIn.value.length; });
  el.querySelector('#btnCek').addEventListener('click', () => cek().catch(e => toast(e.message, 'bad')));
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = el.querySelector('#jErr'); err.innerHTML = '';
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      await api.post('/api/mhs/thesis', readForm(f));
      toast('Pengajuan judul terkirim ke Dosen PA.');
      await ctx.refreshMe(); await judul(ctx);
    } catch (e) {
      err.innerHTML = html`<div class="form-error">${I('alert', 18)}<span>${e.message}</span></div>`.toString();
      if (e.data && e.data.similar) renderSim({ similar: e.data.similar, max: e.data.max, level: 'blok' });
      btn.disabled = false;
    }
  });
}

// ================= BIMBINGAN =================
async function bimbingan(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/mhs/bimbingan');
  const last = d.items.find(b => b.status === 'selesai' && b.catatan_dosen);
  el.innerHTML = html`
    <div class="page-head"><div><h1>Bimbingan Tugas Akhir</h1><p>Catat kegiatan bimbingan Anda di sini${d.pembimbing ? ' · Pembimbing: ' + d.pembimbing : ''}</p></div>
      <button class="btn primary" data-act="add" ${d.canRequest ? '' : 'disabled'} title="${d.canRequest ? '' : 'Tersedia setelah judul disetujui'}">${I('plus', 18)} Tambah Bimbingan</button></div>
    ${d.canRequest ? '' : html`<div class="alert info" style="margin-bottom:20px">${I('info')}<div>Bimbingan dapat diajukan setelah judul disetujui Kaprodi dan dosen pembimbing ditetapkan.</div></div>`}
    <div class="card" style="margin-bottom:20px">
      ${d.items.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>No</th><th>Tanggal</th><th>Materi Bimbingan</th><th>Pembimbing</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
        ${d.items.map((b, i) => html`<tr><td>${i + 1}</td><td class="nowrap">${fmtDate(b.tanggal)}<span class="sub">${b.jam}</span></td><td class="bold">${b.materi}</td><td>${b.dosen}</td><td>${bimPill(b.status)}</td>
          <td><div class="actions"><button class="btn outline sm" data-act="detail" data-id="${b.id}">Detail</button>
          ${['diajukan', 'dijadwalkan'].includes(b.status) ? html`<button class="btn danger sm" data-act="cancel" data-id="${b.id}">Batalkan</button>` : ''}</div></td></tr>`)}
      </tbody></table></div>` : emptyState('Belum ada catatan bimbingan.', 'users')}
    </div>
    ${last ? html`<div class="card"><div class="card-head"><h3>Catatan Terakhir</h3></div><div class="quote">“${last.catatan_dosen}”<cite>— ${last.dosen}, ${fmtDate(last.tanggal)}</cite></div></div>` : ''}`.toString();

  on(el, 'click', '[data-act=detail]', btn => {
    const b = d.items.find(x => x.id === Number(btn.dataset.id));
    openModal({ title: 'Detail Bimbingan', body: html`<dl class="kv">
      <dt>Tanggal</dt><dd>${fmtDay(b.tanggal)} · ${b.jam}</dd><dt>Materi</dt><dd>${b.materi}</dd><dt>Pembimbing</dt><dd>${b.dosen}</dd><dt>Status</dt><dd>${bimPill(b.status)}</dd>
      <dt>Catatan Anda</dt><dd>${b.catatan_mhs || '—'}</dd><dt>Catatan Dosen</dt><dd>${b.catatan_dosen || '—'}</dd></dl>`.toString(), actions: [{ label: 'Tutup', cls: 'outline' }] });
  });
  on(el, 'click', '[data-act=cancel]', async btn => {
    if (!(await confirmBox({ title: 'Batalkan bimbingan?', message: 'Dosen pembimbing akan diberi tahu.', okLabel: 'Batalkan bimbingan', danger: true }))) return;
    try { await api.post(`/api/mhs/bimbingan/${btn.dataset.id}/cancel`); toast('Bimbingan dibatalkan.'); await bimbingan(ctx); } catch (e) { toast(e.message, 'bad'); }
  });
  on(el, 'click', '[data-act=add]', () => {
    let jam = null;
    const { modal } = openModal({
      title: 'Ajukan Bimbingan', wide: true,
      body: html`<form id="fb" novalidate>
        <div class="row cols-2"><div class="field"><label for="tgl">Tanggal</label><input class="input" type="date" id="tgl" name="tanggal" min="${todayStr()}" required></div>
          <div class="field"><label for="mat">Materi bimbingan</label><input class="input" id="mat" name="materi" maxlength="150" placeholder="Contoh: Revisi Bab II" required></div></div>
        <div class="field"><span class="lbl">Jam (jam yang dicoret sudah terisi)</span><div class="slots" id="slots"><span class="muted small">Pilih tanggal terlebih dahulu.</span></div></div>
        <div class="field"><label for="cat">Catatan / hal yang ingin dibahas</label><textarea class="input" id="cat" name="catatan_mhs" maxlength="800" style="min-height:80px"></textarea></div></form>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, {
        label: 'Kirim Permintaan', cls: 'primary', onClick: async (close, m) => {
          const f = readForm(m.querySelector('#fb'));
          if (!jam) return showFormError(m, 'Pilih jam bimbingan.');
          try { await api.post('/api/mhs/bimbingan', { ...f, jam }); close(); toast('Permintaan bimbingan terkirim ke dosen.'); await bimbingan(ctx); }
          catch (e) { showFormError(m, e.message); }
        }
      }],
      onMount: m => {
        const tgl = m.querySelector('#tgl'), box = m.querySelector('#slots');
        tgl.addEventListener('change', async () => {
          jam = null; box.innerHTML = '<span class="muted small">Memuat…</span>';
          try {
            const r = await api.get(`/api/mhs/slots?tanggal=${encodeURIComponent(tgl.value)}`);
            box.innerHTML = r.slots.map(s => `<button type="button" class="slot" data-jam="${esc(s.jam)}" aria-pressed="false" ${s.busy ? 'disabled' : ''} title="${s.busy ? ({ dosen: 'Dosen sudah ada jadwal', anda: 'Anda sudah punya jadwal', libur: 'Hari Minggu', lewat: 'Sudah lewat' }[s.reason]) : ''}">${esc(s.jam)}</button>`).join('');
          } catch (e) { box.innerHTML = ''; showFormError(m, e.message); }
        });
        box.addEventListener('click', e => {
          const b = e.target.closest('.slot'); if (!b || b.disabled) return;
          box.querySelectorAll('.slot').forEach(x => x.setAttribute('aria-pressed', 'false'));
          b.setAttribute('aria-pressed', 'true'); jam = b.dataset.jam;
        });
      }
    });
    void modal;
  });
}

// ================= UPLOAD BERKAS =================
async function berkas(ctx) {
  const { el } = ctx;
  const [d, cfg] = await Promise.all([api.get('/api/mhs/documents'), api.get('/api/settings')]);
  let file = null;
  el.innerHTML = html`
    <div class="page-head"><div><h1>Upload Berkas</h1><p>Unggah dokumen tugas akhir Anda</p></div></div>
    ${d.canUpload ? '' : html`<div class="alert info" style="margin-bottom:20px">${I('info')}<div>Unggah berkas dibuka setelah judul disetujui dan pembimbing ditetapkan.</div></div>`}
    <div class="card" style="margin-bottom:20px">
      <div class="dropzone" id="dz" ${d.canUpload ? '' : 'aria-disabled="true" style="opacity:.55;pointer-events:none"'}>
        ${I('upload', 44)}<div class="t">Drag & Drop file di sini</div><div class="muted small" style="margin-bottom:12px">atau</div>
        <label class="btn primary sm" style="cursor:pointer">Pilih File<input type="file" id="fileIn" accept=".pdf,.doc,.docx" hidden></label>
        <div id="chip"></div>
        <div class="small muted" style="margin-top:12px">Format yang didukung: PDF, DOC, DOCX (Max ${cfg.upload.maxMb}MB)</div>
      </div>
      <div class="row cols-2" style="margin-top:18px">
        <div class="field"><label for="jenis">Jenis dokumen</label><select class="input" id="jenis">${d.jenis.map(j => html`<option>${j}</option>`)}</select>
          <div class="hint">Mengunggah jenis yang sama akan membuat versi baru (riwayat versi tersimpan).</div></div>
        <div class="field"><label for="ket">Keterangan (opsional)</label><input class="input" id="ket" maxlength="300" placeholder="Contoh: sudah sesuai catatan bimbingan 2 Des"></div>
      </div>
      <div id="upErr"></div>
      <button class="btn primary" id="btnUp" disabled>${I('upload', 18)} Unggah Berkas</button>
    </div>
    <div class="card">
      <div class="card-head"><h3>Daftar Berkas</h3></div>
      ${d.items.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Nama File</th><th>Jenis</th><th>Versi</th><th>Tanggal Upload</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
        ${d.items.map(x => html`<tr><td><span class="bold">${x.original_name}</span><span class="sub">${fmtSize(x.size)}${x.keterangan ? ' · ' + x.keterangan : ''}</span></td><td>${x.jenis}</td><td>v${x.version}</td><td class="nowrap">${fmtDate(x.uploaded_at)}</td>
          <td>${docPill(x.status)}${x.status === 'revisi' && x.revisi.length ? html`<span class="sub"><a href="#/revisi">${x.revisi.length} catatan revisi</a></span>` : ''}</td>
          <td><a class="btn soft sm" href="/api/documents/${x.id}/download">${I('download', 16)} Lihat</a></td></tr>`)}
      </tbody></table></div>` : emptyState('Belum ada berkas diunggah.', 'file')}
    </div>`.toString();

  const dz = el.querySelector('#dz'), inp = el.querySelector('#fileIn'), btn = el.querySelector('#btnUp'), chip = el.querySelector('#chip');
  const pick = f => {
    file = f || null;
    chip.innerHTML = f ? html`<span class="file-chip">${I('file', 16)} ${f.name} · ${fmtSize(f.size)}</span>`.toString() : '';
    btn.disabled = !f || !d.canUpload;
  };
  inp.addEventListener('change', () => pick(inp.files[0]));
  ['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', e => { if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]); });
  btn.addEventListener('click', async () => {
    const err = el.querySelector('#upErr'); err.innerHTML = '';
    if (file && file.size > cfg.upload.maxMb * 1048576) { err.innerHTML = `<div class="form-error">Ukuran berkas maksimal ${cfg.upload.maxMb} MB.</div>`; return; }
    const fd = new FormData();
    fd.append('jenis', el.querySelector('#jenis').value); fd.append('keterangan', el.querySelector('#ket').value); fd.append('file', file);
    btn.disabled = true;
    try { const r = await api.upload('/api/mhs/documents', fd); toast(`Berkas terunggah (versi ${r.version}).`); await berkas(ctx); }
    catch (e) { err.innerHTML = html`<div class="form-error">${e.message}</div>`.toString(); btn.disabled = false; }
  });
}

// ================= REVISI =================
async function revisi(ctx) {
  const { el } = ctx;
  const d = await api.get('/api/mhs/revisions');
  const total = d.groups.reduce((n, g) => n + g.items.length, 0);
  el.innerHTML = html`
    <div class="page-head"><div><h1>Revisi Tugas Akhir</h1><p>Lihat catatan revisi dari dosen</p></div></div>
    ${total ? html`<div class="alert bad" style="margin-bottom:20px">${I('alert')}<div>Ada revisi pada dokumen Anda (${total} catatan). Segera lakukan perbaikan sesuai catatan.</div></div>`
      : html`<div class="alert ok" style="margin-bottom:20px">${I('checkcircle')}<div>Tidak ada revisi yang menunggu. Kerja bagus!</div></div>`}
    ${d.groups.map(g => html`<div class="card" style="margin-bottom:20px">
      <div class="card-head"><div><h3>Catatan Revisi — ${g.document.jenis} (v${g.document.version})</h3><div class="small muted">${g.document.dosen} · ${fmtDate(g.document.reviewed_at)}</div></div>
        ${g.tenggat ? pill(g.overdue ? 'bad' : 'warn', (g.overdue ? 'Terlambat — tenggat ' : 'Tenggat ') + fmtDate(g.tenggat)) : ''}</div>
      ${g.document.catatan ? html`<div class="quote" style="margin-bottom:14px">${g.document.catatan}</div>` : ''}
      <ul class="steps">${g.items.map(i => html`<li><span class="dot">${I('pencil', 12)}</span><span class="name"><span class="small muted" style="display:block">${i.bagian || 'Umum'}</span>${i.catatan}</span></li>`)}</ul>
      <div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary" data-act="upload" data-id="${g.document.id}">${I('upload', 18)} Upload Revisi</button>
        <a class="btn outline" href="/api/documents/${g.document.id}/download">${I('download', 18)} Unduh versi ini</a></div></div>`)}
    <div class="card"><div class="card-head"><h3>Riwayat Revisi</h3></div>
      ${d.history.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>No</th><th>Tanggal</th><th>File</th><th>Versi</th><th>Status</th></tr></thead><tbody>
        ${d.history.map((h, i) => html`<tr><td>${i + 1}</td><td class="nowrap">${fmtDate(h.uploaded_at)}</td><td>${h.original_name}<span class="sub">${h.jenis}</span></td><td>v${h.version}</td>
          <td>${h.status === 'valid' ? pill('ok', 'Diterima') : h.status === 'menunggu' ? pill('warn', 'Menunggu review') : pill('bad', 'Perlu revisi lagi')}</td></tr>`)}
      </tbody></table></div>` : emptyState('Belum ada revisi yang diunggah.', 'history')}
    </div>`.toString();

  on(el, 'click', '[data-act=upload]', btn => {
    const id = btn.dataset.id; let file = null;
    openModal({
      title: 'Upload Revisi', body: html`<p class="small muted" style="margin-bottom:12px">Unggah dokumen yang sudah diperbaiki (PDF, DOC, DOCX). Dosen akan diberi tahu.</p>
        <div class="field"><label for="rf">Berkas revisi</label><input class="input" type="file" id="rf" accept=".pdf,.doc,.docx"></div>
        <div class="field"><label for="rk">Keterangan perbaikan (opsional)</label><textarea class="input" id="rk" maxlength="300" style="min-height:70px"></textarea></div>`.toString(),
      actions: [{ label: 'Batal', cls: 'outline' }, {
        label: 'Kirim Revisi', cls: 'primary', onClick: async (close, m) => {
          file = m.querySelector('#rf').files[0];
          if (!file) return showFormError(m, 'Pilih berkas revisi.');
          const fd = new FormData(); fd.append('file', file); fd.append('replaces', id); fd.append('keterangan', m.querySelector('#rk').value); fd.append('jenis', 'Lainnya');
          try { await api.upload('/api/mhs/documents', fd); close(); toast('Revisi terkirim ke dosen.'); await revisi(ctx); } catch (e) { showFormError(m, e.message); }
        }
      }]
    });
  });
}

export const mahasiswa = { dashboard, judul, bimbingan, berkas, revisi };
void fmtDateTime;
