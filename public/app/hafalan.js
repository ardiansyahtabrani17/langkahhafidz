// Langkah Hafidz — fitur hafalan Juz 30: Beranda, Peta Hafalan, Sesi 5 Langkah, Muraja'ah, Setor, Mushaf.
(() => {
  'use strict';
  const { api, tampil, toast, esc, simpan } = window.LH;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const QARI = {
    alafasy: { nama: 'Mishary Alafasy', url: g => `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${g}.mp3` },
    husary: { nama: 'Al-Husary (pelan)', url: g => `https://cdn.islamic.network/quran/audio/64/ar.husary/${g}.mp3` },
  };
  const JEDA = [1, 3, 7, 14, 30];
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  let J30 = null, SURAT = null, state = null, QI = null;
  const SUR = {}; // data lengkap surat 1–77 yang sudah dimuat
  const angkaArab = n => Number(n).toLocaleString('ar-EG');
  const tglPendek = iso => { const d = new Date(iso + 'T00:00:00'); return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]}`; };
  const fmtWaktu = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  // Juz 1–29: untuk profil dewasa dengan paket Upgrade 30 Juz (Mode Anak tetap Juz 30)
  const punya29 = () => { const a = LH.saya && LH.saya(); return !!(a && a.plans && a.plans.juz1_29) && !document.body.classList.contains('mode-anak'); };
  async function muatIndeks() {
    if (!QI) { try { QI = await fetch('data/quran-index.json?v=1').then(r => r.json()); QI.byN = {}; QI.surat.forEach(s => QI.byN[s.n] = s); } catch { QI = null; } }
    return QI;
  }
  async function muatSurat(n) {
    if (n >= 78) return J30.surat.find(s => s.n === n);
    if (!SUR[n]) SUR[n] = await fetch(`data/surat/${String(n).padStart(3, '0')}.json?v=1`).then(r => { if (!r.ok) throw new Error('gagal'); return r.json(); });
    return SUR[n];
  }
  async function data() {
    if (!J30) J30 = await fetch('data/juz30.json').then(r => r.json());
    if (!QI && punya29()) await muatIndeks();
    return J30;
  }
  async function muatState() {
    const r = await api('hafalan');
    if (r.status === 402 && LH.keluarModeAnak) { LH.keluarModeAnak(); }
    if (r.ok) { state = r; simpan.set('state_hafalan', r); }
    else if (!state) state = simpan.get('state_hafalan', { items: [], beruntun: 0, hari_ini: 0, tanggal: new Date().toISOString().slice(0, 10) });
    if (!QI && state.items.some(x => x.surah < 78)) await muatIndeks();
    return state;
  }
  const hariIni = () => (state && state.tanggal) || new Date().toISOString().slice(0, 10);
  const item = (s, l) => state.items.find(x => x.surah === s && x.langkah === l);
  const suratById = n => n >= 78 ? J30.surat.find(s => s.n === n)
    : SUR[n] || (QI && QI.byN[n]) || { n, latin: 'Surat ' + n, ar: '', langkah: [], jumlah: 0 };
  const fokusJuz = () => (punya29() && QI ? +simpan.get('juz_fokus', 30) : 30);
  // Bagian surat di satu juz: [{su, l0, l1}]
  const bagianJuz = j => (QI && QI.juz[j] || []).map(([n, l0, l1]) => ({ su: suratById(n), l0, l1 }));
  function ringkasBagian(b) {
    let hafal = 0, ulang = false, ay = 0, tot = 0;
    for (let i = b.l0; i <= b.l1; i++) {
      const [a, z] = b.su.langkah[i]; tot += z - a + 1;
      const it = item(b.su.n, i); if (it) { hafal++; ay += z - a + 1; if (it.kurang || it.next < hariIni()) ulang = true; }
    }
    const n = b.l1 - b.l0 + 1;
    return { status: hafal === 0 ? 'belum' : ulang ? 'ulang' : hafal === n ? 'lolos' : 'sedang', persen: Math.round(ay / tot * 100), hafal, ay, tot };
  }
  function ringkasJuz(j) {
    let ay = 0, tot = 0, lolos = 0; const bs = bagianJuz(j);
    for (const b of bs) { const r = ringkasBagian(b); ay += r.ay; tot += r.tot; if (r.status === 'lolos') lolos++; }
    return { persen: tot ? Math.round(ay / tot * 100) : 0, lolos, jumlah: bs.length };
  }
  const ayatLangkah = (su, idx) => { const [a, b] = su.langkah[idx]; return su.ayat.filter(x => x.n >= a && x.n <= b); };

  function ringkasan() {
    let ayatHafal = 0, totalAyat = 0, lolos = 0;
    const perSurat = {};
    for (const su of J30.surat) {
      totalAyat += su.jumlah;
      let hafal = 0, ulang = false, ayH = 0;
      su.langkah.forEach(([a, b], i) => {
        const it = item(su.n, i);
        if (it) { hafal++; ayH += b - a + 1; if (it.kurang || it.next < hariIni()) ulang = true; }
      });
      ayatHafal += ayH;
      const status = hafal === 0 ? 'belum' : ulang ? 'ulang' : hafal === su.langkah.length ? 'lolos' : 'sedang';
      if (status === 'lolos') lolos++;
      perSurat[su.n] = { status, persen: Math.round(ayH / su.jumlah * 100), hafal };
    }
    return { persen: Math.round(ayatHafal / totalAyat * 100), lolos, perSurat };
  }
  function ringkasUntuk(items, tgl) {
    const simpanState = state; state = { ...(state || {}), items, tanggal: tgl || hariIni() };
    try { return ringkasan(); } finally { state = simpanState; }
  }
  function langkahBerikut() {
    const j = fokusJuz();
    if (j !== 30) for (const b of bagianJuz(j)) for (let i = b.l0; i <= b.l1; i++) if (!item(b.su.n, i)) return { su: b.su, idx: i };
    for (const su of J30.surat) for (let i = 0; i < su.langkah.length; i++) if (!item(su.n, i)) return { su, idx: i };
    return null;
  }
  function jatuhTempo() {
    return state.items.filter(x => x.next <= hariIni()).sort((a, b) => (a.next < b.next ? -1 : 1) || b.surah - a.surah);
  }
  const labelLangkah = (su, idx) => su.langkah.length === 1 ? `${su.latin}` : `${su.latin} ${su.langkah[idx][0]}–${su.langkah[idx][1]}`;

  // ================= BERANDA =================
  LH.beranda = async () => {
    await data(); await muatState();
    const r = ringkasan(), next = langkahBerikut(), due = jatuhTempo();
    if (next) {
      const [a, b] = next.su.langkah[next.idx];
      $('#sesi-info').textContent = `Hafalan ${state.items.length ? 'baru' : 'pertama'}: ${next.su.latin} ayat ${a}${b > a ? '–' + b : ''}`;
      $('#btn-mulai-sesi').disabled = false;
      $('#btn-mulai-sesi').onclick = () => mulaiSesi('hafal', next.su, next.idx);
    } else {
      $('#sesi-info').textContent = fokusJuz() === 30 ? 'Masya Allah, seluruh Juz 30 sudah dihafal. Jaga dengan muraja\'ah ya.' : 'Masya Allah, juz ini sudah dihafal. Pilih juz berikutnya di Peta Hafalan.';
      $('#btn-mulai-sesi').disabled = !due.length;
      $('#btn-mulai-sesi').onclick = () => due.length && mulaiMurajaah(due[0]);
    }
    const chips = $('#chips-murajaah');
    if (!due.length) {
      chips.innerHTML = `<p class="redup" style="margin:0">${state.items.length ? 'Alhamdulillah, tidak ada muraja\'ah hari ini.' : 'Muncul sehari setelah hafalan pertama.'}</p>`;
    } else {
      chips.innerHTML = due.slice(0, 6).map((x, i) => {
        const su = suratById(x.surah);
        return `<button class="chip${x.kurang || x.next < hariIni() ? ' titik-jingga' : ''}" data-i="${i}">${esc(labelLangkah(su, x.langkah))}</button>`;
      }).join('') + (due.length > 6 ? `<button class="chip" data-semua>+${due.length - 6} lagi</button>` : '');
      chips.onclick = e => {
        const b = e.target.closest('.chip'); if (!b) return;
        if (b.hasAttribute('data-semua')) LH.bukaTab('setor'); else mulaiMurajaah(due[+b.dataset.i]);
      };
    }
    const fj = fokusJuz(), rj = fj === 30 ? null : ringkasJuz(fj);
    $('#cincin-progres').style.setProperty('--p', rj ? rj.persen : r.persen);
    $('#persen-progres').textContent = (rj ? rj.persen : r.persen) + '%';
    $('#info-progres').textContent = rj ? `Juz ${fj} · ${rj.lolos} dari ${rj.jumlah} bagian surat` : `Juz 30 · ${r.lolos} dari 37 surat`;
    $('#info-beruntun').textContent = `${state.beruntun} hari beruntun`;
    $('#api-beruntun').style.filter = state.beruntun ? '' : 'grayscale(1) opacity(.5)';
  };

  // ================= PETA HAFALAN =================
  let filterPeta = 'semua';
  LH.peta = async () => {
    tampil('peta');
    await data(); await muatState();
    gambarPeta();
  };
  function gambarPeta() {
    const pj = $('#pilih-juz'), j = fokusJuz();
    pj.hidden = !(punya29() && QI);
    if (!pj.hidden && !pj.dataset.siap) {
      pj.innerHTML = [30, ...Array.from({ length: 29 }, (_, i) => i + 1)].map(x => `<button data-j="${x}">Juz ${x}</button>`).join('');
      pj.dataset.siap = 1;
    }
    $$('#pilih-juz button').forEach(x => x.classList.toggle('on', +x.dataset.j === j));
    $('#kartu-juz29').hidden = punya29() || filterPeta !== 'semua';
    if (j !== 30) return gambarPetaJuz(j);
    $('.judul-peta').textContent = 'Peta Hafalan Juz 30';
    const r = ringkasan();
    $('#peta-ringkas').textContent = `${r.persen}% · ${r.lolos} dari 37 surat lolos`;
    $('#peta-bilah').style.width = r.persen + '%';
    const label = { belum: 'Belum', sedang: 'Sedang', lolos: 'Lolos', ulang: 'Perlu Ulang' };
    const list = J30.surat.filter(su => filterPeta === 'semua' || r.perSurat[su.n].status === filterPeta);
    $('#peta-daftar').innerHTML = list.map(su => {
      const p = r.perSurat[su.n];
      return `<button class="kartu-surat" data-n="${su.n}">
        <span class="bintang8">${su.n}</span>
        <div class="ks-isi"><strong>${esc(su.latin)}</strong>
          <span>${su.jumlah} ayat <em class="status s-${p.status}">${label[p.status]}${p.status === 'sedang' ? ' ' + p.persen + '%' : ''}</em></span>
          ${p.status === 'sedang' ? `<div class="bilah bilah-kecil"><i style="width:${p.persen}%"></i></div>` : ''}</div>
        <span class="ar nama-ar">${su.ar}</span></button>`;
    }).join('') || '<p class="catatan">Belum ada surat di kelompok ini.</p>';
  }
  function gambarPetaJuz(j) {
    $('.judul-peta').textContent = 'Peta Hafalan Juz ' + j;
    const rj = ringkasJuz(j);
    $('#peta-ringkas').textContent = `${rj.persen}% · ${rj.lolos} dari ${rj.jumlah} bagian surat lolos`;
    $('#peta-bilah').style.width = rj.persen + '%';
    const label = { belum: 'Belum', sedang: 'Sedang', lolos: 'Lolos', ulang: 'Perlu Ulang' };
    const list = bagianJuz(j).map((b, k) => ({ b, k, r: ringkasBagian(b) })).filter(x => filterPeta === 'semua' || x.r.status === filterPeta);
    $('#peta-daftar').innerHTML = list.map(({ b, k, r }) => {
      const a = b.su.langkah[b.l0][0], z = b.su.langkah[b.l1][1], penuh = b.l0 === 0 && b.l1 === b.su.langkah.length - 1;
      return `<button class="kartu-surat" data-bagian="${k}">
        <span class="bintang8">${b.su.n}</span>
        <div class="ks-isi"><strong>${esc(b.su.latin)}</strong>
          <span>${penuh ? b.su.jumlah + ' ayat' : `Ayat ${a}–${z}`} · ${b.l1 - b.l0 + 1} bagian <em class="status s-${r.status}">${label[r.status]}${r.status === 'sedang' ? ' ' + r.persen + '%' : ''}</em></span>
          ${r.status === 'sedang' ? `<div class="bilah bilah-kecil"><i style="width:${r.persen}%"></i></div>` : ''}</div>
        <span class="ar nama-ar">${b.su.ar}</span></button>`;
    }).join('') || '<p class="catatan">Belum ada bagian di kelompok ini.</p>';
  }
  $('#pilih-juz').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    simpan.set('juz_fokus', +b.dataset.j); gambarPeta();
  });
  $('#peta-filter').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filterPeta = b.dataset.f;
    $$('#peta-filter button').forEach(x => x.classList.toggle('on', x === b));
    gambarPeta();
  });
  $('#peta-daftar').addEventListener('click', e => {
    const b = e.target.closest('.kartu-surat'); if (!b) return;
    if (b.dataset.bagian !== undefined) {
      const bg = bagianJuz(fokusJuz())[+b.dataset.bagian];
      for (let i = bg.l0; i <= bg.l1; i++) if (!item(bg.su.n, i)) return mulaiSesi('hafal', bg.su, i);
      const its = state.items.filter(x => x.surah === bg.su.n && x.langkah >= bg.l0 && x.langkah <= bg.l1).sort((a, c) => a.next < c.next ? -1 : 1);
      return mulaiMurajaah(its[0]);
    }
    const su = suratById(+b.dataset.n);
    const belum = su.langkah.findIndex((_, i) => !item(su.n, i));
    if (belum >= 0) return mulaiSesi('hafal', su, belum);
    const its = state.items.filter(x => x.surah === su.n).sort((a, b) => a.next < b.next ? -1 : 1);
    mulaiMurajaah(its[0]);
  });
  $('#kartu-juz29').addEventListener('click', () => { const l = LH.link && LH.link().upgrade; if (l) window.open(l, '_blank', 'noopener'); else toast('Upgrade Juz 1–29 segera tersedia'); });

  // ================= SETOR (daftar) =================
  LH.setorDaftar = async () => {
    $('#segera-judul').textContent = "Setor & Muraja'ah";
    const k = $('#segera .konten');
    k.innerHTML = '<p class="catatan">Memuat…</p>';
    tampil('segera');
    await data(); await muatState();
    const due = jatuhTempo();
    const lain = state.items.filter(x => !due.includes(x)).sort((a, b) => b.surah - a.surah || a.langkah - b.langkah);
    const baris = x => { const su = suratById(x.surah); return `<button class="baris-setor" data-s="${x.surah}" data-l="${x.langkah}">
      <span class="bintang8 kecil">${su.n}</span><span class="bs-isi"><strong>${esc(labelLangkah(su, x.langkah))}</strong>
      <span class="redup">${x.next <= hariIni() ? (x.next < hariIni() || x.kurang ? '<em class="status s-ulang">Perlu ulang</em>' : 'Jadwal hari ini') : 'Berikutnya ' + tglPendek(x.next)}</span></span><span class="panah">›</span></button>`; };
    if (!state.items.length) {
      k.innerHTML = `<div class="kartu"><h3>Belum ada hafalan</h3><p class="redup">Setelah menyelesaikan sesi hafalan pertama, bagian yang sudah dihafal muncul di sini untuk disetor ulang (muraja'ah).</p>
        <button class="tombol" id="ke-beranda">Mulai Sesi Hari Ini</button></div>`;
      $('#ke-beranda').onclick = () => LH.bukaTab('beranda');
      return;
    }
    k.innerHTML = (due.length ? `<h3 class="sub-judul">Jadwal hari ini (${due.length})</h3>` + due.map(baris).join('') : '<div class="kartu"><p style="margin:0">Alhamdulillah, muraja\'ah hari ini sudah beres. Boleh setor ulang bagian mana pun di bawah.</p></div>')
      + (lain.length ? `<h3 class="sub-judul">Sudah dihafal</h3>` + lain.map(baris).join('') : '');
    k.onclick = e => { const b = e.target.closest('.baris-setor'); if (b) mulaiMurajaah(item(+b.dataset.s, +b.dataset.l)); };
  };

  // ================= AUDIO =================
  const audio = new Audio();
  audio.preload = 'auto';
  let antrian = null; // {daftar:[g], i, ulang, kali, onAyat, onSelesai}
  let qari = simpan.get('qari', 'alafasy');
  let kecepatan = simpan.get('kecepatan', 1);
  function putar(daftar, { ulang = 1, mulai = 0, onAyat, onSelesai } = {}) {
    berhenti();
    antrian = { daftar, i: mulai, ulang, kali: 0, onAyat, onSelesai };
    mainkan();
  }
  function mainkan() {
    const a = antrian; if (!a) return;
    if (a.i >= a.daftar.length) { const s = a.onSelesai; antrian = null; s && s(); return; }
    audio.src = QARI[qari].url(a.daftar[a.i]);
    audio.playbackRate = kecepatan;
    a.onAyat && a.onAyat(a.i, a.kali);
    audio.play().catch(() => { toast('Audio belum bisa diputar. Cek sambungan internet.'); const s = a.onSelesai; antrian = null; s && s('gagal'); });
  }
  audio.addEventListener('ended', () => {
    const a = antrian; if (!a) return;
    a.kali++;
    if (a.kali >= a.ulang) { a.kali = 0; a.i++; }
    setTimeout(mainkan, 350);
  });
  audio.addEventListener('error', () => { if (antrian) { toast('Audio gagal dimuat. Cek sambungan internet.'); const s = antrian.onSelesai; antrian = null; s && s('gagal'); } });
  function berhenti() { const a = antrian; antrian = null; audio.pause(); if (a && a.onSelesai) a.onSelesai(true); }
  const sedangPutar = () => !!antrian;

  // ================= SESI =================
  let S = null, timer = null;
  async function mulaiSesi(mode, su, idx, it) {
    if (!su.ayat) {
      toast('Memuat surat…');
      try { su = await muatSurat(su.n); } catch { return toast('Surat belum bisa dimuat. Cek sambungan internet.'); }
    }
    rek.tunggu = false;
    S = { mode, su, idx, ayat: ayatLangkah(su, idx), langkah: mode === 'hafal' ? 1 : 4, i: 0, ronde: 1, ulang: simpan.get('ulang', 3), mulai: Date.now(), rekaman: null, intip: new Set(), hasil: null, cek: null };
    $('#sesi-judul').textContent = (mode === 'hafal' ? 'Sesi Hafal · ' : 'Muraja\'ah · ') + labelLangkah(su, idx);
    $('#stepper').hidden = mode !== 'hafal';
    clearInterval(timer);
    timer = setInterval(() => { if (S) $('#sesi-waktu').textContent = '⏱ ' + fmtWaktu(Math.floor((Date.now() - S.mulai) / 1000)); }, 1000);
    $('#sesi-waktu').textContent = '⏱ 00:00';
    tampil('sesi');
    gambarSesi();
    setTimeout(siapkanMesin, 300); // muat pemeriksa bacaan di latar belakang selama langkah Dengar–Ulang
  }
  async function mulaiMurajaah(it) { if (!it) return; await mulaiSesi('murajaah', suratById(it.surah), it.langkah); if (S) { S.item = it; gambarSesi(); } }
  const detikSesi = () => Math.floor((Date.now() - S.mulai) / 1000);

  $('#sesi-tutup').addEventListener('click', () => {
    if (S && S.langkah < 5 && detikSesi() > 20 && !confirm('Keluar dari sesi? Bagian ini belum tersimpan.')) return;
    tutupSesi();
  });
  function tutupSesi() {
    rek.tunggu = false;
    berhenti(); batalkanSetor();
    if (S && S.langkah < 5 && detikSesi() > 60) api('aktivitas', { detik: detikSesi() });
    clearInterval(timer); S = null;
    LH.bukaBeranda();
  }
  function keLangkah(n) { berhenti(); S.langkah = n; S.i = 0; S.ronde = 1; gambarSesi(); }

  function teksAyat(a, cls = '', kata = null) {
    const isi = kata ? kata : esc(a.ar);
    return `<p class="ar ayat ${cls}" dir="rtl" data-ayat="${a.n}">${isi} <span class="nomor-ayat">﴿${angkaArab(a.n)}﴾</span></p>`;
  }

  function kontrolAudio() {
    return `<div class="kontrol-audio">
      <select class="pilih-qari" id="pilih-qari" aria-label="Pilih qari">${Object.entries(QARI).map(([k, q]) => `<option value="${k}"${k === qari ? ' selected' : ''}>Qari: ${q.nama}</option>`).join('')}</select>
      <div class="baris-kontrol">
        <button class="pil" id="btn-ulang">Ulang ${S.ulang}x</button>
        <button class="tombol-putar" id="btn-putar" aria-label="Putar">${sedangPutar() ? '❚❚' : '▶'}</button>
        <button class="pil" id="btn-cepat">${String(kecepatan).replace('.', ',')}x</button>
      </div></div>`;
  }
  function pasangKontrol(onPutar) {
    $('#pilih-qari').onchange = e => { qari = e.target.value; simpan.set('qari', qari); berhenti(); gambarSesi(); };
    $('#btn-ulang').onclick = () => { const p = [1, 3, 5, 7]; S.ulang = p[(p.indexOf(S.ulang) + 1) % p.length]; simpan.set('ulang', S.ulang); $('#btn-ulang').textContent = `Ulang ${S.ulang}x`; };
    $('#btn-cepat').onclick = () => { kecepatan = kecepatan === 1 ? 0.75 : 1; simpan.set('kecepatan', kecepatan); audio.playbackRate = kecepatan; $('#btn-cepat').textContent = String(kecepatan).replace('.', ',') + 'x'; };
    $('#btn-putar').onclick = () => { if (sedangPutar()) { berhenti(); $('#btn-putar').textContent = '▶'; } else { onPutar(); $('#btn-putar').textContent = '❚❚'; } };
  }
  const selesaiPutar = () => { const b = $('#btn-putar'); if (b) b.textContent = '▶'; };
  function tombolDengar(label) {
    return `<button class="tombol tombol-garis tombol-sedang" id="dengar-lagi">${sedangPutar() ? '❚❚ Berhenti' : '▶ ' + label}</button>`;
  }
  function pasangDengar(label) {
    $('#dengar-lagi').onclick = e => {
      if (sedangPutar()) { berhenti(); e.target.textContent = '▶ ' + label; return; }
      e.target.textContent = '❚❚ Berhenti';
      putar(S.ayat.map(x => x.g), { onAyat: i => sorot(i), onSelesai: () => { sorot(-1); const b = $('#dengar-lagi'); if (b) b.textContent = '▶ ' + label; } });
    };
  }

  function gambarSesi() {
    if (!S) return;
    $$('#stepper li').forEach(li => { const n = +li.dataset.s; li.className = n < S.langkah ? 'lewat' : n === S.langkah ? 'aktif' : ''; });
    const isi = $('#sesi-isi'), bawah = $('#sesi-bawah');
    const n = S.ayat.length;

    if (S.langkah === 1) { // DENGAR
      const a = S.ayat[S.i];
      isi.innerHTML = `<div class="panel-gulir kartu-ayat">
          ${teksAyat(a, 'ayat-besar')}
          <span class="lencana-ayat">${a.n}</span>
          <p class="terjemah">${esc(a.id)}</p>
        </div>
        <div class="nav-ayat"><button class="ikon-tombol" id="ay-sebelum" ${S.i === 0 ? 'disabled' : ''} aria-label="Ayat sebelumnya">‹</button>
          <span>Ayat ${S.i + 1} dari ${n}</span>
          <button class="ikon-tombol" id="ay-berikut" ${S.i === n - 1 ? 'disabled' : ''} aria-label="Ayat berikutnya">›</button></div>
        ${kontrolAudio()}`;
      bawah.innerHTML = `<button class="tombol" id="lanjut">Lanjut ke Pahami</button>`;
      $('#ay-sebelum').onclick = () => { berhenti(); S.i--; gambarSesi(); };
      $('#ay-berikut').onclick = () => { berhenti(); S.i++; gambarSesi(); };
      pasangKontrol(() => putar(S.ayat.map(x => x.g), {
        ulang: S.ulang, mulai: S.i,
        onAyat: i => { if (i !== S.i) { S.i = i; gambarSesi(); $('#btn-putar').textContent = '❚❚'; } },
        onSelesai: selesaiPutar,
      }));
      $('#lanjut').onclick = () => keLangkah(2);
    }

    else if (S.langkah === 2) { // PAHAMI
      isi.innerHTML = `<p class="petunjuk">Baca artinya pelan-pelan. Paham maknanya membuat hafalan lebih melekat.</p>
        <div class="panel-gulir kartu-ayat daftar-ayat">${S.ayat.map(a => `<div class="blok-ayat">${teksAyat(a)}<p class="terjemah kecil"><b>${a.n}.</b> ${esc(a.id)}</p></div>`).join('')}</div>
        ${tombolDengar('Dengar sekali lagi')}`;
      bawah.innerHTML = `<button class="tombol" id="lanjut">Lanjut ke Ulang</button>`;
      pasangDengar('Dengar sekali lagi');
      $('#lanjut').onclick = () => keLangkah(3);
    }

    else if (S.langkah === 3) { // ULANG
      const judul = ['', 'Baca bersama audio sambil melihat tulisan.', 'Sebagian kata ditutup. Baca dari ingatan.', 'Hanya kata pertama yang tampak. Ayo, kamu pasti bisa!'][S.ronde];
      isi.innerHTML = `<p class="petunjuk"><b>Pengulangan ke-${S.ronde} dari 3.</b> ${judul}${S.ronde > 1 ? '<br><span class="redup">Ketuk kata yang tertutup untuk mengintip.</span>' : ''}</p>
        <div class="panel-gulir kartu-ayat daftar-ayat">${S.ayat.map(a => samarkan(a, S.ronde)).join('')}</div>
        ${tombolDengar('Putar audio')}`;
      bawah.innerHTML = `<button class="tombol" id="lanjut">${S.ronde < 3 ? `Sudah · lanjut pengulangan ke-${S.ronde + 1}` : 'Lanjut ke Setor'}</button>`;
      isi.querySelectorAll('.samar').forEach(w => w.onclick = () => w.classList.toggle('buka'));
      pasangDengar('Putar audio');
      $('#lanjut').onclick = () => { if (S.ronde < 3) { berhenti(); S.ronde++; gambarSesi(); } else keLangkah(4); };
    }

    else if (S.langkah === 4) gambarSetor(isi, bawah);

    else if (S.langkah === 5) { // JAGA
      const h = S.hasil, lancar = h.hasil === 'lancar';
      isi.innerHTML = `<div class="panel-gulir jaga">
          <div class="cincin cincin-besar" style="--p:${lancar ? 100 : 60}"><span>${lancar ? '✓' : '↻'}</span></div>
          <h2 class="judul">${lancar ? (S.mode === 'hafal' ? 'Masya Allah, hafalan baru tersimpan!' : 'Masya Allah, masih lancar!') : 'Tidak apa-apa, besok kita ulang lagi.'}</h2>
          <p class="sub">${esc(labelLangkah(S.su, S.idx))} · ${S.ayat.length} ayat</p>
          ${document.body.classList.contains('mode-anak') ? `<p class="dapat-bintang">⭐ +${S.mode === 'hafal' ? 10 : 5} bintang!</p>` : ''}
          <div class="kartu kartu-putih">
            <p class="jadwal">📅 Muraja'ah berikutnya: <b>${tglPendek(h.next)}</b></p>
            <div class="garis-jaga">${JEDA.map((d, i) => `<span class="${i < h.tahap ? 'lewat' : i === h.tahap ? 'aktif' : ''}"><b>${d}</b>hari</span>`).join('')}</div>
            <p class="redup kecil" style="margin:10px 0 0">Hafalan diulang makin jarang: 1, 3, 7, 14, lalu 30 hari. Kalau terasa ragu, jadwalnya kembali dekat.</p>
          </div>
        </div>`;
      bawah.innerHTML = `<button class="tombol" id="lanjut">Selesai</button>`;
      $('#lanjut').onclick = () => { clearInterval(timer); S = null; LH.bukaBeranda(); };
    }
  }

  function sorot(i) { $$('#sesi-isi .ayat').forEach((p, k) => p.classList.toggle('sorot', k === i)); }

  function samarkan(a, ronde) {
    const kata = a.ar.split(/\s+/);
    const html = kata.map((k, i) => {
      const samar = ronde === 2 ? i % 2 === 1 : ronde === 3 ? i > 0 : false;
      return samar ? `<span class="samar">${esc(k)}</span>` : esc(k);
    }).join(' ');
    return teksAyat(a, '', html);
  }

  async function simpanHasil(hasil) {
    const tombol = $$('#sesi-bawah button'); tombol.forEach(b => b.disabled = true);
    const rute = S.mode === 'hafal' ? 'hafalan/selesai' : 'hafalan/murajaah';
    const r = await api(rute, { surah: S.su.n, langkah: S.idx, hasil, detik: detikSesi(), cek: S.cek ? S.cek.ringkas : null });
    if (!r.ok) { tombol.forEach(b => b.disabled = false); toast(r.error || 'Belum tersimpan. Coba lagi.'); return; }
    state = r; simpan.set('state_hafalan', r);
    const it = r.items.find(x => x.surah === S.su.n && x.langkah === S.idx);
    S.hasil = { hasil, next: r.next, tahap: it ? it.tahap : 0 };
    keLangkah(5);
  }

  // ================= SETOR + PEMERIKSA BACAAN (Tilawa, di perangkat) =================
  const TILAWA_URL = 'https://esm.sh/@tilawa/core@2.5.1/web?deps=onnxruntime-web@1.30.0';
  const mesin = { mod: null, tilawa: null, janji: null, persen: 0, gagal: null };
  function siapkanMesin() {
    if (mesin.tilawa || mesin.janji) return mesin.janji;
    mesin.gagal = null;
    mesin.janji = (async () => {
      try {
        mesin.mod = await import(TILAWA_URL);
        mesin.tilawa = await mesin.mod.createTilawa({
          telemetry: false, tier: 'lite', wordVerifier: false,
          onProgress: p => { mesin.persen = Math.max(mesin.persen, Math.min(99, Math.round((p.fraction || 0) * 100))); tampilProgresMesin(); },
        });
        simpan.set('mesin_siap', true);
      } catch (e) { mesin.gagal = e; mesin.janji = null; }
      const tunggu = rek.tunggu; rek.tunggu = false;
      if (S && S.langkah === 4 && !rek.aktif) { gambarSesi(); if (tunggu && mesin.tilawa) mulaiSetor(); }
      return mesin.tilawa;
    })();
    return mesin.janji;
  }

  function tampilProgresMesin() {
    if (!rek.tunggu || mesin.tilawa) return;
    const el = $('#status-mesin'); if (el) el.textContent = `Menyiapkan pemeriksa bacaan… ${mesin.persen}%. Begitu siap, langsung mulai mendengarkan.`;
    const b = $('#btn-mik'); if (b) b.innerHTML = `<span class="persen-mik">${mesin.persen}%</span>`;
  }

  // Status setor: S.cek = null (belum) | { kata: Map, ringkas, lengkap, ... }
  const rek = { aktif: false, sesi: null, mic: null, mr: null, potong: [], detik: 0, t: null, posisi: { ayah: 0, word: 0 }, stream: null };

  function gambarSetor(isi, bawah) {
    if (!S.cek && !mesin.tilawa) siapkanMesin();
    if (S.cek) return gambarHasil(isi, bawah);
    const siap = !!mesin.tilawa;
    const statusMesin = mesin.gagal ? 'Pemeriksa bacaan belum bisa dimuat (cek internet). Kamu tetap bisa setor dan menilai sendiri.'
      : (siap || !rek.tunggu) ? 'Bacaanmu akan diperiksa otomatis di HP ini.' : `Menyiapkan pemeriksa bacaan… ${mesin.persen}%. Begitu siap, langsung mulai mendengarkan.`;
    isi.innerHTML = `<p class="petunjuk">${rek.aktif ? 'Teruskan membaca dari ingatan…' : 'Ketuk mikrofon, lalu baca dari ingatan.'}</p>
      <div class="panel-gulir kartu-ayat daftar-ayat setor-kotak">
        <button class="pil pil-intip" id="intip-semua">👁 ${S.intipSemua ? 'Tutup ayat' : 'Intip ayat'}</button>
        ${S.ayat.map((a, i) => `<div class="baris-tutup ${S.intipSemua || S.intip.has(i) ? 'terbuka' : ''} ${rek.aktif && rek.posisi.ayah === a.n ? 'sedang' : ''}" data-i="${i}">${teksAyat(a)}</div>`).join('')}
      </div>
      ${S.mode === 'murajaah' && !rek.aktif ? tombolDengar('Dengar dulu sekali') : ''}
      <div class="area-rekam">
        <button class="tombol-mik ${rek.aktif ? 'merekam' : ''}" id="btn-mik" aria-label="${rek.aktif ? 'Selesai membaca' : 'Mulai membaca'}" ${rek.tunggu && !siap && !mesin.gagal && !rek.aktif ? 'data-tunggu' : ''}>${rek.aktif ? '■' : (rek.tunggu && !siap && !mesin.gagal ? `<span class="persen-mik">${mesin.persen}%</span>` : '🎙')}</button>
        <p class="status-rekam" id="status-rekam">${rek.aktif ? '<i class="titik-merah"></i> Mendengarkan… ' + fmtWaktu(rek.detik) + ' · ketuk ■ kalau sudah selesai' : '<span id="status-mesin">' + statusMesin + '</span>'}</p>
      </div>`;
    bawah.innerHTML = mesin.gagal && !rek.aktif
      ? `<div class="dua-tombol"><button class="tombol tombol-garis" id="hasil-ragu">Masih ragu</button><button class="tombol" id="hasil-lancar">Lancar ✓</button></div>`
      : '';
    bawah.hidden = !bawah.innerHTML;
    isi.querySelectorAll('.baris-tutup').forEach(el => el.onclick = () => { const i = +el.dataset.i; S.intip.has(i) ? S.intip.delete(i) : S.intip.add(i); el.classList.toggle('terbuka'); });
    $('#intip-semua').onclick = () => { S.intipSemua = !S.intipSemua; S.diintip = S.diintip || S.intipSemua; gambarSesi(); };
    if ($('#dengar-lagi')) pasangDengar('Dengar dulu sekali');
    $('#btn-mik').onclick = () => rek.aktif ? selesaiSetor() : mulaiSetor();
    if ($('#hasil-lancar')) { $('#hasil-lancar').onclick = () => simpanHasil('lancar'); $('#hasil-ragu').onclick = () => simpanHasil('ragu'); }
  }

  async function mulaiSetor() {
    berhenti();
    if (!mesin.tilawa) {
      if (mesin.gagal) { siapkanMesin(); toast('Mencoba memuat pemeriksa lagi…'); return; }
      if (!rek.tunggu) { rek.tunggu = true; siapkanMesin(); gambarSesi(); } return;
    }
    let prepared;
    try { prepared = mesin.mod.prepareMicrophone(); } catch {}
    const [a, b] = S.su.langkah[S.idx];
    rek.sesi = mesin.tilawa.startMemorization({ surah: S.su.n, fromAyah: a, toAyah: b }, { confirm: { after: 'next-word' } });
    rek.posisi = { ayah: a, word: 0 }; rek.jauh = { ayah: a, word: 0 };
    rek.sesi.subscribe(e => {
      if (e.type === 'position' && e.expected) {
        const p = e.expected;
        if (p.ayah !== rek.posisi.ayah) { rek.posisi = p; $$('#sesi-isi .baris-tutup').forEach((el, i) => el.classList.toggle('sedang', S.ayat[i].n === p.ayah)); }
        rek.posisi = p;
        if (p.ayah > rek.jauh.ayah || (p.ayah === rek.jauh.ayah && p.word > rek.jauh.word)) rek.jauh = p;
      }
    });
    try {
      rek.mic = await mesin.tilawa.listen(rek.sesi, prepared ? { prepared } : {});
    } catch (e) {
      rek.sesi = null;
      toast(e && e.reason === 'denied' ? 'Izin mikrofon ditolak. Aktifkan di pengaturan browser ya.' : 'Mikrofon tidak bisa dibuka.');
      return;
    }
    // rekaman untuk didengar ulang (tetap di HP)
    rek.potong = [];
    try {
      const s = prepared ? await prepared.stream : null;
      if (s && window.MediaRecorder) { rek.stream = s.clone(); rek.mr = new MediaRecorder(rek.stream); rek.mr.ondataavailable = e => e.data.size && rek.potong.push(e.data); rek.mr.start(); }
    } catch { rek.mr = null; }
    rek.aktif = true; rek.detik = 0;
    rek.t = setInterval(() => { rek.detik++; const el = $('#status-rekam'); if (el) el.innerHTML = '<i class="titik-merah"></i> Mendengarkan… ' + fmtWaktu(rek.detik) + ' · ketuk ■ kalau sudah selesai'; if (rek.detik >= 900) selesaiSetor(); }, 1000);
    gambarSesi();
  }

  function hentikanRekamanUlang() {
    return new Promise(res => {
      if (!rek.mr || rek.mr.state === 'inactive') { if (rek.stream) rek.stream.getTracks().forEach(t => t.stop()); return res(null); }
      rek.mr.onstop = () => { rek.stream.getTracks().forEach(t => t.stop()); res(new Blob(rek.potong, { type: rek.mr.mimeType || 'audio/webm' })); };
      rek.mr.stop();
    });
  }

  async function selesaiSetor() {
    if (!rek.aktif) return;
    rek.aktif = false; clearInterval(rek.t);
    $('#status-rekam').textContent = 'Memeriksa bacaan…';
    $('#btn-mik').disabled = true;
    try { await rek.mic.stop(); } catch {}
    const blob = await hentikanRekamanUlang();
    if (S.rekaman) URL.revokeObjectURL(S.rekaman);
    S.rekaman = blob ? URL.createObjectURL(blob) : null;
    const salah = (rek.sesi.mistakes() || []).filter(m => ['wrong_word', 'omitted_word', 'added_word', 'skipped_passage'].includes(m.errorClass));
    S.cek = nilaiSetoran(salah, rek.jauh);
    rek.sesi = null; rek.mic = null;
    gambarSesi();
  }
  function batalkanSetor() {
    if (!rek.aktif) return;
    rek.aktif = false; clearInterval(rek.t);
    try { rek.mic.stop(); } catch {}
    hentikanRekamanUlang();
  }

  // Ubah daftar kesalahan menjadi tanda per kata (kata uthmani dipetakan dari indeks kata versi tanpa harakat)
  function nilaiSetoran(salah, jauh) {
    const tanda = {}; // "ayah:kataUthmani" -> kelas
    const lompat = new Set();
    for (const m of salah) {
      const a = S.ayat.find(x => x.n === m.location.ayah); if (!a) continue;
      if (m.errorClass === 'skipped_passage') { lompat.add(a.n); continue; }
      const jml = a.ar.split(/\s+/).length;
      const k = Math.min(jml - 1, Math.max(0, Math.round((m.location.word - 1) * jml / Math.max(1, a.w))));
      tanda[`${a.n}:${k}`] = m.errorClass;
    }
    const akhir = S.ayat[S.ayat.length - 1];
    const belumSampai = jauh.ayah < akhir.n || (jauh.ayah === akhir.n && jauh.word < Math.max(1, akhir.w - 1));
    const totalKata = S.ayat.reduce((t, a) => t + a.w, 0);
    let kataLompat = 0; S.ayat.forEach(a => { if (lompat.has(a.n)) kataLompat += a.w; });
    const jmlSalah = Object.keys(tanda).length + lompat.size;
    const skor = Math.max(0, Math.round((1 - (Object.keys(tanda).length + kataLompat) / totalKata) * 100));
    const det = [];
    lompat.forEach(n => det.push(`ayat ${n} terlompati`));
    const nm = { wrong_word: 'kata tertukar', omitted_word: 'kata terlewat', added_word: 'kata tambahan' };
    Object.entries(tanda).forEach(([k, v]) => det.push(`ayat ${k.split(':')[0]} ${nm[v]}`));
    if (belumSampai) det.push(`berhenti di ayat ${jauh.ayah}`);
    return { tanda, lompat, belumSampai, berhentiDi: jauh.ayah, jmlSalah, skor, ringkas: { skor, salah: jmlSalah, lengkap: !belumSampai, detail: [...new Set(det)].join('; ') } };
  }

  function gambarHasil(isi, bawah) {
    const c = S.cek, bersih = c.jmlSalah === 0 && !c.belumSampai;
    const label = { wrong_word: 'kata tertukar', omitted_word: 'kata terlewat', added_word: 'kata tambahan' };
    const catatan = [];
    S.ayat.forEach(a => {
      if (c.lompat.has(a.n)) catatan.push(`<li><b>Ayat ${a.n}</b>: terlompati</li>`);
      a.ar.split(/\s+/).forEach((k, i) => { const t = c.tanda[`${a.n}:${i}`]; if (t) catatan.push(`<li><b>Ayat ${a.n}</b>: ${label[t]} <span class="ar">${esc(k)}</span></li>`); });
    });
    if (c.belumSampai) catatan.push(`<li>Bacaan berhenti di <b>ayat ${c.berhentiDi}</b>, belum sampai ayat terakhir.</li>`);
    isi.innerHTML = `<div class="ringkas-hasil ${bersih ? 'bagus' : 'cek'}">
        <div class="cincin cincin-sedang" style="--p:${c.skor}"><span>${c.skor}%</span></div>
        <div><h2>${bersih ? 'Masya Allah, lancar!' : c.jmlSalah ? `Ada ${c.jmlSalah} bagian yang perlu dicek` : 'Bacaan belum lengkap'}</h2>
        <p>${bersih ? 'Tidak ada kata yang terlewat atau tertukar.' : 'Bagian yang ditandai bisa diulang lagi.'}</p></div>
      </div>
      <div class="panel-gulir kartu-ayat daftar-ayat">
        ${S.ayat.map(a => {
          const kata = a.ar.split(/\s+/).map((k, i) => { const t = c.tanda[`${a.n}:${i}`]; return t ? `<span class="kata-${t}">${esc(k)}</span>` : esc(k); }).join(' ');
          return teksAyat(a, c.lompat.has(a.n) ? 'ayat-lompat' : '', kata);
        }).join('')}
        ${catatan.length ? `<ul class="catatan-salah">${catatan.join('')}</ul>` : ''}
        <p class="redup kecil">Pemeriksa memeriksa kata dan urutan ayat, belum menilai tajwid.${document.body.classList.contains('mode-anak') ? ' Ayah/Bunda, dengarkan juga rekamannya ya: pemeriksa ini dilatih dengan suara dewasa.' : ''}</p>
      </div>
      ${S.rekaman ? `<button class="pil pil-tengah" id="dengar-rekaman">🔊 Dengar rekamanku</button>` : ''}`;
    bawah.hidden = false;
    bawah.innerHTML = bersih
      ? `<div class="dua-tombol"><button class="tombol tombol-garis" id="setor-ulang">Setor ulang</button><button class="tombol" id="hasil-lancar">Lanjut ✓</button></div>`
      : `<div class="dua-tombol"><button class="tombol tombol-garis" id="hasil-ragu">Ulang besok</button><button class="tombol" id="setor-ulang">Setor ulang</button></div>`;
    if ($('#dengar-rekaman')) $('#dengar-rekaman').onclick = () => { berhenti(); new Audio(S.rekaman).play(); };
    $('#setor-ulang').onclick = () => { S.cek = null; S.intip.clear(); S.intipSemua = false; gambarSesi(); };
    if ($('#hasil-lancar')) $('#hasil-lancar').onclick = () => simpanHasil('lancar');
    if ($('#hasil-ragu')) $('#hasil-ragu').onclick = () => simpanHasil('ragu');
  }

  // ================= MUSHAF =================
  let filterMushaf = '30', bacaan = null;
  LH.mushaf = async () => {
    tampil('mushaf');
    await data();
    if (!SURAT) SURAT = await fetch('data/surat.json').then(r => r.json()).catch(() => null);
    gambarMushaf();
  };
  function gambarMushaf() {
    const q = $('#cari-surat').value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    let list = (filterMushaf === '30' || !SURAT) ? J30.surat.map(s => ({ n: s.n, ar: s.ar, latin: s.latin, jumlah: s.jumlah })) : SURAT;
    if (q) list = (SURAT || list).filter(s => String(s.n) === q || s.latin.toLowerCase().replace(/[^a-z0-9]/g, '').includes(q));
    $('#mushaf-daftar').innerHTML = list.map(s => `<button class="kartu-surat" data-n="${s.n}"><span class="bintang8">${s.n}</span>
      <div class="ks-isi"><strong>${esc(s.latin)}</strong><span>${s.jumlah} ayat</span></div><span class="ar nama-ar">${s.ar}</span></button>`).join('')
      || '<p class="catatan">Surat tidak ditemukan.</p>';
  }
  $('#cari-surat').addEventListener('input', gambarMushaf);
  $('#mushaf-filter').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filterMushaf = b.dataset.j; $$('#mushaf-filter button').forEach(x => x.classList.toggle('on', x === b)); gambarMushaf();
  });
  $('#mushaf-daftar').addEventListener('click', e => { const b = e.target.closest('.kartu-surat'); if (b) bukaSurat(+b.dataset.n); });

  async function ambilSurat(n) {
    if (n >= 78) { const s = suratById(n); return { n, ar: s.ar, latin: s.latin, ayat: s.ayat }; }
    try { const s = await muatSurat(n); return { n, ar: s.ar, latin: s.latin, ayat: s.ayat }; } catch {}
    const kunci = 'surat_' + n;
    const ada = simpan.get(kunci); if (ada) return ada;
    const r = await fetch(`https://api.alquran.cloud/v1/surah/${n}/editions/quran-uthmani,id.indonesian`).then(r => r.json());
    const [u, t] = r.data;
    const ayat = u.ayahs.map((a, i) => {
      let ar = a.text;
      if (n !== 1 && i === 0 && ar.startsWith('بِسْمِ')) ar = ar.split(/\s+/).slice(4).join(' ');
      return { n: a.numberInSurah, g: a.number, ar, id: t.ayahs[i].text };
    });
    const meta = (SURAT || []).find(s => s.n === n) || {};
    const hasil = { n, ar: meta.ar || u.name, latin: meta.latin || u.englishName, ayat };
    if (n <= 20 || ayat.length < 120) simpan.set(kunci, hasil); // simpan untuk dibuka lagi tanpa internet
    return hasil;
  }
  let tampilTerjemah = simpan.get('terjemah', true);
  async function bukaSurat(n) {
    berhenti();
    $('#baca-judul').textContent = 'Memuat…';
    $('#baca-isi').innerHTML = '<p class="catatan">Memuat surat…</p>';
    $('#baca-qari').innerHTML = Object.entries(QARI).map(([k, q]) => `<option value="${k}"${k === qari ? ' selected' : ''}>${q.nama}</option>`).join('');
    tampil('baca');
    try { bacaan = await ambilSurat(n); }
    catch { $('#baca-isi').innerHTML = '<p class="catatan">Surat ini butuh internet untuk dibuka pertama kali.</p>'; $('#baca-judul').textContent = 'Mushaf'; return; }
    $('#baca-judul').textContent = bacaan.latin;
    $('#baca-isi').classList.toggle('tanpa-terjemah', !tampilTerjemah);
    $('#baca-isi').innerHTML = `<p class="ar nama-surat-besar">${bacaan.ar}</p>`
      + (n !== 1 && n !== 9 ? `<p class="ar basmalah">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>` : '')
      + bacaan.ayat.map((a, i) => `<div class="blok-baca" data-i="${i}">${teksAyat(a)}<div class="baca-bawah"><button class="pil pil-kecil" data-putar="${i}" aria-label="Putar ayat ${a.n}">▶ ${a.n}</button><p class="terjemah kecil">${esc(a.id)}</p></div></div>`).join('')
      + `<p class="catatan kecil">${esc(J30.sumber)}</p>`;
    $('#baca-putar').textContent = '▶ Putar surat';
  }
  function putarBaca(mulai) {
    putar(bacaan.ayat.map(a => a.g), {
      mulai,
      onAyat: i => { $$('#baca-isi .blok-baca').forEach((b, k) => b.classList.toggle('sorot', k === i)); const el = $(`#baca-isi .blok-baca[data-i="${i}"]`); el && el.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
      onSelesai: () => { $$('#baca-isi .blok-baca').forEach(b => b.classList.remove('sorot')); $('#baca-putar').textContent = '▶ Putar surat'; },
    });
    $('#baca-putar').textContent = '❚❚ Berhenti';
  }
  $('#baca-isi').addEventListener('click', e => { const b = e.target.closest('[data-putar]'); if (b) putarBaca(+b.dataset.putar); });
  $('#baca-putar').addEventListener('click', () => sedangPutar() ? berhenti() : putarBaca(0));
  $('#baca-qari').addEventListener('change', e => { qari = e.target.value; simpan.set('qari', qari); if (sedangPutar()) { const i = antrian.i; putarBaca(i); } });
  $('#baca-terjemah').addEventListener('click', () => { tampilTerjemah = !tampilTerjemah; simpan.set('terjemah', tampilTerjemah); $('#baca-isi').classList.toggle('tanpa-terjemah', !tampilTerjemah); });
  $('#baca-kembali').addEventListener('click', () => { berhenti(); LH.mushaf(); });

  // Dipakai Mode Anak & Laporan
  LH.hafalan = { data, muatState, ringkasan, ringkasUntuk, langkahBerikut, jatuhTempo, mulaiSesi, mulaiMurajaah, suratById, labelLangkah, ayatLangkah, putar, berhenti, sedangPutar, state: () => state, angkaArab };

  // Siapkan pemeriksa bacaan lebih awal bila sudah pernah diunduh (dari cache, cepat)
  if (simpan.get('mesin_siap')) setTimeout(siapkanMesin, 3000);

  // Kalau beranda sudah tampil sebelum file ini dimuat
  if ($('#beranda').hasAttribute('data-aktif')) LH.beranda();
})();
