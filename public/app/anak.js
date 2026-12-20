// Langkah Hafidz — Paket Keluarga: profil anak, Mode Anak (Taman Hafalan, Misi Hari Ini, Bintangku) dan Laporan untuk orang tua.
(() => {
  'use strict';
  const { api, tampil, toast, esc, simpan } = window.LH;
  const H = () => LH.hafalan;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const AVATAR = { putra: '👦', putri: '👧', 'balita-putra': '🧒', 'balita-putri': '👶' };
  const BUNGA = ['🌸', '🌻', '🌷', '🌺', '🌼'];
  const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  // ---------- Profil aktif ----------
  const info = () => simpan.get('profil_info', null);
  function pakaiProfil(p) {
    simpan.set('profil_aktif', p && p.kind === 'anak' ? +p.id : 0);
    simpan.set('profil_info', p && p.kind === 'anak' ? p : null);
    simpan.set('state_hafalan', null);
    document.body.classList.toggle('mode-anak', !!(p && p.kind === 'anak'));
    LH.aturNav();
    LH.bukaBeranda();
  }
  LH.pakaiProfil = pakaiProfil;
  if (info()) document.body.classList.add('mode-anak'), LH.aturNav();
  if (simpan.get('hp_anak')) document.body.classList.add('hp-anak');

  // ================= TAMAN (beranda anak) =================
  LH.taman = async () => {
    tampil('taman'); LH.tandaiTab('taman');
    const p = info() || {};
    $('#anak-salam').textContent = `Assalamu'alaikum, ${p.name || 'Sholih'}! 👋`;
    let st;
    try { await H().data(); st = await H().muatState(); }
    catch { return; }
    $('#anak-bintang').textContent = `⭐ ${st.bintang || 0}`;
    const r = H().ringkasan(), next = H().langkahBerikut(), due = H().jatuhTempo();

    // Misi hari ini
    if (next) {
      const [a, b] = next.su.langkah[next.idx];
      const ayat = H().ayatLangkah(next.su, next.idx);
      $('#misi').hidden = false;
      $('#misi-judul').textContent = `Surah ${next.su.latin} · Ayat ${a}${b > a ? ' – ' + b : ''}`;
      $('#misi-ar').innerHTML = ayat.slice(0, 3).map(x => `${esc(x.ar)} <span class="nomor-ayat">﴿${H().angkaArab(x.n)}﴾</span>`).join(' ') + (ayat.length > 3 ? ' …' : '');
      $('#misi-arti').textContent = ayat.slice(0, 2).map(x => x.id).join(' ') + (ayat.length > 2 ? ' …' : '');
      $('#putar-nuri').onclick = () => {
        if (H().sedangPutar()) { H().berhenti(); return; }
        $('#putar-nuri .lingkar-putar').textContent = '❚❚';
        H().putar(ayat.map(x => x.g), { onSelesai: () => { const el = $('#putar-nuri .lingkar-putar'); if (el) el.textContent = '▶'; } });
      };
      $('#btn-setor-anak').hidden = false;
      $('#btn-setor-anak').onclick = () => { H().berhenti(); H().mulaiSesi('hafal', next.su, next.idx); };
    } else { $('#misi').hidden = true; $('#btn-setor-anak').hidden = true; }

    // Kata Nuri
    $('#nuri-kata').textContent = due.length ? 'Yuk siram tamanmu dulu hari ini! 💧'
      : next ? `Yuk, hafal Surah ${next.su.latin} hari ini! 🌟` : 'Masya Allah, tamanmu sudah penuh bunga! 🌸';

    // Kebun: surat yang sudah ditanam + 2 bibit berikutnya
    const J = await H().data();
    let bibit = 0;
    const tanaman = J.surat.filter(su => { const s = r.perSurat[su.n].status; if (s !== 'belum') return true; if (bibit < 2) { bibit++; return true; } return false; });
    $('#kebun').innerHTML = tanaman.map((su, i) => {
      const s = r.perSurat[su.n].status;
      const ikon = s === 'lolos' ? BUNGA[su.n % BUNGA.length] : s === 'ulang' ? '🥀' : s === 'sedang' ? '🌱' : '🌰';
      return `<button class="tanaman t-${s}" data-n="${su.n}"><span class="ikon-tanaman">${ikon}</span><span class="papan">${esc(su.latin)}</span></button>`;
    }).join('');
    $('#kebun').onclick = e => {
      const b = e.target.closest('.tanaman'); if (!b) return;
      const su = H().suratById(+b.dataset.n);
      const belum = su.langkah.findIndex((_, i) => !H().state().items.find(x => x.surah === su.n && x.langkah === i));
      if (belum >= 0) return H().mulaiSesi('hafal', su, belum);
      const its = H().state().items.filter(x => x.surah === su.n).sort((a, b) => a.next < b.next ? -1 : 1);
      H().mulaiMurajaah(its[0]);
    };

    // Siram (muraja'ah)
    if (due.length) {
      const su = H().suratById(due[0].surah);
      $('#btn-siram').hidden = false;
      $('#siram-judul').textContent = `Siram ${su.latin}`;
      $('#btn-siram').onclick = () => H().mulaiMurajaah(due[0]);
    } else $('#btn-siram').hidden = true;

    const pt = st.petualangan || { kuis: 0, murottal: 0 };
    $('#sisa-kuis').textContent = `${pt.kuis}/5 hari ini`;
    $('#sisa-murottal').textContent = `${pt.murottal}/3 hari ini`;
    $('#rajin-judul').textContent = `${st.beruntun} hari rajin!`;
    $('#rajin-sub').textContent = st.beruntun ? `Hebat ${p.name || ''}, ayo teruskan!` : 'Ayo mulai hari ini!';
  };

  // ================= PETUALANGAN SERU =================
  const acak = a => a[Math.floor(Math.random() * a.length)];
  const kocok = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]);
  const pendek = t => { const k = t.split(/\s+/); return k.length > 7 ? k.slice(0, 7).join(' ') + ' …' : t; };
  function bukaPetualangan(judul) {
    $('#petualangan-judul').textContent = judul;
    const st = H().state(); $('#petualangan-bintang').textContent = `⭐ ${(st && st.bintang) || 0}`;
    tampil('petualangan');
  }
  $('#petualangan-tutup').addEventListener('click', () => { H().berhenti(); LH.taman(); });
  async function hadiah(jenis) {
    const r = await api('anak/bintang', { jenis });
    if (r.ok) { $('#petualangan-bintang').textContent = `⭐ ${r.bintang}`; simpan.set('state_hafalan', r); }
    return r;
  }
  // Surat yang sudah dihafal anak (minimal 1 langkah), untuk bahan kuis
  async function suratDihafal() {
    const J = await H().data(), st = H().state();
    const nomor = [...new Set((st.items || []).map(x => x.surah))];
    return J.surat.filter(s => nomor.includes(s.n) && s.ayat.length >= 3);
  }

  // --- Kuis Sambung Ayat ---
  $('#btn-kuis').addEventListener('click', () => kuis());
  async function kuis() {
    bukaPetualangan('Kuis Ayat');
    const isi = $('#petualangan-isi');
    const pool = await suratDihafal();
    if (!pool.length) {
      isi.innerHTML = `<div class="nuri-baris"><img src="img/nuri.png" alt="" class="nuri"><p class="gelembung">Hafalkan 1 surat dulu ya, nanti Nuri kasih kuisnya! 🌱</p></div>
        <button class="tombol-anak oranye" id="ke-misi"><span class="ikon-anak">🎙</span><span><b>Ke Misi Hari Ini</b><small>Mulai hafalan pertama</small></span><span>›</span></button>`;
      $('#ke-misi').onclick = () => LH.taman();
      return;
    }
    const su = acak(pool), i = Math.floor(Math.random() * (su.ayat.length - 1));
    const soal = su.ayat[i], benar = su.ayat[i + 1];
    const lain = kocok(su.ayat.filter((a, k) => k !== i && k !== i + 1)).slice(0, 2);
    while (lain.length < 2) { const s2 = acak(pool); const a2 = acak(s2.ayat); if (a2 !== benar && !lain.includes(a2)) lain.push(a2); }
    const pilihan = kocok([benar, ...lain]);
    isi.innerHTML = `<div class="nuri-baris"><img src="img/nuri.png" alt="" class="nuri kecil"><p class="gelembung">Surah ${esc(su.latin)}. Setelah ayat ini, ayat apa ya? 🤔</p></div>
      <div class="kartu-soal"><p class="ar soal-ar" dir="rtl">${esc(soal.ar)} <span class="nomor-ayat">﴿${H().angkaArab(soal.n)}﴾</span></p>
        <button class="putar-nuri kecil" id="dengar-soal"><span class="lingkar-putar">▶</span><span>Dengar ayatnya</span></button></div>
      <div class="pilihan" id="pilihan">${pilihan.map((a, k) => `<button class="opsi" data-k="${k}"><span class="huruf">${'ABC'[k]}</span><span class="ar" dir="rtl">${esc(pendek(a.ar))}</span></button>`).join('')}</div>
      <div id="hasil-kuis"></div>`;
    $('#dengar-soal').onclick = () => H().putar([soal.g], {});
    $('#pilihan').onclick = async e => {
      const b = e.target.closest('.opsi'); if (!b || $('#pilihan').dataset.selesai) return;
      $('#pilihan').dataset.selesai = '1';
      const dipilih = pilihan[+b.dataset.k], ok = dipilih === benar;
      $$('#pilihan .opsi').forEach((o, k) => o.classList.add(pilihan[k] === benar ? 'benar' : (o === b ? 'salah' : 'redup')));
      let pesan = ok ? 'Masya Allah, benar! 🎉' : `Hampir! Jawabannya ayat ${benar.n}. Ayo coba lagi!`;
      if (ok) { const r = await hadiah('kuis'); pesan += r.dapat ? ` +${r.dapat} ⭐` : ` ${r.pesan || ''}`; }
      $('#hasil-kuis').innerHTML = `<p class="pesan-kuis ${ok ? 'ok' : ''}">${pesan}</p>
        <button class="tombol-anak oranye" id="soal-lagi"><span class="ikon-anak">🧩</span><span><b>Soal berikutnya</b><small>Tebak ayat lagi</small></span><span>›</span></button>`;
      $('#soal-lagi').onclick = kuis;
      if (ok) H().putar([benar.g], {});
    };
  }

  // --- Murottal Anak (dengar 3x) ---
  $('#btn-murottal').addEventListener('click', () => murottal());
  async function murottal(nSurat) {
    bukaPetualangan('Murottal Anak');
    const J = await H().data(), st = H().state();
    const next = H().langkahBerikut();
    const dihafal = await suratDihafal();
    const daftar = [...(next ? [next.su] : []), ...dihafal.filter(s => !next || s.n !== next.su.n)].slice(0, 6);
    if (!daftar.length) daftar.push(J.surat[0]);
    const su = daftar.find(s => s.n === nSurat) || daftar[0];
    const isi = $('#petualangan-isi');
    isi.innerHTML = `<div class="nuri-baris"><img src="img/nuri.png" alt="" class="nuri kecil"><p class="gelembung">Dengarkan Surah ${esc(su.latin)} sampai 3 kali ya. Ikuti pelan-pelan! 🎧</p></div>
      <div class="filter pilih-surat-anak">${daftar.map(s => `<button data-n="${s.n}" class="${s.n === su.n ? 'on' : ''}">${esc(s.latin)}</button>`).join('')}</div>
      <div class="kartu-soal tengah-murottal"><p class="ar soal-ar" dir="rtl" id="ayat-murottal">${esc(su.ayat[0].ar)}</p>
        <div class="titik-putaran" id="putaran"><i></i><i></i><i></i></div>
        <button class="tombol-putar besar" id="putar-murottal">▶</button><p class="redup kecil" id="status-murottal">Ketuk untuk mulai</p></div>`;
    $$('.pilih-surat-anak button').forEach(b => b.onclick = () => { H().berhenti(); murottal(+b.dataset.n); });
    let putaran = 0;
    const tandai = () => $$('#putaran i').forEach((t, k) => t.classList.toggle('on', k < putaran));
    $('#putar-murottal').onclick = () => {
      if (H().sedangPutar()) { H().berhenti(); return; }
      const g = su.ayat.map(a => a.g), urut = [...g, ...g, ...g];
      putaran = 0; tandai(); $('#putar-murottal').textContent = '❚❚';
      H().putar(urut, {
        onAyat: i => { const a = su.ayat[i % su.ayat.length]; const el = $('#ayat-murottal'); if (el) el.textContent = a.ar; putaran = Math.floor(i / su.ayat.length); tandai(); const s = $('#status-murottal'); if (s) s.textContent = `Putaran ${putaran + 1} dari 3 · ayat ${a.n}`; },
        onSelesai: async berhenti => {
          const b = $('#putar-murottal'); if (b) b.textContent = '▶';
          if (berhenti) { const s = $('#status-murottal'); if (s) s.textContent = 'Dijeda. Ketuk untuk mulai lagi dari awal.'; return; }
          putaran = 3; tandai();
          const r = await hadiah('murottal');
          const s = $('#status-murottal'); if (s) s.textContent = r.dapat ? `Masya Allah, 3 kali selesai! +${r.dapat} ⭐` : (r.pesan || 'Selesai!');
        },
      });
    };
  }

  // ================= BINTANGKU =================
  LH.bintangku = async () => {
    tampil('bintangku'); LH.tandaiTab('bintang');
    await H().data(); const st = await H().muatState();
    const r = H().ringkasan();
    $('#total-bintang').textContent = st.bintang || 0;
    const J = await H().data();
    const lencana = [
      { ikon: '🌱', nama: 'Hafalan pertama', dapat: st.items.length > 0 },
      { ikon: '🔥', nama: '3 hari rajin', dapat: st.beruntun >= 3 },
      { ikon: '🚀', nama: '7 hari rajin', dapat: st.beruntun >= 7 },
      { ikon: '👑', nama: '30 hari rajin', dapat: st.beruntun >= 30 },
      ...J.surat.slice(0, 12).map(su => ({ ikon: '🏅', nama: `Lolos ${su.latin}`, dapat: r.perSurat[su.n].status === 'lolos' })),
      { ikon: '🏆', nama: 'Juz 30 selesai', dapat: r.lolos === 37 },
    ];
    $('#grid-lencana').innerHTML = lencana.map(l => `<div class="lencana ${l.dapat ? 'dapat' : ''}"><span>${l.dapat ? l.ikon : '🔒'}</span><small>${esc(l.nama)}</small></div>`).join('');
  };
  $('#btn-ganti-profil').addEventListener('click', () => {
    if (!confirm('Ganti ke profil Ayah/Bunda?')) return;
    pakaiProfil(null);
  });
  function keluarMode() { toast('Mode Anak ada di Paket Keluarga'); pakaiProfil(null); }
  LH.keluarModeAnak = keluarMode;

  // ================= PROFIL KELUARGA =================
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-menu]'); if (!b) return;
    if (b.dataset.menu === 'keluarga') LH.profilKeluarga();
    if (b.dataset.menu === 'laporan') bukaLaporan();
  });

  function kartuKunci() {
    const l = LH.link && LH.link().keluarga;
    return `<div class="kartu kunci-keluarga"><img src="img/ilustrasi-anak.jpg" alt="">
      <h3>Mode Anak ada di Paket Keluarga</h3>
      <p>Anak menghafal ditemani Nuri: taman hafalan, bintang & lencana. Ayah/Bunda bisa melihat laporan perkembangannya. Tambah <b>Rp45.000</b> saja.</p>
      ${l ? `<a class="tombol" href="${esc(l)}" target="_blank" rel="noopener">Upgrade ke Paket Keluarga</a>` : '<p class="catatan">Halaman Paket Keluarga sedang disiapkan.</p>'}</div>`;
  }

  LH.profilKeluarga = async (baruMasuk) => {
    LH.bukaIbadah('Profil Keluarga', 'beranda');
    const [r, hp] = await Promise.all([api('profil'), api('profil/hp')]);
    const tersambung = (hp.ok && hp.hp) || {};
    const isi = $('#ibadah-isi');
    if (!r.ok) { isi.innerHTML = `<p class="catatan">${esc(r.error || 'Gagal memuat')}</p>`; return; }
    if (!r.keluarga) { isi.innerHTML = kartuKunci(); return; }
    const aktif = simpan.get('profil_aktif', 0);
    const anak = r.profil.filter(p => p.kind === 'anak');
    isi.innerHTML = `${baruMasuk && !anak.length ? '<div class="kartu"><p style="margin:0">Tambahkan profil anak dulu ya. Tiap anak punya taman hafalan dan bintangnya sendiri.</p></div>' : ''}
      <p class="petunjuk" style="text-align:left;margin:0 0 10px">Siapa yang mau menghafal sekarang?</p>
      ${r.profil.map(p => `<div class="baris-profil ${(p.kind === 'anak' ? +p.id === aktif : !aktif) ? 'aktif' : ''}">
          <span class="avatar">${p.kind === 'anak' ? AVATAR[p.avatar] || '🧒' : '🧔'}</span>
          <span class="bs-isi"><strong>${esc(p.kind === 'anak' ? p.name : (LH.saya() && LH.saya().name) || 'Ayah/Bunda')}</strong><span class="redup">${p.kind === 'anak' ? 'Anak' + (p.umur ? ` · ${p.umur} th` : '') : 'Dewasa'}</span></span>
          ${p.kind === 'anak' ? `<button class="pil pil-kecil" data-ubah="${p.id}">Ubah</button>` : ''}
          <button class="pil pil-kecil pil-hijau" data-pakai="${p.id}">${(p.kind === 'anak' ? +p.id === aktif : !aktif) ? 'Dipakai' : 'Pakai'}</button>
          ${p.kind === 'anak' ? `<div class="baris-hp">${tersambung[p.id]
            ? `<span class="hp-on">📱 Tersambung ke HP ${esc(p.name)}</span><button class="link-kecil" data-lepas="${p.id}">Lepas</button>`
            : `<button class="link-kecil" data-sambung="${p.id}">📱 Anak punya HP sendiri? Sambungkan HP-nya</button>`}</div>` : ''}
        </div>`).join('')}
      ${anak.length < 5 ? '<button class="tombol tombol-garis" id="tambah-anak">+ Tambah profil anak</button>' : ''}
      <div id="form-anak"></div>`;
    isi.onclick = e => {
      const pk = e.target.closest('[data-pakai]'), ub = e.target.closest('[data-ubah]');
      if (pk) { const p = r.profil.find(x => +x.id === +pk.dataset.pakai); pakaiProfil(p.kind === 'anak' ? p : null); toast(p.kind === 'anak' ? `Mode Anak: ${p.name}` : 'Mode Dewasa'); }
      if (ub) formAnak(r.profil.find(x => +x.id === +ub.dataset.ubah));
      if (e.target.id === 'tambah-anak') formAnak(null);
      const sb = e.target.closest('[data-sambung]'), lp = e.target.closest('[data-lepas]');
      if (sb) sambungHp(r.profil.find(x => +x.id === +sb.dataset.sambung));
      if (lp && confirm('Lepas HP anak? HP itu akan keluar dari aplikasi. Hafalannya tetap tersimpan.')) api('profil/lepas', { profil: +lp.dataset.lepas }).then(x => { toast(x.ok ? 'HP anak dilepas' : x.error); LH.profilKeluarga(); });
    };
    if (baruMasuk && !anak.length) formAnak(null);
  };

  async function sambungHp(p) {
    const r = await api('profil/sambung', { profil: +p.id });
    if (!r.ok) return toast(r.error);
    const f = $('#form-anak');
    let sisa = r.berlaku_menit * 60;
    f.innerHTML = `<div class="kartu kartu-putih kartu-sambung">
      <h3>Sambungkan HP ${esc(p.name)}</h3>
      <ol class="langkah-sambung">
        <li>Di HP anak, buka <b>langkahhafidz.id/app</b></li>
        <li>Ketuk <b>"HP anak? Masuk pakai kode"</b></li>
        <li>Ketik kode ini:</li>
      </ol>
      <div class="kode-besar">${r.kode.slice(0, 3)} ${r.kode.slice(3)}</div>
      <p class="redup kecil" id="sisa-kode">Berlaku 10:00</p>
      <p class="redup kecil">HP anak hanya bisa membuka Mode Anak milik ${esc(p.name)}. Setoran & bintangnya tetap masuk ke laporan di HP ini.</p>
      <button class="tombol tombol-garis" id="selesai-sambung">Sudah tersambung</button>
    </div>`;
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    clearInterval(sambungHp.t);
    sambungHp.t = setInterval(() => {
      sisa--; const el = $('#sisa-kode'); if (!el) return clearInterval(sambungHp.t);
      el.textContent = sisa > 0 ? `Berlaku ${Math.floor(sisa / 60)}:${String(sisa % 60).padStart(2, '0')}` : 'Kode kedaluwarsa. Ketuk "Sambungkan" lagi untuk kode baru.';
      if (sisa <= 0) clearInterval(sambungHp.t);
    }, 1000);
    $('#selesai-sambung').onclick = () => { clearInterval(sambungHp.t); LH.profilKeluarga(); };
  }

  function formAnak(p) {
    const f = $('#form-anak');
    f.innerHTML = `<form class="kartu kartu-putih" id="f-anak">
      <h3>${p ? 'Ubah profil' : 'Profil anak baru'}</h3>
      <label class="label" for="a-nama">Nama panggilan</label><input class="input" id="a-nama" maxlength="40" value="${esc(p ? p.name : '')}" placeholder="Contoh: Aisyah">
      <label class="label" for="a-umur" style="margin-top:12px">Umur (tahun)</label><input class="input" id="a-umur" inputmode="numeric" maxlength="2" value="${p && p.umur ? p.umur : ''}" placeholder="Contoh: 7">
      <label class="label" style="margin-top:12px">Gambar</label>
      <div class="pilih-avatar">${Object.entries(AVATAR).map(([k, v]) => `<button type="button" data-av="${k}" class="${(p ? p.avatar : 'putra') === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <p class="pesan-error" id="a-err"></p>
      <button class="tombol">Simpan</button>
      ${p ? '<button type="button" class="tombol tombol-garis" id="hapus-anak">Hapus profil ini</button>' : ''}
    </form>`;
    let av = p ? p.avatar || 'putra' : 'putra';
    $$('.pilih-avatar button').forEach(b => b.onclick = () => { av = b.dataset.av; $$('.pilih-avatar button').forEach(x => x.classList.toggle('on', x === b)); });
    $('#f-anak').onsubmit = async e => {
      e.preventDefault();
      const r = await api('profil/simpan', { id: p ? p.id : 0, nama: $('#a-nama').value, umur: $('#a-umur').value, avatar: av });
      if (!r.ok) { $('#a-err').textContent = r.error; return; }
      toast('Profil tersimpan'); LH.profilKeluarga();
    };
    if ($('#hapus-anak')) $('#hapus-anak').onclick = async () => {
      if (!confirm(`Hapus profil ${p.name}? Semua hafalan & bintangnya ikut terhapus.`)) return;
      const r = await api('profil/hapus', { id: p.id });
      if (r.ok) { if (+simpan.get('profil_aktif', 0) === +p.id) { simpan.set('profil_aktif', 0); simpan.set('profil_info', null); document.body.classList.remove('mode-anak'); LH.aturNav(); } toast('Profil dihapus'); LH.profilKeluarga(); }
    };
    f.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => { const el = $('#a-nama'); if (el) el.focus(); }, 300);
  }

  // ================= LAPORAN ORANG TUA =================
  async function bukaLaporan(pid) {
    LH.bukaIbadah('Laporan Mingguan');
    const isi = $('#ibadah-isi');
    const r = await api('profil');
    if (!r.ok) return;
    if (!r.keluarga) { isi.innerHTML = kartuKunci(); return; }
    const anak = r.profil.filter(p => p.kind === 'anak');
    if (!anak.length) { isi.innerHTML = '<div class="kartu"><p>Belum ada profil anak.</p><button class="tombol" data-menu="keluarga">Tambah profil anak</button></div>'; return; }
    pid = pid || +anak[0].id;
    const L = await api('laporan&profil=' + pid);
    if (!L.ok) { isi.innerHTML = `<p class="catatan">${esc(L.error)}</p>`; return; }
    await H().data();
    const rk = H().ringkasUntuk(L.items, L.tanggal);
    const p = L.profil;
    // 7 hari terakhir
    const hari = [];
    for (let k = 6; k >= 0; k--) { const d = new Date(); d.setDate(d.getDate() - k); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; const a = L.harian.find(x => x.tanggal === iso); hari.push({ label: HARI[d.getDay()], menit: a ? Math.round(a.detik / 60) : 0, hariIni: k === 0 }); }
    const totalMenit = hari.reduce((t, x) => t + x.menit, 0);
    const maks = Math.max(10, ...hari.map(x => x.menit));
    const berskor = L.setoran.filter(s => s.skor !== null);
    const rata = berskor.length ? Math.round(berskor.reduce((t, s) => t + +s.skor, 0) / berskor.length) : null;
    const J = await H().data();
    const nama = (n, l) => { const su = J.surat.find(s => s.n === +n); return su ? H().labelLangkah(su, +l) : 'Surat ' + n; };
    const bantu = L.setoran.find(s => +s.salah > 0 || s.hasil === 'ragu');
    const lancar = [...berskor].sort((a, b) => b.skor - a.skor)[0];
    isi.innerHTML = `
      ${anak.length > 1 ? `<div class="filter" id="pilih-anak">${anak.map(a => `<button data-p="${a.id}" class="${+a.id === pid ? 'on' : ''}">${AVATAR[a.avatar] || '🧒'} ${esc(a.name)}</button>`).join('')}</div>` : `<p class="sub" style="margin:0 0 12px">${AVATAR[p.avatar] || '🧒'} <b>${esc(p.name)}</b>${p.umur ? ` (${p.umur} th)` : ''}</p>`}
      <div class="tiga-angka"><div><b>${rk.lolos}</b><span>surat lolos</span></div><div><b>${totalMenit}</b><span>menit</span></div><div><b>${rata === null ? '–' : rata + '%'}</b><span>skor rata-rata</span></div></div>
      <div class="kartu"><h3>Menit per hari</h3><div class="grafik">${hari.map(x => `<div class="batang-wrap"><span class="nilai-batang">${x.menit || ''}</span><i class="batang ${x.hariIni ? 'hari-ini' : ''}" style="height:${Math.max(3, x.menit / maks * 100)}%"></i><small>${x.label}</small></div>`).join('')}</div></div>
      <div class="kartu catatan-oranye"><h3>Perlu dibantu</h3><p>${bantu ? `${esc(nama(bantu.surah, bantu.langkah))}${bantu.detail ? ': ' + esc(bantu.detail) : ' masih ragu'}. Coba ulang bersama sebelum tidur.` : 'Belum ada catatan minggu ini, alhamdulillah.'}</p></div>
      <div class="kartu catatan-hijau"><h3 style="margin:0">${lancar ? `Paling lancar: ${esc(nama(lancar.surah, lancar.langkah))} (${lancar.skor}%)` : `Hafalan Juz 30: ${rk.persen}%`}</h3></div>
      <button class="tombol" id="kirim-wa">Kirim laporan ke WhatsApp</button>`;
    $('#kirim-wa').onclick = () => {
      const teks = `Laporan hafalan ${p.name} minggu ini (Langkah Hafidz)\n• ${rk.lolos} surat lolos · Juz 30 ${rk.persen}%\n• ${totalMenit} menit menghafal\n• Skor rata-rata: ${rata === null ? '–' : rata + '%'}\n• ${L.beruntun} hari rajin berturut-turut`
        + (bantu ? `\n• Perlu dibantu: ${nama(bantu.surah, bantu.langkah)}${bantu.detail ? ' (' + bantu.detail + ')' : ''}` : '');
      window.open('https://wa.me/?text=' + encodeURIComponent(teks), '_blank', 'noopener');
    };
    if ($('#pilih-anak')) $('#pilih-anak').onclick = e => { const b = e.target.closest('[data-p]'); if (b) bukaLaporan(+b.dataset.p); };
  }

  if (document.body.classList.contains('mode-anak') && $('#beranda').hasAttribute('data-aktif')) LH.taman();
})();
