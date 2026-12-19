# Langkah Hafidz

Aplikasi PWA hafalan Juz 30 — "Hafal Juz 30, 20 menit sehari."

- Demo: https://langkahhafidz.autodigital.id
- Domain final: https://langkahhafidz.id
- Stack: PWA (HTML/CSS/JS) + PHP + MySQL di cPanel

## Struktur
- `public/` → disalin ke document root subdomain
- `api/` → endpoint PHP (login OTP, progres, webhook Scalev)
- `config/config.example.php` → contoh konfigurasi; file asli disimpan di server, di luar public_html

## Deploy
cPanel → Git Version Control → langkahhafidz → Update from Remote → Deploy HEAD Commit
