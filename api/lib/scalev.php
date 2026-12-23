<?php
// Integrasi Scalev: webhook pesanan -> akses otomatis.
// Dokumentasi: https://dev.scalev.com/docs/webhooks-overview

function scalev_verify(string $raw): bool {
  $secret = (string) setting('scalev_webhook_secret', '');
  $sig = $_SERVER['HTTP_X_SCALEV_HMAC_SHA256'] ?? '';
  if ($secret === '' || $sig === '') return false;
  $got = base64_decode($sig, true);
  return $got !== false && hash_equals(hash_hmac('sha256', $raw, $secret, true), $got);
}

/** Paket dari daftar produk: cocokkan variant_unique_id yang diatur di panel, cadangan dari nama produk. */
function scalev_paket(array $produk): array {
  $map = [
    'juz30' => array_filter(array_map('trim', explode(',', (string) setting('scalev_variant_juz30', '')))),
    'juz29' => array_filter(array_map('trim', explode(',', (string) setting('scalev_variant_juz29', '')))),
    'keluarga' => array_filter(array_map('trim', explode(',', (string) setting('scalev_variant_keluarga', '')))),
  ];
  $paket = [];
  foreach ($produk as $p) {
    $vid = $p['variant'] ?? ''; $nama = strtolower($p['nama'] ?? '');
    $cocok = false;
    foreach ($map as $k => $ids) if ($vid !== '' && in_array($vid, $ids, true)) { $paket[$k] = true; $cocok = true; }
    if ($cocok) continue;
    $adaPeta = $map['juz30'] || $map['juz29'] || $map['keluarga'];
    if ($adaPeta) continue; // pemetaan sudah diatur: produk lain diabaikan
    // Akun Scalev dipakai bersama beberapa produk: cadangan nama hanya untuk produk Langkah Hafidz,
    // supaya bonus produk lain (mis. "Kartu Briefing Keluarga") tidak dianggap Paket Keluarga.
    if (!str_contains($nama, 'hafidz')) continue;
    if (str_contains($nama, 'keluarga')) $paket['keluarga'] = true;
    elseif (preg_match('/1\s*[-–]\s*29|29 juz|30 juz|juz 1\b/', $nama)) $paket['juz29'] = true;
    elseif (str_contains($nama, 'hafidz') || str_contains($nama, 'pribadi') || str_contains($nama, 'dewasa') || str_contains($nama, 'juz 30') || str_contains($nama, 'hafalan')) $paket['juz30'] = true;
  }
  // Upgrade & Paket Keluarga selalu menyertakan akses utama
  if ($paket) $paket['juz30'] = true;
  return array_keys($paket);
}

function scalev_simpan_order(array $d): array {
  $id = (string) ($d['id'] ?? '');
  if ($id === '') return [];
  $o = row('SELECT * FROM scalev_orders WHERE id = ?', [$id]) ?: [];
  $addr = $d['destination_address'] ?? [];
  $cust = $d['customer'] ?? [];
  $mv = is_array($d['message_variables'] ?? null) ? $d['message_variables'] : [];
  $nama = ($addr['name'] ?? '') ?: (($cust['name'] ?? '') ?: (($mv['name'] ?? '') ?: ($o['name'] ?? null)));
  $phone = norm_phone((string) (($addr['phone'] ?? '') ?: (($cust['phone'] ?? '') ?: ($mv['phone'] ?? '')))) ?: ($o['phone'] ?? null);
  $email = norm_email((string) (($addr['email'] ?? '') ?: (($cust['email'] ?? '') ?: ($mv['email'] ?? '')))) ?: ($o['email'] ?? null);
  $produk = $o ? json_decode($o['produk'] ?? '[]', true) : [];
  if (!empty($d['orderlines'])) {
    $produk = array_map(fn($l) => ['variant' => $l['variant_unique_id'] ?? '', 'nama' => $l['product_name'] ?? ''], $d['orderlines']);
  }
  $vals = [
    'order_code' => $d['order_id'] ?? ($o['order_code'] ?? null), 'name' => $nama ? mb_substr($nama, 0, 120) : null, 'phone' => $phone, 'email' => $email,
    'produk' => json_encode($produk, JSON_UNESCAPED_UNICODE), 'payment_status' => $d['payment_status'] ?? ($o['payment_status'] ?? null),
    'status' => $d['status'] ?? ($o['status'] ?? null),
  ];
  // Data pembayaran untuk follow-up (jangan timpa nilai yang sudah ada dengan kosong)
  $dibuat = $d['created_at'] ?? $d['draft_time'] ?? null;
  $vals += [
    'payment_method' => ($d['payment_method'] ?? '') ?: ($o['payment_method'] ?? null),
    'epayment_link' => ($mv['epayment_link'] ?? '') ?: ($o['epayment_link'] ?? null),
    'order_link' => ($mv['order_link'] ?? '') ?: ($o['order_link'] ?? null),
    'total' => isset($d['gross_revenue']) ? (float) $d['gross_revenue'] : ($o['total'] ?? null),
    'total_label' => ($mv['gross_revenue'] ?? '') ?: ($o['total_label'] ?? null),
    'order_created_at' => $o['order_created_at'] ?? ($dibuat && strtotime($dibuat) ? date('Y-m-d H:i:s', strtotime($dibuat)) : null),
  ];
  $kol = array_keys($vals);
  if ($o) q('UPDATE scalev_orders SET ' . implode('=?, ', $kol) . '=?, updated_at=? WHERE id=?', [...array_values($vals), now(), $id]);
  else q('INSERT INTO scalev_orders (' . implode(', ', $kol) . ', updated_at, created_at, id) VALUES (' . str_repeat('?,', count($kol)) . '?,?,?)', [...array_values($vals), now(), now(), $id]);
  return row('SELECT * FROM scalev_orders WHERE id = ?', [$id]);
}

