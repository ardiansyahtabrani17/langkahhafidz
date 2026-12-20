<?php
declare(strict_types=1);

// ---------- Konfigurasi ----------
function lh_config(): array {
  static $cfg = null;
  if ($cfg !== null) return $cfg;
  $candidates = array_filter([
    getenv('LH_CONFIG') ?: null,
    dirname(__DIR__, 4) . '/langkahhafidz-config/config.php', // /home/<user>/langkahhafidz-config (server)
    dirname(__DIR__, 2) . '/config/config.php',               // lokal / pengembangan
  ]);
  foreach ($candidates as $p) {
    if (is_file($p)) { $cfg = require $p; return $cfg; }
  }
  lh_json(['ok' => false, 'error' => 'Konfigurasi server belum dipasang.'], 500);
}

function cfg(string $k, $default = null) { $c = lh_config(); return $c[$k] ?? $default; }
// Alamat utama aplikasi: pengaturan di Panel Admin > config. Subdomain lama otomatis diarahkan ke domain utama.
function app_url(): string {
  $s = trim((string) setting('app_url', ''));
  if ($s !== '') return rtrim($s, '/');
  $c = (string) cfg('app_url', 'https://langkahhafidz.id');
  if (str_contains($c, 'langkahhafidz.autodigital.id')) return 'https://langkahhafidz.id';
  return rtrim($c, '/');
}

