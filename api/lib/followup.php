<?php
// Follow-up WhatsApp (Fonnte) untuk pesanan Langkah Hafidz yang belum dibayar.
// Jadwal: langsung, +1 jam, +2 jam, +6 jam, +24 jam dari waktu pesan.
// Berhenti sendiri begitu pesanan lunas (payment.received) atau dibatalkan.

const FU_OFFSET = [0, 3600, 7200, 21600, 86400];

function fu_aktif(): bool { return (string) setting('followup_aktif', '1') !== '0'; }

/** Jenis paket untuk follow-up: 'pribadi' / 'keluarga', atau null bila bukan pembelian paket utama Langkah Hafidz. */
function fu_jenis(array $o): ?string {
  $produk = json_decode($o['produk'] ?? '[]', true) ?: [];
  if (!$produk || !scalev_paket($produk)) return null;
  // Pesanan yang isinya HANYA upgrade tidak di-follow-up. Paket Pribadi + order bump upgrade keluarga tetap di-follow-up.
  $utama = false;
  foreach ($produk as $p) if (!str_contains(strtolower($p['nama'] ?? ''), 'upgrade') && scalev_paket([$p])) $utama = true;
  if (!$utama) return null;
  return in_array('keluarga', scalev_paket($produk), true) ? 'keluarga' : 'pribadi';
}

function fu_lunas_atau_batal(array $o): bool {
  return in_array($o['payment_status'], ['paid', 'settled'], true) || (bool) $o['granted_at']
    || in_array($o['status'], ['canceled', 'closed', 'deleted', 'rts'], true);
}

/** Geser ke 07.00 bila jatuh di jam tenang (21.00–06.59). */
function fu_jam_tenang(int $t): int {
  $h = (int) date('G', $t);
  if ($h >= 21) return strtotime(date('Y-m-d', $t + 86400) . ' 07:00:00');
  if ($h < 7) return strtotime(date('Y-m-d', $t) . ' 07:00:00');
  return $t;
}

function fu_jadwal(int $mulai): array {
  $due = [];
  foreach (FU_OFFSET as $i => $off) {
    $t = $mulai + $off;
    if ($i >= 2) $t = fu_jam_tenang($t);                       // pesan langsung & +1 jam tetap; sisanya hormati jam tenang
    if ($i === 3) $t = max($t, $due[2] + 3 * 3600);             // jaga jarak supaya tidak menumpuk pagi hari
    if ($i === 4) $t = max($t, $due[3] + 6 * 3600);
    if ($i >= 3) $t = fu_jam_tenang($t);
    $due[$i] = $t;
  }
  return $due;
}

/** Dipanggil dari webhook setiap ada data pesanan. Membuat jadwal sekali, lalu kirim pesan pertama bila linknya sudah siap. */
function fu_proses(array $o, string $event): void {
  if (!fu_aktif() || !$o || !$o['phone'] || fu_lunas_atau_batal($o)) return;
  if (!fu_jenis($o)) return;
  $ada = row('SELECT COUNT(*) n FROM followups WHERE order_id = ?', [$o['id']]);
  if (!(int) $ada['n']) {
    $mulai = $o['order_created_at'] ? strtotime($o['order_created_at']) : time();
    if (time() - $mulai > 3 * 3600) return; // pesanan lama (mis. webhook dikirim ulang): jangan mulai follow-up
    $due = fu_jadwal($mulai);
    // Pesan pertama: transfer bank langsung; e-payment menunggu link dari event order.epayment_created (cadangan 3 menit)
    if (!fu_transfer($o) && !$o['epayment_link']) $due[0] = $mulai + 180;
    foreach ($due as $i => $t) q('INSERT IGNORE INTO followups (order_id, step, due_at, status, created_at) VALUES (?,?,?,?,?)', [$o['id'], $i, date('Y-m-d H:i:s', $t), 'pending', now()]);
  }
  if (fu_transfer($o) || $o['epayment_link']) {
    $f = row("SELECT * FROM followups WHERE order_id = ? AND step = 0 AND status = 'pending'", [$o['id']]);
    if ($f) fu_kirim($f);
  }
}

