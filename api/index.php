<?php
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/channels.php';
require __DIR__ . '/lib/scalev.php';
require __DIR__ . '/lib/push.php';
require __DIR__ . '/lib/followup.php';

date_default_timezone_set('Asia/Jakarta');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');

$route = trim((string) ($_GET['r'] ?? ''), '/');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// Permintaan yang mengubah data hanya dari halaman kita sendiri (perlindungan CSRF sederhana).
if ($method === 'POST' && $route !== 'webhook/scalev') {
  $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
  $host = $_SERVER['HTTP_HOST'] ?? '';
  $oh = parse_url($origin, PHP_URL_HOST) . (parse_url($origin, PHP_URL_PORT) ? ':' . parse_url($origin, PHP_URL_PORT) : '');
  if ($origin !== '' && strtolower($oh) !== strtolower($host)) fail('Asal permintaan tidak dikenal.', 403);
  if (($_SERVER['HTTP_X_LH'] ?? '') !== '1') fail('Permintaan tidak valid.', 403);
}

const OTP_TTL = 600;        // 10 menit
const OTP_RESEND = 60;      // jeda kirim ulang
const OTP_MAX_TRY = 5;

function otp_hash(string $ident, string $code): string { return hash_hmac('sha256', $ident . '|' . $code, lh_key()); }