// ---------- Database ----------
function db(): PDO {
  static $pdo = null;
  if ($pdo) return $pdo;
  if (cfg('db_pass', '') === '' && cfg('db_dsn') === null) lh_json(['ok' => false, 'error' => 'Password database belum diisi di config server.'], 500);
  $dsn = cfg('db_dsn') ?: ('mysql:host=' . cfg('db_host', 'localhost') . ';dbname=' . cfg('db_name') . ';charset=utf8mb4');
  try {
    $pdo = new PDO($dsn, cfg('db_user'), cfg('db_pass'), [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
      PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $pdo->exec("SET time_zone = '+07:00'");
  } catch (PDOException $e) {
    lh_json(['ok' => false, 'error' => 'Tidak bisa terhubung ke database.' . (cfg('debug') ? ' ' . $e->getMessage() : '')], 500);
  }
  require_once __DIR__ . '/schema.php';
  lh_migrate($pdo);
  return $pdo;
}

function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }
function row(string $sql, array $p = []): ?array { $r = q($sql, $p)->fetch(); return $r ?: null; }
function now(): string { return date('Y-m-d H:i:s'); }

// ---------- Pengaturan (tabel settings, rahasia dienkripsi) ----------
const LH_SECRET_KEYS = ['meta_wa_token', 'fonnte_token', 'smtp_pass', 'scalev_webhook_secret', 'vapid_private'];

function lh_key(): string {
  $s = (string) cfg('app_secret', '');
  if (strlen($s) < 16) lh_json(['ok' => false, 'error' => 'app_secret di config server belum diisi.'], 500);
  return hash('sha256', $s, true);
}
function lh_encrypt(string $plain): string {
  $iv = random_bytes(12); $tag = '';
  $ct = openssl_encrypt($plain, 'aes-256-gcm', lh_key(), OPENSSL_RAW_DATA, $iv, $tag);
  return 'enc:' . base64_encode($iv . $tag . $ct);
}
function lh_decrypt(string $v): string {
  if (strncmp($v, 'enc:', 4) !== 0) return $v;
  $raw = base64_decode(substr($v, 4));
  $pt = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', lh_key(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
  return $pt === false ? '' : $pt;
}
function setting(string $k, $default = null) {
  static $cache = null;
  if ($cache === null) { $cache = []; foreach (q('SELECT k, v FROM settings')->fetchAll() as $r) $cache[$r['k']] = $r['v']; }
  if (isset($cache[$k]) && $cache[$k] !== '') return in_array($k, LH_SECRET_KEYS, true) ? lh_decrypt($cache[$k]) : $cache[$k];
  return cfg($k, $default);
}
function setting_set(string $k, string $v): void {
  if (in_array($k, LH_SECRET_KEYS, true) && $v !== '') $v = lh_encrypt($v);
  q('INSERT INTO settings (k, v, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = VALUES(updated_at)', [$k, $v, now()]);
}

// ---------- HTTP ----------
function lh_json(array $data, int $code = 200): void {
  http_response_code($code);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}
function fail(string $msg, int $code = 400, array $extra = []): void { lh_json(['ok' => false, 'error' => $msg] + $extra, $code); }
function body(): array {
  static $b = null;
  if ($b === null) { $b = json_decode(file_get_contents('php://input') ?: '[]', true); if (!is_array($b)) $b = []; }
  return $b;
}
function client_ip(): string { return substr($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0', 0, 45); }

// ---------- Identitas (nomor WA / email) ----------
function norm_phone(string $s): ?string {
  $d = preg_replace('/\D+/', '', $s);
  if ($d === '') return null;
  if (str_starts_with($d, '0')) $d = '62' . substr($d, 1);
  elseif (str_starts_with($d, '8')) $d = '62' . $d;
  return (strlen($d) >= 10 && strlen($d) <= 15 && str_starts_with($d, '62')) ? $d : null;
}
function norm_email(string $s): ?string {
  $e = strtolower(trim($s));
  return filter_var($e, FILTER_VALIDATE_EMAIL) ? $e : null;
}
function mask_phone(string $p): string { $l = '0' . substr($p, 2); return substr($l, 0, 4) . '-****-' . substr($l, -4); }
function mask_email(string $e): string { [$u, $d] = explode('@', $e, 2); return substr($u, 0, 2) . str_repeat('*', max(2, strlen($u) - 2)) . '@' . $d; }

// ---------- Sesi ----------
const LH_COOKIE = 'lh_sesi';
const LH_ADMIN_COOKIE = 'lh_admin';

function session_create(int $memberId, bool $admin = false, ?string $adminEmail = null, ?int $profileId = null): string {
  $token = bin2hex(random_bytes(32));
  $days = $admin ? 7 : 400;
  q('INSERT INTO sessions (member_id, admin_email, token_hash, is_admin, user_agent, ip, created_at, last_seen_at, expires_at, profile_id) VALUES (?,?,?,?,?,?,?,?,?,?)', [
    $memberId ?: null, $adminEmail, hash('sha256', $token), $admin ? 1 : 0,
    substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 255), client_ip(), now(), now(), date('Y-m-d H:i:s', time() + $days * 86400), $profileId,
  ]);
  setcookie($admin ? LH_ADMIN_COOKIE : LH_COOKIE, $token, [
    'expires' => time() + $days * 86400, 'path' => $admin ? '/' : '/', 'secure' => !empty($_SERVER['HTTPS']) || cfg('force_secure_cookie', true),
    'httponly' => true, 'samesite' => 'Lax',
  ]);
  return $token;
}
function session_current(bool $admin = false): ?array {
  $tok = $_COOKIE[$admin ? LH_ADMIN_COOKIE : LH_COOKIE] ?? '';
  if (!preg_match('/^[a-f0-9]{64}$/', $tok)) return null;
  $s = row('SELECT * FROM sessions WHERE token_hash = ? AND is_admin = ? AND expires_at > ?', [hash('sha256', $tok), $admin ? 1 : 0, now()]);
  if (!$s) return null;
  if (!empty($s['ended'])) { $GLOBALS['lh_sesi_berakhir'] = $s['ended']; return null; }
  if (strtotime($s['last_seen_at']) < time() - 3600) {
    // perpanjang otomatis (sesi anggota bertahan selama dipakai)
    $ext = $admin ? $s['expires_at'] : date('Y-m-d H:i:s', time() + 400 * 86400);
    q('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?', [now(), $ext, $s['id']]);
  }
  return $s;
}
function session_destroy_current(bool $admin = false): void {
  $name = $admin ? LH_ADMIN_COOKIE : LH_COOKIE;
  $tok = $_COOKIE[$name] ?? '';
  if ($tok !== '') q('DELETE FROM sessions WHERE token_hash = ?', [hash('sha256', $tok)]);
  setcookie($name, '', ['expires' => time() - 3600, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Lax']);
}
function require_member(): array {
  $s = session_current(false);
  if (!$s) {
    $akhir = $GLOBALS['lh_sesi_berakhir'] ?? '';
    if ($akhir === 'perangkat_lain') fail('Akun ini baru saja dipakai masuk di HP lain, jadi HP ini otomatis keluar. Masuk lagi di sini kalau mau pindah kembali.', 401, ['alasan' => 'perangkat_lain']);
    if ($akhir === 'anak_pindah') fail('Profil anak ini sudah disambungkan ke HP lain atau dilepas orang tua. Minta kode baru dari HP orang tua untuk menyambung lagi.', 401, ['alasan' => 'perangkat_lain']);
    fail('Silakan masuk dulu.', 401);
  }
  $m = row('SELECT * FROM members WHERE id = ?', [$s['member_id']]);
  if (!$m || $m['status'] !== 'active') fail('Akun tidak aktif.', 403);
  $m['_hp_anak'] = $s['profile_id'] ? (int) $s['profile_id'] : 0;
  return $m;
}
// Fitur yang hanya boleh dibuka di HP orang tua
function ortu_saja(array $m): void {
  if (!empty($m['_hp_anak'])) fail('Menu ini hanya ada di HP orang tua.', 403);
}
function require_admin(): array {
  $s = session_current(true);
  if (!$s || !in_array($s['admin_email'], array_map('strtolower', (array) cfg('admin_emails', [])), true)) fail('Silakan masuk sebagai admin.', 401);
  return $s;
}

// ---------- Batas percobaan ----------
function rate_hit(string $bucket, int $max, int $windowSec): bool {
  $since = date('Y-m-d H:i:s', time() - $windowSec);
  $n = (int) row('SELECT COUNT(*) n FROM rate_hits WHERE bucket = ? AND created_at > ?', [$bucket, $since])['n'];
  if ($n >= $max) return false;
  q('INSERT INTO rate_hits (bucket, created_at) VALUES (?, ?)', [$bucket, now()]);
  if (random_int(1, 50) === 1) q('DELETE FROM rate_hits WHERE created_at < ?', [date('Y-m-d H:i:s', time() - 86400)]);
  return true;
}

function member_public(array $m): array {
  return [
    'id' => (int) $m['id'], 'name' => $m['name'],
    'phone' => $m['phone'] ? mask_phone($m['phone']) : null, 'email' => $m['email'] ? mask_email($m['email']) : null,
    'plans' => ['juz30' => (bool) $m['plan_main'], 'juz1_29' => (bool) $m['plan_juz29'], 'keluarga' => (bool) $m['plan_family']],
    'mode' => $m['mode'],
  ];
}
