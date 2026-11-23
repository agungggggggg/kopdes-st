// =====================================================================
// TRANSACTIONAL OUTBOX WORKER DAEMON - Kopdes Mart DIY
// Mengirim event pada outbox_sync (status 'NEW' -> 'SENT') secara
// asinkron di latar belakang dengan Exponential Backoff per node
// (5 detik -> 15 detik -> 45 detik) saat node target sedang OFFLINE.
// Pada DB_MODE=distributed, event BROADCAST / PRODUK_BARU juga langsung
// mereplikasi data produk ke database fisik node tujuan!
// =====================================================================
const { pool, isDistributedMode, getNodePool } = require('../config/db');

const POLL_MS = 5000;
const BACKOFF_MS = [5000, 15000, 45000];

let timer = null;
let running = false;
let ticks = 0;
let sentTotal = 0;
const nodeBackoff = new Map(); // cabang_kode -> { attempts, nextRetryAt }

async function replicateEventToEdge(ev) {
  if (!isDistributedMode() || !ev.cabang_kode || ev.cabang_kode === 'NODE-1') return;
  const edgePool = getNodePool(ev.cabang_kode);

  if (ev.agregat === 'PRODUK_HAPUS') {
    let softOnly = false;
    try {
      const payload = typeof ev.payload === 'string' ? JSON.parse(ev.payload) : ev.payload;
      softOnly = Boolean(payload && payload.soft_deleted);
    } catch {
      softOnly = false;
    }
    await edgePool.query('DELETE FROM stok_cabang WHERE barcode = ?', [ev.agregat_id]);
    if (softOnly) {
      await edgePool.query('UPDATE produk SET aktif = 0 WHERE barcode = ?', [ev.agregat_id]);
    } else {
      try {
        await edgePool.query('DELETE FROM produk WHERE barcode = ?', [ev.agregat_id]);
      } catch {
        await edgePool.query('UPDATE produk SET aktif = 0 WHERE barcode = ?', [ev.agregat_id]);
      }
    }
    return;
  }

  if (ev.agregat !== 'BROADCAST' && ev.agregat !== 'PRODUK_BARU' && ev.agregat !== 'PRODUK_UPDATE') return;

  const [pRows] = await pool.query(
    'SELECT barcode, nama, kategori, origin, satuan, hpp, harga_jual, aktif FROM produk WHERE barcode = ?',
    [ev.agregat_id]
  );
  if (!pRows.length) return;
  const p = pRows[0];
  await edgePool.query(
    `INSERT INTO produk (barcode, nama, kategori, origin, satuan, hpp, harga_jual, aktif)
     VALUES (?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE
       nama = VALUES(nama), kategori = VALUES(kategori), origin = VALUES(origin),
       satuan = VALUES(satuan), hpp = VALUES(hpp), harga_jual = VALUES(harga_jual), aktif = VALUES(aktif)`,
    [p.barcode, p.nama, p.kategori, p.origin, p.satuan, p.hpp, p.harga_jual, p.aktif ?? 1]
  );
  if (ev.agregat === 'PRODUK_BARU') {
    await edgePool.query(
      'INSERT IGNORE INTO stok_cabang (cabang_kode, barcode, qty) VALUES (?,?,?)',
      [ev.cabang_kode, p.barcode, 20]
    );
  }
}

/**
 * Jalankan satu siklus pemrosesan outbox (aman dipanggil manual untuk pengujian).
 * @returns {Promise<{processed: number, sent: number, deferred: number}>}
 */
async function processOnce() {
  if (running) return { processed: 0, sent: 0, deferred: 0 };
  running = true;
  ticks += 1;
  let processed = 0;
  let sent = 0;
  let deferred = 0;

  try {
    const [events] = await pool.query(
      "SELECT id, agregat, agregat_id, cabang_kode, payload FROM outbox_sync WHERE status = 'NEW' ORDER BY id ASC LIMIT 20"
    );
    if (!events.length) return { processed: 0, sent: 0, deferred: 0 };

    const [cabangRows] = await pool.query('SELECT kode, online FROM cabang');
    const onlineMap = new Map(cabangRows.map((c) => [c.kode, !!c.online]));
    const now = Date.now();

    for (const ev of events) {
      processed += 1;
      const node = ev.cabang_kode;
      const bo = node ? nodeBackoff.get(node) : null;
      if (bo && now < bo.nextRetryAt) {
        deferred += 1;
        continue;
      }

      const isOnline = !node || onlineMap.get(node) !== false;
      if (isOnline) {
        try {
          await replicateEventToEdge(ev);
          await pool.query("UPDATE outbox_sync SET status = 'SENT', sent_at = NOW() WHERE id = ? AND status = 'NEW'", [ev.id]);
          if (node) nodeBackoff.delete(node);
          sent += 1;
          sentTotal += 1;
        } catch {
          const attempts = bo ? bo.attempts + 1 : 0;
          const delay = BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)];
          if (node) nodeBackoff.set(node, { attempts, nextRetryAt: now + delay });
          deferred += 1;
        }
      } else {
        const attempts = bo ? bo.attempts + 1 : 0;
        const delay = BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)];
        nodeBackoff.set(node, { attempts, nextRetryAt: now + delay });
        deferred += 1;
      }
    }
  } catch (err) {
    console.error('[outbox-worker] gagal memproses outbox:', err.message);
  } finally {
    running = false;
  }

  return { processed, sent, deferred };
}

function start() {
  if (process.env.DISABLE_OUTBOX_WORKER === '1' || timer) return;
  timer = setInterval(() => {
    processOnce();
  }, POLL_MS);
  if (typeof timer.unref === 'function') timer.unref();
}

function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function getStats() {
  const backoff = {};
  for (const [k, v] of nodeBackoff.entries()) {
    backoff[k] = {
      attempts: v.attempts + 1,
      next_retry_in_ms: Math.max(0, v.nextRetryAt - Date.now()),
    };
  }
  return {
    active: Boolean(timer),
    poll_ms: POLL_MS,
    ticks,
    sent_total: sentTotal,
    backoff,
  };
}

module.exports = { start, stop, processOnce, getStats, BACKOFF_MS };
