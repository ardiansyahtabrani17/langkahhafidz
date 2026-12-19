<?php
// Pengiriman pesan: Email (SMTP / mail()) dan WhatsApp (Meta Cloud API / Fonnte).

function log_message(string $channel, string $provider, string $target, string $purpose, bool $ok, ?string $err = null): void {
  q('INSERT INTO message_log (channel, provider, target, purpose, ok, error, created_at) VALUES (?,?,?,?,?,?,?)',
    [$channel, $provider, $target, $purpose, $ok ? 1 : 0, $err ? mb_substr($err, 0, 500) : null, now()]);
}

// Mode pengembangan: pesan ditulis ke file, tidak dikirim sungguhan.
function dev_outbox(string $line): bool {
  $f = cfg('dev_outbox');
  if (!$f) return false;
  file_put_contents($f, date('c') . ' ' . $line . "\n", FILE_APPEND);
  return true;
}

// ================= WHATSAPP =================
function wa_status(): array {
  $meta = setting('meta_wa_token', '') !== '' && setting('meta_wa_phone_id', '') !== '' && setting('meta_wa_template', '') !== '';
  $fonnte = setting('fonnte_token', '') !== '';
  return ['mode' => setting('wa_mode', 'auto'), 'meta' => $meta, 'fonnte' => $fonnte];
}

/** Kirim kode OTP lewat WA. Mengembalikan [ok, provider, error]. */
function wa_send_otp(string $phone, string $code, string $purpose = 'otp'): array {
  if (dev_outbox("WA $phone kode $code")) { log_message('wa', 'dev', $phone, $purpose, true); return [true, 'dev', null]; }
  $st = wa_status();
  $order = match ($st['mode']) { 'meta' => ['meta'], 'fonnte' => ['fonnte'], default => ['meta', 'fonnte'] };
  $lastErr = 'WhatsApp belum diatur';
  foreach ($order as $prov) {
    if (!$st[$prov]) continue;
    [$ok, $err] = $prov === 'meta' ? wa_meta_otp($phone, $code) : wa_fonnte_text($phone, otp_text($code));
    log_message('wa', $prov, $phone, $purpose, $ok, $err);
    if ($ok) return [true, $prov, null];
    $lastErr = $err;
  }
  return [false, null, $lastErr];
}

function otp_text(string $code): string {
  return "Kode masuk Langkah Hafidz: *$code*\n\nBerlaku 10 menit. Jangan berikan kode ini kepada siapa pun, termasuk yang mengaku dari Langkah Hafidz.";
}

// Meta Cloud API: template kategori Authentication (isi: {{1}} = kode, tombol salin kode).
function wa_meta_otp(string $phone, string $code): array {
  $payload = [
    'messaging_product' => 'whatsapp', 'to' => $phone, 'type' => 'template',
    'template' => [
      'name' => setting('meta_wa_template', 'kode_masuk'),
      'language' => ['code' => setting('meta_wa_lang', 'id')],
      'components' => [
        ['type' => 'body', 'parameters' => [['type' => 'text', 'text' => $code]]],
        ['type' => 'button', 'sub_type' => 'url', 'index' => '0', 'parameters' => [['type' => 'text', 'text' => $code]]],
      ],
    ],
  ];
  $url = 'https://graph.facebook.com/v21.0/' . rawurlencode(setting('meta_wa_phone_id', '')) . '/messages';
  [$status, $resp, $err] = http_post($url, json_encode($payload), ['Content-Type: application/json', 'Authorization: Bearer ' . setting('meta_wa_token', '')]);
  if ($err) return [false, $err];
  $j = json_decode($resp, true);
  if ($status >= 200 && $status < 300 && !empty($j['messages'][0]['id'])) return [true, null];
  return [false, 'Meta ' . $status . ': ' . ($j['error']['message'] ?? substr((string) $resp, 0, 200))];
}

function wa_fonnte_text(string $phone, string $text): array {
  [$status, $resp, $err] = http_post('https://api.fonnte.com/send', http_build_query(['target' => $phone, 'message' => $text, 'countryCode' => '62']),
    ['Authorization: ' . setting('fonnte_token', ''), 'Content-Type: application/x-www-form-urlencoded']);
  if ($err) return [false, $err];
  $j = json_decode($resp, true);
  if ($status === 200 && !empty($j['status'])) return [true, null];
  return [false, 'Fonnte: ' . ($j['reason'] ?? $j['detail'] ?? substr((string) $resp, 0, 200))];
}

function http_post(string $url, string $body, array $headers): array {
  $ch = curl_init($url);
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $headers,
    CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 8]);
  $resp = curl_exec($ch);
  $err = $resp === false ? curl_error($ch) : null;
  $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  return [$status, $resp, $err];
}

