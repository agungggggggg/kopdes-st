// ============================================================================
// INIT-DISTRIBUTED.JS - Inisialisasi 5 Server Fisik MySQL 8 (Kopdes Mart DIY)
//   NODE-1 : 127.0.0.1:3311 / kopdes_node1 (Master Hub + 15 tabel + stok NODE-1)
//   NODE-2 : 127.0.0.1:3312 / kopdes_node2 (Edge Sleman  + stok NODE-2)
//   NODE-3 : 127.0.0.1:3313 / kopdes_node3 (Edge Bantul  + stok NODE-3)
//   NODE-4 : 127.0.0.1:3314 / kopdes_node4 (Edge K.Progo + stok NODE-4)
//   NODE-5 : 127.0.0.1:3315 / kopdes_node5 (Edge G.Kidul + stok NODE-5)
// Jalankan: node db/init-distributed.js  (atau npm run db:init-5node di backend/)
// ============================================================================
const fs = require('fs');
const path = require('path');

require(path.resolve(__dirname, '../backend/node_modules/dotenv')).config({
  path: path.resolve(__dirname, '../backend/.env'),
});
const mysql = require(path.resolve(__dirname, '../backend/node_modules/mysql2/promise'));

const USER = process.env.DB_USER || 'root';
const PASSWORD = process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : 'kopdes';

const NODES = [
  { kode: 'NODE-1', host: process.env.DB_NODE1_HOST || '127.0.0.1', port: Number(process.env.DB_NODE1_PORT || 3311), db: process.env.DB_NODE1_NAME || 'kopdes_node1' },
  { kode: 'NODE-2', host: process.env.DB_NODE2_HOST || '127.0.0.1', port: Number(process.env.DB_NODE2_PORT || 3312), db: process.env.DB_NODE2_NAME || 'kopdes_node2' },
  { kode: 'NODE-3', host: process.env.DB_NODE3_HOST || '127.0.0.1', port: Number(process.env.DB_NODE3_PORT || 3313), db: process.env.DB_NODE3_NAME || 'kopdes_node3' },
  { kode: 'NODE-4', host: process.env.DB_NODE4_HOST || '127.0.0.1', port: Number(process.env.DB_NODE4_PORT || 3314), db: process.env.DB_NODE4_NAME || 'kopdes_node4' },
  { kode: 'NODE-5', host: process.env.DB_NODE5_HOST || '127.0.0.1', port: Number(process.env.DB_NODE5_PORT || 3315), db: process.env.DB_NODE5_NAME || 'kopdes_node5' },
];

const PRODUK_SEED = [
  ['8991001', 'Beras Rojolele 5kg', 'Sembako', 'UMKM Desa', 'Karung', 63000, 70000],
  ['8991002', 'Minyak Goreng Kita 1L', 'Minyak & Gas', 'Pabrikan', 'Pouch', 14500, 17000],
  ['8991003', 'Gula Pasir Kristal 1kg', 'Sembako', 'UMKM Desa', 'Kg', 15000, 17500],
  ['8991004', 'Telur Ayam Kampung 1kg', 'Sembako', 'UMKM Desa', 'Kg', 25000, 29000],
  ['8991005', 'Gas LPG 3kg Subsidi', 'Minyak & Gas', 'Pabrikan', 'Tabung', 18000, 21000],
  ['8991006', 'Bakpia & Gudeg Kaleng Desa', 'UMKM Desa', 'UMKM Desa', 'Box', 22000, 28000],
  ['8991007', 'Teh Tubruk Melati Jogja', 'UMKM Desa', 'UMKM Desa', 'Pak', 8000, 11000],
  ['8991008', 'Mie Instan Goreng (1 Dus)', 'Konsumsi', 'Pabrikan', 'Dus', 105000, 116000],
];

