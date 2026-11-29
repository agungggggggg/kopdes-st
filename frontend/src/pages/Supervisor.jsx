import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Modal from '../components/Modal.jsx';
import { api, formatRp } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toaster.jsx';
import { NODE_ORDER, metaOf, useNodes } from '../nodes.jsx';

const LOW_STOCK_THRESHOLD = 20;

export default function Supervisor() {
  const { user } = useAuth();
  const toast = useToast();
  const ctx = useOutletContext();
  const { refresh: refreshNodes } = useNodes();

  const kode = user?.cabang_kode || 'NODE-2';
  const tab = ctx.spvTab;

  // --- Tab 1: Persetujuan Void (PIN supervisor) ---
  const [voidReqs, setVoidReqs] = useState([]);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinReq, setPinReq] = useState(null);
  const [pinInput, setPinInput] = useState('');
  const [directVoidOpen, setDirectVoidOpen] = useState(false);
  const [validTxs, setValidTxs] = useState([]);
  const [directVoidStruk, setDirectVoidStruk] = useState('');
  const [directVoidReason, setDirectVoidReason] = useState('');

  const loadVoidReqs = useCallback(async () => {
    try {
      const data = await api.get(`/api/void-requests?node_kode=${kode}`);
      setVoidReqs(Array.isArray(data) ? data : []);
    } catch (err) {
      toast(err?.message || 'Gagal memuat permintaan void.', 'error');
    }
  }, [kode, toast]);

  const openPinModal = (req) => {
    setPinReq(req);
    setPinInput('');
    setPinOpen(true);
  };

  const confirmVoidPin = async (e) => {
    e.preventDefault();
    if (!pinReq) return;
    try {
      await api.post(`/api/void-requests/${pinReq.id}/approve`, { pin: pinInput.trim() });
      setPinOpen(false);
      toast(`Struk ${pinReq.no_struk} dibatalkan dan stok lokal telah dikembalikan.`, 'success');
      loadVoidReqs();
      refreshNodes();
    } catch (err) {
      toast(err?.status === 400 || err?.status === 401 ? 'PIN Supervisor salah! Gunakan PIN 6 digit yang benar.' : err?.message || 'Otorisasi PIN gagal.', 'error');
    }
  };

  // Void langsung dari sisi supervisor (form sama dengan kasir, endpoint /api/pos/void-request)
  const openDirectVoid = async () => {
    try {
      const data = await api.get(`/api/pos/transactions?node_kode=${kode}&limit=50`);
      const rows = (Array.isArray(data) ? data : []).filter((t) => t.status === 'VALID');
      if (rows.length === 0) {
        toast('Tidak ada transaksi valid yang dapat diajukan void.', 'warning');
        return;
      }
      setValidTxs(rows);
      setDirectVoidStruk(rows[0].no_struk);
      setDirectVoidReason('');
      setDirectVoidOpen(true);
    } catch (err) {
      toast(err?.message || 'Gagal memuat daftar struk.', 'error');
    }
  };

  const submitDirectVoid = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/pos/void-request', { no_struk: directVoidStruk, alasan: directVoidReason.trim() });
      setDirectVoidOpen(false);
      toast(`Permintaan void ${directVoidStruk} dikirim ke antrean PIN Supervisor.`, 'success');
      loadVoidReqs();
    } catch (err) {
      toast(err?.message || 'Pengajuan void gagal.', 'error');
    }
  };

  // --- Tab 2: Cek Stok 5 Wilayah ---
  const [stock5, setStock5] = useState([]);
  const [stock5Query, setStock5Query] = useState('');

  const loadStock5 = useCallback(async (q = '') => {
    try {
      const data = await api.get(`/api/stock5${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      setStock5(Array.isArray(data) ? data : []);
    } catch (err) {
      toast(err?.message || 'Gagal memuat stok 5 wilayah.', 'error');
    }
  }, [toast]);

  // Pencarian live dengan debounce 300 ms — memakai parameter q di GET /api/stock5
  useEffect(() => {
    if (tab !== 'stock5') return undefined;
    const t = setTimeout(() => loadStock5(stock5Query), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stock5Query, tab]);

  // --- Tab 3: Mutasi ---
  const [products, setProducts] = useState([]);
  const [mutHistory, setMutHistory] = useState([]);
  const [mutSrc, setMutSrc] = useState(() => (kode === 'NODE-1' ? 'NODE-2' : 'NODE-1'));
  const [mutProd, setMutProd] = useState('');
  const [mutQty, setMutQty] = useState(25);
  const [mutNote, setMutNote] = useState('');

  const loadMutasi = useCallback(async () => {
    try {
      const [prods, hist] = await Promise.all([
        api.get(`/api/products?node_kode=${kode}`),
        api.get('/api/mutasi-requests'),
      ]);
      const list = Array.isArray(prods) ? prods : [];
      setProducts(list);
      setMutProd((prev) => prev || (list[0]?.barcode || ''));
      setMutHistory(Array.isArray(hist) ? hist : []);
    } catch (err) {
      toast(err?.message || 'Gagal memuat data mutasi.', 'error');
    }
  }, [kode, toast]);

  const submitMutasi = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/mutasi-requests', {
        src_node: mutSrc,
        dst_node: kode,
        barcode: mutProd,
        qty: Number(mutQty),
        note: mutNote.trim(),
      });
      toast('Permintaan mutasi stok dikirim ke Admin Gudang Pusat.', 'success');
      loadMutasi();
    } catch (err) {
      toast(err?.message || 'Pengiriman permintaan mutasi gagal.', 'error');
    }
  };

  // --- Tab 4: Tutup Shift EOD ---
  const [eod, setEod] = useState({ sys_total: 0, sys_cash: 0, sys_qris: 0, valid_count: 0, void_count: 0, total_diskon: 0 });
  const [eodModal, setEodModal] = useState(0);
  const [eodLembaran, setEodLembaran] = useState(0);
  const [eodKoin, setEodKoin] = useState(0);
  const [eodBusy, setEodBusy] = useState(false);

  const loadEod = useCallback(async () => {
    try {
      const data = await api.get(`/api/eod?node_kode=${kode}`);
      const d = { sys_total: 0, sys_cash: 0, sys_qris: 0, valid_count: 0, void_count: 0, total_diskon: 0, ...(data || {}) };
      setEod(d);
      setEodLembaran(Number(d.sys_cash || 0));
      setEodKoin(0);
    } catch (err) {
      toast(err?.message || 'Gagal memuat rekap EOD.', 'error');
    }
  }, [kode, toast]);

  const fisik = Number(eodLembaran || 0) + Number(eodKoin || 0) - Number(eodModal || 0);
  const diff = fisik - Number(eod.sys_cash || 0);

  const submitEod = async () => {
    if (eodBusy) return;
    setEodBusy(true);
    try {
      const res = await api.post('/api/eod/close', {
        node_kode: kode,
        modal_awal: Number(eodModal || 0),
        lembaran: Number(eodLembaran || 0),
        koin: Number(eodKoin || 0),
      });
      toast(`Closing EOD disimpan ke audit log (${res?.status || 'OK'}, selisih ${formatRp(res?.selisih ?? diff)}).`, 'success');
    } catch (err) {
      toast(err?.message || 'Gagal menyimpan laporan closing EOD.', 'error');
    } finally {
      setEodBusy(false);
    }
  };

  const printEodReport = () => {
    const statusText = diff === 0 ? 'BALANCE / PAS' : diff > 0 ? 'UANG LEBIH (OVER)' : 'UANG KURANG (SHORT)';
    const meta = metaOf(kode);
    const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Laporan Closing EOD - ${kode}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #1e293b; margin: 32px; }
  h1 { color: #D61F26; font-size: 18px; margin: 0 0 4px; }
  .sub { color: #4A080C; font-size: 12px; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px; }
  th, td { border: 1px solid #e2e8f0; padding: 7px 10px; text-align: left; }
  th { background: #f8fafc; }
  .num { text-align: right; font-family: monospace; font-weight: bold; }
  .box { padding: 12px; border: 1px solid #fecaca; background: #fff5f5; border-radius: 8px; font-size: 12px; }
  .btn { margin-bottom: 14px; padding: 8px 14px; background: #C81E25; color: #fff; border: 0; border-radius: 6px; font-weight: bold; cursor: pointer; }
  @media print { .btn { display: none; } }
</style></head><body>
  <button class="btn" onclick="window.print()">Cetak / Simpan PDF</button>
  <h1>Berita Acara Tutup Shift Kasir (EOD Settlement)</h1>
  <div class="sub">${kode} — ${meta.nama} (${meta.region}) &bull; Supervisor: ${user?.nama || '-'} &bull; ${new Date().toLocaleString('id-ID')}</div>
  <table>
    <tr><th colspan="2">Rekap Transaksi Sistem Hari Ini</th></tr>
    <tr><td>Transaksi Valid / Void</td><td class="num">${eod.valid_count} valid / ${eod.void_count} void</td></tr>
    <tr><td>Total Diskon Member (5%)</td><td class="num">${formatRp(eod.total_diskon)}</td></tr>
    <tr><td>Sistem Tunai</td><td class="num">${formatRp(eod.sys_cash)}</td></tr>
    <tr><td>Sistem QRIS</td><td class="num">${formatRp(eod.sys_qris)}</td></tr>
    <tr><td><strong>Total Omzet Bersih Sistem</strong></td><td class="num">${formatRp(eod.sys_total)}</td></tr>
  </table>
  <table>
    <tr><th colspan="2">Penghitungan Fisik Laci Kasir</th></tr>
    <tr><td>Modal Awal Laci</td><td class="num">${formatRp(eodModal)}</td></tr>
    <tr><td>Uang Lembaran</td><td class="num">${formatRp(eodLembaran)}</td></tr>
    <tr><td>Uang Koin</td><td class="num">${formatRp(eodKoin)}</td></tr>
    <tr><td><strong>Total Tunai Fisik Bersih</strong></td><td class="num">${formatRp(fisik)}</td></tr>
  </table>
  <div class="box"><strong>Status Rekonsiliasi:</strong> ${statusText} &bull; <strong>Selisih:</strong> ${formatRp(diff)}</div>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const w = window.open(url, '_blank');
    if (!w) {
      toast('Popup diblokir browser. Izinkan popup untuk mencetak laporan EOD.', 'warning');
      return;
    }
    setTimeout(() => {
      try {
        w.focus();
        w.print();
      } catch {
        /* abaikan */
      }
    }, 500);
  };

  // Muat data sesuai tab aktif
  useEffect(() => {
    if (tab === 'void') loadVoidReqs();
    if (tab === 'stock5') loadStock5(stock5Query);
    if (tab === 'mutasi') loadMutasi();
    if (tab === 'eod') loadEod();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const diffBoxCls =
    diff === 0
      ? 'p-4 rounded-xl border border-emerald-200 bg-emerald-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-emerald-950'
      : 'p-4 rounded-xl border border-red-200 bg-red-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[#48090e]';

  return (
    <section id="view-supervisor" className="space-y-6 fade-in">
      {/* Pane 1: Persetujuan Void PIN 6-Digit */}
      <div id="spv-pane-void" className={tab === 'void' ? 'space-y-4' : 'hidden'}>
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
          <div className="p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                  SPV 01
                </span>
                <h2 className="text-base font-extrabold text-slate-900">Persetujuan Batal Struk (Void PIN 6-Digit)</h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Otorisasi pembatalan struk kasir menggunakan PIN rahasia Supervisor (
                <code className="px-1.5 py-0.5 rounded border border-red-100 bg-red-50/70 font-mono font-bold text-[#c81e25]">
                  123456
                </code>
                ).
              </p>
            </div>
            <button
              type="button"
              onClick={openDirectVoid}
              className="px-4 py-2 rounded-xl border border-red-200 bg-red-50/80 hover:bg-red-100 text-[#b91c1c] text-xs font-extrabold transition-colors"
            >
              + Ajukan Void Struk
            </button>
          </div>
        </div>

        <div id="spv-void-list" className="space-y-3">
          {voidReqs.length === 0 ? (
            <p className="p-6 rounded-2xl border border-slate-200/90 bg-white text-center text-xs text-slate-400">
              Tidak ada antrean permintaan void.
            </p>
          ) : (
            voidReqs.map((v) => (
              <div
                key={v.id}
                className="p-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="px-2 py-0.5 rounded border border-red-100 bg-red-50/70 font-extrabold text-[#c81e25]">
                      {v.no_struk}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold ${
                        v.status === 'PENDING'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      }`}
                    >
                      {v.status}
                    </span>
                    {v.requested_at && <span className="text-[10px] text-slate-400">{v.requested_at}</span>}
                  </div>
                  <p className="text-xs text-slate-700 font-semibold pt-0.5">
                    Nominal: <span className="font-mono font-bold text-[#c81e25]">{formatRp(v.nominal)}</span> &bull; Kasir: {v.kasir_nama}
                  </p>
                  <p className="text-xs text-slate-500">Alasan: {v.alasan}</p>
                </div>
                {v.status === 'PENDING' ? (
                  <button
                    type="button"
                    onClick={() => openPinModal(v)}
                    className="px-4 py-2 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white text-xs font-extrabold shrink-0 shadow-sm transition-colors"
                  >
                    Otorisasi PIN 6-Digit
                  </button>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 shrink-0">
                    Disetujui &amp; Stok Dikembalikan
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Pane 2: Cek Stok Lintas 5 Wilayah DIY */}
      <div id="spv-pane-stock5" className={tab === 'stock5' ? 'space-y-4' : 'hidden'}>
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                  SPV 02
                </span>
                <h2 className="text-base font-extrabold text-slate-900">Distributed Stock Query (5 Wilayah DIY)</h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Pencarian stok waktu nyata pada Umbulharjo YK, Depok Sleman, Sewon Bantul, Wates, dan Wonosari.
              </p>
            </div>
            <input
              type="text"
              id="spv-stock5-search"
              value={stock5Query}
              onChange={(e) => setStock5Query(e.target.value)}
              placeholder="Cari nama produk atau barcode..."
              className="w-full sm:w-72 px-3.5 py-2 rounded-xl bg-slate-50/70 border border-slate-200 text-xs focus:outline-none focus:bg-white focus:border-[#d61f26]"
            />
          </div>
        </div>

        <div id="spv-stock5-results" className="space-y-3">
          {stock5.length === 0 && (
            <p className="p-6 rounded-2xl border border-slate-200/90 bg-white text-center text-xs text-slate-400">
              Tidak ada produk.
            </p>
          )}
          {stock5.map((p) => (
            <div key={p.barcode} className="p-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.03)] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded border border-red-100 bg-red-50/70 font-mono text-[10px] font-bold text-[#c81e25]">
                    {p.barcode}
                  </span>
                  <h4 className="font-extrabold text-sm text-slate-900">{p.nama}</h4>
                </div>
                <span className="font-mono text-xs font-extrabold text-[#c81e25]">{formatRp(p.harga_jual)}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs tabular-nums">
                {NODE_ORDER.map((n) => {
                  const st = Number(p.stocks?.[n] || 0);
                  const off = p.online?.[n] === false;
                  const ping = p.ping?.[n];
                  const isHome = n === kode;
                  return (
                    <div
                      key={n}
                      className={`p-2.5 rounded-xl border flex flex-col justify-between gap-1.5 ${
                        off
                          ? 'border-amber-300 bg-amber-50'
                          : st < LOW_STOCK_THRESHOLD
                            ? 'border-red-200 bg-red-50/60'
                            : 'border-slate-200/80 bg-[#fcfcfc]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <p className="font-mono text-[10px] font-bold text-slate-500">
                            {n} &middot; {ping != null ? ping : metaOf(n).ping} ms
                          </p>
                          {isHome && (
                            <span className="px-1.5 py-0.5 rounded bg-[#48090e] text-white font-mono text-[9px] font-bold">
                              GERAI INI
                            </span>
                          )}
                        </div>
                        <p className="font-bold text-slate-800 truncate">{metaOf(n).region}</p>
                        <p
                          className={`font-mono text-sm font-extrabold mt-0.5 ${
                            off ? 'text-amber-700' : st < LOW_STOCK_THRESHOLD ? 'text-[#c81e25]' : 'text-slate-900'
                          }`}
                        >
                          {off ? 'OFFLINE' : `${st} ${p.satuan}`}
                        </p>
                      </div>
                      {!isHome && !off && st > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setMutSrc(n);
                            setMutProd(p.barcode);
                            ctx.setSpvTab('mutasi');
                          }}
                          className="w-full py-1 px-2 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-[#b91c1c] text-[10px] font-bold transition-colors"
                        >
                          {n === 'NODE-1' ? 'Ajukan Mutasi' : 'Minta Kirim'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Pane 3: Form Permintaan Mutasi Stok */}
      <div id="spv-pane-mutasi" className={tab === 'mutasi' ? 'grid grid-cols-1 lg:grid-cols-12 gap-6' : 'hidden'}>
        <form
          onSubmit={submitMutasi}
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                SPV 03
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">Form Permintaan Mutasi Stok</h3>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Simpul Asal Pasokan</label>
              <select id="spv-mut-source" value={mutSrc} onChange={(e) => setMutSrc(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white">
                {NODE_ORDER.filter((n) => n !== kode).map((n) => (
                  <option key={n} value={n}>
                    {n} — {metaOf(n).nama} ({metaOf(n).region})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Pilih Barang</label>
              <select id="spv-mut-prod" value={mutProd} onChange={(e) => setMutProd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white">
                {products.map((p) => (
                  <option key={p.barcode} value={p.barcode}>
                    {p.barcode} — {p.nama}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Jumlah Kuantitas</label>
              <input
                type="number"
                id="spv-mut-qty"
                min="1"
                value={mutQty}
                onChange={(e) => setMutQty(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">Catatan Kebutuhan</label>
              <input
                type="text"
                id="spv-mut-note"
                required
                value={mutNote}
                onChange={(e) => setMutNote(e.target.value)}
                placeholder="Contoh: Stok etalase menipis menjelang akhir pekan"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white text-xs font-extrabold shadow-sm transition-colors">
              Kirim Permintaan Mutasi
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
            Riwayat Permintaan Mutasi Cabang
          </h3>
          <div id="spv-mut-history" className="space-y-2.5">
            {mutHistory.length === 0 && <p className="text-xs text-slate-400">Belum ada permintaan mutasi.</p>}
            {mutHistory.map((m) => (
              <div key={m.id} className="p-3 rounded-xl border border-slate-200/80 bg-[#fcfcfc] flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-slate-900">
                    {m.nama} ({m.qty} unit)
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {m.src_node} &rarr; {m.dst_node} &bull; {m.note}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full border font-mono text-[10px] font-extrabold ${
                    m.status === 'PROCESSED' || m.status === 'COMMITTED'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : m.status === 'REJECTED'
                        ? 'bg-red-50 border-red-200 text-[#b91c1c]'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {m.status || 'PENDING'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Pane 4: Tutup Shift Kasir (EOD Settlement) */}
      <div
        id="spv-pane-eod"
        className={
          tab === 'eod'
            ? 'max-w-2xl rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden'
            : 'hidden max-w-2xl rounded-2xl border border-slate-200/90 bg-white overflow-hidden'
        }
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
        <div className="p-6 space-y-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                SPV 04
              </span>
              <h2 className="text-base font-extrabold text-slate-900">Tutup Shift Kasir (End of Day Settlement)</h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Rekonsiliasi penerimaan sistem (Tunai vs QRIS) dengan penghitungan uang fisik di laci kasir.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
            <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80">
              <span className="text-slate-500">Total Sistem</span>
              <p id="eod-sys-total" className="font-mono text-sm font-extrabold text-slate-900 mt-1">{formatRp(eod.sys_total)}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-red-50/50 border border-red-200/70">
              <span className="text-slate-500">Sistem Tunai</span>
              <p id="eod-sys-cash" className="font-mono text-sm font-extrabold text-[#c81e25] mt-1">{formatRp(eod.sys_cash)}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/70">
              <span className="text-slate-500">Sistem QRIS</span>
              <p id="eod-sys-qris" className="font-mono text-sm font-extrabold text-emerald-700 mt-1">{formatRp(eod.sys_qris)}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
            <div className="p-2.5 rounded-xl bg-white border border-slate-200/90 flex items-center justify-between">
              <span className="text-slate-500">Struk Valid</span>
              <span className="font-mono font-extrabold text-slate-900">{eod.valid_count}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200/90 flex items-center justify-between">
              <span className="text-slate-500">Struk Void</span>
              <span className="font-mono font-extrabold text-[#c81e25]">{eod.void_count}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200/90 flex items-center justify-between">
              <span className="text-slate-500">Total Diskon</span>
              <span className="font-mono font-extrabold text-emerald-700">{formatRp(eod.total_diskon)}</span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Modal Awal Laci (Rp)</label>
              <input type="number" id="eod-modal" value={eodModal} onChange={(e) => setEodModal(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Uang Lembaran (Rp)</label>
              <input type="number" id="eod-lembaran" value={eodLembaran} onChange={(e) => setEodLembaran(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Uang Koin (Rp)</label>
              <input type="number" id="eod-koin" value={eodKoin} onChange={(e) => setEodKoin(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
            </div>
          </div>
          <div id="eod-diff-box" className={diffBoxCls}>
            <div>
              <p className="text-xs font-bold">
                Total Tunai Fisik Bersih: <span id="eod-fisik-total" className="font-mono font-extrabold">{formatRp(fisik)}</span>
              </p>
              <p id="eod-status-label" className="text-xs font-extrabold mt-0.5">
                {diff === 0 ? 'STATUS: BALANCE / PAS' : diff > 0 ? 'STATUS: UANG LEBIH (OVER)' : 'STATUS: UANG KURANG (SHORT)'}
              </p>
            </div>
            <p className="font-mono text-base font-extrabold">
              Selisih: <span id="eod-diff-val">{formatRp(diff)}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={submitEod}
              disabled={eodBusy}
              className="px-5 py-2.5 rounded-xl bg-[#48090e] hover:bg-[#5f0d14] text-white text-xs font-extrabold shadow-sm disabled:opacity-60 transition-colors"
            >
              Simpan &amp; Tutup Shift EOD
            </button>
            <button
              type="button"
              onClick={printEodReport}
              className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-extrabold transition-colors"
            >
              Cetak Laporan Closing EOD
            </button>
          </div>
        </div>
      </div>

      {/* Modal Otorisasi PIN 6-Digit Supervisor */}
      <Modal open={pinOpen} onClose={() => setPinOpen(false)} maxWidth="max-w-sm" title="Verifikasi PIN Supervisor">
        <form onSubmit={confirmVoidPin} className="space-y-3 text-xs">
          <p className="text-slate-600">
            Setujui void untuk struk <span id="spv-void-struk-label" className="font-mono font-extrabold text-slate-900">{pinReq?.no_struk}</span>:
          </p>
          <input
            type="password"
            id="spv-pin-input"
            maxLength={6}
            required
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="••••••"
            className="w-full px-4 py-3 rounded-xl border border-slate-300 font-mono text-center text-lg tracking-[0.4em]"
          />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white font-extrabold shadow-sm transition-colors">
            Konfirmasi Void &amp; Kembalikan Stok
          </button>
        </form>
      </Modal>

      {/* Modal Ajukan Void (dari Supervisor) */}
      <Modal open={directVoidOpen} onClose={() => setDirectVoidOpen(false)} title="Ajukan Pembatalan Struk (Void)">
        <form onSubmit={submitDirectVoid} className="space-y-3 text-xs">
          <div className="space-y-1">
            <label className="font-bold text-slate-700">Pilih Nomor Struk</label>
            <select
              id="req-void-struk-select"
              value={directVoidStruk}
              onChange={(e) => setDirectVoidStruk(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono bg-white"
            >
              {validTxs.map((t) => (
                <option key={t.no_struk} value={t.no_struk}>
                  {t.no_struk} — {formatRp(t.bersih)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="font-bold text-slate-700">Alasan Pembatalan</label>
            <input
              type="text"
              required
              value={directVoidReason}
              onChange={(e) => setDirectVoidReason(e.target.value)}
              placeholder="Contoh: Salah scan kuantitas barang"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300"
            />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white font-extrabold shadow-sm transition-colors">
            Kirim ke Antrean PIN Supervisor
          </button>
        </form>
      </Modal>
    </section>
  );
}
