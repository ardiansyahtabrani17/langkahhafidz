// Langkah Hafidz — menu ibadah: Jadwal Sholat (Kemenag via api.myquran.com), Doa Harian, Asmaul Husna, Kalender Hijriah.
(() => {
  'use strict';
  const { api, tampil, toast, esc, simpan } = window.LH;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const MYQ = 'https://api.myquran.com/v2';
  const WAKTU = [['imsak', 'Imsak'], ['subuh', 'Subuh'], ['terbit', 'Terbit'], ['dhuha', 'Dhuha'], ['dzuhur', 'Dzuhur'], ['ashar', 'Ashar'], ['maghrib', 'Maghrib'], ['isya', 'Isya']];
  const WAJIB = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'];
  const BLN_H = ['Muharram', 'Safar', "Rabi'ul Awal", "Rabi'ul Akhir", 'Jumadil Awal', 'Jumadil Akhir', 'Rajab', "Sya'ban", 'Ramadhan', 'Syawal', "Dzulqa'dah", 'Dzulhijjah'];
  const BLN_M = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const pad = n => String(n).padStart(2, '0');
  const isoTgl = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const jsonGet = url => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });

  let asal = 'lainnya';
  function bukaIbadah(judul, dari = 'lainnya') {
    asal = dari;
    $('#ibadah-judul').textContent = judul;
    $('#ibadah-isi').innerHTML = '<p class="catatan">Memuat…</p>';
    tampil('ibadah');
  }
  $('#ibadah-kembali').addEventListener('click', () => { clearInterval(detakSholat); asal === 'beranda' ? LH.bukaBeranda() : LH.bukaTab('lainnya'); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-menu]'); if (!b) return;
    const f = ({ sholat: () => LH.jadwalSholat(), doa: bukaDoa, husna: bukaHusna, kalender: bukaKalender })[b.dataset.menu];
    if (f) f();
  });

  // ================= HIJRIAH (Kemenag) =================
  // Selisih hari antara kalender Umm al-Qura (bawaan browser) dan penetapan Kemenag, dihitung dari API sekali sehari.
  function hijriIntl(d) {
    try {
      const p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(d);
      const g = t => parseInt(p.find(x => x.type === t).value, 10);
      return { d: g('day'), m: g('month'), y: g('year') };
    } catch { return null; }
  }
  let selisih = simpan.get('hijri_selisih', 0);
  function hijri(d) {
    const x = new Date(d); x.setDate(x.getDate() - selisih);
    return hijriIntl(x);
  }
  async function cekSelisih() {
    const hari = isoTgl(new Date());
    if (simpan.get('hijri_cek') === hari) return;
    try {
      const r = await jsonGet(`${MYQ}/cal/hijr/${hari}`);
      const [, , , , hd, hm, hy] = r.data.num; // [hariMinggu, tgl, bln, thn, hTgl, hBln, hThn]
      for (let k = -2; k <= 2; k++) {
        const x = new Date(); x.setDate(x.getDate() - k);
        const h = hijriIntl(x);
        if (h && h.d === hd && h.m === hm && h.y === hy) { selisih = k; break; }
      }
      simpan.set('hijri_selisih', selisih); simpan.set('hijri_cek', hari);
    } catch {}
  }
  LH.bukaIbadah = bukaIbadah;
  LH.teksHijri = d => { const h = hijri(d || new Date()); return h ? `${h.d} ${BLN_H[h.m - 1]} ${h.y} H` : ''; };

  // ================= JADWAL SHOLAT =================
  const kota = () => simpan.get('kota', null);
  async function jadwalBulan(id, th, bl) {
    const kunci = `jadwal_${id}_${th}_${bl}`;
    let j = simpan.get(kunci);
    if (!j) {
      const r = await jsonGet(`${MYQ}/sholat/jadwal/${id}/${th}/${pad(bl)}`);
      j = r.data.jadwal;
      simpan.set(kunci, j);
      // bersihkan bulan lama
      try { Object.keys(localStorage).filter(k => k.startsWith('lh_jadwal_') && !k.endsWith(`_${th}_${bl}`)).forEach(k => localStorage.removeItem(k)); } catch {}
    }
    return j;
  }
  async function jadwalHari(d = new Date()) {
    const k = kota(); if (!k) return null;
    const bulan = await jadwalBulan(k.id, d.getFullYear(), d.getMonth() + 1);
    return bulan.find(x => x.date === isoTgl(d)) || null;
  }
  const keMenit = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  async function berikutnya() {
    const now = new Date(), menit = now.getHours() * 60 + now.getMinutes();
    const hari = await jadwalHari(now); if (!hari) return null;
    for (const w of WAJIB) if (keMenit(hari[w]) > menit) return { w, jam: hari[w], sisa: keMenit(hari[w]) - menit, hari };
    const besok = new Date(now); besok.setDate(besok.getDate() + 1);
    const hb = await jadwalHari(besok).catch(() => null);
    return hb ? { w: 'subuh', jam: hb.subuh, sisa: 24 * 60 - menit + keMenit(hb.subuh), hari } : null;
  }
  const teksSisa = m => m >= 60 ? `${Math.floor(m / 60)} jam ${m % 60} menit lagi` : `${m} menit lagi`;
  const namaWaktu = w => (WAKTU.find(x => x[0] === w) || [w, w])[1];
  const namaKota = n => n.replace(/^KOTA /, 'Kota ').replace(/^KAB\. /, 'Kab. ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/^Kab\./, 'Kab.');

  LH.kartuSholat = async () => {
    const k = kota();
    if (!k) { $('#sholat-judul').textContent = 'Jadwal sholat'; $('#sholat-info').textContent = 'Ketuk untuk memilih kota'; return; }
    try {
      const b = await berikutnya();
      if (!b) throw 0;
      $('#sholat-judul').textContent = `${namaWaktu(b.w)} ${b.jam}`;
      $('#sholat-info').textContent = `${teksSisa(b.sisa)} · ${namaKota(k.lokasi)}`;
    } catch { $('#sholat-judul').textContent = 'Jadwal sholat'; $('#sholat-info').textContent = `${namaKota(k.lokasi)} · butuh internet sekali`; }
  };
  $('#kartu-sholat').addEventListener('click', () => LH.jadwalSholat('beranda'));

  let detakSholat = null;
  LH.jadwalSholat = async (dari) => {
    bukaIbadah('Jadwal Sholat', dari);
    if (!kota()) return pilihKota();
    const isi = $('#ibadah-isi');
    try {
      const hari = await jadwalHari();
      const b = await berikutnya();
      isi.innerHTML = `<div class="kartu kartu-hijau">
          <p class="kecil" style="margin:0;opacity:.9">${esc(namaKota(kota().lokasi))} · ${esc(hari.tanggal)}</p>
          <h2 style="margin:6px 0 2px;font-size:30px">${b ? namaWaktu(b.w) + ' ' + b.jam : ''}</h2>
          <p style="margin:0" id="hitung-mundur">${b ? teksSisa(b.sisa) : ''}</p>
          <p class="kecil" style="margin:8px 0 0;opacity:.9">${esc(LH.teksHijri())}</p>
        </div>
        <div class="kartu kartu-putih daftar-waktu">${WAKTU.map(([k, n]) => `<div class="baris-waktu ${b && b.w === k ? 'aktif' : ''} ${WAJIB.includes(k) ? '' : 'redup'}"><span>${n}</span><b>${hari[k]}</b></div>`).join('')}</div>
        <button class="tombol tombol-garis" id="ganti-kota">Ganti kota</button>
        <p class="catatan kecil">Sumber: Kementerian Agama RI (Bimas Islam) via api.myquran.com. Jadwal sebulan tersimpan di HP.</p>`;
      $('#ganti-kota').onclick = pilihKota;
      clearInterval(detakSholat);
      detakSholat = setInterval(async () => { if (!$('#ibadah').hasAttribute('data-aktif')) return clearInterval(detakSholat); const x = await berikutnya(); const el = $('#hitung-mundur'); if (el && x) el.textContent = teksSisa(x.sisa); }, 30000);
    } catch {
      isi.innerHTML = `<div class="kartu"><p>Jadwal belum bisa dimuat. Pastikan ada internet, lalu coba lagi.</p><button class="tombol" id="coba-lagi">Coba lagi</button></div>`;
      $('#coba-lagi').onclick = () => LH.jadwalSholat(asal);
    }
  };

  function pilihKota() {
    $('#ibadah-judul').textContent = 'Pilih Kota';
    const isi = $('#ibadah-isi');
    isi.innerHTML = `<p class="petunjuk" style="text-align:left;margin:0 0 10px">Ketik nama kota atau kabupaten tempat Anda tinggal.</p>
      <input class="input" id="cari-kota" placeholder="Contoh: Bandung, Sleman, Makassar" autocomplete="off">
      <div id="hasil-kota" style="margin-top:12px"></div>`;
    let t;
    $('#cari-kota').oninput = e => {
      clearTimeout(t);
      const q = e.target.value.trim();
      if (q.length < 3) { $('#hasil-kota').innerHTML = ''; return; }
      t = setTimeout(async () => {
        try {
          const r = await jsonGet(`${MYQ}/sholat/kota/cari/${encodeURIComponent(q)}`);
          const d = r.status ? r.data : [];
          $('#hasil-kota').innerHTML = d.map(k => `<button class="baris-setor" data-id="${esc(k.id)}" data-lok="${esc(k.lokasi)}"><span class="bs-isi"><strong>${esc(namaKota(k.lokasi))}</strong></span><span class="panah">›</span></button>`).join('')
            || '<p class="catatan">Kota tidak ditemukan. Coba nama lain.</p>';
        } catch { $('#hasil-kota').innerHTML = '<p class="catatan">Butuh internet untuk mencari kota.</p>'; }
      }, 350);
    };
    $('#hasil-kota').onclick = e => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      simpan.set('kota', { id: b.dataset.id, lokasi: b.dataset.lok });
      toast('Kota disimpan: ' + namaKota(b.dataset.lok));
      LH.jadwalSholat(asal);
    };
    setTimeout(() => $('#cari-kota').focus(), 50);
  }

  // ================= DOA HARIAN =================
  let DOA = null, HUSNA = null;
  async function bukaDoa() {
    bukaIbadah('Doa Harian');
    if (!DOA) DOA = await jsonGet('data/doa.json').catch(() => null);
    if (!DOA) { $('#ibadah-isi').innerHTML = '<p class="catatan">Gagal memuat doa.</p>'; return; }
    let kat = 'harian';
    const isi = $('#ibadah-isi');
    isi.innerHTML = `<input class="input cari-surat" id="cari-doa" placeholder="Cari doa… (mis. makan, tidur)">
      <div class="filter" id="kat-doa">${Object.entries(DOA.kategori).map(([k, n]) => `<button data-k="${k}" class="${k === kat ? 'on' : ''}">${esc(n)}</button>`).join('')}</div>
      <div id="daftar-doa"></div><p class="catatan kecil">${esc(DOA.sumber)}</p>`;
    const gambar = () => {
      const q = $('#cari-doa').value.trim().toLowerCase();
      const list = DOA.doa.filter(d => q ? (d.j + ' ' + d.id).toLowerCase().includes(q) : d.k === kat);
      $('#daftar-doa').innerHTML = list.map((d, i) => `<details class="kartu-doa"><summary>${esc(d.j)}</summary>
        <p class="ar doa-ar" dir="rtl">${esc(d.ar)}</p><p class="terjemah kecil">${esc(d.id)}</p></details>`).join('') || '<p class="catatan">Doa tidak ditemukan.</p>';
    };
    $('#cari-doa').oninput = gambar;
    $('#kat-doa').onclick = e => { const b = e.target.closest('button'); if (!b) return; kat = b.dataset.k; $('#cari-doa').value = ''; $$('#kat-doa button').forEach(x => x.classList.toggle('on', x === b)); gambar(); };
    gambar();
  }

  // ================= ASMAUL HUSNA =================
  async function bukaHusna() {
    bukaIbadah('Asmaul Husna');
    if (!HUSNA) HUSNA = await jsonGet('data/husna.json').catch(() => null);
    if (!HUSNA) { $('#ibadah-isi').innerHTML = '<p class="catatan">Gagal memuat.</p>'; return; }
    const isi = $('#ibadah-isi');
    isi.innerHTML = `<input class="input cari-surat" id="cari-husna" placeholder="Cari nama atau arti…"><div class="grid-husna" id="daftar-husna"></div>
      <p class="catatan kecil">Sumber: api.myquran.com</p>`;
    const gambar = () => {
      const q = $('#cari-husna').value.trim().toLowerCase();
      $('#daftar-husna').innerHTML = HUSNA.filter(h => !q || (h.lt + ' ' + h.id).toLowerCase().includes(q) || String(h.n) === q)
        .map(h => `<div class="kartu-husna"><span class="no-husna">${h.n}</span><p class="ar husna-ar">${esc(h.ar)}</p><strong>${esc(h.lt)}</strong><span>${esc(h.id)}</span></div>`).join('');
    };
    $('#cari-husna').oninput = gambar; gambar();
  }

  // ================= KALENDER HIJRIAH =================
  const HARI_PENTING = [
    [1, 1, 'Tahun Baru Islam'], [10, 1, "Puasa 'Asyura"], [12, 3, 'Maulid Nabi ﷺ'], [27, 7, "Isra' Mi'raj"],
    [15, 8, "Nisfu Sya'ban"], [1, 9, 'Awal Ramadhan'], [17, 9, "Nuzulul Qur'an"], [1, 10, 'Idul Fitri'],
    [9, 12, 'Puasa Arafah'], [10, 12, 'Idul Adha'],
  ];
  let bulanTampil = null;
  async function bukaKalender() {
    bukaIbadah('Kalender Hijriah');
    await cekSelisih();
    const n = new Date(); bulanTampil = new Date(n.getFullYear(), n.getMonth(), 1);
    gambarKalender();
  }
  function gambarKalender() {
    const isi = $('#ibadah-isi');
    const th = bulanTampil.getFullYear(), bl = bulanTampil.getMonth();
    const hariPertama = new Date(th, bl, 1).getDay(), jml = new Date(th, bl + 1, 0).getDate();
    const hariIni = isoTgl(new Date());
    const hAwal = hijri(new Date(th, bl, 1)), hAkhir = hijri(new Date(th, bl, jml));
    const judulH = hAwal && hAkhir ? (hAwal.m === hAkhir.m ? `${BLN_H[hAwal.m - 1]} ${hAwal.y} H` : `${BLN_H[hAwal.m - 1]} – ${BLN_H[hAkhir.m - 1]} ${hAkhir.y} H`) : '';
    const acara = [];
    let sel = '';
    for (let i = 0; i < hariPertama; i++) sel += '<span></span>';
    for (let t = 1; t <= jml; t++) {
      const d = new Date(th, bl, t), h = hijri(d);
      const penting = h && HARI_PENTING.find(([hd, hm]) => hd === h.d && hm === h.m);
      const bidh = h && [13, 14, 15].includes(h.d) && h.m !== 9;
      if (penting) acara.push({ t, nama: penting[2], h });
      sel += `<span class="sel ${isoTgl(d) === hariIni ? 'hari-ini' : ''} ${penting ? 'penting' : ''} ${bidh ? 'bidh' : ''} ${d.getDay() === 5 ? 'jumat' : ''}"><b>${t}</b><i>${h ? h.d : ''}</i></span>`;
    }
    isi.innerHTML = `<div class="kal-kepala"><button class="ikon-tombol" id="kal-mundur" aria-label="Bulan sebelumnya">‹</button>
        <div><strong>${BLN_M[bl]} ${th}</strong><span>${judulH}</span></div><button class="ikon-tombol" id="kal-maju" aria-label="Bulan berikutnya">›</button></div>
      <div class="kartu kartu-putih kalender"><div class="kal-hari">${['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map(x => `<span>${x}</span>`).join('')}</div><div class="kal-grid">${sel}</div></div>
      <p class="kecil redup" style="margin:0 4px 12px">Angka kecil = tanggal Hijriah. <span class="titik-legenda emas"></span> hari besar · <span class="titik-legenda hijau"></span> puasa Ayyamul Bidh (13–15)</p>
      ${acara.length ? `<div class="kartu">${acara.map(a => `<p style="margin:0 0 8px"><b>${a.t} ${BLN_M[bl]}</b> · ${esc(a.nama)} <span class="redup kecil">(${a.h.d} ${BLN_H[a.h.m - 1]})</span></p>`).join('')}</div>` : ''}
      <p class="catatan kecil">Tanggal Hijriah disesuaikan dengan penanggalan Kemenag. Awal Ramadhan, Idul Fitri dan Idul Adha tetap menunggu sidang isbat pemerintah.</p>`;
    $('#kal-mundur').onclick = () => { bulanTampil = new Date(th, bl - 1, 1); gambarKalender(); };
    $('#kal-maju').onclick = () => { bulanTampil = new Date(th, bl + 1, 1); gambarKalender(); };
  }

  // Siapkan selisih Hijriah & kartu sholat saat beranda dibuka
  cekSelisih().then(() => { const el = $('#tanggal-hari-ini'); if (el && el.textContent) LH.perbaruiTanggal && LH.perbaruiTanggal(); });
  if ($('#beranda').hasAttribute('data-aktif')) LH.kartuSholat();
})();