// ================= EMAIL =================
function email_send(string $to, string $subject, string $html, string $text, string $purpose = 'otp'): array {
  if (dev_outbox("EMAIL $to | $subject | $text")) { log_message('email', 'dev', $to, $purpose, true); return [true, null]; }
  $from = setting('mail_from', 'create@langkahhafidz.autodigital.id');
  $fromName = setting('mail_from_name', 'Langkah Hafidz');
  $boundary = 'b' . bin2hex(random_bytes(8));
  $headers = [
    'From: ' . mime_word($fromName) . " <$from>", "Reply-To: $from", 'MIME-Version: 1.0',
    "Content-Type: multipart/alternative; boundary=\"$boundary\"", 'Date: ' . date('r'),
    'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . substr(strrchr($from, '@'), 1) . '>',
  ];
  $body = "--$boundary\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($text))
        . "--$boundary\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html))
        . "--$boundary--\r\n";

  $msgHeaders = 'To: ' . $to . "\r\nSubject: " . mime_word($subject) . "\r\n" . implode("\r\n", $headers);
  $err = null;
  if (setting('smtp_pass', '') !== '') {
    // SMTP dengan login (wajib untuk kirim ke Gmail dsb. dari hosting)
    [$ok, $err] = smtp_send($from, $to, $msgHeaders, $body);
    log_message('email', 'smtp', $to, $purpose, $ok, $err);
    if ($ok) return [true, null];
  } else {
    // Tanpa password: server mail lokal (cukup untuk kotak masuk di hosting ini sendiri)
    [$ok, $err] = smtp_send($from, $to, $msgHeaders, $body, 'localhost', 25, false);
    log_message('email', 'lokal', $to, $purpose, $ok, $err);
    if ($ok) return [true, null];
  }
  if (function_exists('mail')) {
    $ok = @mail($to, mime_word($subject), $body, implode("\r\n", $headers), '-f' . $from);
    log_message('email', 'mail', $to, $purpose, $ok, $ok ? null : 'mail() gagal');
    if ($ok) return [true, null];
  }
  return [false, $err ?: 'Email gagal dikirim'];
}

function mime_word(string $s): string { return preg_match('/[^\x20-\x7e]/', $s) ? '=?UTF-8?B?' . base64_encode($s) . '?=' : $s; }

function smtp_send(string $from, string $to, string $headers, string $body, ?string $host = null, ?int $port = null, bool $auth = true): array {
  $host = $host ?? setting('smtp_host', 'localhost'); $port = $port ?? (int) setting('smtp_port', 465);
  if (!function_exists('stream_socket_client')) return [false, 'Fungsi socket dimatikan di hosting'];
  // Nama server yang tidak terdaftar di DNS (mis. mail.<subdomain>) -> pakai server mail di hosting ini sendiri
  if ($host !== 'localhost' && !filter_var($host, FILTER_VALIDATE_IP) && gethostbyname($host) === $host) $host = 'localhost';
  $user = setting('smtp_user', $from); $pass = setting('smtp_pass', '');
  $fp = @stream_socket_client(($port === 465 ? 'ssl://' : 'tcp://') . "$host:$port", $en, $es, 10,
    STREAM_CLIENT_CONNECT, stream_context_create(['ssl' => ['verify_peer' => false, 'verify_peer_name' => false]]));
  if (!$fp) return [false, "SMTP tidak terhubung: $es"];
  stream_set_timeout($fp, 15);
  $read = function () use ($fp) { $out = ''; while (($l = fgets($fp, 515)) !== false) { $out .= $l; if (isset($l[3]) && $l[3] === ' ') break; } return $out; };
  $cmd = function (string $c, string $expect) use ($fp, $read) { fwrite($fp, $c . "\r\n"); $r = $read(); if (strpos($r, $expect) !== 0) throw new RuntimeException(trim($r)); return $r; };
  try {
    $r = $read(); if (strpos($r, '220') !== 0) throw new RuntimeException(trim($r));
    $ehlo = $cmd('EHLO langkahhafidz', '250');
    if ($auth && $port !== 465 && stripos($ehlo, 'STARTTLS') !== false) {
      $cmd('STARTTLS', '220');
      stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
      $cmd('EHLO langkahhafidz', '250');
    }
    if ($auth) { $cmd('AUTH LOGIN', '334'); $cmd(base64_encode($user), '334'); $cmd(base64_encode($pass), '235'); }
    $cmd("MAIL FROM:<$from>", '250'); $cmd("RCPT TO:<$to>", '25'); $cmd('DATA', '354');
    $data = preg_replace('/^\./m', '..', $headers . "\r\n\r\n" . $body);
    $cmd($data . "\r\n.", '250'); $cmd('QUIT', '221');
    fclose($fp);
    return [true, null];
  } catch (Throwable $e) { @fclose($fp); return [false, 'SMTP: ' . $e->getMessage()]; }
}

function otp_email_html(string $code, string $title = 'Kode Masuk Langkah Hafidz'): string {
  $c = htmlspecialchars($code);
  return '<!doctype html><html><body style="margin:0;background:#FBF7EF;font-family:Arial,sans-serif;color:#1F2A2E">'
    . '<div style="max-width:480px;margin:0 auto;padding:32px 24px">'
    . '<div style="background:#0F5D4E;color:#fff;border-radius:16px 16px 0 0;padding:20px 24px;font-size:20px;font-weight:bold">Langkah Hafidz</div>'
    . '<div style="background:#fff;border-radius:0 0 16px 16px;padding:24px">'
    . '<p style="font-size:17px;margin:0 0 12px">' . htmlspecialchars($title) . '</p>'
    . '<div style="font-size:36px;letter-spacing:10px;font-weight:bold;color:#0F5D4E;background:#E6F2EC;border-radius:12px;padding:16px;text-align:center">' . $c . '</div>'
    . '<p style="font-size:15px;line-height:1.5;margin:16px 0 0">Ketik kode ini di aplikasi. Berlaku 10 menit.<br>Jangan berikan kode ini kepada siapa pun.</p>'
    . '<p style="font-size:13px;color:#6b7478;margin:16px 0 0">Kalau Anda tidak sedang masuk ke Langkah Hafidz, abaikan email ini.</p>'
    . '</div></div></body></html>';
}
