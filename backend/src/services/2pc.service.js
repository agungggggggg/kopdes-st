// =====================================================================
// ROUTE 2PC SERVICE - Koordinator Two-Phase Commit mutasi stok antar node.
// Mendukung eksekusi lintas-server nyata (DB_MODE=distributed: koneksi
// terpisah ke server MySQL src & dst + Coordinator NODE-1) maupun mode 1 DB.
// Fase: PREPARE -> VOTE -> DECISION (GLOBAL_COMMIT / GLOBAL_ABORT).
// =====================================================================
const {
  pool, logAudit, isDistributedMode, getNodePool, getNodeDbInfo,
} = require('../config/db');
const HttpError = require('../middleware/httpError');

const nowIso = () => new Date().toISOString(); // ts fase format ISO

function dbTag(nodeKode) {
  const info = getNodeDbInfo(nodeKode);
  return `${nodeKode} [:${info.port}/${info.database}]`;
}

async function execute2pc({ src, dst, barcode, qty, simulate_timeout = false, mutasi_request_id = null, aktor = null }) {
  // --- Validasi input koordinator (kesalahan pemanggil -> 400, bukan ABORT) ---
  if (!src || !dst || !barcode) throw new HttpError(400, 'src_node, dst_node, barcode wajib diisi');
  const nQty = Math.floor(Number(qty));
  if (!Number.isFinite(Number(qty)) || nQty <= 0) throw new HttpError(400, 'qty harus angka > 0');
  if (src === dst) throw new HttpError(400, 'Node sumber dan tujuan tidak boleh sama');

  const dist = isDistributedMode();
  const coordConn = await pool.getConnection();
  let srcConn = null;
  let dstConn = null;
  let srcCommitted = false;
  let dstCommitted = false;
  const phases = [];

  try {
    await coordConn.beginTransaction();

    const [cabangRows] = await coordConn.query('SELECT kode, online FROM cabang WHERE kode IN (?, ?)', [src, dst]);
    const onlineMap = new Map(cabangRows.map((c) => [c.kode, !!c.online]));
    if (!onlineMap.has(src)) throw new HttpError(400, `Node sumber ${src} tidak dikenal`);
    if (!onlineMap.has(dst)) throw new HttpError(400, `Node tujuan ${dst} tidak dikenal`);

    const produk = (await coordConn.query('SELECT barcode, nama FROM produk WHERE barcode = ?', [barcode]))[0][0] || null;

    // --- Awal state machine: PENDING ---
    const [insMutasi] = await coordConn.query(
      `INSERT INTO mutasi_stok (src_node, dst_node, barcode, nama, qty, status, detail, waktu, initiated_by)
       VALUES (?,?,?,?,?,'PENDING','Koordinator memulai sesi 2PC', NOW(), ?)`,
      [src, dst, barcode, produk ? produk.nama : null, nQty, aktor ? aktor.sub : null]
    );
    const mutasiId = insMutasi.insertId;

    // ================= FASE 1: PREPARE =================
    let srcDbUp = true;
    let dstDbUp = true;
    let stokSrc = 0;

    if (!dist) {
      const lockedNodes = [src, dst].sort();
      const stokMap = {};
      for (const nodeKode of lockedNodes) {
        const [sRows] = await coordConn.query(
          'SELECT cabang_kode, qty FROM stok_cabang WHERE cabang_kode = ? AND barcode = ? FOR UPDATE',
          [nodeKode, barcode]
        );
        stokMap[nodeKode] = sRows.length ? sRows[0].qty : 0;
      }
      stokSrc = stokMap[src] ?? 0;
    } else {
      try {
        srcConn = await getNodePool(src).getConnection();
        await srcConn.beginTransaction();
        const [sRows] = await srcConn.query(
          'SELECT qty FROM stok_cabang WHERE cabang_kode = ? AND barcode = ? FOR UPDATE',
          [src, barcode]
        );
        stokSrc = sRows.length ? sRows[0].qty : 0;
      } catch {
        srcDbUp = false;
      }

      try {
        dstConn = await getNodePool(dst).getConnection();
        await dstConn.beginTransaction();
        await dstConn.query(
          'SELECT qty FROM stok_cabang WHERE cabang_kode = ? AND barcode = ? FOR UPDATE',
          [dst, barcode]
        );
      } catch {
        dstDbUp = false;
      }
    }

    const srcSiap = onlineMap.get(src) && srcDbUp;
    const dstSiap = onlineMap.get(dst) && dstDbUp;
    phases.push({
      fase: 'PREPARE',
      detail: `Kunci baris stok ${barcode} pada ${dbTag(src)} & ${dbTag(dst)} (FOR UPDATE): ${src} ${srcSiap ? 'online' : 'offline'} (tersedia ${stokSrc}, diminta ${nQty}); ${dst} ${dstSiap ? 'online' : 'offline/tak siap'}`,
      ts: nowIso(),
    });

    // ================= FASE 2: VOTE =================
    let alasanAbort = null;
    if (!produk) alasanAbort = `VOTE_ABORT: produk ${barcode} tidak terdaftar di katalog`;
    else if (!srcSiap) alasanAbort = `VOTE_ABORT: node sumber ${src} offline`;
    else if (stokSrc < nQty) alasanAbort = `VOTE_ABORT: stok ${src} tidak cukup (${stokSrc} < ${nQty})`;
    else if (!dstSiap) alasanAbort = `VOTE_ABORT: node tujuan ${dst} offline`;
    else if (simulate_timeout) alasanAbort = `VOTE_ABORT: simulasi timeout - ${dst} tidak menjawab koordinator`;

    if (alasanAbort) {
      if (srcConn) { try { await srcConn.rollback(); } catch { /* abaikan */ } }
      if (dstConn) { try { await dstConn.rollback(); } catch { /* abaikan */ } }
      phases.push({ fase: 'VOTE', detail: alasanAbort, ts: nowIso() });
      phases.push({ fase: 'DECISION', detail: 'GLOBAL_ABORT: rollback penuh, tidak ada stok berpindah', ts: nowIso() });
      await coordConn.query("UPDATE mutasi_stok SET status = 'ABORTED', detail = ? WHERE id = ?", [alasanAbort, mutasiId]);
      await logAudit(coordConn, {
        aktorKode: aktor ? aktor.sub : null,
        aktorNama: aktor ? aktor.nama : null,
        tipe: '2PC_ABORT',
        detail: `2PC ${src}->${dst} ${barcode} x${nQty} -> ABORTED (${alasanAbort})`,
        node: src,
      });
      await coordConn.commit();
      return { status: 'ABORTED', phases };
    }

    phases.push({ fase: 'VOTE', detail: 'VOTE_COMMIT 2/2 (node sumber siap, node tujuan siap)', ts: nowIso() });
    await coordConn.query("UPDATE mutasi_stok SET status = 'PREPARED', detail = 'Kedua peserta VOTE_COMMIT' WHERE id = ?", [mutasiId]);

    // ================= FASE 3: DECISION - GLOBAL_COMMIT =================
    const pSrcConn = dist ? srcConn : coordConn;
    const pDstConn = dist ? dstConn : coordConn;

    await pSrcConn.query(
      'UPDATE stok_cabang SET qty = qty - ? WHERE cabang_kode = ? AND barcode = ?',
      [nQty, src, barcode]
    );
    await pDstConn.query(
      `INSERT INTO stok_cabang (cabang_kode, barcode, qty) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE qty = qty + VALUES(qty)`,
      [dst, barcode, nQty]
    );

    if (dist) {
      await srcConn.commit();
      srcCommitted = true;
      await dstConn.commit();
      dstCommitted = true;
    }

    await coordConn.query(
      "UPDATE mutasi_stok SET status = 'COMMITTED', detail = ? WHERE id = ?",
      [`COMMIT: ${nQty} unit ${barcode} berpindah ${src}->${dst}`, mutasiId]
    );
    const reqId = Number(mutasi_request_id);
    if (Number.isInteger(reqId) && reqId > 0) {
      await coordConn.query(
        "UPDATE mutasi_request SET status = 'PROCESSED' WHERE id = ? AND status = 'PENDING'",
        [reqId]
      );
    }
    await coordConn.query(
      `INSERT INTO outbox_sync (agregat, agregat_id, cabang_kode, payload, status, created_at)
       VALUES ('MUTASI', ?, ?, ?, 'NEW', NOW())`,
      [String(mutasiId), dst, JSON.stringify({
        tipe: 'MUTASI_STOK',
        mutasi_id: mutasiId,
        src_node: src,
        dst_node: dst,
        barcode,
        qty: nQty,
      })]
    );
    await logAudit(coordConn, {
      aktorKode: aktor ? aktor.sub : null,
      aktorNama: aktor ? aktor.nama : null,
      tipe: '2PC_COMMIT',
      detail: `2PC COMMIT: ${nQty} ${produk.nama} (${barcode}) ${src}->${dst}`,
      node: src,
    });
    phases.push({
      fase: 'DECISION',
      detail: `GLOBAL_COMMIT: stok ${dbTag(src)} -${nQty}, stok ${dbTag(dst)} +${nQty} (atomik 2PC)`,
      ts: nowIso(),
    });

    await coordConn.commit();
    return { status: 'COMMITTED', phases };
  } catch (err) {
    if (srcConn && !srcCommitted) { try { await srcConn.rollback(); } catch { /* abaikan */ } }
    if (dstConn && !dstCommitted) { try { await dstConn.rollback(); } catch { /* abaikan */ } }
    try { await coordConn.rollback(); } catch (e) { console.error('[2pc] rollback gagal:', e.message); }
    if (dist && srcCommitted) {
      try {
        await getNodePool(src).query(
          'UPDATE stok_cabang SET qty = qty + ? WHERE cabang_kode = ? AND barcode = ?',
          [nQty, src, barcode]
        );
      } catch (ce) {
        console.error(`[2pc] kompensasi ${src} gagal:`, ce.message);
      }
    }
    if (dist && dstCommitted) {
      try {
        await getNodePool(dst).query(
          'UPDATE stok_cabang SET qty = GREATEST(0, qty - ?) WHERE cabang_kode = ? AND barcode = ?',
          [nQty, dst, barcode]
        );
      } catch (ce) {
        console.error(`[2pc] kompensasi ${dst} gagal:`, ce.message);
      }
    }
    throw err;
  } finally {
    if (srcConn) srcConn.release();
    if (dstConn) dstConn.release();
    coordConn.release();
  }
}

module.exports = { execute2pc };
