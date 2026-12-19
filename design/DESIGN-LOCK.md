# Langkah Hafidz — Kunci Desain

Disetujui Mas Ardi: 19 Desember 2026. Semua layar yang dibangun **mengikuti gambar di folder ini**. Perubahan tampilan harus disetujui dulu.

## Peta layar → gambar acuan

| Layar | Gambar | Catatan saat dibangun |
|---|---|---|
| Ikon & splash | `01-ikon-splash.jpg` | Mushaf di atas rehal + jejak langkah emas. Ikon dibuat ulang sebagai SVG supaya tajam. |
| Papan desain | `00-papan-desain.jpg` | Ringkasan gaya & palet |
| Onboarding pilih mode | `02-onboarding-pilih-mode.jpg` | Kartu "Anak Saya" bergembok kalau belum Paket Keluarga |
| Login OTP | `03-login-otp.jpg` | Teks "dikirim ke WhatsApp / email" sesuai kanal yang dipakai |
| Beranda Dewasa (utama) | `04-beranda-dewasa.jpg` | Header hijau zamrud, kartu Sesi Hari Ini, Muraja'ah wajib, progres & streak |
| Beranda Dewasa (ide tambahan) | `04b-beranda-dewasa-alternatif.jpg` | Ambil elemennya saja: jadwal Subuh/Syuruk, "Ringkasan Hafalan", "Setoran Terakhir", kutipan ayat motivasi. **Jangan dipakai:** teks "disimak ustadz" (yang menyimak adalah AI), contoh Al-Mulk (di luar Juz 30), tanggal Ramadhan |
| Peta Hafalan | `05-peta-hafalan.jpg` | Tambah kartu bergembok "Hafalan Juz 1–29 · Upgrade Rp20.000" |
| Sesi Hafal · Dengar | `06-sesi-hafal-dengar.jpg` | Stepper 5 langkah: Dengar · Pahami · Ulang · Setor · Jaga |
| Setor Bacaan | `07-setor-bacaan.jpg` | Ayat tersembunyi terbuka per kata, tombol mikrofon besar |
| Hasil Setoran | `08-hasil-setoran.jpg` | Kata salah/terlewat warna jingga, bukan merah |
| Taman Hafalan (Mode Anak) | `09-taman-hafalan-anak.jpg` | Beranda Mode Anak |
| Misi Hari Ini (Mode Anak) | `09b-misi-hari-ini-anak.jpg` | Dipakai sebagai layar sesi anak. "Kak Nuri membaca" = audio murottal biasa |
| Laporan Orang Tua | `10-laporan-orang-tua.jpg` | Hanya untuk Paket Keluarga |

## Token desain

| Token | Nilai |
|---|---|
| Hijau Zamrud (utama) | `#0F5D4E` |
| Emas Hangat (aksen) | `#D4A24C` |
| Krem (latar) | `#FBF7EF` |
| Mint (kartu) | `#E6F2EC` |
| Tinta (teks) | `#1F2A2E` |
| Benar | `#2E9E6B` |
| Perlu dicek | `#E8833A` |
| Anak: Biru Langit / Kuning / Koral | `#6EC3F4` / `#FFD166` / `#FF8A65` |
| Font Latin | Plus Jakarta Sans |
| Font Arab | LPMQ Isep Misbah (Kemenag), cadangan KFGQPC Uthmanic Hafs |
| Sudut kartu | 16 px (dewasa), 24 px (anak) |
| Tombol | tinggi ≥ 56 px |
| Teks isi | ≥ 18 px; ayat ≥ 30 px |

## Catatan penting

- Teks Arab di gambar hanya ilustrasi. Di aplikasi, ayat diambil dari sumber teks resmi dan ditampilkan dengan font Arab.
- Navigasi bawah Dewasa: Beranda · Hafalan · Setor · Mushaf · Lainnya. Anak: Taman · Hafalan · Setor · Bintangku.
- Maskot Nuri digambar ulang konsisten (SVG/PNG) dari gambar `09-taman-hafalan-anak.jpg`.
