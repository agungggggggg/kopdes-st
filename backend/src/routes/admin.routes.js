// =====================================================================
// ROUTE ADMIN PUSAT - katalog induk, broadcast harga, 2PC, antrean
// mutasi, penerimaan PO. Seluruh /api/admin/* hanya ADMIN_PUSAT.
//   GET    /api/admin/products            -> katalog penuh + stok per node
//   POST   /api/admin/products            -> produk baru + stok awal (NODE-1:100, lain:20)
//   PUT    /api/admin/products/:barcode   -> update; harga berubah -> broadcast 5 node
//   DELETE /api/admin/products/:barcode   -> hapus produk
//   POST   /api/admin/broadcast           -> siarkan harga (broadcast_harga + outbox)
//   GET    /api/admin/broadcasts          -> riwayat broadcast
//   GET    /api/admin/matrix              -> matriks stok per node
//   POST   /api/admin/2pc/execute         -> jalankan Two-Phase Commit
//   GET    /api/admin/mutasi-queue        -> antrean mutasi PENDING
//   GET    /api/admin/inbound             -> riwayat penerimaan PO
//   POST   /api/admin/inbound             -> terima PO: stok NODE-1 += lolos
// =====================================================================
const express = require('express');
const {
  query, queryOne, withTransaction, logAudit, getKaryawan, isDistributedMode, getNodePool,
} = require('../config/db');
const HttpError = require('../middleware/httpError');
const { requireRole } = require('../middleware/auth');
const { execute2pc } = require('../services/2pc.service');
const outboxWorker = require('../services/outbox.worker');

const router = express.Router();

// Guard role untuk SEMUA endpoint di file ini
router.use(requireRole('ADMIN_PUSAT'));

// Nama aktor utk audit (JWT hanya menyimpan kode)
async function aktorDari(req) {
  const k = await getKaryawan(req.user.sub);
  return { sub: req.user.sub, nama: k ? k.nama : null };
}

// Katalog + matriks stok per node (dipakai GET /admin/products & /admin/matrix)
async function fetchKatalog() {
  const produk = await query(
    'SELECT barcode, nama, kategori, origin, satuan, hpp, harga_jual FROM produk WHERE aktif = 1 ORDER BY barcode'
  );
  const cabang = await query('SELECT kode FROM cabang ORDER BY id');
  const stocks = {};
  for (const p of produk) {
    stocks[p.barcode] = {};
    for (const c of cabang) stocks[p.barcode][c.kode] = 0;
  }

  if (!isDistributedMode()) {
    const stokRows = await query('SELECT barcode, cabang_kode, qty FROM stok_cabang');
    for (const s of stokRows) {
      if (stocks[s.barcode]) stocks[s.barcode][s.cabang_kode] = s.qty;
    }
  } else {
    await Promise.all(
      cabang.map(async (c) => {
        try {
          const [rows] = await getNodePool(c.kode).query(
            'SELECT barcode, qty FROM stok_cabang WHERE cabang_kode = ?',
            [c.kode]
          );
          for (const s of rows) {
            if (stocks[s.barcode]) stocks[s.barcode][c.kode] = s.qty;
          }
        } catch {
          /* simpul unreachable: pertahankan 0 */
        }
      })
    );
  }

  return produk.map((p) => {
    const stocksP = stocks[p.barcode];
    const total = Object.values(stocksP).reduce((a, b) => a + Number(b || 0), 0);
    return { ...p, stocks: stocksP, total };
  });
}

// Replikasi data produk ke simpul edge online (NODE-2..5); kembalikan set node yang berhasil langsung
async function replikasiProdukKeEdgeOnline(conn, p) {
  const replicated = new Set();
  if (!isDistributedMode()) return replicated;
  const [nodes] = await conn.query("SELECT kode, online FROM cabang WHERE kode <> 'NODE-1' ORDER BY id");
  await Promise.all(
    nodes.filter((n) => !!n.online).map(async (n) => {
      try {
        await getNodePool(n.kode).query(
          `INSERT INTO produk (barcode, nama, kategori, origin, satuan, hpp, harga_jual, aktif)
           VALUES (?,?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE
             nama = VALUES(nama), kategori = VALUES(kategori), origin = VALUES(origin),
             satuan = VALUES(satuan), hpp = VALUES(hpp), harga_jual = VALUES(harga_jual), aktif = VALUES(aktif)`,
          [p.barcode, p.nama, p.kategori, p.origin, p.satuan, p.hpp, p.harga_jual, p.aktif ?? 1]
        );
        replicated.add(n.kode);
      } catch {
        /* biarkan outbox.worker memproses dengan backoff */
      }
    })
  );
  return replicated;
}

