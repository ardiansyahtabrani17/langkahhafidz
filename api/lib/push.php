<?php
// Web Push tanpa isi (payload kosong) + VAPID. Isi notifikasi diambil service worker dari API saat push datang,
// jadi tidak perlu enkripsi payload dan tidak perlu library tambahan.

function b64u(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }

/** Kunci VAPID dibuat otomatis sekali, disimpan di settings (kunci privat terenkripsi). */
function vapid_keys(): array {
  $pub = (string) setting('vapid_public', '');
  $priv = (string) setting('vapid_private', '');
  if ($pub !== '' && $priv !== '') return [$pub, $priv];
  $k = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
  if (!$k) throw new RuntimeException('Gagal membuat kunci VAPID');
  openssl_pkey_export($k, $pem);
  $d = openssl_pkey_get_details($k)['ec'];
  $pub = b64u("\x04" . str_pad($d['x'], 32, "\0", STR_PAD_LEFT) . str_pad($d['y'], 32, "\0", STR_PAD_LEFT));
  q("INSERT INTO settings (k, v, updated_at) VALUES ('vapid_public', ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [$pub, now()]);
  q("INSERT INTO settings (k, v, updated_at) VALUES ('vapid_private', ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [lh_encrypt($pem), now()]);
  return [$pub, $pem];
}

/** Tanda tangan DER (ECDSA) -> r||s 64 byte untuk JWT ES256. */
function der_ke_raw(string $der): string {
  $pos = 2; if (ord($der[1]) & 0x80) $pos += ord($der[1]) & 0x7f;
  $ambil = function () use ($der, &$pos) { $pos++; $len = ord($der[$pos]); $pos++; $v = substr($der, $pos, $len); $pos += $len; return $v; };
  $r = ltrim($ambil(), "\0"); $s = ltrim($ambil(), "\0");
  return str_pad($r, 32, "\0", STR_PAD_LEFT) . str_pad($s, 32, "\0", STR_PAD_LEFT);
}

function vapid_jwt(string $endpoint, string $pem): string {
  $p = parse_url($endpoint);
  $aud = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
  $h = b64u(json_encode(['typ' => 'JWT', 'alg' => 'ES256']));
  $c = b64u(json_encode(['aud' => $aud, 'exp' => time() + 12 * 3600, 'sub' => 'mailto:' . setting('mail_from', 'create@langkahhafidz.autodigital.id')]));
  openssl_sign("$h.$c", $der, openssl_pkey_get_private($pem), OPENSSL_ALGO_SHA256);
  return "$h.$c." . b64u(der_ke_raw($der));
}

/** Kirim satu push kosong. Mengembalikan kode HTTP (201 = terkirim, 404/410 = langganan sudah mati). */
function push_kirim(string $endpoint): int {
  [$pub, $pem] = vapid_keys();
  if (cfg('dev_outbox')) { dev_outbox("PUSH $endpoint"); return 201; }
  $ch = curl_init($endpoint);
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '', CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => ['TTL: 43200', 'Urgency: normal', 'Content-Length: 0', 'Authorization: vapid t=' . vapid_jwt($endpoint, $pem) . ', k=' . $pub]]);
  curl_exec($ch);
  $kode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  return $kode;
}

/** Isi notifikasi untuk satu anggota: dirangkum dari semua profil (dewasa + anak). */
function isi_pengingat(int $memberId): array {
  $prof = q('SELECT id, kind, name FROM profiles WHERE member_id = ? ORDER BY kind, id', [$memberId])->fetchAll();
  $bagian = [];
  $totalJatuh = 0;
  foreach ($prof as $p) {
    $jatuh = (int) row('SELECT COUNT(*) n FROM hafalan WHERE profile_id = ? AND next_review <= CURDATE()', [$p['id']])['n'];
    $sudah = (int) (row('SELECT hafal_baru + murajaah n FROM aktivitas WHERE profile_id = ? AND tanggal = CURDATE()', [$p['id']])['n'] ?? 0);
    if ($sudah > 0 && $jatuh === 0) continue;
    $totalJatuh += $jatuh;
    $nama = $p['kind'] === 'anak' ? $p['name'] : 'Anda';
    $bagian[] = $jatuh ? "$nama: $jatuh muraja'ah" : "$nama: hafalan baru menunggu";
  }
  if (!$bagian) return ['kirim' => false, 'judul' => 'Langkah Hafidz', 'isi' => 'Alhamdulillah, hafalan hari ini sudah beres.'];
  return [
    'kirim' => true,
    'judul' => $totalJatuh ? "Waktunya muraja'ah 🌙" : 'Waktunya hafalan 🌙',
    'isi' => implode(' · ', $bagian) . '. Yuk, 20 menit saja.',
  ];
}
