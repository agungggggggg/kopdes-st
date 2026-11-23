// =====================================================================
// SYNC SERVICE - pemrosesan per-item antrean transaksi offline.
// Kontrak idempotensi (wajib briefing):
//   per item INSERT INTO transaksi_pos (...) ON DUPLICATE KEY UPDATE no_struk=no_struk
//   * affectedRows === 0 -> struk SUDAH ada -> status DUPLICATE
//     (tidak ada pemotongan stok ulang, anti double counting)
//   * affectedRows === 1 -> baris baru -> potong stok node tujuan dgn
//     SELECT ... FOR UPDATE + detail_transaksi + audit + outbox_sync
//     (status NEW, agregat 'TRANSAKSI') -> COMMITTED
//   * stok kurang -> ROLLBACK penuh -> status ABORT dgn reason
// Setiap item diproses dalam transaksinya sendiri: satu item ABORT
// tidak mengganggu item lain dalam batch. Hasil: results array.
// =====================================================================
const { queryOne, getKaryawan } = require('../config/db');
const HttpError = require('../middleware/httpError');
const { waktuDari, executeNodeCheckout } = require('./transaksi.service');

// Proses satu struk offline lintas Master Hub & Edge DB simpul tujuan.
async function syncSatu(item, aktor, kasir) {
  const noStruk = String((item && item.no_struk) || '').trim();
  const node = String((item && item.node_kode) || '').trim();
  if (!noStruk || !node) throw new HttpError(400, 'no_struk & node_kode wajib pada setiap item sync');
  const metode = item.metode === 'QRIS' ? 'QRIS' : item.metode === 'TUNAI' ? 'TUNAI' : null;
  if (!metode) throw new HttpError(400, `metode ${noStruk} harus 'TUNAI' atau 'QRIS'`);
  if (!(await queryOne('SELECT kode FROM cabang WHERE kode = ?', [node]))) {
    throw new HttpError(400, `Node tujuan ${node} tidak dikenal`);
  }

  const kasirKode = kasir ? kasir.kode : null;
  const kasirNama = kasir ? kasir.nama : 'Sinkronisasi Offline';
  const hasil = await executeNodeCheckout({
    node,
    noStruk,
    kasirKode,
    kasirNama,
    memberKode: item.member_kode || null,
    metode,
    tunai: Number(item.tunai) || 0,
    kembali: Number(item.kembali) || 0,
    waktu: waktuDari(item.created_at),
    rawItems: item.items,
    isSync: true,
    rawCreatedAt: item.created_at || null,
    aktorKode: kasirKode || (aktor ? aktor.sub : null),
    aktorNama: kasir ? kasir.nama : null,
  });

  return {
    no_struk: noStruk,
    status: hasil.idempoten ? 'DUPLICATE' : 'COMMITTED',
  };
}

// Proses batch antrean offline; hasil selalu array results sesuai kontrak.
async function syncBatch(items, aktor) {
  const kasir = aktor && aktor.sub ? await getKaryawan(aktor.sub) : null;
  const results = [];
  for (const item of items) {
    const noStruk = item && item.no_struk ? String(item.no_struk) : '(tanpa no_struk)';
    try {
      results.push(await syncSatu(item, aktor, kasir));
    } catch (err) {
      // Gagal per item (stok kurang / input salah) -> ABORT, batch lanjut.
      const reason = err.extra && err.extra.detail
        ? `${err.message}: ${err.extra.detail.map(d => `${d.barcode} (tersedia ${d.tersedia})`).join(', ')}`
        : err.message;
      results.push({ no_struk: noStruk, status: 'ABORT', reason });
    }
  }
  return results;
}

module.exports = { syncBatch };
