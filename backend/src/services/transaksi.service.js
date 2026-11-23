// =====================================================================
// TRANSAKSI SERVICE - logika inti struk POS yang dipakai BERSAMA
// oleh checkout online (pos.routes) dan sinkronisasi offline (sync.service):
// penggabungan item, perhitungan diskon member 5% + poin, kunci baris
// stok (SELECT ... FOR UPDATE), potong stok, tulis detail & poin member.
// Prinsip anti-overselling: stok hanya boleh diubah SETELAH barisnya
// terkunci FOR UPDATE di dalam transaksi DB yang sama.
// =====================================================================
const { getNodePool, isDistributedMode, logAudit } = require('../config/db');
const HttpError = require('../middleware/httpError');

// Gabungkan item dgn barcode sama lalu urutkan berdasar barcode.
// Urutan kunci baris yang konsisten antar transaksi paralel mencegah deadlock.
// Harga memakai harga struk (kemunculan pertama); qty digabung.
function gabungItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new HttpError(400, 'items wajib berisi minimal 1 barang');
  }
  const map = new Map();
  for (const it of rawItems) {
    if (!it || !it.barcode) throw new HttpError(400, 'Setiap item wajib punya barcode');
    const qty = Number(it.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new HttpError(400, `qty item ${it.barcode} harus angka > 0`);
    }
    const harga = Number(it.harga_jual);
    const bc = String(it.barcode);
    const prev = map.get(bc);
    if (!prev) {
      map.set(bc, { barcode: bc, qty: Math.floor(qty), harga_jual: Number.isFinite(harga) ? harga : 0 });
    } else {
      prev.qty += Math.floor(qty);
    }
  }
  return [...map.values()].sort((a, b) => (a.barcode < b.barcode ? -1 : a.barcode > b.barcode ? 1 : 0));
}

// Validasi produk & member terhadap katalog, hitung kotor/diskon/bersih.
// Harga struk dipakai bila valid (>0) agar angka struk offline tidak berubah
// saat disinkronkan; fallback ke harga katalog bila harga struk tidak valid.
// Diskon keanggotaan 5% (Math.round, sama dengan prototype index.html),
// poin += floor(bersih / 10000).
async function hitungTotal(conn, { items, memberKode }) {
  const detail = [];
  let kotor = 0;
  for (const it of items) {
    const [pRows] = await conn.query(
      'SELECT nama, origin, harga_jual FROM produk WHERE barcode = ?',
      [it.barcode]
    );
    if (!pRows.length) throw new HttpError(400, `Produk ${it.barcode} tidak terdaftar di katalog`);
    const p = pRows[0];
    const harga = it.harga_jual > 0 ? it.harga_jual : p.harga_jual;
    const subtotal = it.qty * harga;
    kotor += subtotal;
    detail.push({ barcode: it.barcode, nama: p.nama, origin: p.origin, qty: it.qty, harga_jual: harga, subtotal });
  }
  let member = null;
  if (memberKode) {
    const [mRows] = await conn.query('SELECT kode, poin FROM member WHERE kode = ?', [memberKode]);
    if (!mRows.length) throw new HttpError(400, `Member ${memberKode} tidak ditemukan`);
    member = mRows[0];
  }
  const diskon = member ? Math.round(kotor * 0.05) : 0; // member: diskon 5%
  const bersih = kotor - diskon;
  return { items, detail, kotor, diskon, bersih, member, poinTambahan: Math.floor(bersih / 10000) };
}

// KUNCI BARIS STOK (SELECT ... FOR UPDATE) lalu potong.
// Stok kurang -> HttpError 409 berisi detail [{barcode, tersedia}]
// (kontrak: 409 utk checkout; sync mengubahnya jadi status ABORT + reason).
async function kunciDanPotongStok(conn, node, items) {
  const kurang = [];
  for (const it of items) { // items sudah terurut barcode
    const [sRows] = await conn.query(
      'SELECT qty FROM stok_cabang WHERE cabang_kode = ? AND barcode = ? FOR UPDATE',
      [node, it.barcode]
    );
    const tersedia = sRows.length ? sRows[0].qty : 0;
    if (tersedia < it.qty) kurang.push({ barcode: it.barcode, tersedia });
  }
  if (kurang.length) {
    throw new HttpError(409, 'Stok tidak cukup untuk menyelesaikan transaksi', { detail: kurang });
  }
  for (const it of items) {
    await conn.query(
      'UPDATE stok_cabang SET qty = qty - ? WHERE cabang_kode = ? AND barcode = ?',
      [it.qty, node, it.barcode]
    );
  }
}

