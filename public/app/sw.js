// Service worker Langkah Hafidz: kerangka aplikasi tersimpan supaya cepat & bisa dibuka saat sinyal lemah.
const VERSI = 'lh-v11';

// Aplikasi yang dulu dipasang dari alamat lama (langkahhafidz.autodigital.id) tertahan di versi lama.
// Di alamat lama, service worker ini menghapus dirinya + cache, lalu memindahkan aplikasi ke langkahhafidz.id.
const ALAMAT_LAMA = location.hostname === 'langkahhafidz.autodigital.id';
if (ALAMAT_LAMA) {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', e => e.waitUntil((async () => {
    for (const k of await caches.keys()) await caches.delete(k);
    await self.registration.unregister();
    for (const w of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) w.navigate('https://langkahhafidz.id/app/').catch(() => {});
  })()));
}
const KERANGKA = ['./', 'index.html', 'app.css?v=11', 'app.js?v=11', 'ibadah.js?v=11', 'anak.js?v=11', 'img/nuri.png', 'data/doa.json', 'data/husna.json', 'manifest.webmanifest', 'img/ikon.svg', 'img/ikon-192.png',
  'img/ilustrasi-dewasa.jpg', 'img/ilustrasi-anak.jpg', 'hafalan.js?v=11', 'data/juz30.json', 'data/surat.json'];

if (!ALAMAT_LAMA) self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSI).then(c => c.addAll(KERANGKA)).then(() => self.skipWaiting()));
});
if (!ALAMAT_LAMA) self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSI).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
if (!ALAMAT_LAMA) self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/')) return; // data selalu dari server
  if (url.origin === location.origin) {
    // jaringan dulu (supaya pembaruan langsung terasa), cadangan dari cache
    e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => {
      if (r.ok) { const salin = r.clone(); caches.open(VERSI).then(c => c.put(e.request, salin)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  } else if (url.hostname.includes('fonts.g')) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
      const salin = res.clone(); caches.open(VERSI).then(c => c.put(e.request, salin)); return res;
    })));
  }
});

// Pengingat harian: push tanpa isi, isinya diambil dari server saat notifikasi masuk.
self.addEventListener('push', e => {
  e.waitUntil(fetch('../api/index.php?r=pengingat/isi', { credentials: 'include', cache: 'no-store' })
    .then(r => r.json()).catch(() => ({ judul: 'Langkah Hafidz', isi: "Waktunya hafalan & muraja'ah. Yuk, 5 menit saja." }))
    .then(d => self.registration.showNotification(d.judul || 'Langkah Hafidz', {
      body: d.isi || '', icon: 'img/ikon-192.png', badge: 'img/ikon-192.png', tag: 'pengingat-harian', renotify: true,
    })));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.includes('/app/')) return w.focus();
    return self.clients.openWindow('./');
  }));
});