// Tulis broadcast_harga + outbox_sync utk kelima node + replikasi langsung ke edge online.
async function siarkanHarga(conn, { barcode, nama, hargaLama, hargaBaru, sumber, oleh }) {
  await conn.query(
    'INSERT INTO broadcast_harga (barcode, nama, harga_lama, harga_baru, sumber, waktu, oleh) VALUES (?,?,?,?,?,NOW(),?)',
    [barcode, nama, hargaLama, hargaBaru, sumber, oleh]
  );
  const pRow = (await conn.query(
    'SELECT barcode, nama, kategori, origin, satuan, hpp, harga_jual, aktif FROM produk WHERE barcode = ?',
    [barcode]
  ))[0][0];
  const replicated = pRow ? await replikasiProdukKeEdgeOnline(conn, pRow) : new Set();

  const nodes = (await conn.query('SELECT kode FROM cabang ORDER BY id'))[0];
  for (const c of nodes) {
    const alreadySynced = isDistributedMode() && (c.kode === 'NODE-1' || replicated.has(c.kode));
    await conn.query(
      `INSERT INTO outbox_sync (agregat, agregat_id, cabang_kode, payload, status, created_at, sent_at)
       VALUES ('BROADCAST', ?, ?, ?, ?, NOW(), ?)`,
      [
        barcode,
        c.kode,
        JSON.stringify({ tipe: 'BROADCAST_HARGA', barcode, harga_baru: hargaBaru }),
        alreadySynced ? 'SENT' : 'NEW',
        alreadySynced ? new Date() : null,
      ]
    );
  }
}

// GET /api/admin/products - katalog penuh
router.get('/products', async (req, res) => {
  res.json(await fetchKatalog());
});

// GET /api/admin/matrix - matriks stok 5 node + total
router.get('/matrix', async (req, res) => {
  const rows = await fetchKatalog();
  res.json(rows.map(p => ({ barcode: p.barcode, nama: p.nama, satuan: p.satuan, stocks: p.stocks, total: p.total })));
});

// POST /api/admin/products - produk baru + stok awal (NODE-1: 100, gerai: 20)
router.post('/products', async (req, res) => {
  const { barcode, nama, kategori, origin, satuan, hpp, harga_jual } = req.body || {};
  if (!barcode || !nama || !satuan) throw new HttpError(400, 'barcode, nama, dan satuan wajib diisi');
  const nHpp = Number(hpp);
  const nJual = Number(harga_jual);
  if (!Number.isFinite(nHpp) || nHpp < 0 || !Number.isFinite(nJual) || nJual < 0) {
    throw new HttpError(400, 'hpp dan harga_jual harus angka >= 0');
  }
  if (await queryOne('SELECT barcode FROM produk WHERE barcode = ?', [barcode])) {
    throw new HttpError(409, `Produk ${barcode} sudah ada di katalog`);
  }
  const aktor = await aktorDari(req);
  const prodData = {
    barcode,
    nama,
    kategori: kategori || 'Sembako',
    origin: origin || 'Pabrikan',
    satuan,
    hpp: Math.round(nHpp),
    harga_jual: Math.round(nJual),
    aktif: 1,
  };
  await withTransaction(async (conn) => {
    await conn.query(
      'INSERT INTO produk (barcode, nama, kategori, origin, satuan, hpp, harga_jual) VALUES (?,?,?,?,?,?,?)',
      [prodData.barcode, prodData.nama, prodData.kategori, prodData.origin, prodData.satuan, prodData.hpp, prodData.harga_jual]
    );
    if (!isDistributedMode()) {
      const nodes = (await conn.query('SELECT kode FROM cabang ORDER BY id'))[0];
      for (const c of nodes) {
        await conn.query(
          'INSERT INTO stok_cabang (cabang_kode, barcode, qty) VALUES (?,?,?)',
          [c.kode, barcode, c.kode === 'NODE-1' ? 100 : 20]
        );
      }
    } else {
      await conn.query('INSERT INTO stok_cabang (cabang_kode, barcode, qty) VALUES (?,?,?)', ['NODE-1', barcode, 100]);
      const [edges] = await conn.query("SELECT kode, online FROM cabang WHERE kode <> 'NODE-1' ORDER BY id");
      for (const c of edges) {
        let okEdge = false;
        if (c.online) {
          try {
            const ep = getNodePool(c.kode);
            await ep.query(
              `INSERT INTO produk (barcode, nama, kategori, origin, satuan, hpp, harga_jual, aktif)
               VALUES (?,?,?,?,?,?,?,1)
               ON DUPLICATE KEY UPDATE
                 nama=VALUES(nama), kategori=VALUES(kategori), origin=VALUES(origin),
                 satuan=VALUES(satuan), hpp=VALUES(hpp), harga_jual=VALUES(harga_jual), aktif=1`,
              [prodData.barcode, prodData.nama, prodData.kategori, prodData.origin, prodData.satuan, prodData.hpp, prodData.harga_jual]
            );
            await ep.query('INSERT IGNORE INTO stok_cabang (cabang_kode, barcode, qty) VALUES (?,?,?)', [c.kode, barcode, 20]);
            okEdge = true;
          } catch {
            okEdge = false;
          }
        }
        await conn.query(
          `INSERT INTO outbox_sync (agregat, agregat_id, cabang_kode, payload, status, created_at, sent_at)
           VALUES ('PRODUK_BARU', ?, ?, ?, ?, NOW(), ?)`,
          [barcode, c.kode, JSON.stringify({ tipe: 'PRODUK_BARU', barcode }), okEdge ? 'SENT' : 'NEW', okEdge ? new Date() : null]
        );
      }
    }
    await logAudit(conn, {
      aktorKode: aktor.sub,
      aktorNama: aktor.nama,
      tipe: 'PRODUK_BARU',
      detail: `Produk baru ${nama} (${barcode}) Rp ${Math.round(nJual)} + stok awal 5 node (100/20)`,
      node: 'NODE-1',
    });
  });
  res.status(201).json({ ok: true, barcode });
});