function fu_transfer(array $o): bool { return ($o['payment_method'] ?? '') === 'bank_transfer'; }

/** Dipanggil cron: kirim semua jadwal yang sudah jatuh tempo. */
function fu_cron(): array {
  $hasil = ['terkirim' => 0, 'batal' => 0, 'gagal' => 0];
  if (!fu_aktif()) return $hasil;
  $list = q("SELECT * FROM followups WHERE status = 'pending' AND due_at <= ? ORDER BY due_at LIMIT 40", [now()])->fetchAll();
  foreach ($list as $f) {
    $r = fu_kirim($f);
    $hasil[$r === 'terkirim' ? 'terkirim' : ($r === 'gagal' ? 'gagal' : 'batal')]++;
  }
  return $hasil;
}

function fu_kirim(array $f): string {
  // Kunci baris supaya webhook & cron tidak mengirim pesan yang sama dua kali
  $kunci = q("UPDATE followups SET status = 'sending' WHERE id = ? AND status = 'pending'", [$f['id']])->rowCount();
  if (!$kunci) return 'batal';
  $o = row('SELECT * FROM scalev_orders WHERE id = ?', [$f['order_id']]);
  if (!$o || fu_lunas_atau_batal($o) || !$o['phone']) {
    q("UPDATE followups SET status = 'skipped', catatan = 'sudah bayar / batal' WHERE order_id = ? AND status IN ('pending','sending')", [$f['order_id']]);
    return 'batal';
  }
  if (strtotime($f['due_at']) < time() - 6 * 3600) { // tertinggal terlalu lama (cron mati): lewati, jangan kirim beruntun
    q("UPDATE followups SET status = 'skipped', catatan = 'terlambat' WHERE id = ?", [$f['id']]);
    return 'batal';
  }
  $jenis = fu_jenis($o) ?? 'pribadi';
  $teks = fu_teks((int) $f['step'], $jenis, $o);
  $st = wa_status();
  if (!$st['fonnte']) { q("UPDATE followups SET status = 'pending' WHERE id = ?", [$f['id']]); return 'gagal'; }
  [$ok, $err] = dev_outbox('WA ' . $o['phone'] . " followup{$f['step']}: " . $teks) ? [true, null] : wa_fonnte_text($o['phone'], $teks);
  log_message('wa', 'fonnte', $o['phone'], 'followup' . $f['step'], $ok, $err);
  q('UPDATE followups SET status = ?, sent_at = ?, catatan = ? WHERE id = ?', [$ok ? 'sent' : 'failed', now(), $err ? mb_substr($err, 0, 250) : null, $f['id']]);
  return $ok ? 'terkirim' : 'gagal';
}

// ---------- Teks pesan ----------

const FU_REKENING = "👉   *Bank Mandiri*\nArdiansyah\n1170004653333\n\n*Bank Central Asia*\nArdiansyah SKH\n6365196455\n\n*Bank Rakyat Indonesia*\nArdiansyah SKH\n112801114514500\n\nEwallet *DANA, LINKAJA, GOPAY, OVO, SHOPEEPAY* bisa kirim ke nomor *08118498458* atas nama *Ardiansyah*";

function fu_blok_bayar(array $o): string {
  if (fu_transfer($o)) {
    return "Untuk pembayaran bisa ke salah satu rekening berikut ini:\n" . FU_REKENING
      . "\n\nSetelah transfer, mohon kirim foto bukti transfernya ke chat ini ya Kak, biar aksesnya langsung kami aktifkan 🙏";
  }
  $link = $o['epayment_link'] ?: $o['order_link'];
  return "Link pembayaran Kakak:\n👉 $link\n\n"
    . "Jika ada kendala pada link pembayaran diatas sebagai alternatif bisa transfer ke salah satu rekening berikut ini:\n\n" . FU_REKENING
    . "\n\nKalau bayar lewat transfer, mohon kirim foto bukti transfernya ke chat ini ya Kak 🙏";
}

