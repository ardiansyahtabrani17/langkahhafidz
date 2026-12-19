// Service worker Langkah Hafidz: kerangka aplikasi tersimpan supaya cepat & bisa dibuka saat sinyal lemah.
const VERSI = 'lh-v2';
const KERANGKA = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'img/ikon.svg', 'img/ikon-192.png',
  'img/ilustrasi-dewasa.jpg', 'img/ilustrasi-anak.jpg', 'hafalan.js', 'data/juz30.json', 'data/surat.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSI).then(c => c.addAll(KERANGKA)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSI).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/')) return; // data selalu dari server
  if (url.origin === location.origin) {
    // jaringan dulu (supaya pembaruan langsung terasa), cadangan dari cache
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const salin = r.clone(); caches.open(VERSI).then(c => c.put(e.request, salin)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  } else if (url.hostname.includes('fonts.g')) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
      const salin = res.clone(); caches.open(VERSI).then(c => c.put(e.request, salin)); return res;
    })));
  }
});