// PUT /api/admin/products/:barcode - update data; harga berubah -> broadcast 5 node
router.put('/products/:barcode', async (req, res) => {
  const bc = req.params.barcode;
  const { nama, kategori, origin, satuan, hpp, harga_jual } = req.body || {};
  const prod = await queryOne('SELECT barcode, nama, harga_jual FROM produk WHERE barcode = ?', [bc]);
  if (!prod) throw new HttpError(404, `Produk ${bc} tidak ditemukan`);

  const sets = [];
  const params = [];
  let hargaBaru = null;
  if (nama !== undefined) { sets.push('nama = ?'); params.push(String(nama)); }
  if (kategori !== undefined) { sets.push('kategori = ?'); params.push(String(kategori)); }
  if (origin !== undefined) {
    const val = String(origin).trim();
    if (val !== 'UMKM Desa' && val !== 'Pabrikan') {
      throw new HttpError(400, "origin harus 'UMKM Desa' atau 'Pabrikan'");
    }
    sets.push('origin = ?'); params.push(val);
  }
  if (satuan !== undefined) {
    const s = String(satuan).trim();
    if (!s) throw new HttpError(400, 'satuan tidak boleh kosong');
    sets.push('satuan = ?'); params.push(s);
  }
  if (hpp !== undefined) {
    const v = Number(hpp);
    if (!Number.isFinite(v) || v < 0) throw new HttpError(400, 'hpp harus angka >= 0');
    sets.push('hpp = ?'); params.push(Math.round(v));
  }
  if (harga_jual !== undefined) {
    const v = Number(harga_jual);
    if (!Number.isFinite(v) || v < 0) throw new HttpError(400, 'harga_jual harus angka >= 0');
    hargaBaru = Math.round(v);
    sets.push('harga_jual = ?'); params.push(hargaBaru);
  }
  if (!sets.length) throw new HttpError(400, 'Tidak ada field utk diubah (nama/kategori/origin/satuan/hpp/harga_jual)');

  const hargaBerubah = hargaBaru !== null && hargaBaru !== prod.harga_jual;
  const aktor = await aktorDari(req);
  await withTransaction(async (conn) => {
    await conn.query(`UPDATE produk SET ${sets.join(', ')} WHERE barcode = ?`, [...params, bc]);
    if (hargaBerubah) {
      // Harga nasional berubah -> catat broadcast + outbox + replikasi ke 5 node
      await siarkanHarga(conn, {
        barcode: bc, nama: nama !== undefined ? String(nama) : prod.nama, hargaLama: prod.harga_jual, hargaBaru,
        sumber: 'UPDATE_HARGA', oleh: aktor.sub,
      });
    } else if (isDistributedMode()) {
      const updated = (await conn.query(
        'SELECT barcode, nama, kategori, origin, satuan, hpp, harga_jual, aktif FROM produk WHERE barcode = ?',
        [bc]
      ))[0][0];
      const replicated = updated ? await replikasiProdukKeEdgeOnline(conn, updated) : new Set();
      const [edges] = await conn.query("SELECT kode FROM cabang WHERE kode <> 'NODE-1' ORDER BY id");
      for (const c of edges) {
        const synced = replicated.has(c.kode);
        await conn.query(
          `INSERT INTO outbox_sync (agregat, agregat_id, cabang_kode, payload, status, created_at, sent_at)
           VALUES ('PRODUK_UPDATE', ?, ?, ?, ?, NOW(), ?)`,
          [bc, c.kode, JSON.stringify({ tipe: 'PRODUK_UPDATE', barcode: bc }), synced ? 'SENT' : 'NEW', synced ? new Date() : null]
        );
      }
    }
    await logAudit(conn, {
      aktorKode: aktor.sub,
      aktorNama: aktor.nama,
      tipe: hargaBerubah ? 'BROADCAST_HARGA' : 'PRODUK_UPDATE',
      detail: hargaBerubah
        ? `Update produk ${prod.nama} (${bc}): harga ${prod.harga_jual} -> ${hargaBaru}, disiarkan ke 5 node`
        : `Update data produk ${prod.nama} (${bc})`,
      node: 'NODE-1',
    });
  });
  res.json({ ok: true, barcode: bc, harga_jual: hargaBaru !== null ? hargaBaru : prod.harga_jual, broadcast: hargaBerubah });
});