/** Beri akses bila pesanan sudah dibayar. Aman dipanggil berulang. */
function scalev_beri_akses(array $o): string {
  if (!in_array($o['payment_status'], ['paid', 'settled'], true)) return 'belum dibayar';
  if ($o['granted_at']) return 'sudah diberikan';
  $paket = scalev_paket(json_decode($o['produk'] ?? '[]', true) ?: []);
  if (!$paket) { q('UPDATE scalev_orders SET catatan = ? WHERE id = ?', ['Produk belum dikenali (tunggu data pesanan / atur ID varian)', $o['id']]); return 'produk belum dikenali'; }
  if (!$o['phone'] && !$o['email']) { q('UPDATE scalev_orders SET catatan = ? WHERE id = ?', ['Tidak ada nomor WA/email pembeli', $o['id']]); return 'kontak kosong'; }

  $m = null;
  if ($o['phone']) $m = row('SELECT * FROM members WHERE phone = ?', [$o['phone']]);
  if (!$m && $o['email']) $m = row('SELECT * FROM members WHERE email = ?', [$o['email']]);
  $baru = !$m;
  if ($baru) {
    // Email bisa sudah dipakai anggota lain dengan nomor berbeda: jangan bentrok
    $email = $o['email'] && !row('SELECT id FROM members WHERE email = ?', [$o['email']]) ? $o['email'] : null;
    q("INSERT INTO members (name, phone, email, status, source, created_at, updated_at) VALUES (?,?,?,'active','scalev',?,?)", [$o['name'] ?? '', $o['phone'], $email, now(), now()]);
    $m = row('SELECT * FROM members WHERE id = ?', [(int) db()->lastInsertId()]);
  } else {
    if (!$m['email'] && $o['email'] && !row('SELECT id FROM members WHERE email = ?', [$o['email']])) q('UPDATE members SET email = ? WHERE id = ?', [$o['email'], $m['id']]);
    if (!$m['phone'] && $o['phone'] && !row('SELECT id FROM members WHERE phone = ?', [$o['phone']])) q('UPDATE members SET phone = ? WHERE id = ?', [$o['phone'], $m['id']]);
    if (!$m['name'] && $o['name']) q('UPDATE members SET name = ? WHERE id = ?', [$o['name'], $m['id']]);
  }
  $set = [];
  if (in_array('juz30', $paket, true)) $set[] = 'plan_main = 1';
  if (in_array('juz29', $paket, true)) $set[] = 'plan_juz29 = 1';
  if (in_array('keluarga', $paket, true)) $set[] = 'plan_family = 1';
  q('UPDATE members SET ' . implode(', ', $set) . ", status = 'active', updated_at = ? WHERE id = ?", [now(), $m['id']]);
  q('UPDATE scalev_orders SET member_id = ?, paket = ?, granted_at = ?, catatan = NULL WHERE id = ?', [$m['id'], implode(',', $paket), now(), $o['id']]);
  scalev_kirim_sambutan(row('SELECT * FROM members WHERE id = ?', [$m['id']]), $paket, $baru);
  return 'akses diberikan: ' . implode(',', $paket);
}