function fu_rupiah(float $n): string { return 'Rp' . number_format($n, 0, ',', '.'); }

function fu_teks(int $step, string $jenis, array $o): string {
  $nama = trim(explode(' ', trim((string) $o['name']))[0] ?? '');
  $kak = $nama !== '' ? "Kak $nama" : 'Kak';
  $no = $o['order_code'] ?: '-';
  $total = $o['total_label'] ?: (fu_rupiah((float) $o['total']) );
  $bayar = fu_blok_bayar($o);
  $k = $jenis === 'keluarga';
  $paket = $k ? 'Paket Keluarga' : 'Paket Pribadi';

  switch ($step) {
    case 0:
      return "Assalamu'alaikum $kak 👋\nTerima kasih sudah pesan *Langkah Hafidz – $paket*.\n\n"
        . "🧾 No. pesanan: $no\n💰 Total: *$total*\n"
        . ($k ? "Satu akun untuk Ayah/Bunda + sampai 5 anak. Sekali bayar, bisa dipakai selamanya.\n\n" : "Sekali bayar, bisa dipakai selamanya.\n\n")
        . "$bayar\n\nBegitu pembayaran masuk, link masuk aplikasinya langsung dikirim ke WhatsApp & email Kakak.";
    case 1:
      return "$kak, pesanan Langkah Hafidz" . ($k ? ' Paket Keluarga' : '') . " Kakak ($no) belum selesai pembayarannya nih 😊\n\n"
        . "Ada kendala waktu bayar? Balas aja chat ini, admin bantu sampai beres.\n\n$bayar";
    case 2:
      if ($k) return "$kak, sekadar mengingatkan 😊\n\n"
        . "Dengan Paket Keluarga, satu akun bisa dipakai Ayah/Bunda dan sampai 5 anak.\n"
        . "Anak punya *Mode Anak* sendiri: taman hafalan, maskot, bintang, dan kuis ayat. Hafalannya terasa kayak main game.\n"
        . "Ayah/Bunda cukup 5–10 menit sehari, setorannya dicek AI.\n\nPesanan Kakak masih kami simpan:\n$bayar";
      return "$kak, sekadar mengingatkan 😊\n\nDi Langkah Hafidz, cukup 5–10 menit sehari:\n"
        . "✅ Ayatnya dipecah kecil-kecil\n✅ Dengar → ulang → setor ke HP\n✅ Setorannya langsung dicek AI\n\n"
        . "Pelan-pelan, surat yang dibaca waktu sholat gak itu-itu aja lagi.\n\nPesanan Kakak masih kami simpan:\n$bayar";
    case 3:
      if ($k) {
        $per = (float) $o['total'] > 0 ? 'sekitar ' . fu_rupiah(floor((float) $o['total'] / 5 / 1000) * 1000) . '-an per orang' : 'jauh lebih hemat per orang';
        return "$kak, Paket Keluarga *$total* itu untuk satu keluarga, bukan per orang.\n"
          . "Misal dipakai Ayah, Bunda, dan 3 anak, hitungannya cuma $per. Sekali bayar, gak ada biaya bulanan.\n\n$bayar";
      }
      return "$kak, mungkin masih kepikiran \"bisa istiqomah gak ya?\"\n\n"
        . "Wajar kok. Makanya sesinya dibuat pendek, cukup 5–10 menit sehari, biar gak berat dijalanin.\n"
        . "Bayarnya cuma sekali, *$total*, gak ada biaya bulanan.\n\n$bayar";
    default:
      return "$kak, ini pesan terakhir dari kami soal pesanan Langkah Hafidz $paket ($no).\n\n"
        . "Kalau Kakak berubah pikiran, gak papa sama sekali 🙏\nTapi kalau masih ingin mulai, pembayarannya bisa diselesaikan di sini:\n\n$bayar\n\n"
        . "Setelah ini kami gak akan mengingatkan lagi. Semoga Allah mudahkan hafalan Kakak sekeluarga.";
  }
}