// DELETE /api/admin/products/:barcode - hapus produk + baris stoknya di 5 node (fallback soft delete)
router.delete('/products/:barcode', async (req, res) => {
  const bc = req.params.barcode;
  const prod = await queryOne('SELECT barcode, nama, aktif FROM produk WHERE barcode = ?', [bc]);
  if (!prod || prod.aktif === 0) throw new HttpError(404, `Produk ${bc} tidak ditemukan`);
  const aktor = await aktorDari(req);
  const deleteEdgeProduct = async (conn, softOnly) => {
    if (!isDistributedMode()) return;
    const [edges] = await conn.query("SELECT kode, online FROM cabang WHERE kode <> 'NODE-1' ORDER BY id");
    for (const n of edges) {
      let synced = false;
      if (n.online) {
        try {
          const ep = getNodePool(n.kode);
          await ep.query('DELETE FROM stok_cabang WHERE barcode = ?', [bc]);
          if (softOnly) {
            await ep.query('UPDATE produk SET aktif = 0 WHERE barcode = ?', [bc]);
          } else {
            try {
              await ep.query('DELETE FROM produk WHERE barcode = ?', [bc]);
            } catch {
              await ep.query('UPDATE produk SET aktif = 0 WHERE barcode = ?', [bc]);
            }
          }
          synced = true;
        } catch {
          synced = false;
        }
      }
      await conn.query(
        `INSERT INTO outbox_sync (agregat, agregat_id, cabang_kode, payload, status, created_at, sent_at)
         VALUES ('PRODUK_HAPUS', ?, ?, ?, ?, NOW(), ?)`,
        [
          bc,
          n.kode,
          JSON.stringify({ tipe: 'PRODUK_HAPUS', barcode: bc, soft_deleted: !!softOnly }),
          synced ? 'SENT' : 'NEW',
          synced ? new Date() : null,
        ]
      );
    }
  };
  try {
    await withTransaction(async (conn) => {
      await conn.query('DELETE FROM stok_cabang WHERE barcode = ?', [bc]);
      await conn.query('DELETE FROM produk WHERE barcode = ?', [bc]);
      await deleteEdgeProduct(conn, false);
      await logAudit(conn, {
        aktorKode: aktor.sub,
        aktorNama: aktor.nama,
        tipe: 'PRODUK_HAPUS',
        detail: `Produk ${prod.nama} (${bc}) dihapus dari katalog induk`,
        node: 'NODE-1',
      });
    });
    return res.json({ ok: true, soft_deleted: false });
  } catch (err) {
    if (err && (err.code === 'ER_ROW_IS_REFERENCED_2' || err.errno === 1451)) {
      await withTransaction(async (conn) => {
        await conn.query('DELETE FROM stok_cabang WHERE barcode = ?', [bc]);
        await conn.query('UPDATE produk SET aktif = 0 WHERE barcode = ?', [bc]);
        await deleteEdgeProduct(conn, true);
        await logAudit(conn, {
          aktorKode: aktor.sub,
          aktorNama: aktor.nama,
          tipe: 'PRODUK_HAPUS',
          detail: `Produk ${prod.nama} (${bc}) dinonaktifkan (soft-delete) karena memiliki riwayat transaksi`,
          node: 'NODE-1',
        });
      });
      return res.json({ ok: true, soft_deleted: true });
    }
    throw err;
  }
});

