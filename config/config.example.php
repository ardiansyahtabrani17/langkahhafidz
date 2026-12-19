<?php
// Salin ke /home/autw9198/langkahhafidz-config/config.php (di luar public_html) lalu isi nilainya di server.
// File asli TIDAK pernah masuk ke GitHub.
// Token WhatsApp, Fonnte, SMTP & Scalev diisi lewat Panel Admin (/admin) -> Pengaturan.
// Nilai di sini hanya cadangan bila Pengaturan di panel masih kosong.
return [
  'db_host' => 'localhost',
  'db_name' => 'autw9198_langkahhafidz',
  'db_user' => 'autw9198_langkah',
  'db_pass' => '',              // WAJIB diisi Mas Ardi di server

  // Kunci acak untuk enkripsi token & tanda tangan. Panjang, acak, jangan diubah setelah dipakai.
  'app_secret' => '',

  // Email yang boleh masuk Panel Admin (kode masuk dikirim ke email ini).
  'admin_emails' => ['create@langkahhafidz.autodigital.id'],

  'app_url' => 'https://langkahhafidz.autodigital.id',
  'mail_from' => 'create@langkahhafidz.autodigital.id',
  'mail_from_name' => 'Langkah Hafidz',

  // Cadangan (lebih baik diisi lewat panel):
  'smtp_host' => 'mail.langkahhafidz.autodigital.id', 'smtp_port' => 465, 'smtp_user' => 'create@langkahhafidz.autodigital.id', 'smtp_pass' => '',
  'wa_mode' => 'auto',          // meta | fonnte | auto
  'meta_wa_token' => '', 'meta_wa_phone_id' => '', 'meta_wa_template' => 'kode_masuk', 'meta_wa_lang' => 'id',
  'fonnte_token' => '',
  'scalev_webhook_secret' => '',
  'debug' => false,
];
