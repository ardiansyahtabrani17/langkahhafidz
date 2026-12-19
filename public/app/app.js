(() => {
  'use strict';
  const API = '../api/index.php?r=';
  // Link halaman jualan (diisi setelah halaman Scalev jadi di Tahap 5).
  const LINK_BELI = '';
  const LINK_KELUARGA = '';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const simpan = {
    get: (k, d = null) => { try { const v = localStorage.getItem('lh_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem('lh_' + k, JSON.stringify(v)); } catch {} },
  };

  let anggota = null;
  let identitas = simpan.get('ident', '');
  let pilihanMode = simpan.get('mode_pilihan', 'dewasa');

  // ---------- Bantuan ----------
  async function api(rute, data) {
    const opsi = { credentials: 'same-origin', headers: { 'X-LH': '1' } };
    const pid = simpan.get('profil_aktif', 0); if (pid) opsi.headers['X-Profil'] = String(pid);
    if (data !== undefined) { opsi.method = 'POST'; opsi.headers['Content-Type'] = 'application/json'; opsi.body = JSON.stringify(data); }
    let res;
    try { res = await fetch(API + rute, opsi); } catch { return { ok: false, error: 'Tidak ada sambungan internet. Coba lagi ya.', offline: true }; }
    let j = {};
    try { j = await res.json(); } catch { j = { ok: false, error: 'Server sedang bermasalah. Coba lagi sebentar.' }; }
    j.status = res.status;
    return j;
  }
  function tampil(id) {
    $$('.layar').forEach(l => l.removeAttribute('data-aktif'));
    $('#' + id).setAttribute('data-aktif', '');
    window.scrollTo(0, 0);
  }
  let toastT;
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('tampil'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('tampil'), 2600); }

  // ---------- Tanggal Masehi + Hijriah ----------
  function tanggalHariIni() {
    const d = new Date();
    const masehi = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    let hijri = '';
    try {
      const p = new Intl.DateTimeFormat('id-ID-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(d);
      const g = t => +p.find(x => x.type === t).value;
      const bulan = ['Muharram', 'Safar', "Rabi'ul Awal", "Rabi'ul Akhir", 'Jumadil Awal', 'Jumadil Akhir', 'Rajab', "Sya'ban", 'Ramadhan', 'Syawal', "Dzulqa'dah", 'Dzulhijjah'];
      hijri = ` · ${g('day')} ${bulan[g('month') - 1]} ${g('year')} H`;
    } catch {}
    if (window.LH && LH.teksHijri) { const h = LH.teksHijri(d); if (h) hijri = ' · ' + h; }
    return masehi + hijri;
  }

  // ---------- Onboarding ----------
  function aturPilihan(mode) {
    pilihanMode = mode;
    $$('.kartu-mode').forEach(k => k.setAttribute('aria-pressed', String(k.dataset.mode === mode)));
  }
  $$('.kartu-mode').forEach(k => k.addEventListener('click', () => aturPilihan(k.dataset.mode)));
  $('#btn-lanjut-mode').addEventListener('click', () => {
    simpan.set('mode_pilihan', pilihanMode);
    simpan.set('onboarding', true);
    bukaLogin();
  });

  // ---------- Login ----------
  function bukaLogin() {
    $('#ident').value = identitas;
    $('#err-login').textContent = '';
    tampil('login');
  }
  $('#ident').addEventListener('input', e => {
    const v = e.target.value;
    e.target.setAttribute('inputmode', /[a-z@]/i.test(v) ? 'email' : (v === '' ? 'email' : 'tel'));
  });
  $('#form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const v = $('#ident').value.trim();
    if (!v) { $('#err-login').textContent = 'Tulis nomor WhatsApp atau email dulu ya.'; return; }
    const btn = $('#btn-kirim');
    btn.disabled = true; btn.textContent = 'Mengirim kode…';
    const r = await api('auth/request', { identifier: v });
    btn.disabled = false; btn.textContent = 'Kirim Kode';
    if (!r.ok) {
      if (r.status === 429 && r.resend_in) { identitas = v; simpan.set('ident', v); bukaOtp(null, r.resend_in); return; }
      $('#err-login').textContent = r.error || 'Belum berhasil. Coba lagi ya.';
      return;
    }
    identitas = v; simpan.set('ident', v);
    bukaOtp(r.sent_to, r.resend_in);
  });

  // ---------- OTP ----------
  let kode = '', timer;
  function gambarOtp() {
    const kotak = $$('#kotak-otp span');
    kotak.forEach((s, i) => {
      s.textContent = kode[i] || '';
      s.className = i < kode.length ? '' : (i === kode.length ? 'fokus' : 'kosong');
    });
    $('#btn-masuk').disabled = kode.length !== 6;
    $('#otp-input').value = kode;
  }
  function bukaOtp(tujuan, jeda) {
    kode = ''; gambarOtp();
    $('#err-otp').textContent = '';
    $('#otp-tujuan').innerHTML = tujuan && tujuan.length
      ? 'Kode 6 angka sudah kami kirim ke<br><strong>' + tujuan.map(esc).join('</strong> dan <strong>') + '</strong>'
      : 'Masukkan kode 6 angka yang sudah kami kirim.';
    hitungMundur(jeda || 60);
    tampil('otp');
    setTimeout(() => $('#otp-input').focus({ preventScroll: true }), 50);
  }
  function hitungMundur(detik) {
    clearInterval(timer);
    const b = $('#btn-ulang');
    const tulis = () => {
      if (detik <= 0) { clearInterval(timer); b.disabled = false; b.textContent = 'Kirim ulang kode'; return; }
      b.disabled = true; b.textContent = `Kirim ulang kode (00:${String(detik).padStart(2, '0')})`.replace('(00:60)', '(01:00)');
      detik--;
    };
    tulis(); timer = setInterval(tulis, 1000);
  }
  function ketik(d) { if (kode.length < 6) { kode += d; gambarOtp(); $('#err-otp').textContent = ''; if (kode.length === 6) masuk(); } }
  function hapus() { kode = kode.slice(0, -1); gambarOtp(); }
  $('#keypad').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    b.hasAttribute('data-hapus') ? hapus() : ketik(b.textContent.trim());
  });
  $('#otp-input').addEventListener('input', e => {
    const v = e.target.value.replace(/\D/g, '').slice(0, 6);
    kode = v; gambarOtp(); if (v.length === 6) masuk();
  });
  $('#kotak-otp').addEventListener('click', () => $('#otp-input').focus());
  document.addEventListener('keydown', e => {
    if (!$('#otp').hasAttribute('data-aktif') || document.activeElement === $('#otp-input')) return;
    if (/^\d$/.test(e.key)) ketik(e.key); else if (e.key === 'Backspace') hapus();
  });
  $('#btn-masuk').addEventListener('click', masuk);
  $('#btn-ganti').addEventListener('click', bukaLogin);
  $('#btn-ulang').addEventListener('click', async () => {
    const r = await api('auth/request', { identifier: identitas });
    if (r.ok) { toast('Kode baru sudah dikirim'); bukaOtp(r.sent_to, r.resend_in); }
    else { $('#err-otp').textContent = r.error; if (r.resend_in) hitungMundur(r.resend_in); }
  });

  let sedangMasuk = false;
  async function masuk() {
    if (kode.length !== 6 || sedangMasuk) return;
    sedangMasuk = true;
    const btn = $('#btn-masuk'); btn.disabled = true; btn.textContent = 'Memeriksa…';
    const r = await api('auth/verify', { identifier: identitas, code: kode });
    sedangMasuk = false; btn.textContent = 'Masuk';
    if (!r.ok) {
      const k = $('#kotak-otp'); k.classList.add('salah'); setTimeout(() => k.classList.remove('salah'), 400);
      $('#err-otp').textContent = r.error;
      kode = ''; gambarOtp();
      return;
    }
    anggota = r.member;
    if (pilihanMode === 'anak') {
      if (anggota.plans && anggota.plans.keluarga && LH.profilKeluarga) { LH.profilKeluarga(true); toast('Alhamdulillah, berhasil masuk'); return; }
      bukaBeranda(); $('#lembar-anak').hidden = false; return;
    }
    bukaBeranda();
    toast('Alhamdulillah, berhasil masuk');
  }

  // ---------- Beranda & tab ----------
  function bukaBeranda() {
    if (document.body.classList.contains('mode-anak') && window.LH && LH.taman) { tandaiTab('taman'); return LH.taman(); }
    $('#nama-anggota').textContent = anggota && anggota.name ? anggota.name : 'Sahabat';
    $('#tanggal-hari-ini').textContent = tanggalHariIni();
    tampil('beranda');
    tandaiTab('beranda');
    if (window.LH && LH.beranda) LH.beranda();
    if (window.LH && LH.kartuSholat) LH.kartuSholat();
  }
  function tandaiTab(tab) { $$('.nav-bawah button').forEach(x => x.classList.toggle('on', x.dataset.tab === tab)); }
  const navHtml = $('#nav').innerHTML;
  const navAnak = `<button data-tab="taman"><span class="emoji-nav">🏡</span>Taman</button><button data-tab="hafalan"><span class="emoji-nav">📖</span>Hafalan</button>
    <button data-tab="setor"><span class="emoji-nav">🎙️</span>Setor</button><button data-tab="bintang"><span class="emoji-nav">⭐</span>Bintangku</button>`;
  function aturNav() {
    const anak = document.body.classList.contains('mode-anak');
    $$('.nav-bawah').forEach(n => { n.innerHTML = anak ? navAnak : navHtml; });
  }
  aturNav();
  document.addEventListener('click', e => {
    const b = e.target.closest('.nav-bawah button'); if (!b) return;
    bukaTab(b.dataset.tab);
  });
  function bukaTab(tab) {
    tandaiTab(tab);
    if (tab === 'beranda') bukaBeranda();
    else if (tab === 'lainnya') bukaLainnya();
    else if (tab === 'hafalan') LH.peta();
    else if (tab === 'setor') LH.setorDaftar();
    else if (tab === 'mushaf') LH.mushaf();
    else if (tab === 'taman') LH.taman();
    else if (tab === 'bintang') LH.bintangku();
  }

  window.LH = Object.assign(window.LH || {}, { api, tampil, toast, esc: s => esc(s), bukaTab, bukaBeranda, simpan, aturNav, tandaiTab, saya: () => anggota, link: () => link, perbaruiTanggal: () => { $('#tanggal-hari-ini').textContent = tanggalHariIni(); } });

  function bukaLainnya() {
    const a = anggota || {};
    $('#akun-info').innerHTML = [a.name && esc(a.name), a.phone && 'WA ' + esc(a.phone), a.email && esc(a.email)].filter(Boolean).join('<br>');
    const p = a.plans || {};
    const baris = [['Hafalan Juz 30', p.juz30], ['Hafalan Juz 1–29', p.juz1_29], ['Paket Keluarga (Mode Anak)', p.keluarga]];
    $('#daftar-paket').innerHTML = baris.map(([n, on]) => `<li>${n}<b class="${on ? 'aktif' : 'terkunci'}">${on ? 'Aktif' : '🔒 Terkunci'}</b></li>`).join('');
    tampil('lainnya');
  }
  $('#btn-keluar').addEventListener('click', async () => {
    if (!confirm('Keluar dari aplikasi? Nanti perlu kode lagi untuk masuk.')) return;
    await api('auth/logout', {});
    anggota = null; bukaLogin();
  });

  // ---------- Lembar Mode Anak ----------
  $('#btn-pakai-dewasa').addEventListener('click', () => { $('#lembar-anak').hidden = true; pilihanMode = 'dewasa'; simpan.set('mode_pilihan', 'dewasa'); });
  $('#lembar-anak').addEventListener('click', e => { if (e.target.id === 'lembar-anak') $('#lembar-anak').hidden = true; });
  const link = { beli: LINK_BELI, keluarga: LINK_KELUARGA, upgrade: '' };
  $('#link-keluarga').addEventListener('click', e => { if (!link.keluarga) { e.preventDefault(); toast('Halaman Paket Keluarga sedang disiapkan'); } });
  $('#link-beli-wrap').hidden = true;
  api('publik').then(r => {
    if (!r.ok) return;
    link.beli = r.link_beli || ''; link.keluarga = r.link_keluarga || ''; link.upgrade = r.link_upgrade || '';
    if (link.beli) { $('#link-beli').href = link.beli; $('#link-beli-wrap').hidden = false; }
    if (link.keluarga) $('#link-keluarga').href = link.keluarga;
  });

  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ---------- Mulai ----------
  aturPilihan(pilihanMode);
  (async () => {
    const mulai = Date.now();
    const r = await api('me');
    await new Promise(res => setTimeout(res, Math.max(0, 900 - (Date.now() - mulai))));
    if (r.ok) { anggota = r.member; bukaBeranda(); return; }
    if (r.offline && simpan.get('pernah_masuk')) { bukaBeranda(); toast('Sedang offline'); return; }
    simpan.get('onboarding') ? bukaLogin() : tampil('onboarding');
  })();
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  // tandai perangkat yang pernah berhasil masuk (untuk mode offline)
  new MutationObserver(() => { if ($('#beranda').hasAttribute('data-aktif') && anggota) simpan.set('pernah_masuk', true); })
    .observe($('#beranda'), { attributes: true });
})();