// Tulis baris detail_transaksi (dgn snapshot nama & origin saat penjualan)
async function tulisDetail(conn, noStruk, detail) {
  for (const d of detail) {
    await conn.query(
      'INSERT INTO detail_transaksi (no_struk, barcode, nama, origin, qty, harga_jual, subtotal) VALUES (?,?,?,?,?,?,?)',
      [noStruk, d.barcode, d.nama, d.origin, d.qty, d.harga_jual, d.subtotal]
    );
  }
}

// Tambah poin member (poin += floor(bersih/10000)); kembalikan poin terbaru
async function tambahPoin(conn, memberKode, bersih) {
  await conn.query('UPDATE member SET poin = poin + ? WHERE kode = ?', [Math.floor(bersih / 10000), memberKode]);
  const [mRows] = await conn.query('SELECT poin FROM member WHERE kode = ?', [memberKode]);
  return mRows.length ? mRows[0].poin : 0;
}

// Normalisasi created_at dari payload offline (ISO / 'YYYY-MM-DD HH:MM:SS')
// menjadi Date utk kolom DATETIME; invalid -> pakai waktu sekarang.
function waktuDari(v) {
  const d = v ? new Date(v) : new Date();
  return isNaN(d.getTime()) ? new Date() : d;
}

// Eksekusi checkout/sync terkoordinasi lintas Master Hub (NODE-1) & Edge DB (NODE-2..5).
// Pada DB_MODE=single atau node==='NODE-1', seluruh operasi berjalan dlm 1 transaksi.
async function executeNodeCheckout({
  node, noStruk, kasirKode, kasirNama, memberKode, metode, tunai, kembali, waktu,
  rawItems, isSync = false, rawCreatedAt = null, aktorKode = null, aktorNama = null,
}) {
  const splitEdge = isDistributedMode() && node !== 'NODE-1';
  const masterConn = await getNodePool('NODE-1').getConnection();
  let edgeConn = null;
  let edgeCommitted = false;
  let cutItems = [];

  try {
    await masterConn.beginTransaction();
    const items = gabungItems(rawItems);
    const t = await hitungTotal(masterConn, { items, memberKode });
    cutItems = t.items;

    // --- GATE IDEMPOTENSI (no_struk PRIMARY KEY pada Master Hub) ---
    const [ins] = await masterConn.query(
      `INSERT INTO transaksi_pos
         (no_struk, cabang_kode, kasir_kode, kasir_nama, member_kode, metode,
          tunai, kembali, kotor, diskon, bersih, waktu, is_synced, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'1','VALID')
       ON DUPLICATE KEY UPDATE no_struk = no_struk`,
      [noStruk, node, kasirKode, kasirNama, memberKode, metode, tunai, kembali, t.kotor, t.diskon, t.bersih, waktu]
    );

    if (ins.affectedRows === 0) {
      const tx = (await masterConn.query(
        'SELECT kotor, diskon, bersih, is_synced, member_kode FROM transaksi_pos WHERE no_struk = ?',
        [noStruk]
      ))[0][0];
      let poinBaru = 0;
      if (tx && tx.member_kode) {
        const [mRows] = await masterConn.query('SELECT poin FROM member WHERE kode = ?', [tx.member_kode]);
        poinBaru = mRows.length ? mRows[0].poin : 0;
      }
      await masterConn.commit();
      return {
        idempoten: true,
        data: {
          no_struk: noStruk,
          kotor: tx ? tx.kotor : t.kotor,
          diskon: tx ? tx.diskon : t.diskon,
          bersih: tx ? tx.bersih : t.bersih,
          poin_baru: poinBaru,
          is_synced: tx ? tx.is_synced : 1,
        },
      };
    }

    // --- KUNCI & POTONG STOK pada DB simpul gerai (edgeConn bila distributed) ---
    if (splitEdge) {
      edgeConn = await getNodePool(node).getConnection();
      await edgeConn.beginTransaction();
      await kunciDanPotongStok(edgeConn, node, t.items);
      const [edgeIns] = await edgeConn.query(
        `INSERT INTO transaksi_pos
           (no_struk, cabang_kode, kasir_kode, kasir_nama, member_kode, metode,
            tunai, kembali, kotor, diskon, bersih, waktu, is_synced, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'1','VALID')
         ON DUPLICATE KEY UPDATE no_struk = no_struk`,
        [noStruk, node, kasirKode, kasirNama, memberKode, metode, tunai, kembali, t.kotor, t.diskon, t.bersih, waktu]
      );
      if (edgeIns.affectedRows > 0) {
        await tulisDetail(edgeConn, noStruk, t.detail);
      }
      await edgeConn.commit();
      edgeCommitted = true;
    } else {
      await kunciDanPotongStok(masterConn, node, t.items);
    }

    await tulisDetail(masterConn, noStruk, t.detail);
    let poinBaru = 0;
    if (memberKode) poinBaru = await tambahPoin(masterConn, memberKode, t.bersih);

    if (isSync) {
      await masterConn.query(
        `INSERT INTO outbox_sync (agregat, agregat_id, cabang_kode, payload, status, created_at)
         VALUES ('TRANSAKSI', ?, ?, ?, 'NEW', NOW())`,
        [noStruk, node, JSON.stringify({
          no_struk: noStruk,
          node_kode: node,
          member_kode: memberKode,
          metode,
          items: t.detail.map((d) => ({ barcode: d.barcode, qty: d.qty, harga_jual: d.harga_jual })),
          tunai,
          kembali,
          kotor: t.kotor,
          diskon: t.diskon,
          bersih: t.bersih,
          created_at: rawCreatedAt || null,
        })]
      );
    }

    await logAudit(masterConn, {
      aktorKode: aktorKode || kasirKode,
      aktorNama: aktorNama || kasirNama,
      tipe: isSync ? 'SYNC_TRANSAKSI' : 'POS_CHECKOUT',
      detail: isSync
        ? `Transaksi offline ${noStruk} dari ${node} diterima di pusat (Rp ${t.bersih})`
        : `Checkout ${noStruk} (Rp ${t.bersih}, ${metode}) di ${node}`,
      node,
    });

    await masterConn.commit();
    return {
      idempoten: false,
      data: { no_struk: noStruk, kotor: t.kotor, diskon: t.diskon, bersih: t.bersih, poin_baru: poinBaru, is_synced: 1 },
    };
  } catch (err) {
    if (edgeConn && !edgeCommitted) {
      try { await edgeConn.rollback(); } catch { /* abaikan */ }
    }
    try { await masterConn.rollback(); } catch { /* abaikan */ }
    if (edgeCommitted && splitEdge && cutItems.length) {
      // Kompensasi: kembalikan stok edge bila Master Hub gagal commit
      try {
        const compConn = await getNodePool(node).getConnection();
        try {
          await compConn.beginTransaction();
          for (const it of cutItems) {
            await compConn.query(
              'UPDATE stok_cabang SET qty = qty + ? WHERE cabang_kode = ? AND barcode = ?',
              [it.qty, node, it.barcode]
            );
          }
          await compConn.commit();
        } finally {
          compConn.release();
        }
      } catch (ce) {
        console.error(`[tx:${node}] kompensasi gagal:`, ce.message);
      }
    }
    throw err;
  } finally {
    if (edgeConn) edgeConn.release();
    masterConn.release();
  }
}

module.exports = {
  gabungItems, hitungTotal, kunciDanPotongStok, tulisDetail, tambahPoin, waktuDari, executeNodeCheckout,
};
