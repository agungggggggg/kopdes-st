// =====================================================================
// ROUTE POS - transaksi kasir pada node gerai.
//   POST /api/pos/checkout        -> 201 struk baru / 200 existing (idempoten)
//   GET  /api/pos/transactions    -> riwayat struk node (default 6 terakhir)
//   POST /api/pos/void-request    -> pengajuan void (kasir dari JWT)
// Checkout: satu transaksi DB dgn SELECT ... FOR UPDATE pada baris
// stok_cabang (anti-overselling: transaksi paralel menunggu kunci baris,
// stok tidak pernah minus). Idempoten: no_struk = PRIMARY KEY; kirim
// ulang no_struk sama mengembalikan data existing tanpa potong stok lagi.
// =====================================================================
const express = require('express');
const { query, queryOne, withTransaction, logAudit, getKaryawan } = require('../config/db');
const HttpError = require('../middleware/httpError');
const { requireRole } = require('../middleware/auth');
const { waktuDari, executeNodeCheckout } = require('../services/transaksi.service');

const router = express.Router();

// Checkout & void-request: KASIR/SUPERVISOR/ADMIN_PUSAT (mode demo TA)
const ROLE_POS = requireRole('KASIR', 'SUPERVISOR', 'ADMIN_PUSAT');

// POST /api/pos/checkout
router.post('/pos/checkout', ROLE_POS, async (req, res) => {
  const body = req.body || {};
  const node = String(body.node_kode || '').trim();
  const noStruk = String(body.no_struk || '').trim();
  if (!node || !noStruk) throw new HttpError(400, 'node_kode dan no_struk wajib diisi');
  const metode = body.metode === 'QRIS' ? 'QRIS' : body.metode === 'TUNAI' ? 'TUNAI' : null;
  if (!metode) throw new HttpError(400, "metode harus 'TUNAI' atau 'QRIS'");
  if (!(await queryOne('SELECT kode FROM cabang WHERE kode = ?', [node]))) {
    throw new HttpError(400, `Node ${node} tidak dikenal`);
  }
  const kasir = await getKaryawan(req.user.sub);
  if (!kasir) throw new HttpError(401, 'Akun kasir tidak ditemukan');
  const memberKode = body.member_kode || null;
  const tunai = Number(body.tunai) || 0;
  const kembali = Number(body.kembali) || 0;
  const waktu = waktuDari(body.created_at); // offline tetap bawa waktu buat struk

  const hasil = await executeNodeCheckout({
    node,
    noStruk,
    kasirKode: kasir.kode,
    kasirNama: kasir.nama,
    memberKode,
    metode,
    tunai,
    kembali,
    waktu,
    rawItems: body.items,
    isSync: false,
    aktorKode: kasir.kode,
    aktorNama: kasir.nama,
  });

  res.status(hasil.idempoten ? 200 : 201).json(hasil.data);
});

// GET /api/pos/transactions?node_kode=&limit=6
router.get('/pos/transactions', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || '6'), 10) || 6, 1), 100);
  const node = req.query.node_kode ? String(req.query.node_kode) : null;
  const params = [];
  let where = '';
  if (node) {
    where = 'WHERE cabang_kode = ?';
    params.push(node);
  }
  const rows = await query(
    `SELECT no_struk, waktu, metode, bersih, is_synced, status
       FROM transaksi_pos ${where}
      ORDER BY waktu DESC, no_struk DESC
      LIMIT ${limit}`,
    params
  );
  res.json(rows);
});

// GET /api/pos/transactions/:no_struk - detail lengkap struk untuk cetak ulang
router.get('/pos/transactions/:no_struk', async (req, res) => {
  const noStruk = String(req.params.no_struk || '').trim();
  if (!noStruk) throw new HttpError(400, 'no_struk wajib diisi');
  const tx = await queryOne(
    `SELECT t.no_struk, t.cabang_kode, t.kasir_kode, t.kasir_nama, t.member_kode,
            m.nama AS member_nama, t.metode, t.tunai, t.kembali, t.kotor,
            t.diskon, t.bersih, t.waktu, t.is_synced, t.status
       FROM transaksi_pos t
       LEFT JOIN member m ON m.kode = t.member_kode
      WHERE t.no_struk = ?
      LIMIT 1`,
    [noStruk]
  );
  if (!tx) throw new HttpError(404, `Struk ${noStruk} tidak ditemukan`);
  const items = await query(
    `SELECT barcode, nama, origin, qty, harga_jual, subtotal
       FROM detail_transaksi
      WHERE no_struk = ?
      ORDER BY id ASC`,
    [noStruk]
  );
  res.json({ ...tx, items });
});

// POST /api/pos/void-request {no_struk, alasan} - kasir diambil dari JWT
router.post('/pos/void-request', ROLE_POS, async (req, res) => {
  const body = req.body || {};
  const noStruk = String(body.no_struk || '').trim();
  const alasan = String(body.alasan || '').trim();
  if (!noStruk || !alasan) throw new HttpError(400, 'no_struk dan alasan wajib diisi');
  const kasir = await getKaryawan(req.user.sub);
  if (!kasir) throw new HttpError(401, 'Akun tidak ditemukan');

  const tx = await queryOne('SELECT no_struk, cabang_kode, bersih, status FROM transaksi_pos WHERE no_struk = ?', [noStruk]);
  if (!tx) throw new HttpError(404, `Transaksi ${noStruk} tidak ditemukan`);
  if (tx.status !== 'VALID') {
    throw new HttpError(409, `Transaksi ${noStruk} berstatus ${tx.status}, tidak bisa diajukan void`);
  }
  const dup = await queryOne("SELECT id FROM void_request WHERE no_struk = ? AND status = 'PENDING'", [noStruk]);
  if (dup) throw new HttpError(409, `Sudah ada pengajuan void PENDING untuk ${noStruk}`);

  const id = await withTransaction(async (conn) => {
    const [r] = await conn.query(
      `INSERT INTO void_request (no_struk, cabang_kode, kasir_kode, kasir_nama, nominal, alasan, status, requested_at)
       VALUES (?,?,?,?,?,?,'PENDING',NOW())`,
      [noStruk, tx.cabang_kode, kasir.kode, kasir.nama, tx.bersih, alasan]
    );
    await logAudit(conn, {
      aktorKode: kasir.kode,
      aktorNama: kasir.nama,
      tipe: 'VOID_REQUEST',
      detail: `Pengajuan void ${noStruk} (Rp ${tx.bersih}): ${alasan}`,
      node: tx.cabang_kode,
    });
    return r.insertId;
  });

  res.status(201).json({ ok: true, id, status: 'PENDING' });
});

module.exports = router;
