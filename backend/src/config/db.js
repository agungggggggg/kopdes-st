// =====================================================================
// KONFIGURASI DATABASE - Kopdes Mart DIY (Tugas Akhir Sistem Terdistribusi)
// Mendukung dua mode:
//   * DB_MODE=distributed : 5 pool MySQL independen (NODE-1..NODE-5)
//   * DB_MODE=single      : 1 pool MySQL bersama (fallback kompatibilitas)
// Master Hub (NODE-1) menjadi `pool` utama untuk tabel referensi/konsolidasi.
// =====================================================================
require('dotenv').config();
const mysql = require('mysql2/promise');

const NODE_CODES = ['NODE-1', 'NODE-2', 'NODE-3', 'NODE-4', 'NODE-5'];

function isDistributedMode() {
  return String(process.env.DB_MODE || 'single').toLowerCase() === 'distributed';
}

const commonPoolOpts = {
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : 'kopdes',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  connectTimeout: 2500,
  dateStrings: true,    // DATETIME dibaca 'YYYY-MM-DD HH:MM:SS'
  decimalNumbers: true, // hasil SUM/DECIMAL langsung number JS
  // FOUND_ROWS dinonaktifkan agar affectedRows = 0 saat INSERT ... ON DUPLICATE
  // KEY UPDATE tidak mengubah apa pun (fondasi gate idempotensi no_struk).
  flags: '-FOUND_ROWS',
};

const NODE_DB_INFO = {
  'NODE-1': {
    host: process.env.DB_NODE1_HOST || process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_NODE1_PORT || 3311),
    database: process.env.DB_NODE1_NAME || 'kopdes_node1',
  },
  'NODE-2': {
    host: process.env.DB_NODE2_HOST || process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_NODE2_PORT || 3312),
    database: process.env.DB_NODE2_NAME || 'kopdes_node2',
  },
  'NODE-3': {
    host: process.env.DB_NODE3_HOST || process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_NODE3_PORT || 3313),
    database: process.env.DB_NODE3_NAME || 'kopdes_node3',
  },
  'NODE-4': {
    host: process.env.DB_NODE4_HOST || process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_NODE4_PORT || 3314),
    database: process.env.DB_NODE4_NAME || 'kopdes_node4',
  },
  'NODE-5': {
    host: process.env.DB_NODE5_HOST || process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_NODE5_PORT || 3315),
    database: process.env.DB_NODE5_NAME || 'kopdes_node5',
  },
};

const singleInfo = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME || 'kopdes_mart',
};

const nodePools = new Map();
let pool;

if (isDistributedMode()) {
  for (const kode of NODE_CODES) {
    const info = NODE_DB_INFO[kode];
    nodePools.set(kode, mysql.createPool({ ...commonPoolOpts, host: info.host, port: info.port, database: info.database }));
  }
  pool = nodePools.get('NODE-1');
} else {
  pool = mysql.createPool({ ...commonPoolOpts, host: singleInfo.host, port: singleInfo.port, database: singleInfo.database });
  for (const kode of NODE_CODES) {
    nodePools.set(kode, pool);
  }
}

function getNodePool(nodeKode) {
  return nodePools.get(nodeKode) || pool;
}

function getNodeDbInfo(nodeKode) {
  return isDistributedMode() ? (NODE_DB_INFO[nodeKode] || NODE_DB_INFO['NODE-1']) : singleInfo;
}

// Jalankan query pada Master Hub (atau pool tunggal)
async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

// Ambil satu baris pertama (atau null) dari Master Hub
async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows.length ? rows[0] : null;
}

// Pembungkus transaksi pada pool node tertentu
async function withNodeTransaction(nodeKode, fn) {
  const targetPool = getNodePool(nodeKode);
  const conn = await targetPool.getConnection();
  try {
    await conn.beginTransaction();
    const hasil = await fn(conn);
    await conn.commit();
    return hasil;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (e) {
      console.error(`[db:${nodeKode}] rollback gagal:`, e.message);
    }
    throw err;
  } finally {
    conn.release();
  }
}

// Pembungkus transaksi pada Master Hub (NODE-1)
async function withTransaction(fn) {
  return withNodeTransaction('NODE-1', fn);
}

// Uji konektivitas & ukur latensi nyata ke server MySQL simpul tertentu
async function pingNode(nodeKode, timeoutMs = 1500) {
  const targetPool = getNodePool(nodeKode);
  const t0 = Date.now();
  let timerId = null;
  try {
    await Promise.race([
      targetPool.query('SELECT 1'),
      new Promise((_, reject) => {
        timerId = setTimeout(() => reject(new Error('DB ping timeout')), timeoutMs);
      }),
    ]);
    return { reachable: true, ping_ms: Math.max(1, Date.now() - t0) };
  } catch {
    return { reachable: false, ping_ms: null };
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}

// Tulis audit_log ke Master Hub
async function logAudit(conn, { aktorKode = null, aktorNama = null, tipe, detail = '', node = null }) {
  const sql = 'INSERT INTO audit_log (waktu, aktor_kode, aktor_nama, tipe, detail, node) VALUES (NOW(),?,?,?,?,?)';
  const params = [aktorKode, aktorNama, tipe, detail, node];
  if (conn) return conn.query(sql, params);
  return pool.query(sql, params);
}

// Data karyawan + cabang untuk payload user (tanpa menyebarkan hash ke respons)
async function getKaryawan(kode) {
  return queryOne(
    `SELECT k.kode, k.username, k.nama, k.role, k.password_hash, k.pin_hash, k.cabang_id,
            c.kode AS cabang_kode, c.nama AS cabang_nama, c.region
       FROM karyawan k
       JOIN cabang c ON c.id = k.cabang_id
      WHERE k.kode = ?
      LIMIT 1`,
    [kode]
  );
}

async function closeAllPools() {
  const closed = new Set();
  for (const p of nodePools.values()) {
    if (!closed.has(p)) {
      closed.add(p);
      try {
        await p.end();
      } catch {
        /* abaikan saat shutdown */
      }
    }
  }
}

module.exports = {
  pool,
  NODE_CODES,
  isDistributedMode,
  getNodePool,
  getNodeDbInfo,
  query,
  queryOne,
  withTransaction,
  withNodeTransaction,
  pingNode,
  logAudit,
  getKaryawan,
  closeAllPools,
};
