<?php
// Migrasi otomatis: dijalankan saat koneksi DB pertama. Aman dijalankan berulang.
const LH_SCHEMA_VERSION = 8;

function lh_migrate(PDO $pdo): void {
  $pdo->exec("CREATE TABLE IF NOT EXISTS settings (
    k VARCHAR(64) NOT NULL PRIMARY KEY,
    v TEXT NULL,
    updated_at DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

  $ver = (int) ($pdo->query("SELECT v FROM settings WHERE k = 'schema_version'")->fetchColumn() ?: 0);
  if ($ver >= LH_SCHEMA_VERSION) return;

  $steps = [
    1 => [
      "CREATE TABLE IF NOT EXISTS members (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL DEFAULT '',
        phone VARCHAR(20) NULL,
        email VARCHAR(190) NULL,
        plan_main TINYINT(1) NOT NULL DEFAULT 0,
        plan_juz29 TINYINT(1) NOT NULL DEFAULT 0,
        plan_family TINYINT(1) NOT NULL DEFAULT 0,
        mode ENUM('dewasa','anak') NOT NULL DEFAULT 'dewasa',
        status ENUM('active','blocked') NOT NULL DEFAULT 'active',
        source VARCHAR(30) NOT NULL DEFAULT 'manual',
        note VARCHAR(255) NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        last_login_at DATETIME NULL,
        UNIQUE KEY uq_phone (phone),
        UNIQUE KEY uq_email (email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
      "CREATE TABLE IF NOT EXISTS profiles (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        member_id INT UNSIGNED NOT NULL,
        kind ENUM('dewasa','anak') NOT NULL,
        name VARCHAR(80) NOT NULL,
        avatar VARCHAR(40) NULL,
        created_at DATETIME NOT NULL,
        KEY ix_member (member_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
      "CREATE TABLE IF NOT EXISTS orders (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        member_id INT UNSIGNED NULL,
        provider VARCHAR(20) NOT NULL DEFAULT 'scalev',
        external_id VARCHAR(80) NOT NULL,
        product VARCHAR(30) NOT NULL,
        amount INT NOT NULL DEFAULT 0,
        status VARCHAR(20) NOT NULL,
        payload MEDIUMTEXT NULL,
        created_at DATETIME NOT NULL,
        UNIQUE KEY uq_ext (provider, external_id, product)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
      "CREATE TABLE IF NOT EXISTS otp_codes (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        member_id INT UNSIGNED NULL,
        admin_email VARCHAR(190) NULL,
        purpose ENUM('member','admin') NOT NULL DEFAULT 'member',
        identifier VARCHAR(190) NOT NULL,
        code_hash CHAR(64) NOT NULL,
        channels VARCHAR(60) NOT NULL DEFAULT '',
        attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
        expires_at DATETIME NOT NULL,
        used_at DATETIME NULL,
        ip VARCHAR(45) NULL,
        created_at DATETIME NOT NULL,
        KEY ix_ident (identifier, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
      "CREATE TABLE IF NOT EXISTS sessions (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        member_id INT UNSIGNED NULL,
        admin_email VARCHAR(190) NULL,
        token_hash CHAR(64) NOT NULL,
        is_admin TINYINT(1) NOT NULL DEFAULT 0,
        user_agent VARCHAR(255) NULL,
        ip VARCHAR(45) NULL,
        created_at DATETIME NOT NULL,
        last_seen_at DATETIME NOT NULL,
        expires_at DATETIME NOT NULL,
        UNIQUE KEY uq_token (token_hash),
        KEY ix_member (member_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
      "CREATE TABLE IF NOT EXISTS message_log (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        channel ENUM('wa','email') NOT NULL,
        provider VARCHAR(20) NOT NULL,
        target VARCHAR(190) NOT NULL,
        purpose VARCHAR(30) NOT NULL,
        ok TINYINT(1) NOT NULL,
        error VARCHAR(500) NULL,
        created_at DATETIME NOT NULL,
        KEY ix_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
      "CREATE TABLE IF NOT EXISTS rate_hits (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        bucket VARCHAR(120) NOT NULL,
        created_at DATETIME NOT NULL,
        KEY ix_bucket (bucket, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ],
    2 => [
      "CREATE TABLE IF NOT EXISTS hafalan (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        profile_id INT UNSIGNED NOT NULL,
        surah SMALLINT UNSIGNED NOT NULL,
        langkah SMALLINT UNSIGNED NOT NULL,
        tahap TINYINT UNSIGNED NOT NULL DEFAULT 0,
        kurang TINYINT(1) NOT NULL DEFAULT 0,
        next_review DATE NOT NULL,
        last_review DATE NULL,
        jumlah_ulang SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        learned_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        UNIQUE KEY uq_item (profile_id, surah, langkah),
        KEY ix_review (profile_id, next_review)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
      "CREATE TABLE IF NOT EXISTS aktivitas (
        profile_id INT UNSIGNED NOT NULL,
        tanggal DATE NOT NULL,
        detik INT UNSIGNED NOT NULL DEFAULT 0,
        hafal_baru SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        murajaah SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (profile_id, tanggal)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ],
    3 => [
      "CREATE TABLE IF NOT EXISTS scalev_events (
        unique_id VARCHAR(100) NOT NULL PRIMARY KEY,
        event VARCHAR(60) NOT NULL,
        order_ref VARCHAR(80) NULL,
        hasil VARCHAR(255) NULL,
        received_at DATETIME NOT NULL,
        KEY ix_received (received_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
      "CREATE TABLE IF NOT EXISTS scalev_orders (
        id VARCHAR(80) NOT NULL PRIMARY KEY,
        order_code VARCHAR(40) NULL,
        name VARCHAR(120) NULL,
        phone VARCHAR(20) NULL,
        email VARCHAR(190) NULL,
        produk TEXT NULL,
        paket VARCHAR(60) NULL,
        payment_status VARCHAR(20) NULL,
        status VARCHAR(20) NULL,
        member_id INT UNSIGNED NULL,
        granted_at DATETIME NULL,
        catatan VARCHAR(255) NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        KEY ix_code (order_code)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ],
    4 => [
      "ALTER TABLE profiles ADD COLUMN umur TINYINT UNSIGNED NULL AFTER name",
      "CREATE TABLE IF NOT EXISTS setoran (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        profile_id INT UNSIGNED NOT NULL,
        surah SMALLINT UNSIGNED NOT NULL,
        langkah SMALLINT UNSIGNED NOT NULL,
        jenis ENUM('hafal','murajaah') NOT NULL,
        hasil ENUM('lancar','ragu') NOT NULL,
        skor TINYINT UNSIGNED NULL,
        salah SMALLINT UNSIGNED NULL,
        detail VARCHAR(255) NULL,
        created_at DATETIME NOT NULL,
        KEY ix_profil (profile_id, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ],
    5 => [
      "ALTER TABLE aktivitas ADD COLUMN bintang_bonus SMALLINT UNSIGNED NOT NULL DEFAULT 0, ADD COLUMN kuis SMALLINT UNSIGNED NOT NULL DEFAULT 0, ADD COLUMN murottal SMALLINT UNSIGNED NOT NULL DEFAULT 0",
      "CREATE TABLE IF NOT EXISTS push_subs (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        member_id INT UNSIGNED NOT NULL,
        endpoint VARCHAR(600) NOT NULL,
        endpoint_hash CHAR(64) NOT NULL,
        jam CHAR(5) NOT NULL DEFAULT '20:00',
        aktif TINYINT(1) NOT NULL DEFAULT 1,
        last_sent DATE NULL,
        gagal TINYINT UNSIGNED NOT NULL DEFAULT 0,
        user_agent VARCHAR(255) NULL,
        created_at DATETIME NOT NULL,
        UNIQUE KEY uq_ep (endpoint_hash),
        KEY ix_member (member_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ],
    6 => [
      "ALTER TABLE sessions ADD COLUMN ended VARCHAR(20) NULL",
    ],
    7 => [
      "ALTER TABLE sessions ADD COLUMN profile_id INT UNSIGNED NULL",
      "CREATE TABLE IF NOT EXISTS pair_codes (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        member_id INT UNSIGNED NOT NULL,
        profile_id INT UNSIGNED NOT NULL,
        code_hash CHAR(64) NOT NULL,
        expires_at DATETIME NOT NULL,
        used_at DATETIME NULL,
        created_at DATETIME NOT NULL,
        KEY ix_code (code_hash)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ],
    8 => [
      "ALTER TABLE scalev_orders ADD COLUMN payment_method VARCHAR(40) NULL, ADD COLUMN epayment_link VARCHAR(300) NULL, ADD COLUMN order_link VARCHAR(300) NULL, ADD COLUMN total DECIMAL(12,2) NULL, ADD COLUMN total_label VARCHAR(40) NULL, ADD COLUMN order_created_at DATETIME NULL",
      "CREATE TABLE IF NOT EXISTS followups (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        order_id VARCHAR(80) NOT NULL,
        step TINYINT UNSIGNED NOT NULL,
        due_at DATETIME NOT NULL,
        status VARCHAR(12) NOT NULL DEFAULT 'pending',
        sent_at DATETIME NULL,
        catatan VARCHAR(255) NULL,
        created_at DATETIME NOT NULL,
        UNIQUE KEY uq_step (order_id, step),
        KEY ix_due (status, due_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ],
  ];
  foreach ($steps as $v => $sqls) {
    if ($v <= $ver) continue;
    foreach ($sqls as $sql) $pdo->exec($sql);
    $st = $pdo->prepare("INSERT INTO settings (k, v, updated_at) VALUES ('schema_version', ?, NOW()) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = NOW()");
    $st->execute([(string) $v]);
  }
}