const STOK_PER_NODE = {
  'NODE-1': [['8991001', 450], ['8991002', 320], ['8991003', 280], ['8991004', 190], ['8991005', 150], ['8991006', 210], ['8991007', 260], ['8991008', 140]],
  'NODE-2': [['8991001', 12], ['8991002', 44], ['8991003', 32], ['8991004', 18], ['8991005', 24], ['8991006', 35], ['8991007', 50], ['8991008', 16]],
  'NODE-3': [['8991001', 85], ['8991002', 60], ['8991003', 50], ['8991004', 42], ['8991005', 30], ['8991006', 48], ['8991007', 55], ['8991008', 24]],
  'NODE-4': [['8991001', 40], ['8991002', 35], ['8991003', 25], ['8991004', 20], ['8991005', 19], ['8991006', 30], ['8991007', 40], ['8991008', 14]],
  'NODE-5': [['8991001', 30], ['8991002', 28], ['8991003', 22], ['8991004', 16], ['8991005', 15], ['8991006', 25], ['8991007', 38], ['8991008', 12]],
};

const TRX_SEED = [
  ['TRX-SLM-20261116-01', 'NODE-2', 'KSR-SLM-01', 'Budi Santoso', 'MBR-0091', 'TUNAI', 100000, 1200, 104000, 5200, 98800, '14:10:02'],
  ['TRX-BTL-20261116-01', 'NODE-3', 'KSR-BTL-01', 'Sari Wulandari', null, 'QRIS', 140000, 0, 140000, 0, 140000, '13:45:12'],
  ['TRX-KPR-20261116-01', 'NODE-4', null, 'Kasir Wates', 'MBR-0093', 'TUNAI', 120000, 9800, 116000, 5800, 110200, '12:30:40'],
  ['TRX-GKD-20261116-01', 'NODE-5', null, 'Kasir Wonosari', null, 'QRIS', 116000, 0, 116000, 0, 116000, '11:20:15'],
  ['TRX-YK-20261116-01', 'NODE-1', null, 'Outlet Umbulharjo', 'MBR-0092', 'QRIS', 133000, 0, 140000, 7000, 133000, '10:05:00'],
];

const DETAIL_SEED = [
  ['TRX-SLM-20261116-01', '8991001', 'Beras Rojolele 5kg', 'UMKM Desa', 1, 70000, 70000],
  ['TRX-SLM-20261116-01', '8991002', 'Minyak Goreng Kita 1L', 'Pabrikan', 2, 17000, 34000],
  ['TRX-BTL-20261116-01', '8991006', 'Bakpia & Gudeg Kaleng Desa', 'UMKM Desa', 5, 28000, 140000],
  ['TRX-KPR-20261116-01', '8991008', 'Mie Instan Goreng (1 Dus)', 'Pabrikan', 1, 116000, 116000],
  ['TRX-GKD-20261116-01', '8991004', 'Telur Ayam Kampung 1kg', 'UMKM Desa', 4, 29000, 116000],
  ['TRX-YK-20261116-01', '8991001', 'Beras Rojolele 5kg', 'UMKM Desa', 2, 70000, 140000],
];

const EDGE_DDL = `
CREATE TABLE produk (
  barcode    VARCHAR(20) PRIMARY KEY,
  nama       VARCHAR(120) NOT NULL,
  kategori   VARCHAR(40)  NOT NULL,
  origin     ENUM('UMKM Desa','Pabrikan') NOT NULL,
  satuan     VARCHAR(20)  NOT NULL,
  hpp        INT NOT NULL DEFAULT 0,
  harga_jual INT NOT NULL DEFAULT 0,
  aktif      TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE stok_cabang (
  cabang_kode VARCHAR(10) NOT NULL,
  barcode     VARCHAR(20) NOT NULL,
  qty         INT NOT NULL DEFAULT 0,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (cabang_kode, barcode),
  CONSTRAINT fk_edge_stok_prod FOREIGN KEY (barcode) REFERENCES produk(barcode) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE transaksi_pos (
  no_struk    VARCHAR(40) PRIMARY KEY,
  cabang_kode VARCHAR(10) NOT NULL,
  kasir_kode  VARCHAR(20) NULL,
  kasir_nama  VARCHAR(100) NOT NULL,
  member_kode VARCHAR(20) NULL,
  metode      ENUM('TUNAI','QRIS') NOT NULL,
  tunai       INT NOT NULL DEFAULT 0,
  kembali     INT NOT NULL DEFAULT 0,
  kotor       INT NOT NULL DEFAULT 0,
  diskon      INT NOT NULL DEFAULT 0,
  bersih      INT NOT NULL DEFAULT 0,
  waktu       DATETIME NOT NULL,
  is_synced   TINYINT(1) NOT NULL DEFAULT 1,
  status      ENUM('VALID','VOIDED') NOT NULL DEFAULT 'VALID',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE detail_transaksi (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  no_struk   VARCHAR(40) NOT NULL,
  barcode    VARCHAR(20) NOT NULL,
  nama       VARCHAR(120) NOT NULL,
  origin     ENUM('UMKM Desa','Pabrikan') NOT NULL,
  qty        INT NOT NULL,
  harga_jual INT NOT NULL,
  subtotal   INT NOT NULL,
  INDEX idx_detail_struk (no_struk)
) ENGINE=InnoDB;

CREATE TABLE outbox_sync (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  agregat     VARCHAR(30) NOT NULL,
  agregat_id  VARCHAR(40) NOT NULL,
  cabang_kode VARCHAR(10) NULL,
  payload     JSON NOT NULL,
  status      ENUM('NEW','SENT') NOT NULL DEFAULT 'NEW',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at     DATETIME NULL
) ENGINE=InnoDB;
`;

