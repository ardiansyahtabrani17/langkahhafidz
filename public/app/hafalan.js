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

  let J30 = null, SURAT = null, state = null;
  const angkaArab = n => Number(n).toLocaleString('ar-EG');
  const tglPendek = iso => { const d = new Date(iso + 'T00:00:00'); return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]}`; };
  const fmtWaktu = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  async function data() {
    if (!J30) J30 = await fetch('data/juz30.json').then(r => r.json());
    return J30;
  }
  async function muatState() {
    const r = await api('hafalan');
    if (r.ok) { state = r; simpan.set('state_hafalan', r); }
    else if (!state) state = simpan.get('state_hafalan', { items: [], beruntun: 0, hari_ini: 0, tanggal: new Date().toISOString().slice(0, 10) });
    return state;
  }
  const hariIni = () => (state && state.tanggal) || new Date().toISOString().slice(0, 10);
  const item = (s, l) => state.items.find(x => x.surah === s && x.langkah === l);
  const suratById = n => J30.surat.find(s => s.n === n);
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
      if (hafal === su.langkah.length) lolos++;
      perSurat[su.n] = { status, persen: Math.round(ayH / su.jumlah * 100), hafal };
    }
    return { persen: Math.round(ayatHafal / totalAyat * 100), lolos, perSurat };
  }
  function langkahBerikut() {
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
      $('#sesi-info').textContent = 'Masya Allah, seluruh Juz 30 sudah dihafal. Jaga dengan muraja\'ah ya.';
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
    $('#cincin-progres').style.setProperty('--p', r.persen);
    $('#persen-progres').textContent = r.persen + '%';
    $('#info-progres').textContent = `Juz 30 · ${r.lolos} dari 37 surat`;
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
    $('#kartu-juz29').hidden = filterPeta !== 'semua';
  }
  $('#peta-filter').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filterPeta = b.dataset.f;
    $$('#peta-filter button').forEach(x => x.classList.toggle('on', x === b));
    gambarPeta();
  });
  $('#peta-daftar').addEventListener('click', e => {
    const b = e.target.closest('.kartu-surat'); if (!b) return;
    const su = suratById(+b.dataset.n);
    const belum = su.langkah.findIndex((_, i) => !item(su.n, i));
    if (belum >= 0) return mulaiSesi('hafal', su, belum);
    const its = state.items.filter(x => x.surah === su.n).sort((a, b) => a.next < b.next ? -1 : 1);
    mulaiMurajaah(its[0]);
  });
  $('#kartu-juz29').addEventListener('click', () => toast('Upgrade Juz 1–29 segera tersedia'));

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
    audio.play().catch(() => { toast('Audio belum bisa diputar. Cek sambungan internet.'); const s = a.onSelesai; antrian = null; s && s(); });
  }
  audio.addEventListener('ended', () => {
    const a = antrian; if (!a) return;
    a.kali++;
    if (a.kali >= a.ulang) { a.kali = 0; a.i++; }
    setTimeout(mainkan, 350);
  });
  audio.addEventListener('error', () => { if (antrian) { toast('Audio gagal dimuat. Cek sambungan internet.'); const s = antrian.onSelesai; antrian = null; s && s(); } });
  function berhenti() { const a = antrian; antrian = null; audio.pause(); if (a && a.onSelesai) a.onSelesai(true); }
  const sedangPutar = () => !!antrian;

  // ================= SESI =================
  let S = null, timer = null;
  function mulaiSesi(mode, su, idx) {
    S = { mode, su, idx, ayat: ayatLangkah(su, idx), langkah: mode === 'hafal' ? 1 : 4, i: 0, ronde: 1, ulang: simpan.get('ulang', 3), mulai: Date.now(), rekaman: null, intip: new Set(), hasil: null };
    $('#sesi-judul').textContent = (mode === 'hafal' ? 'Sesi Hafal · ' : 'Muraja\'ah · ') + labelLangkah(su, idx);
    $('#stepper').hidden = mode !== 'hafal';
    clearInterval(timer);
    timer = setInterval(() => { if (S) $('#sesi-waktu').textContent = '⏱ ' + fmtWaktu(Math.floor((Date.now() - S.mulai) / 1000)); }, 1000);
    $('#sesi-waktu').textContent = '⏱ 00:00';
    tampil('sesi');
    gambarSesi();
  }
  function mulaiMurajaah(it) { if (!it) return; mulaiSesi('murajaah', suratById(it.surah), it.langkah); S.item = it; gambarSesi(); }
  const detikSesi = () => Math.floor((Date.now() - S.mulai) / 1000);

  $('#sesi-tutup').addEventListener('click', () => {
    if (S && S.langkah < 5 && detikSesi() > 20 && !confirm('Keluar dari sesi? Bagian ini belum tersimpan.')) return;
    tutupSesi();
  });
  function tutupSesi() {
    berhenti(); hentikanRekam();
    if (S && S.langkah < 5 && detikSesi() > 60) api('aktivitas', { detik: detikSesi() });
    clearInterval(timer); S = null;
    LH.bukaBeranda();
  }
  function keLangkah(n) { berhenti(); S.langkah = n; S.i = 0; S.ronde = 1; gambarSesi(); window.scrollTo(0, 0); }

  function teksAyat(a, cls = '') { return `<p class="ar ayat ${cls}" dir="rtl">${esc(a.ar)} <span class="nomor-ayat">﴿${angkaArab(a.n)}﴾</span></p>`; }

  function kontrolAudio(labelPutar = '▶') {
    return `<div class="kartu kartu-putih kontrol-audio">
      <select class="pilih-qari" id="pilih-qari" aria-label="Pilih qari">${Object.entries(QARI).map(([k, q]) => `<option value="${k}"${k === qari ? ' selected' : ''}>Qari: ${q.nama}</option>`).join('')}</select>
      <div class="baris-kontrol">
        <button class="pil" id="btn-ulang">Ulang ${S.ulang}x</button>
        <button class="tombol-putar" id="btn-putar" aria-label="Putar">${sedangPutar() ? '❚❚' : labelPutar}</button>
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

  function gambarSesi() {
    if (!S) return;
    $$('#stepper li').forEach(li => { const n = +li.dataset.s; li.className = n < S.langkah ? 'lewat' : n === S.langkah ? 'aktif' : ''; });
    const isi = $('#sesi-isi'), bawah = $('#sesi-bawah');
    const n = S.ayat.length;

    if (S.langkah === 1) { // DENGAR
      const a = S.ayat[S.i];
      isi.innerHTML = `<div class="kartu kartu-ayat">
          ${teksAyat(a, 'ayat-besar')}
          <span class="bintang8 bintang-garis">${a.n}</span>
          <p class="terjemah">${esc(a.id)}</p>
          <div class="nav-ayat"><button class="ikon-tombol" id="ay-sebelum" ${S.i === 0 ? 'disabled' : ''} aria-label="Ayat sebelumnya">‹</button>
            <span class="redup">Ayat ${S.i + 1} dari ${n}</span>
            <button class="ikon-tombol" id="ay-berikut" ${S.i === n - 1 ? 'disabled' : ''} aria-label="Ayat berikutnya">›</button></div>
        </div>${kontrolAudio()}
        <p class="tips">Dengarkan tiap ayat beberapa kali sambil melihat tulisannya. Ikuti pelan dalam hati.</p>`;
      bawah.innerHTML = `<button class="tombol" id="lanjut">Lanjut ke Pahami</button>`;
      $('#ay-sebelum').onclick = () => { berhenti(); S.i--; gambarSesi(); };
      $('#ay-berikut').onclick = () => { berhenti(); S.i++; gambarSesi(); };
      pasangKontrol(() => putar(S.ayat.map(x => x.g), {
        ulang: S.ulang, mulai: S.i,
        onAyat: i => { if (i !== S.i) { S.i = i; const ad = antrian; gambarSesi(); antrian = ad; $('#btn-putar').textContent = '❚❚'; } },
        onSelesai: selesaiPutar,
      }));
      $('#lanjut').onclick = () => keLangkah(2);
    }

    else if (S.langkah === 2) { // PAHAMI
      isi.innerHTML = `<p class="petunjuk">Baca artinya pelan-pelan. Paham maknanya membuat hafalan lebih melekat.</p>
        <div class="kartu kartu-ayat daftar-ayat">${S.ayat.map(a => `<div class="blok-ayat">${teksAyat(a)}<p class="terjemah kecil"><b>${a.n}.</b> ${esc(a.id)}</p></div>`).join('')}</div>
        <button class="tombol tombol-garis" id="dengar-lagi">${sedangPutar() ? '❚❚ Berhenti' : '▶ Dengar sekali lagi'}</button>`;
      bawah.innerHTML = `<button class="tombol" id="lanjut">Lanjut ke Ulang</button>`;
      $('#dengar-lagi').onclick = e => {
        if (sedangPutar()) { berhenti(); e.target.textContent = '▶ Dengar sekali lagi'; return; }
        e.target.textContent = '❚❚ Berhenti';
        putar(S.ayat.map(x => x.g), { onAyat: i => sorot(i), onSelesai: () => { sorot(-1); const b = $('#dengar-lagi'); if (b) b.textContent = '▶ Dengar sekali lagi'; } });
      };
      $('#lanjut').onclick = () => keLangkah(3);
    }

    else if (S.langkah === 3) { // ULANG
      const judul = ['', 'Baca bersama audio, lihat tulisannya.', 'Sebagian kata disamarkan. Coba baca dari ingatan.', 'Hanya kata pertama yang tampak. Ayo, kamu pasti bisa!'][S.ronde];
      isi.innerHTML = `<div class="ronde">${[1, 2, 3].map(r => `<i class="${r < S.ronde ? 'lewat' : r === S.ronde ? 'aktif' : ''}"></i>`).join('')}</div>
        <p class="petunjuk"><b>Ronde ${S.ronde} dari 3.</b> ${judul}<br><span class="redup">Ketuk kata yang samar untuk mengintip.</span></p>
        <div class="kartu kartu-ayat daftar-ayat">${S.ayat.map(a => samarkan(a, S.ronde)).join('')}</div>
        <button class="tombol tombol-garis" id="dengar-lagi">${sedangPutar() ? '❚❚ Berhenti' : '▶ Putar audio'}</button>`;
      bawah.innerHTML = `<button class="tombol" id="lanjut">${S.ronde < 3 ? 'Sudah saya baca · ronde berikutnya' : 'Lanjut ke Setor'}</button>`;
      isi.querySelectorAll('.samar').forEach(w => w.onclick = () => w.classList.toggle('buka'));
      $('#dengar-lagi').onclick = e => {
        if (sedangPutar()) { berhenti(); e.target.textContent = '▶ Putar audio'; return; }
        e.target.textContent = '❚❚ Berhenti';
        putar(S.ayat.map(x => x.g), { onAyat: i => sorot(i), onSelesai: () => { sorot(-1); const b = $('#dengar-lagi'); if (b) b.textContent = '▶ Putar audio'; } });
      };
      $('#lanjut').onclick = () => { if (S.ronde < 3) { berhenti(); S.ronde++; gambarSesi(); window.scrollTo(0, 0); } else keLangkah(4); };
    }

    else if (S.langkah === 4) { // SETOR
      const selesai = S.cek;
      isi.innerHTML = `<p class="petunjuk">${selesai ? 'Cocokkan bacaanmu dengan teks. Bagaimana hasilnya?' : 'Bacalah dari ingatan. Rekam suaramu, lalu cocokkan dengan teks.'}</p>
        <div class="kartu kartu-ayat daftar-ayat setor-kotak">
          ${selesai ? '' : `<button class="pil pil-intip" id="intip-semua">👁 ${S.intipSemua ? 'Tutup ayat' : 'Intip ayat'}</button>`}
          ${S.ayat.map((a, i) => `<div class="baris-tutup ${selesai || S.intipSemua || S.intip.has(i) ? 'terbuka' : ''}" data-i="${i}">${teksAyat(a)}</div>`).join('')}
        </div>
        ${S.mode === 'murajaah' && !selesai ? `<button class="tombol tombol-garis tombol-kecil" id="dengar-dulu">${sedangPutar() ? '❚❚ Berhenti' : '▶ Dengar dulu sekali'}</button>` : ''}
        <div class="area-rekam">
          <button class="tombol-mik ${rekam.aktif ? 'merekam' : ''}" id="btn-mik" aria-label="${rekam.aktif ? 'Berhenti merekam' : 'Mulai merekam'}">${rekam.aktif ? '■' : '🎙'}</button>
          <p class="status-rekam" id="status-rekam">${rekam.aktif ? '<i class="titik-merah"></i> Merekam… ' + fmtWaktu(rekam.detik) : S.rekaman ? 'Rekaman tersimpan di HP-mu' : 'Ketuk mikrofon untuk merekam (boleh dilewati)'}</p>
          ${S.rekaman && !rekam.aktif ? `<button class="pil" id="dengar-rekaman">🔊 Dengar rekamanku</button>` : ''}
          <p class="redup kecil">🔒 Rekaman tidak dikirim ke mana pun</p>
        </div>`;
      bawah.innerHTML = selesai
        ? `<div class="dua-tombol"><button class="tombol tombol-garis" id="hasil-ragu">Masih ragu</button><button class="tombol" id="hasil-lancar">Lancar ✓</button></div>`
        : `<button class="tombol tombol-garis" id="selesai-setor">Selesai Setor</button>`;
      isi.querySelectorAll('.baris-tutup').forEach(el => el.onclick = () => { if (S.cek) return; const i = +el.dataset.i; S.intip.has(i) ? S.intip.delete(i) : S.intip.add(i); el.classList.toggle('terbuka'); });
      if ($('#intip-semua')) $('#intip-semua').onclick = () => { S.intipSemua = !S.intipSemua; gambarSesi(); };
      if ($('#dengar-dulu')) $('#dengar-dulu').onclick = () => { if (sedangPutar()) berhenti(); else putar(S.ayat.map(x => x.g), { onSelesai: () => gambarSesi() }); gambarSesi(); };
      $('#btn-mik').onclick = () => rekam.aktif ? hentikanRekam() : mulaiRekam();
      if ($('#dengar-rekaman')) $('#dengar-rekaman').onclick = () => { berhenti(); new Audio(S.rekaman).play(); };
      if (selesai) {
        $('#hasil-lancar').onclick = () => simpanHasil('lancar');
        $('#hasil-ragu').onclick = () => simpanHasil('ragu');
      } else $('#selesai-setor').onclick = () => { hentikanRekam(); berhenti(); S.cek = true; gambarSesi(); window.scrollTo(0, 0); };
    }

    else if (S.langkah === 5) { // JAGA
      const h = S.hasil, lancar = h.hasil === 'lancar';
      const tahap = h.tahap;
      isi.innerHTML = `<div class="jaga">
          <div class="cincin cincin-besar" style="--p:${lancar ? 100 : 60}"><span>${lancar ? '✓' : '↻'}</span></div>
          <h2 class="judul">${lancar ? (S.mode === 'hafal' ? 'Masya Allah, hafalan baru tersimpan!' : 'Masya Allah, masih lancar!') : 'Tidak apa-apa, besok kita ulang lagi.'}</h2>
          <p class="sub">${esc(labelLangkah(S.su, S.idx))} · ${S.ayat.length} ayat</p>
          <div class="kartu kartu-putih">
            <p class="jadwal">📅 Muraja'ah berikutnya: <b>${tglPendek(h.next)}</b></p>
            <div class="garis-jaga">${JEDA.map((d, i) => `<span class="${i < tahap ? 'lewat' : i === tahap ? 'aktif' : ''}"><b>${d}</b>hari</span>`).join('')}</div>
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
    return `<p class="ar ayat" dir="rtl">${html} <span class="nomor-ayat">﴿${angkaArab(a.n)}﴾</span></p>`;
  }

  async function simpanHasil(hasil) {
    const tombol = $$('#sesi-bawah button'); tombol.forEach(b => b.disabled = true);
    const rute = S.mode === 'hafal' ? 'hafalan/selesai' : 'hafalan/murajaah';
    const r = await api(rute, { surah: S.su.n, langkah: S.idx, hasil, detik: detikSesi() });
    if (!r.ok) { tombol.forEach(b => b.disabled = false); toast(r.error || 'Belum tersimpan. Coba lagi.'); return; }
    state = r; simpan.set('state_hafalan', r);
    const it = r.items.find(x => x.surah === S.su.n && x.langkah === S.idx);
    S.hasil = { hasil, next: r.next, tahap: it ? it.tahap : 0 };
    keLangkah(5);
  }

  // ---------- Rekam suara (tetap di HP) ----------
  const rekam = { aktif: false, mr: null, stream: null, potong: [], detik: 0, t: null };
  async function mulaiRekam() {
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('HP ini belum mendukung rekam suara di aplikasi.'); return; }
    berhenti();
    try { rekam.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { toast('Izin mikrofon ditolak. Aktifkan di pengaturan browser ya.'); return; }
    rekam.potong = []; rekam.detik = 0;
    rekam.mr = new MediaRecorder(rekam.stream);
    rekam.mr.ondataavailable = e => e.data.size && rekam.potong.push(e.data);
    rekam.mr.onstop = () => {
      if (S) { if (S.rekaman) URL.revokeObjectURL(S.rekaman); S.rekaman = URL.createObjectURL(new Blob(rekam.potong, { type: rekam.mr.mimeType || 'audio/webm' })); }
      rekam.stream.getTracks().forEach(t => t.stop());
      if (S && S.langkah === 4) gambarSesi();
    };
    rekam.mr.start(); rekam.aktif = true;
    rekam.t = setInterval(() => { rekam.detik++; const el = $('#status-rekam'); if (el) el.innerHTML = '<i class="titik-merah"></i> Merekam… ' + fmtWaktu(rekam.detik); if (rekam.detik >= 600) hentikanRekam(); }, 1000);
    gambarSesi();
  }
  function hentikanRekam() {
    if (!rekam.aktif) return;
    rekam.aktif = false; clearInterval(rekam.t);
    try { rekam.mr.stop(); } catch {}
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

  // Kalau beranda sudah tampil sebelum file ini dimuat
  if ($('#beranda').hasAttribute('data-aktif')) LH.beranda();
})();