// POST /api/admin/broadcast - siarkan harga baru ke 5 node (selalu tulis broadcast_harga & outbox)
router.post('/broadcast', async (req, res) => {
  const { barcode, harga_jual } = req.body || {};
  const v = Number(harga_jual);
  if (!barcode || !Number.isFinite(v) || v < 0) {
    throw new HttpError(400, 'barcode dan harga_jual (angka >= 0) wajib diisi');
  }
  const prod = await queryOne('SELECT barcode, nama, harga_jual FROM produk WHERE barcode = ?', [barcode]);
  if (!prod) throw new HttpError(404, `Produk ${barcode} tidak ditemukan`);
  const hargaBaru = Math.round(v);
  const aktor = await aktorDari(req);
  await withTransaction(async (conn) => {
    await conn.query('UPDATE produk SET harga_jual = ? WHERE barcode = ?', [hargaBaru, barcode]);
    await siarkanHarga(conn, {
      barcode, nama: prod.nama, hargaLama: prod.harga_jual, hargaBaru,
      sumber: 'BROADCAST', oleh: aktor.sub,
    });
    await logAudit(conn, {
      aktorKode: aktor.sub,
      aktorNama: aktor.nama,
      tipe: 'BROADCAST_HARGA',
      detail: `Harga ${prod.nama} disiarkan: ${prod.harga_jual} -> ${hargaBaru} ke 5 node`,
      node: 'NODE-1',
    });
  });
  res.json({ ok: true, barcode, harga_jual: hargaBaru });
});

// GET /api/admin/broadcasts - riwayat broadcast harga
router.get('/broadcasts', async (req, res) => {
  res.json(await query(
    'SELECT id, barcode, nama, harga_lama, harga_baru, sumber, waktu, oleh FROM broadcast_harga ORDER BY id DESC LIMIT 100'
  ));
});

// POST /api/admin/2pc/execute - jalankan Two-Phase Commit koordinator
router.post('/2pc/execute', async (req, res) => {
  const { src_node, dst_node, barcode, qty, simulate_timeout, mutasi_request_id } = req.body || {};
  const aktor = await aktorDari(req);
  const hasil = await execute2pc({
    src: src_node,
    dst: dst_node,
    barcode,
    qty,
    simulate_timeout: !!simulate_timeout,
    mutasi_request_id: mutasi_request_id || null,
    aktor: { sub: aktor.sub, nama: aktor.nama },
  });
  res.json(hasil); // {status:'COMMITTED'|'ABORTED', phases:[{fase,detail,ts}]}
});

// GET /api/admin/mutasi-queue - antrean pengajuan mutasi PENDING
router.get('/mutasi-queue', async (req, res) => {
  res.json(await query(
    "SELECT id, src_node, dst_node, barcode, nama, qty, note, waktu FROM mutasi_request WHERE status = 'PENDING' ORDER BY waktu ASC, id ASC"
  ));
});

// GET /api/admin/suppliers - daftar pemasok untuk form Inbound PO
router.get('/suppliers', async (req, res) => {
  res.json(await query('SELECT id, nama, kontak FROM supplier ORDER BY id'));
});

// GET /api/admin/outbox - monitor Transactional Outbox & status worker daemon
router.get('/outbox', async (req, res) => {
  const counts = await query('SELECT status, COUNT(*) AS cnt FROM outbox_sync GROUP BY status');
  let newCount = 0;
  let sentCount = 0;
  for (const r of counts) {
    if (r.status === 'NEW') newCount = Number(r.cnt || 0);
    if (r.status === 'SENT') sentCount = Number(r.cnt || 0);
  }
  const items = await query(
    'SELECT id, agregat, agregat_id, cabang_kode, payload, status, created_at, sent_at FROM outbox_sync ORDER BY id DESC LIMIT 50'
  );
  res.json({
    stats: { new_count: newCount, sent_count: sentCount, worker: outboxWorker.getStats() },
    items,
  });
});