function scalev_kirim_sambutan(array $m, array $paket, bool $baru): void {
  $url = app_url() . '/app/';
  $nama = $m['name'] ? ' ' . $m['name'] : '';
  $nPaket = ['juz30' => 'Hafalan Juz 30', 'juz29' => 'Hafalan Juz 1–29', 'keluarga' => 'Paket Keluarga (Mode Anak)'];
  $daftar = implode(', ', array_map(fn($p) => $nPaket[$p], $paket));
  $teks = "Assalamu'alaikum$nama,\n\nTerima kasih, pembayaran sudah kami terima. Akses Langkah Hafidz Anda sudah aktif: $daftar.\n\n"
    . "Cara masuk:\n1. Buka $url\n2. Tulis nomor WhatsApp" . ($m['email'] ? ' atau email' : '') . " yang dipakai saat membeli\n3. Masukkan kode 6 angka yang kami kirim\n\n"
    . "Tips: setelah terbuka, pilih \"Tambahkan ke Layar Utama\" supaya bisa dibuka seperti aplikasi.\n\nSelamat menghafal, semoga Allah mudahkan. 🤲";
  if ($m['phone']) {
    $st = wa_status();
    if ($st['fonnte'] && $st['mode'] !== 'meta') { [$ok, $err] = wa_fonnte_text($m['phone'], $teks); log_message('wa', 'fonnte', $m['phone'], 'sambutan', $ok, $err); }
  }
  if ($m['email']) {
    $html = '<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#1F2A2E;max-width:520px">' . nl2br(htmlspecialchars($teks))
      . '<p><a href="' . htmlspecialchars($url) . '" style="display:inline-block;background:#0F5D4E;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Buka Langkah Hafidz</a></p></div>';
    email_send($m['email'], 'Akses Langkah Hafidz Anda sudah aktif', $html, $teks, 'sambutan');
  }
}

function scalev_webhook(): void {
  $raw = file_get_contents('php://input') ?: '';
  $ev = json_decode($raw, true);
  if (!is_array($ev)) fail('Bukan JSON.', 400);
  $event = (string) ($ev['event'] ?? '');
  $sah = scalev_verify($raw);
  // Event uji saat menyimpan pengaturan di Scalev: jawab 2xx supaya pengaturan tersimpan,
  // meskipun secret belum ditempel di panel kita.
  if ($event === 'business.test_event') { lh_json(['ok' => true, 'verified' => $sah]); }
  if (!$sah) { error_log('[langkahhafidz] webhook scalev: tanda tangan tidak cocok'); fail('Tanda tangan tidak valid.', 401); }

  $uid = (string) ($ev['unique_id'] ?? '');
  $d = is_array($ev['data'] ?? null) ? $ev['data'] : [];
  if ($uid !== '' && row('SELECT unique_id FROM scalev_events WHERE unique_id = ?', [$uid])) lh_json(['ok' => true, 'duplikat' => true]);

  $hasil = 'diabaikan';
  if (in_array($event, ['order.created', 'order.updated', 'order.epayment_created', 'order.payment_status_changed', 'payment.received', 'order.status_changed'], true)) {
    $o = scalev_simpan_order($d);
    $hasil = $o ? scalev_beri_akses($o) : 'tanpa id';
    if ($o && in_array($event, ['order.created', 'order.epayment_created', 'order.updated'], true)) {
      try { fu_proses(row('SELECT * FROM scalev_orders WHERE id = ?', [$o['id']]), $event); }
      catch (Throwable $e) { error_log('[langkahhafidz] followup: ' . $e->getMessage()); }
    }
  } elseif ($event === 'payment.failed') {
    $o = scalev_simpan_order($d); $hasil = 'pembayaran bermasalah (conflict)';
  }
  if ($uid !== '') q('INSERT IGNORE INTO scalev_events (unique_id, event, order_ref, hasil, received_at) VALUES (?,?,?,?,?)', [$uid, $event, $d['order_id'] ?? ($d['id'] ?? null), mb_substr($hasil, 0, 255), now()]);
  lh_json(['ok' => true, 'hasil' => $hasil]);
}
