<?php
// Dijalankan cron cPanel tiap 15 menit: kirim pengingat harian sesuai jam pilihan anggota.
// Perintah cron: /usr/local/bin/php /home/autw9198/public_html/langkahhafidz.autodigital.id/api/cron.php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
date_default_timezone_set('Asia/Jakarta');
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/channels.php';
require __DIR__ . '/lib/push.php';
require __DIR__ . '/lib/scalev.php';
require __DIR__ . '/lib/followup.php';

$sekarang = date('H:i');
$mulai = date('H:i', time() - 15 * 60);
$subs = q("SELECT s.*, m.status FROM push_subs s JOIN members m ON m.id = s.member_id
           WHERE s.aktif = 1 AND (s.last_sent IS NULL OR s.last_sent < CURDATE()) AND s.jam <= ? AND s.jam > ?", [$sekarang, $mulai])->fetchAll();
// jendela melewati tengah malam tidak dipakai (jam pengingat 00:00-00:15 jarang); cukup sederhana
$terkirim = 0; $dilewati = 0; $mati = 0;
foreach ($subs as $s) {
  if ($s['status'] !== 'active') continue;
  $isi = isi_pengingat((int) $s['member_id']);
  if (!$isi['kirim']) { q('UPDATE push_subs SET last_sent = CURDATE() WHERE id = ?', [$s['id']]); $dilewati++; continue; }
  $kode = push_kirim($s['endpoint']);
  if ($kode === 404 || $kode === 410) { q('DELETE FROM push_subs WHERE id = ?', [$s['id']]); $mati++; continue; }
  if ($kode >= 200 && $kode < 300) { q('UPDATE push_subs SET last_sent = CURDATE(), gagal = 0 WHERE id = ?', [$s['id']]); $terkirim++; }
  else q('UPDATE push_subs SET gagal = LEAST(gagal + 1, 250) WHERE id = ?', [$s['id']]);
}
q("INSERT INTO settings (k, v, updated_at) VALUES ('cron_terakhir', ?, NOW()) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = NOW()",
  [date('Y-m-d H:i:s') . " · terkirim $terkirim · dilewati $dilewati · mati $mati"]);
$fu = fu_cron();
setting_set('followup_cron_terakhir', date('Y-m-d H:i:s') . ' · terkirim ' . $fu['terkirim'] . ' · batal ' . $fu['batal'] . ' · gagal ' . $fu['gagal']);
echo "ok $terkirim/$dilewati/$mati fu " . json_encode($fu) . "\n";