// GET /api/admin/inbound - riwayat penerimaan PO
router.get('/inbound', async (req, res) => {
  res.json(await query(
    `SELECT id, no_po, no_sj, supplier_id, supplier_nama, barcode, nama, total_datang, rusak,
            (total_datang - rusak) AS lolos, waktu, oleh
       FROM inbound_po ORDER BY id DESC LIMIT 100`
  ));
});

// POST /api/admin/inbound - terima PO di NODE-1: stok += lolos (total_datang - rusak)
router.post('/inbound', async (req, res) => {
  const { no_po, no_sj, supplier_id, supplier_nama, barcode, total_datang, rusak } = req.body || {};
  if (!no_po || !no_sj || (!supplier_id && !supplier_nama) || !barcode) {
    throw new HttpError(400, 'no_po, no_sj, supplier_id, barcode wajib diisi');
  }
  const nTotal = Number(total_datang);
  const nRusak = Number(rusak) || 0;
  if (!Number.isFinite(nTotal) || nTotal <= 0) throw new HttpError(400, 'total_datang harus angka > 0');
  if (nRusak < 0 || nRusak > nTotal) throw new HttpError(400, 'rusak harus di antara 0 dan total_datang');

  let sup = null;
  const rawSupId = supplier_id !== undefined && supplier_id !== null ? String(supplier_id).trim() : '';
  const numSupId = Number(rawSupId);
  if (rawSupId && Number.isInteger(numSupId) && numSupId > 0) {
    sup = await queryOne('SELECT id, nama FROM supplier WHERE id = ?', [numSupId]);
    if (!sup) throw new HttpError(404, 'Supplier tidak ditemukan');
  } else {
    const namaSup = String(supplier_nama || rawSupId).trim();
    if (!namaSup) throw new HttpError(400, 'Nama supplier wajib diisi');
    sup = await queryOne('SELECT id, nama FROM supplier WHERE nama = ? LIMIT 1', [namaSup]);
    if (!sup) {
      const [insSup] = await require('../config/db').pool.query('INSERT INTO supplier (nama) VALUES (?)', [namaSup]);
      sup = { id: insSup.insertId, nama: namaSup };
    }
  }
  const prod = await queryOne('SELECT barcode, nama FROM produk WHERE barcode = ?', [barcode]);
  if (!prod) throw new HttpError(404, `Produk ${barcode} tidak ada di katalog`);
  const lolos = Math.round(nTotal - nRusak);
  const aktor = await aktorDari(req);

  await withTransaction(async (conn) => {
    // Kunci baris stok NODE-1 (FOR UPDATE) lalu tambahkan barang lolos uji
    const [sRows] = await conn.query(
      'SELECT qty FROM stok_cabang WHERE cabang_kode = ? AND barcode = ? FOR UPDATE',
      ['NODE-1', barcode]
    );
    if (sRows.length) {
      await conn.query(
        'UPDATE stok_cabang SET qty = qty + ? WHERE cabang_kode = ? AND barcode = ?',
        [lolos, 'NODE-1', barcode]
      );
    } else {
      await conn.query(
        'INSERT INTO stok_cabang (cabang_kode, barcode, qty) VALUES (?,?,?)',
        ['NODE-1', barcode, lolos]
      );
    }
    await conn.query(
      `INSERT INTO inbound_po (no_po, no_sj, supplier_id, supplier_nama, barcode, nama, total_datang, rusak, waktu, oleh)
       VALUES (?,?,?,?,?,?,?,?,NOW(),?)`,
      [no_po, no_sj, sup.id, sup.nama, barcode, prod.nama, Math.round(nTotal), Math.round(nRusak), aktor.sub]
    );
    await logAudit(conn, {
      aktorKode: aktor.sub,
      aktorNama: aktor.nama,
      tipe: 'INBOUND_PO',
      detail: `${no_po} (${no_sj}) dari ${sup.nama}: ${lolos} lolos, ${Math.round(nRusak)} retur -> stok NODE-1`,
      node: 'NODE-1',
    });
  });
  res.status(201).json({ ok: true, lolos });
});

module.exports = router;