function otp_issue(string $purpose, string $ident, ?int $memberId, ?string $adminEmail): array {
  $last = row('SELECT created_at FROM otp_codes WHERE identifier = ? AND purpose = ? ORDER BY id DESC LIMIT 1', [$ident, $purpose]);
  if ($last && strtotime($last['created_at']) > time() - OTP_RESEND) {
    fail('Tunggu sebentar sebelum minta kode lagi.', 429, ['resend_in' => OTP_RESEND - (time() - strtotime($last['created_at']))]);
  }
  if (!rate_hit("otp:$ident", 6, 3600)) fail('Terlalu sering meminta kode. Coba lagi 1 jam lagi.', 429);
  if (!rate_hit('otpip:' . client_ip(), 30, 3600)) fail('Terlalu banyak permintaan dari jaringan ini. Coba lagi nanti.', 429);
  $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
  q('UPDATE otp_codes SET used_at = ? WHERE identifier = ? AND purpose = ? AND used_at IS NULL', [now(), $ident, $purpose]);
  q('INSERT INTO otp_codes (member_id, admin_email, purpose, identifier, code_hash, expires_at, ip, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [$memberId, $adminEmail, $purpose, $ident, otp_hash($ident, $code), date('Y-m-d H:i:s', time() + OTP_TTL), client_ip(), now()]);
  return [(int) db()->lastInsertId(), $code];
}

function otp_check(string $purpose, string $ident, string $code): array {
  $o = row('SELECT * FROM otp_codes WHERE identifier = ? AND purpose = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1', [$ident, $purpose]);
  if (!$o || strtotime($o['expires_at']) < time()) fail('Kode sudah tidak berlaku. Minta kode baru ya.', 400, ['expired' => true]);
  if ((int) $o['attempts'] >= OTP_MAX_TRY) fail('Terlalu banyak salah. Minta kode baru ya.', 400, ['expired' => true]);
  if (!hash_equals($o['code_hash'], otp_hash($ident, $code))) {
    q('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?', [$o['id']]);
    $left = OTP_MAX_TRY - (int) $o['attempts'] - 1;
    fail($left > 0 ? "Kode belum cocok. Sisa $left kali coba." : 'Terlalu banyak salah. Minta kode baru ya.', 400, ['expired' => $left <= 0]);
  }
  q('UPDATE otp_codes SET used_at = ? WHERE id = ?', [now(), $o['id']]);
  return $o;
}


// ---------- Hafalan ----------
const JEDA_MURAJAAH = [1, 3, 7, 14, 30]; // hari, sesuai Metode 5 Langkah (Jaga)

function profil_aktif(array $m, ?int $minta = null): int {
  if (!empty($m['_hp_anak'])) {
    // HP anak: selalu terkunci ke profil anak yang disambungkan
    if (!$m['plan_family']) fail('Mode Anak ada di Paket Keluarga.', 402, ['locked' => 'keluarga']);
    return (int) $m['_hp_anak'];
  }
  $minta = $minta ?? (int) ($_SERVER['HTTP_X_PROFIL'] ?? 0);
  if ($minta > 0) {
    $p = row('SELECT id, kind FROM profiles WHERE id = ? AND member_id = ?', [$minta, $m['id']]);
    if ($p) {
      if ($p['kind'] === 'anak' && !$m['plan_family']) fail('Mode Anak ada di Paket Keluarga.', 402, ['locked' => 'keluarga']);
      return (int) $p['id'];
    }
  }
  $p = row("SELECT id FROM profiles WHERE member_id = ? AND kind = 'dewasa' ORDER BY id LIMIT 1", [$m['id']]);
  if ($p) return (int) $p['id'];
  q("INSERT INTO profiles (member_id, kind, name, created_at) VALUES (?, 'dewasa', ?, ?)", [$m['id'], $m['name'] ?: 'Saya', now()]);
  return (int) db()->lastInsertId();
}
function catat_setoran(int $pid, int $surah, int $langkah, string $jenis, string $hasil, $cek): void {
  $skor = is_array($cek) && isset($cek['skor']) ? max(0, min(100, (int) $cek['skor'])) : null;
  $salah = is_array($cek) && isset($cek['salah']) ? max(0, min(999, (int) $cek['salah'])) : null;
  $detail = is_array($cek) && isset($cek['detail']) ? mb_substr((string) $cek['detail'], 0, 255) : null;
  q('INSERT INTO setoran (profile_id, surah, langkah, jenis, hasil, skor, salah, detail, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [$pid, $surah, $langkah, $jenis, $hasil === 'lancar' ? 'lancar' : 'ragu', $skor, $salah, $detail, now()]);
}
function cek_surah(array $m, int $surah): void {
  if ($surah < 1 || $surah > 114) fail('Surat tidak dikenal.');
  if ($surah < 78 && !$m['plan_juz29']) fail('Hafalan Juz 1–29 ada di paket Upgrade.', 402, ['locked' => 'juz29']);
}
function catat_aktivitas(int $pid, int $detik, int $baru, int $mur): void {
  $detik = max(0, min($detik, 4 * 3600));
  q('INSERT INTO aktivitas (profile_id, tanggal, detik, hafal_baru, murajaah) VALUES (?, CURDATE(), ?, ?, ?)
     ON DUPLICATE KEY UPDATE detik = detik + VALUES(detik), hafal_baru = hafal_baru + VALUES(hafal_baru), murajaah = murajaah + VALUES(murajaah)',
    [$pid, $detik, $baru, $mur]);
}
function hitung_beruntun(int $pid): int {
  $hari = q('SELECT tanggal FROM aktivitas WHERE profile_id = ? AND (hafal_baru + murajaah) > 0 ORDER BY tanggal DESC LIMIT 400', [$pid])->fetchAll(PDO::FETCH_COLUMN);
  if (!$hari) return 0;
  $d = new DateTime('today');
  if ($hari[0] !== $d->format('Y-m-d')) $d->modify('-1 day'); // belum setor hari ini: hitung sampai kemarin
  $n = 0;
  foreach ($hari as $t) { if ($t === $d->format('Y-m-d')) { $n++; $d->modify('-1 day'); } elseif ($t < $d->format('Y-m-d')) break; }
  return $n;
}
function hafalan_state(int $pid): array {
  return [
    'items' => array_map(fn($r) => ['surah' => (int) $r['surah'], 'langkah' => (int) $r['langkah'], 'tahap' => (int) $r['tahap'],
      'kurang' => (bool) $r['kurang'], 'next' => $r['next_review'], 'last' => $r['last_review']],
      q('SELECT surah, langkah, tahap, kurang, next_review, last_review FROM hafalan WHERE profile_id = ?', [$pid])->fetchAll()),
    'beruntun' => hitung_beruntun($pid),
    'hari_ini' => (int) (row('SELECT detik FROM aktivitas WHERE profile_id = ? AND tanggal = CURDATE()', [$pid])['detik'] ?? 0),
    'tanggal' => date('Y-m-d'),
    'bintang' => (int) (row('SELECT COALESCE(SUM(hafal_baru * 10 + murajaah * 5 + bintang_bonus), 0) b FROM aktivitas WHERE profile_id = ?', [$pid])['b'] ?? 0),
    'petualangan' => row('SELECT kuis, murottal FROM aktivitas WHERE profile_id = ? AND tanggal = CURDATE()', [$pid]) ?: ['kuis' => 0, 'murottal' => 0],
    'profil' => $pid,
  ];
}

// Kode masuk yang dibuat admin (dikirim manual oleh admin, mis. lewat WA pribadi)
const KODE_ADMIN_TTL = 900; // 15 menit
function kode_admin_aktif(int $memberId): ?array {
  return row("SELECT * FROM otp_codes WHERE purpose = 'admin' AND identifier = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1", ['m:' . $memberId, now()]);
}

function parse_identifier(string $raw): array {
  $raw = trim($raw);
  if (str_contains($raw, '@')) { $e = norm_email($raw); if (!$e) fail('Alamat email belum benar.'); return ['email', $e]; }
  $p = norm_phone($raw); if (!$p) fail('Nomor WhatsApp belum benar. Contoh: 0812 3456 7890');
  return ['phone', $p];
}

try {
switch ("$method $route") {

  // ================= ANGGOTA =================
  case 'POST auth/request': {
    [$type, $ident] = parse_identifier((string) (body()['identifier'] ?? ''));
    $m = row("SELECT * FROM members WHERE $type = ?", [$ident]);
    if (!$m) fail($type === 'phone'
      ? 'Nomor ini belum terdaftar. Pakai nomor WhatsApp yang sama saat membeli, atau coba dengan email.'
      : 'Email ini belum terdaftar. Pakai email yang sama saat membeli, atau coba dengan nomor WhatsApp.', 404, ['not_member' => true]);
    if ($m['status'] !== 'active') fail('Akun ini sedang tidak aktif. Hubungi admin ya.', 403);
    if ($ka = kode_admin_aktif((int) $m['id'])) {
      lh_json(['ok' => true, 'sent_to' => [], 'kode_admin' => true, 'resend_in' => OTP_RESEND, 'expires_in' => max(0, strtotime($ka['expires_at']) - time())]);
    }
    [$otpId, $code] = otp_issue('member', $ident, (int) $m['id'], null);

    $sent = []; $errors = [];
    if ($type === 'phone') {
      [$ok, $prov, $err] = wa_send_otp($m['phone'], $code);
      if ($ok) $sent[] = 'WhatsApp ' . mask_phone($m['phone']); else $errors[] = $err;
    }
    // Email selalu ikut dikirim bila tersedia (cadangan bila WA tidak masuk).
    if ($m['email']) {
      [$ok, $err] = email_send($m['email'], 'Kode masuk Langkah Hafidz: ' . $code, otp_email_html($code), otp_text($code));
      if ($ok) $sent[] = 'email ' . mask_email($m['email']); else $errors[] = $err;
    }
    q('UPDATE otp_codes SET channels = ? WHERE id = ?', [implode(',', array_map(fn($s) => explode(' ', $s)[0], $sent)), $otpId]);
    if (!$sent) fail('Kode belum berhasil dikirim. Coba lagi sebentar, atau hubungi admin.', 502, cfg('debug') ? ['detail' => $errors] : []);
    lh_json(['ok' => true, 'sent_to' => $sent, 'resend_in' => OTP_RESEND, 'expires_in' => OTP_TTL]);
  }

  case 'POST auth/verify': {
    [$type, $ident] = parse_identifier((string) (body()['identifier'] ?? ''));
    $code = preg_replace('/\D/', '', (string) (body()['code'] ?? ''));
    if (strlen($code) !== 6) fail('Kode terdiri dari 6 angka.');
    if (!rate_hit('verify:' . client_ip(), 40, 3600)) fail('Terlalu banyak percobaan. Coba lagi nanti.', 429);
    $calon = row("SELECT id FROM members WHERE $type = ?", [$ident]);
    $o = ($calon && kode_admin_aktif((int) $calon['id'])) ? otp_check('admin', 'm:' . $calon['id'], $code) : otp_check('member', $ident, $code);
    $m = row('SELECT * FROM members WHERE id = ?', [$o['member_id']]);
    if (!$m || $m['status'] !== 'active') fail('Akun tidak aktif.', 403);
    // 1 akun = 1 perangkat: perangkat lain otomatis keluar
    q("UPDATE sessions SET ended = 'perangkat_lain', expires_at = DATE_ADD(NOW(), INTERVAL 30 DAY) WHERE member_id = ? AND is_admin = 0 AND profile_id IS NULL AND ended IS NULL", [$m['id']]);
    q('DELETE FROM push_subs WHERE member_id = ?', [$m['id']]);
    session_create((int) $m['id']);
    q('UPDATE members SET last_login_at = ? WHERE id = ?', [now(), $m['id']]);
    if (!row('SELECT id FROM profiles WHERE member_id = ? LIMIT 1', [$m['id']])) {
      q("INSERT INTO profiles (member_id, kind, name, created_at) VALUES (?, 'dewasa', ?, ?)", [$m['id'], $m['name'] ?: 'Saya', now()]);
    }
    lh_json(['ok' => true, 'member' => member_public($m)]);
  }

  case 'GET me': {
    $m = require_member();
    $profiles = q('SELECT id, kind, name, umur, avatar FROM profiles WHERE member_id = ? ORDER BY id', [$m['id']])->fetchAll();
    if ($m['_hp_anak']) $profiles = array_values(array_filter($profiles, fn($p) => (int) $p['id'] === $m['_hp_anak']));
    lh_json(['ok' => true, 'member' => member_public($m), 'profiles' => $profiles, 'hp_anak' => $m['_hp_anak'] ?: null]);
  }

  case 'POST me/mode': {
    $m = require_member(); ortu_saja($m);
    $mode = body()['mode'] ?? '';
    if (!in_array($mode, ['dewasa', 'anak'], true)) fail('Mode tidak dikenal.');
    if ($mode === 'anak' && !$m['plan_family']) fail('Mode Anak ada di Paket Keluarga.', 402, ['locked' => 'keluarga']);
    q('UPDATE members SET mode = ?, updated_at = ? WHERE id = ?', [$mode, now(), $m['id']]);
    lh_json(['ok' => true]);
  }

  case 'POST me/name': {
    ortu_saja(require_member());
    $m = require_member();
    $name = trim(mb_substr((string) (body()['name'] ?? ''), 0, 60));
    if ($name === '') fail('Nama belum diisi.');
    q('UPDATE members SET name = ?, updated_at = ? WHERE id = ?', [$name, now(), $m['id']]);
    q("UPDATE profiles SET name = ? WHERE member_id = ? AND kind = 'dewasa' ORDER BY id LIMIT 1", [$name, $m['id']]);
    lh_json(['ok' => true]);
  }

  case 'POST auth/logout':
    session_destroy_current(false);
    lh_json(['ok' => true]);


  // ================= HAFALAN =================
  case 'GET hafalan': {
    $m = require_member();
    lh_json(['ok' => true] + hafalan_state(profil_aktif($m)));
  }

  case 'POST hafalan/selesai': {
    $m = require_member(); $pid = profil_aktif($m); $b = body();
    $surah = (int) ($b['surah'] ?? 0); $langkah = (int) ($b['langkah'] ?? -1);
    cek_surah($m, $surah); if ($langkah < 0 || $langkah > 400) fail('Langkah tidak dikenal.');
    $ragu = ($b['hasil'] ?? '') === 'ragu';
    $next = date('Y-m-d', strtotime('+' . JEDA_MURAJAAH[0] . ' day'));
    $ada = row('SELECT id FROM hafalan WHERE profile_id = ? AND surah = ? AND langkah = ?', [$pid, $surah, $langkah]);
    if ($ada) q('UPDATE hafalan SET tahap = 0, kurang = ?, next_review = ?, last_review = CURDATE(), updated_at = ? WHERE id = ?', [$ragu ? 1 : 0, $next, now(), $ada['id']]);
    else q('INSERT INTO hafalan (profile_id, surah, langkah, tahap, kurang, next_review, last_review, learned_at, updated_at) VALUES (?,?,?,0,?,?,CURDATE(),?,?)',
      [$pid, $surah, $langkah, $ragu ? 1 : 0, $next, now(), now()]);
    catat_aktivitas($pid, (int) ($b['detik'] ?? 0), $ada ? 0 : 1, 0);
    catat_setoran($pid, $surah, $langkah, 'hafal', $ragu ? 'ragu' : 'lancar', $b['cek'] ?? null);
    lh_json(['ok' => true, 'next' => $next] + hafalan_state($pid));
  }

  case 'POST hafalan/murajaah': {
    $m = require_member(); $pid = profil_aktif($m); $b = body();
    $surah = (int) ($b['surah'] ?? 0); $langkah = (int) ($b['langkah'] ?? -1);
    cek_surah($m, $surah);
    $h = row('SELECT * FROM hafalan WHERE profile_id = ? AND surah = ? AND langkah = ?', [$pid, $surah, $langkah]) ?: fail('Bagian ini belum dihafal.');
    if (($b['hasil'] ?? '') === 'lancar') {
      $tahap = min((int) $h['tahap'] + 1, count(JEDA_MURAJAAH) - 1);
      $jeda = JEDA_MURAJAAH[$tahap]; $kurang = 0;
    } else { $tahap = max(0, (int) $h['tahap'] - 1); $jeda = 1; $kurang = 1; }
    $next = date('Y-m-d', strtotime("+$jeda day"));
    q('UPDATE hafalan SET tahap = ?, kurang = ?, next_review = ?, last_review = CURDATE(), jumlah_ulang = jumlah_ulang + 1, updated_at = ? WHERE id = ?', [$tahap, $kurang, $next, now(), $h['id']]);
    catat_aktivitas($pid, (int) ($b['detik'] ?? 0), 0, 1);
    catat_setoran($pid, $surah, $langkah, 'murajaah', ($b['hasil'] ?? '') === 'lancar' ? 'lancar' : 'ragu', $b['cek'] ?? null);
    lh_json(['ok' => true, 'next' => $next] + hafalan_state($pid));
  }

  case 'POST aktivitas': {
    $m = require_member();
    catat_aktivitas(profil_aktif($m), (int) (body()['detik'] ?? 0), 0, 0);
    lh_json(['ok' => true]);
  }


  // ================= PROFIL KELUARGA =================
  case 'GET profil': {
    $m = require_member(); ortu_saja($m); profil_aktif($m, 0);
    lh_json(['ok' => true, 'keluarga' => (bool) $m['plan_family'],
      'profil' => q('SELECT id, kind, name, umur, avatar FROM profiles WHERE member_id = ? ORDER BY kind, id', [$m['id']])->fetchAll()]);
  }

  case 'POST profil/simpan': {
    $m = require_member(); ortu_saja($m); $b = body();
    if (!$m['plan_family']) fail('Profil anak ada di Paket Keluarga.', 402, ['locked' => 'keluarga']);
    $nama = trim(mb_substr((string) ($b['nama'] ?? ''), 0, 40)); if ($nama === '') fail('Nama anak belum diisi.');
    $umur = isset($b['umur']) && $b['umur'] !== '' ? max(2, min(17, (int) $b['umur'])) : null;
    $avatar = in_array($b['avatar'] ?? '', ['putra', 'putri', 'balita-putra', 'balita-putri'], true) ? $b['avatar'] : 'putra';
    $id = (int) ($b['id'] ?? 0);
    if ($id) {
      row("SELECT id FROM profiles WHERE id = ? AND member_id = ? AND kind = 'anak'", [$id, $m['id']]) ?: fail('Profil tidak ditemukan.');
      q('UPDATE profiles SET name = ?, umur = ?, avatar = ? WHERE id = ?', [$nama, $umur, $avatar, $id]);
    } else {
      if ((int) row("SELECT COUNT(*) n FROM profiles WHERE member_id = ? AND kind = 'anak'", [$m['id']])['n'] >= 5) fail('Maksimal 5 profil anak.');
      q("INSERT INTO profiles (member_id, kind, name, umur, avatar, created_at) VALUES (?, 'anak', ?, ?, ?, ?)", [$m['id'], $nama, $umur, $avatar, now()]);
      $id = (int) db()->lastInsertId();
    }
    lh_json(['ok' => true, 'id' => $id]);
  }

  case 'POST profil/hapus': {
    $m = require_member(); ortu_saja($m);
    $id = (int) (body()['id'] ?? 0);
    row("SELECT id FROM profiles WHERE id = ? AND member_id = ? AND kind = 'anak'", [$id, $m['id']]) ?: fail('Profil tidak ditemukan.');
    q("UPDATE sessions SET ended = 'anak_pindah' WHERE profile_id = ? AND ended IS NULL", [$id]);
    foreach (['hafalan', 'aktivitas', 'setoran'] as $t) q("DELETE FROM $t WHERE profile_id = ?", [$id]);
    q('DELETE FROM profiles WHERE id = ?', [$id]);
    lh_json(['ok' => true]);
  }

  // ---------- Sambungkan HP anak ----------
  case 'GET profil/hp': {
    $m = require_member(); ortu_saja($m);
    $rows = q("SELECT profile_id, MAX(last_seen_at) t FROM sessions WHERE member_id = ? AND profile_id IS NOT NULL AND ended IS NULL AND expires_at > NOW() GROUP BY profile_id", [$m['id']])->fetchAll();
    lh_json(['ok' => true, 'hp' => array_column($rows, 't', 'profile_id')]);
  }

  case 'POST profil/sambung': {
    $m = require_member(); ortu_saja($m);
    if (!$m['plan_family']) fail('HP anak ada di Paket Keluarga.', 402, ['locked' => 'keluarga']);
    $pid = (int) (body()['profil'] ?? 0);
    row("SELECT id FROM profiles WHERE id = ? AND member_id = ? AND kind = 'anak'", [$pid, $m['id']]) ?: fail('Profil anak tidak ditemukan.');
    if (!rate_hit('sambung:' . $m['id'], 20, 3600)) fail('Terlalu sering membuat kode. Coba lagi nanti.', 429);
    q('UPDATE pair_codes SET used_at = NOW() WHERE profile_id = ? AND used_at IS NULL', [$pid]);
    do { $kode = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT); }
    while (row('SELECT id FROM pair_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > NOW()', [hash('sha256', $kode)]));
    q('INSERT INTO pair_codes (member_id, profile_id, code_hash, expires_at, created_at) VALUES (?,?,?,?,?)',
      [$m['id'], $pid, hash('sha256', $kode), date('Y-m-d H:i:s', time() + 600), now()]);
    lh_json(['ok' => true, 'kode' => $kode, 'berlaku_menit' => 10]);
  }

  case 'POST profil/lepas': {
    $m = require_member(); ortu_saja($m);
    $pid = (int) (body()['profil'] ?? 0);
    row("SELECT id FROM profiles WHERE id = ? AND member_id = ? AND kind = 'anak'", [$pid, $m['id']]) ?: fail('Profil anak tidak ditemukan.');
    q("UPDATE sessions SET ended = 'anak_pindah' WHERE profile_id = ? AND ended IS NULL", [$pid]);
    lh_json(['ok' => true]);
  }

  case 'POST auth/anak': {
    $kode = preg_replace('/\D/', '', (string) (body()['kode'] ?? ''));
    if (strlen($kode) !== 6) fail('Kode terdiri dari 6 angka.');
    if (!rate_hit('anak:' . client_ip(), 15, 3600)) fail('Terlalu banyak percobaan. Coba lagi nanti.', 429);
    $pc = row('SELECT * FROM pair_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > NOW() ORDER BY id DESC LIMIT 1', [hash('sha256', $kode)]);
    if (!$pc) fail('Kodenya salah atau sudah kedaluwarsa. Minta kode baru dari HP orang tua.');
    $m = row('SELECT * FROM members WHERE id = ?', [$pc['member_id']]);
    $p = row("SELECT id, kind, name, umur, avatar FROM profiles WHERE id = ? AND member_id = ? AND kind = 'anak'", [$pc['profile_id'], $pc['member_id']]);
    if (!$m || $m['status'] !== 'active' || !$m['plan_family'] || !$p) fail('Profil anak ini tidak bisa disambungkan.');
    q('UPDATE pair_codes SET used_at = NOW() WHERE id = ?', [$pc['id']]);
    // 1 HP per profil anak: HP lama profil ini otomatis keluar
    q("UPDATE sessions SET ended = 'anak_pindah', expires_at = DATE_ADD(NOW(), INTERVAL 30 DAY) WHERE profile_id = ? AND ended IS NULL", [$p['id']]);
    session_create((int) $m['id'], false, null, (int) $p['id']);
    $m['_hp_anak'] = (int) $p['id'];
    lh_json(['ok' => true, 'member' => member_public($m), 'profil' => $p, 'hp_anak' => (int) $p['id']]);
  }

  case 'GET laporan': {
    $m = require_member(); ortu_saja($m);
    $pid = profil_aktif($m, (int) ($_GET['profil'] ?? 0));
    $p = row('SELECT id, kind, name, umur, avatar FROM profiles WHERE id = ?', [$pid]);
    lh_json(['ok' => true, 'profil' => $p] + hafalan_state($pid) + [
      'harian' => q('SELECT tanggal, detik, hafal_baru, murajaah FROM aktivitas WHERE profile_id = ? AND tanggal > DATE_SUB(CURDATE(), INTERVAL 7 DAY) ORDER BY tanggal', [$pid])->fetchAll(),
      'setoran' => q('SELECT surah, langkah, jenis, hasil, skor, salah, detail, created_at FROM setoran WHERE profile_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 7 DAY) ORDER BY id DESC LIMIT 200', [$pid])->fetchAll(),
    ]);
  }


  // ================= PENGINGAT HARIAN (web push) =================
  case 'GET pengingat/status': {
    $m = require_member();
    $ep = (string) ($_GET['ep'] ?? '');
    $s = $ep !== '' ? row('SELECT jam, aktif FROM push_subs WHERE endpoint_hash = ? AND member_id = ?', [hash('sha256', $ep), $m['id']]) : null;
    lh_json(['ok' => true, 'aktif' => $s ? (bool) $s['aktif'] : false, 'jam' => $s['jam'] ?? '20:00']);
  }

  case 'POST pengingat/simpan': {
    $m = require_member(); $b = body();
    $sub = $b['subscription'] ?? [];
    $ep = (string) ($sub['endpoint'] ?? '');
    if (!preg_match('#^https://[^\s]+$#', $ep) || strlen($ep) > 600) fail('Langganan notifikasi tidak valid.');
    $jam = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string) ($b['jam'] ?? '')) ? $b['jam'] : '20:00';
    $aktif = !isset($b['aktif']) || $b['aktif'] ? 1 : 0;
    q('INSERT INTO push_subs (member_id, endpoint, endpoint_hash, jam, aktif, user_agent, created_at) VALUES (?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE member_id = VALUES(member_id), jam = VALUES(jam), aktif = VALUES(aktif), gagal = 0',
      [$m['id'], $ep, hash('sha256', $ep), $jam, $aktif, substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 255), now()]);
    lh_json(['ok' => true, 'jam' => $jam, 'aktif' => (bool) $aktif]);
  }

  case 'POST pengingat/tes': {
    $m = require_member();
    $ep = (string) (body()['endpoint'] ?? '');
    $s = row('SELECT * FROM push_subs WHERE endpoint_hash = ? AND member_id = ?', [hash('sha256', $ep), $m['id']]) ?: fail('Aktifkan pengingat dulu.');
    if (!rate_hit('pushtes:' . $m['id'], 5, 3600)) fail('Terlalu sering mencoba.', 429);
    $kode = push_kirim($s['endpoint']);
    lh_json(['ok' => $kode >= 200 && $kode < 300, 'kode' => $kode]);
  }

  case 'GET pengingat/isi': {
    // dipanggil service worker saat notifikasi masuk
    $s = session_current(false);
    if (!$s) lh_json(['ok' => true, 'judul' => 'Langkah Hafidz', 'isi' => "Waktunya hafalan & muraja'ah. Yuk, 5 menit saja."]);
    lh_json(['ok' => true] + isi_pengingat((int) $s['member_id']));
  }

  // ================= PETUALANGAN SERU (Mode Anak) =================
  case 'POST anak/bintang': {
    $m = require_member(); $pid = profil_aktif($m);
    $jenis = (string) (body()['jenis'] ?? '');
    $aturan = ['kuis' => [5, 5], 'murottal' => [3, 3]]; // [bintang, batas per hari]
    if (!isset($aturan[$jenis])) fail('Jenis tidak dikenal.');
    [$bintang, $batas] = $aturan[$jenis];
    $hari = row('SELECT kuis, murottal FROM aktivitas WHERE profile_id = ? AND tanggal = CURDATE()', [$pid]) ?: ['kuis' => 0, 'murottal' => 0];
    if ((int) $hari[$jenis] >= $batas) lh_json(['ok' => true, 'dapat' => 0, 'pesan' => 'Bintang hari ini untuk permainan ini sudah penuh. Besok lagi ya!'] + hafalan_state($pid));
    q("INSERT INTO aktivitas (profile_id, tanggal, bintang_bonus, $jenis) VALUES (?, CURDATE(), ?, 1)
       ON DUPLICATE KEY UPDATE bintang_bonus = bintang_bonus + VALUES(bintang_bonus), $jenis = $jenis + 1", [$pid, $bintang]);
    lh_json(['ok' => true, 'dapat' => $bintang] + hafalan_state($pid));
  }

  // ================= ADMIN =================
  case 'POST admin/auth/request': {
    $email = norm_email((string) (body()['email'] ?? ''));
    $allowed = array_map('strtolower', (array) cfg('admin_emails', []));
    // Jawaban sama untuk email terdaftar maupun tidak, supaya daftar admin tidak bisa ditebak.
    if ($email && in_array($email, $allowed, true)) {
      [, $code] = otp_issue('admin', $email, null, $email);
      email_send($email, 'Kode masuk Panel Admin: ' . $code, otp_email_html($code, 'Kode Masuk Panel Admin'), "Kode masuk Panel Admin Langkah Hafidz: $code (berlaku 10 menit)", 'admin');
    } elseif (!rate_hit('admfake:' . client_ip(), 10, 3600)) fail('Terlalu banyak permintaan.', 429);
    lh_json(['ok' => true, 'message' => 'Kalau email ini terdaftar sebagai admin, kode sudah dikirim.']);
  }

  case 'POST admin/auth/verify': {
    $email = norm_email((string) (body()['email'] ?? '')) ?: fail('Email belum benar.');
    $code = preg_replace('/\D/', '', (string) (body()['code'] ?? ''));
    if (!rate_hit('admverify:' . client_ip(), 20, 3600)) fail('Terlalu banyak percobaan.', 429);
    otp_check('admin', $email, $code);
    session_create(0, true, $email);
    lh_json(['ok' => true]);
  }

  case 'POST admin/logout':
    session_destroy_current(true);
    lh_json(['ok' => true]);

  case 'GET admin/me': {
    $s = require_admin();
    lh_json(['ok' => true, 'email' => $s['admin_email']]);
  }

  case 'GET admin/stats': {
    require_admin();
    $c = fn($sql) => (int) row($sql)['n'];
    lh_json(['ok' => true, 'stats' => [
      'members' => $c('SELECT COUNT(*) n FROM members'),
      'juz30' => $c('SELECT COUNT(*) n FROM members WHERE plan_main = 1'),
      'juz1_29' => $c('SELECT COUNT(*) n FROM members WHERE plan_juz29 = 1'),
      'keluarga' => $c('SELECT COUNT(*) n FROM members WHERE plan_family = 1'),
      'login_7d' => $c("SELECT COUNT(*) n FROM members WHERE last_login_at > DATE_SUB(NOW(), INTERVAL 7 DAY)"),
      'never_login' => $c('SELECT COUNT(*) n FROM members WHERE last_login_at IS NULL'),
      'msg_fail_24h' => $c("SELECT COUNT(*) n FROM message_log WHERE ok = 0 AND created_at > DATE_SUB(NOW(), INTERVAL 1 DAY)"),
    ], 'wa' => wa_status(), 'email_smtp' => setting('smtp_pass', '') !== '']);
  }

  case 'GET admin/members': {
    require_admin();
    $qs = trim((string) ($_GET['q'] ?? ''));
    $page = max(1, (int) ($_GET['page'] ?? 1)); $per = 50;
    $where = ''; $p = [];
    if ($qs !== '') {
      $where = 'WHERE name LIKE ? OR email LIKE ? OR phone LIKE ?';
      $like = '%' . $qs . '%'; $ph = norm_phone($qs);
      $p = [$like, $like, $ph ? '%' . $ph . '%' : $like];
    }
    $total = (int) row("SELECT COUNT(*) n FROM members $where", $p)['n'];
    $rows = q("SELECT id, name, phone, email, plan_main, plan_juz29, plan_family, mode, status, source, note, created_at, last_login_at FROM members $where ORDER BY id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $p)->fetchAll();
    lh_json(['ok' => true, 'total' => $total, 'page' => $page, 'per' => $per, 'members' => $rows]);
  }

  case 'POST admin/members/save': {
    require_admin();
    $b = body();
    $id = (int) ($b['id'] ?? 0);
    $phone = trim((string) ($b['phone'] ?? '')) === '' ? null : (norm_phone((string) $b['phone']) ?: fail('Nomor WhatsApp belum benar.'));
    $email = trim((string) ($b['email'] ?? '')) === '' ? null : (norm_email((string) $b['email']) ?: fail('Email belum benar.'));
    if (!$phone && !$email) fail('Isi minimal nomor WhatsApp atau email.');
    $dup = row('SELECT id FROM members WHERE (phone = ? OR email = ?) AND id <> ?', [$phone ?? '-', $email ?? '-', $id]);
    if ($dup) fail('Nomor atau email ini sudah dipakai anggota #' . $dup['id'] . '.');
    $vals = [trim(mb_substr((string) ($b['name'] ?? ''), 0, 120)), $phone, $email, !empty($b['plan_main']) ? 1 : 0, !empty($b['plan_juz29']) ? 1 : 0,
      !empty($b['plan_family']) ? 1 : 0, ($b['status'] ?? 'active') === 'blocked' ? 'blocked' : 'active', mb_substr((string) ($b['note'] ?? ''), 0, 255), now()];
    if ($id) {
      q('UPDATE members SET name=?, phone=?, email=?, plan_main=?, plan_juz29=?, plan_family=?, status=?, note=?, updated_at=? WHERE id=?', [...$vals, $id]);
      if (empty($b['plan_family'])) q("UPDATE members SET mode = 'dewasa' WHERE id = ?", [$id]);
      if ($vals[6] === 'blocked') q('DELETE FROM sessions WHERE member_id = ?', [$id]);
    } else {
      q("INSERT INTO members (name, phone, email, plan_main, plan_juz29, plan_family, status, note, updated_at, created_at, source) VALUES (?,?,?,?,?,?,?,?,?,?, 'manual')", [...$vals, now()]);
      $id = (int) db()->lastInsertId();
    }
    lh_json(['ok' => true, 'id' => $id]);
  }


  case 'POST admin/members/kode': {
    $s = require_admin();
    $m = row('SELECT * FROM members WHERE id = ?', [(int) (body()['id'] ?? 0)]) ?: fail('Anggota tidak ditemukan.');
    if ($m['status'] !== 'active') fail('Akun ini diblokir. Aktifkan dulu sebelum membuat kode.');
    if (!$m['phone'] && !$m['email']) fail('Anggota ini belum punya nomor WA atau email.');
    $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    $ident = 'm:' . $m['id'];
    q("UPDATE otp_codes SET used_at = ? WHERE purpose = 'admin' AND identifier = ? AND used_at IS NULL", [now(), $ident]);
    q("INSERT INTO otp_codes (member_id, admin_email, purpose, identifier, code_hash, expires_at, ip, created_at, channels) VALUES (?,?,'admin',?,?,?,?,?,'manual')",
      [$m['id'], $s['admin_email'], $ident, otp_hash($ident, $code), date('Y-m-d H:i:s', time() + KODE_ADMIN_TTL), client_ip(), now()]);
    q('INSERT INTO message_log (channel, provider, target, purpose, ok, error, created_at) VALUES (?,?,?,?,?,?,?)',
      [$m['phone'] ? 'wa' : 'email', 'manual oleh admin', $m['phone'] ?: $m['email'], 'kode_admin', 1, 'dibuat oleh ' . $s['admin_email'], now()]);
    lh_json(['ok' => true, 'kode' => $code, 'menit' => KODE_ADMIN_TTL / 60,
      'masuk_dengan' => $m['phone'] ? '0' . substr($m['phone'], 2) : $m['email'],
      'link' => app_url() . '/app/']);
  }

  case 'GET admin/members/progres': {
    require_admin();
    $id = (int) ($_GET['id'] ?? 0);
    $out = [];
    foreach (q('SELECT id, kind, name, umur FROM profiles WHERE member_id = ? ORDER BY kind, id', [$id])->fetchAll() as $p) {
      $st = hafalan_state((int) $p['id']);
      $out[] = $p + [
        'bagian_hafal' => count($st['items']),
        'jatuh_tempo' => count(array_filter($st['items'], fn($x) => $x['next'] <= $st['tanggal'])),
        'beruntun' => $st['beruntun'], 'bintang' => $st['bintang'],
        'terakhir' => row('SELECT MAX(tanggal) t FROM aktivitas WHERE profile_id = ?', [$p['id']])['t'],
        'menit_7hari' => (int) round(((int) (row('SELECT COALESCE(SUM(detik),0) d FROM aktivitas WHERE profile_id = ? AND tanggal > DATE_SUB(CURDATE(), INTERVAL 7 DAY)', [$p['id']])['d'])) / 60),
        'setoran' => q('SELECT surah, langkah, jenis, hasil, skor, detail, created_at FROM setoran WHERE profile_id = ? ORDER BY id DESC LIMIT 5', [$p['id']])->fetchAll(),
      ];
    }
    lh_json(['ok' => true, 'profil' => $out,
      'pengingat' => q('SELECT jam, aktif, last_sent FROM push_subs WHERE member_id = ?', [$id])->fetchAll()]);
  }

  case 'POST admin/members/logout_all': {
    require_admin();
    q('DELETE FROM sessions WHERE member_id = ? AND is_admin = 0', [(int) (body()['id'] ?? 0)]);
    lh_json(['ok' => true]);
  }

  case 'GET admin/settings': {
    require_admin();
    $keys = ['wa_mode', 'meta_wa_token', 'meta_wa_phone_id', 'meta_wa_template', 'meta_wa_lang', 'fonnte_token',
             'mail_from', 'mail_from_name', 'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'scalev_webhook_secret', 'scalev_variant_juz30', 'scalev_variant_juz29', 'scalev_variant_keluarga', 'link_beli', 'link_keluarga', 'link_upgrade', 'link_upgrade_keluarga', 'app_url', 'followup_aktif'];
    $out = [];
    foreach ($keys as $k) {
      $v = (string) setting($k, '');
      $out[$k] = in_array($k, LH_SECRET_KEYS, true) ? ($v === '' ? '' : '•••• ' . substr($v, -4)) : $v;
    }
    lh_json(['ok' => true, 'settings' => $out, 'secret_keys' => LH_SECRET_KEYS]);
  }

  case 'POST admin/settings': {
    require_admin();
    $allowed = ['wa_mode', 'meta_wa_token', 'meta_wa_phone_id', 'meta_wa_template', 'meta_wa_lang', 'fonnte_token',
                'mail_from', 'mail_from_name', 'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'scalev_webhook_secret', 'scalev_variant_juz30', 'scalev_variant_juz29', 'scalev_variant_keluarga', 'link_beli', 'link_keluarga', 'link_upgrade', 'link_upgrade_keluarga', 'app_url', 'followup_aktif'];
    foreach (body() as $k => $v) {
      if (!in_array($k, $allowed, true) || !is_scalar($v)) continue;
      $v = trim((string) $v);
      if (in_array($k, LH_SECRET_KEYS, true) && str_starts_with($v, '••••')) continue; // tidak diubah
      if ($k === 'wa_mode' && !in_array($v, ['auto', 'meta', 'fonnte'], true)) continue;
      setting_set($k, $v);
    }
    lh_json(['ok' => true]);
  }

  case 'POST admin/test/wa': {
    require_admin();
    $phone = norm_phone((string) (body()['phone'] ?? '')) ?: fail('Nomor belum benar.');
    if (!rate_hit('admtest', 20, 3600)) fail('Terlalu banyak tes.', 429);
    [$ok, $prov, $err] = wa_send_otp($phone, '123456', 'test');
    lh_json(['ok' => $ok, 'provider' => $prov, 'error' => $err]);
  }

  case 'POST admin/test/email': {
    require_admin();
    $email = norm_email((string) (body()['email'] ?? '')) ?: fail('Email belum benar.');
    if (!rate_hit('admtest', 20, 3600)) fail('Terlalu banyak tes.', 429);
    [$ok, $err] = email_send($email, 'Tes email Langkah Hafidz', otp_email_html('123456', 'Ini email percobaan'), 'Ini email percobaan Langkah Hafidz. Kode contoh: 123456', 'test');
    lh_json(['ok' => $ok, 'error' => $err]);
  }

  case 'GET admin/logs': {
    require_admin();
    lh_json(['ok' => true, 'logs' => q('SELECT channel, provider, target, purpose, ok, error, created_at FROM message_log ORDER BY id DESC LIMIT 100')->fetchAll()]);
  }

  case 'POST webhook/scalev':
    scalev_webhook();

  case 'GET admin/orders': {
    require_admin();
    lh_json(['ok' => true,
      'orders' => q('SELECT id, order_code, name, phone, email, produk, paket, payment_status, status, member_id, granted_at, catatan, created_at FROM scalev_orders ORDER BY created_at DESC LIMIT 200')->fetchAll(),
      'events' => q('SELECT event, order_ref, hasil, received_at FROM scalev_events ORDER BY received_at DESC LIMIT 50')->fetchAll(),
      'followups' => q('SELECT f.order_id, o.order_code, f.step, f.due_at, f.status, f.sent_at, f.catatan FROM followups f LEFT JOIN scalev_orders o ON o.id = f.order_id ORDER BY f.id DESC LIMIT 100')->fetchAll(),
      'webhook_url' => app_url() . '/api/index.php?r=webhook/scalev']);
  }

  case 'POST admin/orders/akses': {
    require_admin();
    $o = row('SELECT * FROM scalev_orders WHERE id = ?', [(string) (body()['id'] ?? '')]) ?: fail('Pesanan tidak ditemukan.');
    if (!empty(body()['paksa'])) { q("UPDATE scalev_orders SET payment_status = 'paid' WHERE id = ?", [$o['id']]); $o['payment_status'] = 'paid'; }
    lh_json(['ok' => true, 'hasil' => scalev_beri_akses($o)]);
  }

  case 'GET publik':
    lh_json(['ok' => true,
      'link_beli' => (string) (setting('link_beli', '') ?: 'https://shop.fitdad.id/langkah-hafidz'),
      // tombol di dalam aplikasi = link UPGRADE (pembeli Paket Pribadi menambah Mode Anak)
      'link_keluarga' => (string) (setting('link_upgrade_keluarga', '') ?: 'https://shop.fitdad.id/upgrade-langkah-hafidz-keluarga'),
      'link_upgrade' => (string) (setting('link_upgrade', '') ?: 'https://shop.fitdad.id/upgrade-30-juz-langkah-hafidz'),
      'vapid' => vapid_keys()[0]]);

  case 'GET health':
    db();
    lh_json(['ok' => true, 'time' => now(), 'schema' => LH_SCHEMA_VERSION]);

  default:
    fail('Alamat tidak ditemukan.', 404);
}
} catch (Throwable $e) {
  $line = date('c') . ' [' . $route . '] ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine() . "\n";
  error_log('[langkahhafidz] ' . trim($line));
  $logDir = dirname(__DIR__, 3) . '/langkahhafidz-config';
  if (is_dir($logDir)) @file_put_contents($logDir . '/error.log', $line, FILE_APPEND);
  fail('Terjadi kesalahan di server.' . (cfg('debug') ? ' ' . $e->getMessage() : ''), 500);
}