async function initNode1(node) {
  const conn = await mysql.createConnection({
    host: node.host,
    port: node.port,
    user: USER,
    password: PASSWORD,
    multipleStatements: true,
  });
  try {
    const rawInit = fs.readFileSync(path.resolve(__dirname, 'init.sql'), 'utf8');
    // Ambil bagian DDL sampai sebelum INSERT stok_cabang, lalu sesuaikan nama DB & fragmen NODE-1
    const ddlEnd = rawInit.indexOf('-- ============================================================================\n-- SEED DATA');
    if (ddlEnd === -1) throw new Error('Penanda SEED DATA tidak ditemukan di db/init.sql');
    const ddlSql = rawInit.slice(0, ddlEnd).replace(/\bkopdes_mart\b/g, node.db);
    await conn.query(ddlSql);

    // Seed referensi pusat
    await conn.query(`
      INSERT INTO cabang (id, kode, nama, region, jenis, ip_address, ping_ms, online) VALUES
        (1,'NODE-1','Gudang Pusat Umbulharjo','Kota Yogyakarta','PUSAT' ,'103.11.20.1',12,1),
        (2,'NODE-2','Gerai Depok','Sleman','CABANG','192.168.2.1',18,1),
        (3,'NODE-3','Gerai Sewon','Bantul','CABANG','192.168.3.1',24,1),
        (4,'NODE-4','Gerai Wates','Kulon Progo','CABANG','192.168.4.1',38,1),
        (5,'NODE-5','Gerai Wonosari','Gunungkidul','CABANG','192.168.5.1',42,1);

      INSERT INTO karyawan (id, kode, username, nama, password_hash, pin_hash, role, cabang_id, aktif) VALUES
        (1,'KSR-SLM-01','budi.sleman' ,'Budi Santoso'  ,'$2b$10$nGKSf7.ihYUxH9a8NOhsKO/n9DESFjeGt3VmAABVypj2Dw12sXq9O',NULL,'KASIR'      ,2,1),
        (2,'KSR-BTL-01','sari.bantul' ,'Sari Wulandari','$2b$10$txJjJqrhPBeVmvCjEC5yiuNjbh8qwWeOarLMDdHFddtABGnXGhHua',NULL,'KASIR'      ,3,1),
        (3,'SPV-SLM-01','hendro.spv'  ,'Hendro, S.E.'  ,'$2b$10$c4LHXhq2SFmO5fQPLeSobO9Sean375SrDBQQtuGA1V6E6GpCryY5u','$2b$10$SVAa73oC/fwbe9Obtnu1LugMPiiBBkt60HXM1aNIaXCjYSYX9rW5S','SUPERVISOR'  ,2,1),
        (4,'ADM-YK-01' ,'rian.pusat'  ,'Rian Pratama'  ,'$2b$10$3DH7P3gKMq89lTMsBW1sAOyvSX.NdMBdoig6An2J.iuKu19maWtRS',NULL,'ADMIN_PUSAT',1,1),
        (5,'MGR-DIY-01','joko.manajer','Ir. H. Joko'   ,'$2b$10$c7Ln4G4U8KkYAVAHvhwraO3H9Vca2fL2b8pJjLyW624YgkUSPpPaa',NULL,'MANAJER'    ,1,1);

      INSERT INTO member (id, kode, nama, alamat, poin) VALUES
        (1,'MBR-0091','Suharto Wijaya'  ,'Depok, Sleman'        ,145),
        (2,'MBR-0092','Ratna Sari Dewi','Sewon, Bantul'        ,210),
        (3,'MBR-0093','Agus Setiawan'   ,'Wates, Kulon Progo'   , 88),
        (4,'MBR-0094','Endang Sulastri','Wonosari, Gunungkidul',172);

      INSERT INTO supplier (id, nama, kontak) VALUES
        (1,'PT Sembako Nusantara','0274-881920'),
        (2,'Bulog Divre DIY'     ,'0274-556677');
    `);

    for (const p of PRODUK_SEED) {
      await conn.query('INSERT INTO produk (barcode, nama, kategori, origin, satuan, hpp, harga_jual) VALUES (?,?,?,?,?,?,?)', p);
    }

    // HORIZONTAL FRAGMENTATION NYATA: NODE-1 hanya menyimpan baris stok NODE-1!
    for (const [bc, qty] of STOK_PER_NODE['NODE-1']) {
      await conn.query('INSERT INTO stok_cabang (cabang_kode, barcode, qty) VALUES (?,?,?)', ['NODE-1', bc, qty]);
    }

    for (const t of TRX_SEED) {
      await conn.query(
        `INSERT INTO transaksi_pos
          (no_struk, cabang_kode, kasir_kode, kasir_nama, member_kode, metode, tunai, kembali, kotor, diskon, bersih, waktu, is_synced, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,CONCAT(CURDATE(),' ',?),1,'VALID')`,
        t
      );
    }
    for (const d of DETAIL_SEED) {
      await conn.query('INSERT INTO detail_transaksi (no_struk, barcode, nama, origin, qty, harga_jual, subtotal) VALUES (?,?,?,?,?,?,?)', d);
    }

    await conn.query(`
      INSERT INTO mutasi_request (src_node, dst_node, barcode, nama, qty, note, status, waktu, requested_by) VALUES
        ('NODE-1','NODE-2','8991001','Beras Rojolele 5kg',50,'Stok lokal Sleman tersisa 12 karung','PENDING',CONCAT(CURDATE(),' 13:50:00'),'SPV-SLM-01');
      INSERT INTO void_request (no_struk, cabang_kode, kasir_kode, kasir_nama, nominal, alasan, status, requested_at) VALUES
        ('TRX-SLM-20261116-01','NODE-2','KSR-SLM-01','Budi Santoso',98800,'Salah input kuantitas minyak goreng','PENDING',CONCAT(CURDATE(),' 14:12:30'));
      INSERT INTO broadcast_harga (barcode, nama, harga_lama, harga_baru, sumber, waktu, oleh) VALUES
        ('8991001','Beras Rojolele 5kg',68000,70000,'BROADCAST',CONCAT(CURDATE(),' 06:12:04'),'ADM-YK-01');
      INSERT INTO outbox_sync (agregat, agregat_id, cabang_kode, payload, status, created_at, sent_at) VALUES
        ('BROADCAST','8991001','NODE-2','{"tipe":"BROADCAST_HARGA","barcode":"8991001","harga_baru":70000}','NEW',CONCAT(CURDATE(),' 06:12:04'),NULL);
      INSERT INTO inbound_po (no_po, no_sj, supplier_id, supplier_nama, barcode, nama, total_datang, rusak, waktu, oleh) VALUES
        ('PO-202611-009','SJ-881920',1,'PT Sembako Nusantara','8991001','Beras Rojolele 5kg',100,2,CONCAT(CURDATE(),' 09:30:00'),'ADM-YK-01');
      INSERT INTO audit_log (waktu, aktor_kode, aktor_nama, tipe, detail, node) VALUES
        (CONCAT(CURDATE(),' 14:35:10'),'KSR-SLM-01','Budi Santoso','POS_TRX'   ,'Transaksi TRX-SLM-20261116-01 (Rp 98.800) tersinkron ke Master Hub.','NODE-2'),
        (CONCAT(CURDATE(),' 13:50:22'),'SPV-SLM-01','Hendro, S.E.','MUTASI_REQ','Pengajuan mutasi 50 Beras Rojolele 5kg dari Node 1 ke Node 2.','NODE-1'),
        (CONCAT(CURDATE(),' 09:30:00'),'ADM-YK-01' ,'Rian Pratama','INBOUND_PO','PO-202611-009 diterima di Umbulharjo: 98 lolos uji fisik, 2 retur.','NODE-1'),
        (CONCAT(CURDATE(),' 06:12:04'),'ADM-YK-01' ,'Rian Pratama','BROADCAST_HARGA','Harga 8991001 Beras Rojolele 5kg disiarkan 68.000 -> 70.000 ke 5 node.','NODE-1');
    `);
  } finally {
    await conn.end();
  }
}

async function initEdge(node) {
  const conn = await mysql.createConnection({
    host: node.host,
    port: node.port,
    user: USER,
    password: PASSWORD,
    multipleStatements: true,
  });
  try {
    await conn.query(`
      DROP DATABASE IF EXISTS \`${node.db}\`;
      CREATE DATABASE \`${node.db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
      USE \`${node.db}\`;
      ${EDGE_DDL}
    `);

    for (const p of PRODUK_SEED) {
      await conn.query(
        `INSERT INTO produk (barcode, nama, kategori, origin, satuan, hpp, harga_jual)
         VALUES (?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE
           nama=VALUES(nama), kategori=VALUES(kategori), origin=VALUES(origin),
           satuan=VALUES(satuan), hpp=VALUES(hpp), harga_jual=VALUES(harga_jual), aktif=1`,
        p
      );
    }
    for (const [bc, qty] of STOK_PER_NODE[node.kode]) {
      await conn.query(
        `INSERT INTO stok_cabang (cabang_kode, barcode, qty) VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE qty=VALUES(qty)`,
        [node.kode, bc, qty]
      );
    }
    const localTrx = TRX_SEED.filter((t) => t[1] === node.kode);
    for (const t of localTrx) {
      await conn.query(
        `INSERT INTO transaksi_pos
          (no_struk, cabang_kode, kasir_kode, kasir_nama, member_kode, metode, tunai, kembali, kotor, diskon, bersih, waktu, is_synced, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,CONCAT(CURDATE(),' ',?),1,'VALID')`,
        t
      );
      const localDetails = DETAIL_SEED.filter((d) => d[0] === t[0]);
      for (const d of localDetails) {
        await conn.query('INSERT INTO detail_transaksi (no_struk, barcode, nama, origin, qty, harga_jual, subtotal) VALUES (?,?,?,?,?,?,?)', d);
      }
    }
  } finally {
    await conn.end();
  }
}

(async () => {
  console.log('[init-5node] Menginisialisasi 5 server fisik MySQL Kopdes Mart DIY...');
  // Inisialisasi Edge DB lebih dahulu agar outbox_worker pada backend tidak
  // beradu dengan pengisian tabel produk saat re-seed.
  for (const edge of NODES.slice(1)) {
    await initEdge(edge);
    console.log(`  OK  ${edge.kode} -> ${edge.host}:${edge.port}/${edge.db} (Edge DB, 5 tabel, ${STOK_PER_NODE[edge.kode].length} baris stok)`);
  }
  await initNode1(NODES[0]);
  console.log(`  OK  ${NODES[0].kode} -> ${NODES[0].host}:${NODES[0].port}/${NODES[0].db} (Master Hub, 15 tabel, ${STOK_PER_NODE['NODE-1'].length} baris stok)`);
  console.log('[init-5node] Selesai! Seluruh 5 simpul MySQL siap.');
})().catch((err) => {
  console.error('[init-5node] GAGAL:', err.message);
  process.exit(1);
});
