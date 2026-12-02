import { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, formatRp } from '../api.js';
import { useToast } from '../components/Toaster.jsx';
import Modal from '../components/Modal.jsx';
import { NODE_ORDER, metaOf, useNodes } from '../nodes.jsx';

const LOW_STOCK_THRESHOLD = 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const EMPTY_STRIP = {
  1: { state: '', val: 'Menunggu' },
  2: { state: '', val: '0 / 2 commit' },
  3: { state: '', val: 'Menunggu' },
};

export default function Admin() {
  const toast = useToast();
  const ctx = useOutletContext();
  const { nodes } = useNodes();
  const tab = ctx.admTab;

  // --- Katalog produk induk ---
  const [products, setProducts] = useState([]);
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [prodEditing, setProdEditing] = useState(null); // null = tambah, objek = edit
  const [formProd, setFormProd] = useState({
    barcode: '',
    kategori: 'Sembako',
    origin: 'Pabrikan',
    satuan: 'Unit',
    nama: '',
    hpp: '',
    harga_jual: '',
  });

  const loadProducts = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/products');
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      toast(err?.message || 'Gagal memuat katalog induk.', 'error');
    }
  }, [toast]);

  const openProdModal = (p = null) => {
    const maxBarcode = products.reduce((max, item) => {
      const n = Number(item.barcode);
      return Number.isInteger(n) && n >= 8991000 && n < 9000000 ? Math.max(max, n) : max;
    }, 8991008);
    setProdEditing(p);
    setFormProd(
      p
        ? {
            barcode: p.barcode,
            kategori: p.kategori || 'Sembako',
            origin: p.origin || 'Pabrikan',
            satuan: p.satuan || 'Unit',
            nama: p.nama || '',
            hpp: p.hpp ?? '',
            harga_jual: p.harga_jual ?? '',
          }
        : {
            barcode: String(maxBarcode + 1),
            kategori: 'Sembako',
            origin: 'Pabrikan',
            satuan: 'Unit',
            nama: '',
            hpp: '',
            harga_jual: '',
          }
    );
    setProdModalOpen(true);
  };

  const saveProduct = async (e) => {
    e.preventDefault();
    const body = {
      nama: formProd.nama.trim(),
      kategori: formProd.kategori,
      origin: formProd.origin,
      satuan: formProd.satuan.trim() || 'Unit',
      hpp: Number(formProd.hpp || 0),
      harga_jual: Number(formProd.harga_jual || 0),
    };
    try {
      if (prodEditing) {
        await api.put(`/api/admin/products/${prodEditing.barcode}`, body);
        toast('Data produk & harga berhasil disebarkan serentak ke 5 node DIY!', 'success');
      } else {
        await api.post('/api/admin/products', {
          barcode: formProd.barcode.trim(),
          ...body,
        });
        toast('Produk baru direplikasi ke 5 wilayah DIY (stok awal: NODE-1 100, gerai 20)!', 'success');
      }
      setProdModalOpen(false);
      loadProducts();
      loadOutbox();
    } catch (err) {
      toast(err?.message || 'Simpan produk gagal.', 'error');
    }
  };

  const deleteProduct = async (barcode) => {
    try {
      await api.del(`/api/admin/products/${barcode}`);
      toast('Produk dihapus dari katalog induk.', 'info');
      loadProducts();
      loadOutbox();
    } catch (err) {
      toast(err?.message || 'Hapus produk gagal.', 'error');
    }
  };

  // --- Broadcast harga & monitor outbox ---
  const [broadcasts, setBroadcasts] = useState([]);
  const [outbox, setOutbox] = useState({ stats: { new_count: 0, sent_count: 0, worker: null }, items: [] });
  const [priceDrafts, setPriceDrafts] = useState({});
  const broadcastBusy = useRef(false);

  const loadBroadcasts = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/broadcasts');
      setBroadcasts(Array.isArray(data) ? data : []);
    } catch {
      setBroadcasts([]);
    }
  }, []);

  const loadOutbox = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/outbox');
      if (data && typeof data === 'object') {
        setOutbox({
          stats: data.stats || { new_count: 0, sent_count: 0, worker: null },
          items: Array.isArray(data.items) ? data.items : [],
        });
      }
    } catch {
      /* pertahankan snapshot outbox terakhir */
    }
  }, []);

  const broadcastOne = async (p) => {
    const hargaBaru = Number(priceDrafts[p.barcode] ?? p.harga_jual);
    try {
      await api.post('/api/admin/broadcast', { barcode: p.barcode, harga_jual: hargaBaru });
      toast(`Harga ${p.nama} (${formatRp(hargaBaru)}) di-broadcast ke outbox 5 node.`, 'success');
      loadProducts();
      loadBroadcasts();
      loadOutbox();
    } catch (err) {
      toast(err?.message || 'Broadcast harga gagal.', 'error');
    }
  };

  const broadcastAll = async () => {
    if (broadcastBusy.current) return;
    broadcastBusy.current = true;
    let ok = 0;
    try {
      for (const p of products) {
        const hargaBaru = Number(priceDrafts[p.barcode] ?? p.harga_jual);
        try {
          await api.post('/api/admin/broadcast', { barcode: p.barcode, harga_jual: hargaBaru });
          ok += 1;
        } catch {
          /* lanjut produk berikutnya */
        }
      }
      const totalN = nodes.length || 5;
      toast(`Broadcast selesai: ${ok}/${products.length} katalog harga dikirim ke outbox ${totalN} node.`, 'success');
      loadProducts();
      loadBroadcasts();
      loadOutbox();
    } finally {
      broadcastBusy.current = false;
    }
  };

  // --- Matriks stok ---
  const [matrix, setMatrix] = useState([]);

  const loadMatrix = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/matrix');
      setMatrix(Array.isArray(data) ? data : []);
    } catch (err) {
      toast(err?.message || 'Gagal memuat matriks stok.', 'error');
    }
  }, [toast]);

  // --- Orkestrator 2PC ---
  const [pcSrc, setPcSrc] = useState('NODE-1');
  const [pcDst, setPcDst] = useState('NODE-2');
  const [pcProd, setPcProd] = useState('');
  const [pcQty, setPcQty] = useState(30);
  const [pcScenario, setPcScenario] = useState('normal');
  const [pcRunning, setPcRunning] = useState(false);
  const [pcStrip, setPcStrip] = useState(EMPTY_STRIP);
  const [pcConsole, setPcConsole] = useState([{ text: 'Siap mengeksekusi mutasi stok atomik antar-node DIY...', cls: 'text-slate-300' }]);
  const [mutQueue, setMutQueue] = useState([]);

  const appendConsole = (text, cls) => {
    setPcConsole((c) => [...c, { text, cls }]);
  };

  const loadMutQueue = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/mutasi-queue');
      setMutQueue(Array.isArray(data) ? data : []);
    } catch {
      setMutQueue([]);
    }
  }, []);

  const run2pc = async (src, dst, barcode, qty, scenario, mutasiRequestId = null) => {
    if (pcRunning) return;
    if (src === dst) {
      toast('Simpul pengirim dan penerima tidak boleh sama.', 'error');
      return;
    }
    if (!barcode) {
      toast('Pilih produk terlebih dahulu.', 'warning');
      return;
    }
    setPcRunning(true);
    setPcConsole([]);
    setPcStrip({ 1: { state: 'active', val: 'Mengunci stok…' }, 2: { state: '', val: '0 / 2 commit' }, 3: { state: '', val: 'Menunggu' } });
    try {
      // Protokol 2PC dieksekusi di koordinator (backend); frontend menampilkan
      // fase yang dilaporkan berurutan dgn jeda agar alur konsensus terlihat.
      const res = await api.post('/api/admin/2pc/execute', {
        src_node: src,
        dst_node: dst,
        barcode,
        qty: Number(qty),
        simulate_timeout: scenario === 'timeout',
        ...(mutasiRequestId ? { mutasi_request_id: mutasiRequestId } : {}),
      });
      const phases = Array.isArray(res?.phases) ? res.phases : [];
      const aborted = res?.status === 'ABORTED';
      for (let i = 0; i < phases.length; i++) {
        const ph = phases[i];
        const idx = ph.fase === 'PREPARE' ? 1 : ph.fase === 'VOTE' ? 2 : 3;
        const cls = ph.fase === 'PREPARE' ? 'text-amber-300' : aborted ? 'text-red-400' : 'text-emerald-400';
        appendConsole(`[Phase: ${ph.fase}] ${ph.detail}`, cls);
        const state = aborted && ph.fase !== 'PREPARE' ? 'fail' : 'ok';
        const shortVal = ph.fase === 'PREPARE'
          ? `Kunci ${src} & ${dst}`
          : ph.fase === 'VOTE'
            ? (aborted ? 'VOTE_ABORT' : 'VOTE_COMMIT 2/2')
            : (aborted ? 'GLOBAL_ABORT' : 'GLOBAL_COMMIT');
        setPcStrip((s) => ({ ...s, [idx]: { state, val: shortVal } }));
        await sleep(550);
      }
      if (aborted) {
        setPcStrip((s) => ({ ...s, 3: { state: 'fail', val: 'GLOBAL_ABORT' } }));
        appendConsole('Rollback otomatis: kunci stok pengirim dilepas, kedua simpul kembali ke keadaan semula.', 'text-amber-300');
        toast('2PC ROLLBACK — tidak ada stok yang berpindah.', 'warning');
      } else {
        if (!phases.some((p) => p.fase === 'DECISION')) {
          appendConsole(`[Phase 2: GLOBAL_COMMIT] Stok ${src} (-${qty}) & Stok ${dst} (+${qty}) → Status: 100% SUKSES`, 'text-emerald-400');
        }
        toast(`Mutasi 2PC ${qty} unit (${src} → ${dst}) berhasil!`, 'success');
      }
      loadMutQueue();
      loadMatrix();
    } catch (err) {
      appendConsole(`[ERROR] ${err?.message || 'gagal eksekusi 2PC'}`, 'text-red-400');
      toast(err?.message || 'Eksekusi 2PC gagal.', 'error');
    } finally {
      setPcRunning(false);
    }
  };

  const submit2pcForm = (e) => {
    e.preventDefault();
    run2pc(pcSrc, pcDst, pcProd, pcQty, pcScenario);
  };

  // --- Inbound PO ---
  const [inboundHistory, setInboundHistory] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [poNo, setPoNo] = useState('PO-202611-012');
  const [poSj, setPoSj] = useState('SJ-882041');
  const [poSupplier, setPoSupplier] = useState('1');
  const [poProd, setPoProd] = useState('');
  const [poTotal, setPoTotal] = useState(100);
  const [poBad, setPoBad] = useState(2);
  const poGood = Math.max(0, Number(poTotal || 0) - Number(poBad || 0));

  const loadInbound = useCallback(async () => {
    try {
      const [hist, sups] = await Promise.all([
        api.get('/api/admin/inbound'),
        api.get('/api/admin/suppliers'),
      ]);
      setInboundHistory(Array.isArray(hist) ? hist : []);
      const supList = Array.isArray(sups) ? sups : [];
      setSuppliers(supList);
      if (supList.length > 0) {
        setPoSupplier((prev) => (supList.some((s) => String(s.id) === String(prev)) ? prev : String(supList[0].id)));
      }
    } catch {
      setInboundHistory([]);
    }
  }, []);

  const submitInbound = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/inbound', {
        no_po: poNo.trim(),
        no_sj: poSj.trim(),
        supplier_id: Number(poSupplier) || poSupplier,
        barcode: poProd,
        total_datang: Number(poTotal || 0),
        rusak: Number(poBad || 0),
      });
      toast(`Verifikasi PO berhasil: +${poGood} unit ditambahkan ke Gudang Pusat.`, 'success');
      loadInbound();
      loadMatrix();
    } catch (err) {
      toast(err?.message || 'Verifikasi inbound PO gagal.', 'error');
    }
  };

  // Muat data sesuai tab aktif
  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (tab === 'katalog') loadProducts();
    if (tab === 'broadcast') {
      loadProducts();
      loadBroadcasts();
      loadOutbox();
    }
    if (tab === 'matriks') loadMatrix();
    if (tab === 'mutasi2pc') {
      loadProducts();
      loadMutQueue();
    }
    if (tab === 'inbound') {
      loadProducts();
      loadInbound();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    setPcProd((prev) => prev || (products[0]?.barcode || ''));
    setPoProd((prev) => prev || (products[0]?.barcode || ''));
    setPriceDrafts(() => {
      const next = {};
      products.forEach((p) => {
        next[p.barcode] = p.harga_jual;
      });
      return next;
    });
  }, [products]);

  const stripCls = (st) =>
    `p-3 rounded-xl border text-xs shadow-[0_1px_4px_rgba(15,23,42,0.03)] ${
      st === 'active'
        ? 'border-[#d61f26] bg-red-50/60'
        : st === 'ok'
          ? 'border-emerald-200 bg-emerald-50/70'
          : st === 'fail'
            ? 'border-red-300 bg-red-50'
            : 'border-slate-200/90 bg-white'
    }`;

  const totalNodes = nodes.length || 5;
  const onlineCount = nodes.length ? nodes.filter((n) => n.online !== false).length : totalNodes;
  const workerStats = outbox?.stats?.worker || null;
  const backoffEntries = Object.entries(workerStats?.backoff || {});

  return (
    <section id="view-admin-gudang" className="space-y-6 fade-in">
      {/* Pane 1: Master Katalog Produk */}
      <div id="adm-pane-katalog" className={tab === 'katalog' ? 'space-y-4' : 'hidden'}>
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
          <div className="p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                  ADM 01
                </span>
                <h2 className="text-base font-extrabold text-slate-900">Master Katalog Produk Induk Se-DIY</h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Tambah, ubah, atau hapus katalog produk yang direplikasi penuh ke 5 gerai.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openProdModal(null)}
              className="px-4 py-2 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white text-xs font-extrabold shadow-sm transition-colors"
            >
              + Tambah Produk
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-[10px] font-extrabold uppercase tracking-wider">
                <th className="py-3 px-4">Barcode</th>
                <th className="py-3 px-4">Nama Produk</th>
                <th className="py-3 px-4 text-right">Harga Beli</th>
                <th className="py-3 px-4 text-right">Harga Jual</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody id="table-adm-katalog" className="divide-y divide-slate-100">
              {products.map((p) => (
                <tr key={p.barcode} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded border border-red-100 bg-red-50/70 font-mono text-[10.5px] font-bold text-[#c81e25]">
                      {p.barcode}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-bold text-slate-900">
                    {p.nama}{' '}
                    <span className="text-[11px] font-normal text-slate-400">({p.kategori} · {p.satuan})</span>
                    <span className={`ml-1.5 px-1.5 py-0.5 rounded border text-[10px] font-bold ${p.origin === 'UMKM Desa' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-slate-100 border-slate-200 text-slate-600'}`}>
                      {p.origin}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600">{formatRp(p.hpp)}</td>
                  <td className="py-3 px-4 text-right font-mono font-extrabold text-[#c81e25]">{formatRp(p.harga_jual)}</td>
                  <td className="py-3 px-4 text-right space-x-1.5">
                    <button
                      type="button"
                      onClick={() => openProdModal(p)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteProduct(p.barcode)}
                      className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50/70 text-[#b91c1c] text-xs font-bold hover:bg-red-100"
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
              {products.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">Katalog kosong.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pane 2: Broadcast Update Harga Serentak */}
      <div id="adm-pane-broadcast" className={tab === 'broadcast' ? 'space-y-4' : 'hidden'}>
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
          <div className="p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                  ADM 02
                </span>
                <h2 className="text-base font-extrabold text-slate-900">Broadcast Update Harga Serentak ke 5 Wilayah</h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Distribusi harga baru langsung ke seluruh terminal POS tanpa henti layanan.
              </p>
            </div>
            <button
              type="button"
              onClick={broadcastAll}
              className="px-4 py-2 rounded-xl bg-[#48090e] hover:bg-[#5f0d14] text-white text-xs font-extrabold shadow-sm transition-colors"
            >
              Broadcast Semua Harga ({onlineCount}/{totalNodes} Node Online)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-[10px] font-extrabold uppercase tracking-wider">
                <th className="py-3 px-4">Barcode</th>
                <th className="py-3 px-4">Nama Produk</th>
                <th className="py-3 px-4 text-right">Harga Jual Aktif</th>
                <th className="py-3 px-4 text-center">Status Replikasi</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody id="table-adm-broadcast" className="divide-y divide-slate-100">
              {products.map((p) => {
                const pendingNodes = new Set(
                  (outbox.items || [])
                    .filter((ev) => ev.status === 'NEW' && String(ev.agregat_id) === String(p.barcode))
                    .map((ev) => ev.cabang_kode)
                    .filter(Boolean)
                );
                const pendingCount = pendingNodes.size;
                let badgeCls = 'border-emerald-200 bg-emerald-50 text-emerald-700';
                let badgeText = `${totalNodes}/${totalNodes} Node Tersinkron`;
                if (pendingCount > 0) {
                  badgeCls = 'border-amber-200 bg-amber-50 text-amber-800';
                  badgeText = `${Math.max(1, totalNodes - pendingCount)}/${totalNodes} Tersinkron (${pendingCount} Pending)`;
                } else if (onlineCount < totalNodes) {
                  badgeCls = 'border-amber-200 bg-amber-50 text-amber-800';
                  badgeText = `${onlineCount}/${totalNodes} Node Online`;
                }
                return (
                  <tr key={p.barcode} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded border border-red-100 bg-red-50/70 font-mono text-[10.5px] font-bold text-[#c81e25]">
                        {p.barcode}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">{p.nama}</td>
                    <td className="py-3 px-4 text-right">
                      <input
                        type="number"
                        min="0"
                        value={priceDrafts[p.barcode] ?? p.harga_jual}
                        onChange={(e) => setPriceDrafts((d) => ({ ...d, [p.barcode]: e.target.value }))}
                        aria-label={`Harga jual ${p.nama}`}
                        className="w-28 px-2.5 py-1 rounded-lg border border-slate-300 text-right font-mono font-extrabold text-[#c81e25] focus:outline-none focus:border-[#d61f26]"
                      />
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full border font-mono text-[10.5px] font-bold ${badgeCls}`}>{badgeText}</span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => broadcastOne(p)}
                        className="px-3 py-1 rounded-lg bg-[#d61f26] hover:bg-[#b91920] text-white text-xs font-bold transition-colors"
                      >
                        Broadcast
                      </button>
                      <button
                        type="button"
                        onClick={() => openProdModal(p)}
                        className="px-3 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        Ubah Harga
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Riwayat broadcast harga */}
        <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
            Riwayat Broadcast Update Harga
          </h3>
          <div className="space-y-2">
            {broadcasts.length === 0 && <p className="text-xs text-slate-400">Belum ada riwayat broadcast.</p>}
            {broadcasts.map((b, i) => (
              <div key={b.id || i} className="p-3 rounded-xl border border-slate-200/80 bg-[#fcfcfc] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-slate-900">
                    <span className="px-1.5 py-0.5 rounded border border-red-100 bg-red-50/70 font-mono text-[10px] font-bold text-[#c81e25] mr-1.5">
                      {b.barcode}
                    </span>
                    {b.nama || ''}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 mt-1">
                    {formatRp(b.harga_lama ?? 0)} &rarr; {formatRp(b.harga_baru ?? b.harga_jual ?? 0)} {b.waktu ? `• ${b.waktu}` : ''}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 font-mono text-[10px] font-bold">
                  OUTBOX 5 NODE
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Monitor Transactional Outbox & Worker Daemon */}
        <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Monitor Transactional Outbox &amp; Worker Daemon</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Antrean replikasi asinkron antar database fisik (<code className="px-1 py-0.5 rounded bg-red-50 text-[#c81e25] font-mono">outbox_sync</code>).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="px-2.5 py-1 rounded-full border border-amber-200 bg-amber-50 text-amber-800 font-bold">NEW: {outbox?.stats?.new_count ?? 0}</span>
              <span className="px-2.5 py-1 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 font-bold">SENT: {outbox?.stats?.sent_count ?? 0}</span>
              <span className={`px-2.5 py-1 rounded-full font-bold ${workerStats?.active ? 'bg-[#48090e] text-white' : 'bg-slate-200 text-slate-700'}`}>
                Worker: {workerStats?.active ? `Aktif · Poll ${Math.round((workerStats.poll_ms || 5000) / 1000)}d` : 'Nonaktif'}
              </span>
              <button
                type="button"
                onClick={loadOutbox}
                className="px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-sans font-bold text-slate-700 transition-colors"
              >
                Refresh Outbox
              </button>
            </div>
          </div>
          {backoffEntries.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-mono text-amber-900 flex flex-wrap gap-3">
              {backoffEntries.map(([nk, info]) => (
                <span key={nk}>
                  {nk}: percobaan #{info.attempts}, retry {Math.ceil((info.next_retry_in_ms || 0) / 1000)}d
                </span>
              ))}
            </div>
          )}
          <div className="space-y-1.5">
            {outbox.items.length === 0 && <p className="text-xs text-slate-400">Belum ada event outbox.</p>}
            {outbox.items.slice(0, 8).map((ev) => (
              <div key={ev.id} className="px-3 py-2 rounded-xl border border-slate-200/80 bg-[#fcfcfc] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-800">{ev.agregat}</span>
                  <span className="text-slate-500">{ev.agregat_id}</span>
                  <span className="px-1.5 py-0.5 rounded border border-red-100 bg-red-50/70 text-[#c81e25] text-[10px] font-bold">{ev.cabang_kode || 'ALL'}</span>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${ev.status === 'SENT' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                  {ev.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Pane 3: Matriks Stok 5 Wilayah DIY */}
      <div id="adm-pane-matriks" className={tab === 'matriks' ? 'space-y-4' : 'hidden'}>
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
          <div className="p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                  ADM 03
                </span>
                <h2 className="text-base font-extrabold text-slate-900">Matriks Stok Fisik 5 Wilayah DIY</h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Perbandingan persediaan Gudang Pusat Umbulharjo vs 4 gerai kabupaten.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full border border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-600">
              5 Wilayah DIY
            </span>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-[10px] font-extrabold uppercase tracking-wider">
                <th className="py-3 px-4">Produk</th>
                <th className="py-3 px-4 text-center bg-red-50/70 text-[#b91c1c]">Pusat YK</th>
                <th className="py-3 px-4 text-center">Sleman</th>
                <th className="py-3 px-4 text-center">Bantul</th>
                <th className="py-3 px-4 text-center">K. Progo</th>
                <th className="py-3 px-4 text-center">G. Kidul</th>
                <th className="py-3 px-4 text-center">Total DIY</th>
              </tr>
            </thead>
            <tbody id="table-adm-matriks" className="divide-y divide-slate-100">
              {matrix.map((row) => {
                const cells = ['NODE-1', 'NODE-2', 'NODE-3', 'NODE-4', 'NODE-5'].map((n) => Number(row.stocks?.[n] || 0));
                const total = row.total != null ? Number(row.total) : cells.reduce((a, b) => a + b, 0);
                return (
                  <tr key={row.barcode} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <span className="px-1.5 py-0.5 rounded border border-red-100 bg-red-50/70 font-mono text-[10px] font-bold text-[#c81e25] mr-2">
                        {row.barcode}
                      </span>
                      <strong className="text-slate-900">{row.nama}</strong>
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-extrabold bg-red-50/40 text-[#b91c1c]">{cells[0]}</td>
                    {cells.slice(1).map((v, i) => (
                      <td key={i} className={`py-3 px-4 text-center font-mono ${v < LOW_STOCK_THRESHOLD ? 'text-[#d61f26] font-extrabold' : 'text-slate-700'}`}>
                        {v}
                      </td>
                    ))}
                    <td className="py-3 px-4 text-center font-mono font-extrabold text-slate-900">{total}</td>
                  </tr>
                );
              })}
              {matrix.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">Matriks belum tersedia.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pane 4: Eksekusi Mutasi Stok 2-Phase Commit (2PC) */}
      <div id="adm-pane-mutasi2pc" className={tab === 'mutasi2pc' ? 'grid grid-cols-1 lg:grid-cols-12 gap-6' : 'hidden'}>
        <form
          onSubmit={submit2pcForm}
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                ADM 04
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">Orkestrator Mutasi Stok 2-Phase Commit (2PC)</h3>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-slate-700">Simpul Pengirim</label>
                <select id="adm-2pc-src" value={pcSrc} onChange={(e) => setPcSrc(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  {NODE_ORDER.map((n) => (
                    <option key={n} value={n}>
                      {n} ({metaOf(n).region})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-700">Simpul Penerima</label>
                <select id="adm-2pc-dst" value={pcDst} onChange={(e) => setPcDst(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  {NODE_ORDER.map((n) => (
                    <option key={n} value={n}>
                      {n} ({metaOf(n).region})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1 text-xs">
              <label className="font-bold text-slate-700">Produk</label>
              <select id="adm-2pc-prod" value={pcProd} onChange={(e) => setPcProd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                {products.map((p) => (
                  <option key={p.barcode} value={p.barcode}>
                    {p.barcode} — {p.nama}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 text-xs">
              <label className="font-bold text-slate-700">Kuantitas Transfer</label>
              <input type="number" id="adm-2pc-qty" min="1" value={pcQty} onChange={(e) => setPcQty(e.target.value)} required className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
            </div>
            <div className="space-y-1 text-xs">
              <label className="font-bold text-slate-700">Skenario Pengujian</label>
              <select id="adm-2pc-scenario" value={pcScenario} onChange={(e) => setPcScenario(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                <option value="normal">Normal — kedua simpul siaga</option>
                <option value="timeout">Simpul penerima tidak merespons (timeout)</option>
              </select>
            </div>
            <button
              type="submit"
              id="adm-2pc-run"
              disabled={pcRunning}
              className="w-full py-2.5 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white text-xs font-extrabold shadow-sm disabled:opacity-60 transition-colors"
            >
              Eksekusi Mutasi 2PC
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <div id="adm-2pc-phases" className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div id="pc-ph-1" className={stripCls(pcStrip[1].state)}>
              <p className="font-mono text-[10px] font-bold text-slate-500">FASE 1 &middot; PREPARE</p>
              <p className="font-extrabold text-slate-900 mt-0.5" id="pc-ph1-v">{pcStrip[1].val}</p>
            </div>
            <div id="pc-ph-2" className={stripCls(pcStrip[2].state)}>
              <p className="font-mono text-[10px] font-bold text-slate-500">VOTE</p>
              <p className="font-extrabold text-slate-900 mt-0.5" id="pc-ph2-v">{pcStrip[2].val}</p>
            </div>
            <div id="pc-ph-3" className={stripCls(pcStrip[3].state)}>
              <p className="font-mono text-[10px] font-bold text-slate-500">FASE 2 &middot; KEPUTUSAN</p>
              <p className="font-extrabold text-slate-900 mt-0.5" id="pc-ph3-v">{pcStrip[3].val}</p>
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[#2a0609] border border-[#48090e] text-slate-100 font-mono text-xs space-y-1.5 shadow-sm">
            <p className="text-red-200/70 font-bold">// Konsol Protokol Konsensus 2-Phase Commit</p>
            <div id="adm-2pc-console" className="space-y-1 text-[11px]">
              {pcConsole.map((l, i) => (
                <p key={i} className={l.cls}>&gt; {l.text}</p>
              ))}
            </div>
          </div>
          <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
              Antrean Permintaan Mutasi dari Cabang
            </h3>
            <div id="adm-restock-queue" className="space-y-2">
              {mutQueue.length === 0 && <p className="text-xs text-slate-400">Tidak ada antrean permintaan mutasi dari cabang.</p>}
              {mutQueue.map((m) => (
                <div key={m.id} className="p-3 rounded-xl border border-slate-200/80 bg-[#fcfcfc] flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">
                      {m.nama} ({m.qty} unit)
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {m.src_node} &rarr; {m.dst_node}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => run2pc(m.src_node, m.dst_node, m.barcode, m.qty, 'normal', m.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#d61f26] hover:bg-[#b91920] text-white text-xs font-extrabold shadow-sm transition-colors"
                  >
                    Eksekusi 2PC
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Pane 5: Penerimaan Barang Masuk (Inbound PO) */}
      <div id="adm-pane-inbound" className={tab === 'inbound' ? 'grid grid-cols-1 lg:grid-cols-12 gap-6' : 'hidden'}>
        <form
          onSubmit={submitInbound}
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden text-xs"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
          <div className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
                ADM 05
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">Penerimaan Barang Masuk (Inbound PO)</h3>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="font-bold text-slate-700">No. Purchase Order</label>
                <input type="text" id="po-number" value={poNo} onChange={(e) => setPoNo(e.target.value)} required className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-700">No. Surat Jalan</label>
                <input type="text" id="po-sj" value={poSj} onChange={(e) => setPoSj(e.target.value)} required className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Nama Supplier / Pabrik</label>
              <select id="po-supplier" value={poSupplier} onChange={(e) => setPoSupplier(e.target.value)} required className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                {suppliers.length === 0 ? (
                  <option value="1">PT Sembako Nusantara</option>
                ) : (
                  suppliers.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.nama}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Produk Diterima</label>
              <select id="po-prod" value={poProd} onChange={(e) => setPoProd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                {products.map((p) => (
                  <option key={p.barcode} value={p.barcode}>
                    {p.barcode} — {p.nama}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="font-bold text-slate-700">Datang</label>
                <input type="number" id="po-total" value={poTotal} min="1" onChange={(e) => setPoTotal(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-emerald-700">Lolos Uji</label>
                <input type="number" id="po-good" value={poGood} readOnly className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 font-mono font-bold text-emerald-900" />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-[#c81e25]">Rusak/Retur</label>
                <input type="number" id="po-bad" value={poBad} min="0" onChange={(e) => setPoBad(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white font-extrabold shadow-sm transition-colors">
              Verifikasi &amp; Tambah Stok Pusat
            </button>
          </div>
        </form>
        <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
            Riwayat Verifikasi Inbound PO
          </h3>
          <div id="adm-inbound-history" className="space-y-2.5">
            {inboundHistory.length === 0 && <p className="text-xs text-slate-400">Belum ada riwayat inbound.</p>}
            {inboundHistory.map((po, i) => {
              const total = Number(po.total_datang ?? po.total ?? 0);
              const bad = Number(po.rusak ?? po.bad ?? 0);
              const good = Number(po.lolos ?? po.good ?? Math.max(0, total - bad));
              return (
                <div key={po.id || i} className="p-3 rounded-xl border border-slate-200/80 bg-[#fcfcfc] text-xs space-y-1">
                  <div className="flex justify-between font-mono font-bold">
                    <span className="text-slate-900">
                      {po.no_po || po.po} &bull; {po.no_sj || po.sj}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px]">
                      +{good} Stok Pusat
                    </span>
                  </div>
                  <p className="text-slate-700 font-semibold">
                    {po.nama || po.barcode} ({po.supplier_nama || po.supplier || po.supplier_id})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Datang: {total} | Lolos Uji: {good} | Rusak/Retur: {bad}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modal Tambah / Edit Produk Admin Gudang */}
      <Modal open={prodModalOpen} onClose={() => setProdModalOpen(false)} title={prodEditing ? 'Edit & Broadcast Harga Produk' : 'Tambah Produk Master Baru'}>
        <form onSubmit={saveProduct} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Kode Barcode</label>
              <input
                type="text"
                id="aprod-code"
                required
                readOnly={Boolean(prodEditing)}
                value={formProd.barcode}
                onChange={(e) => setFormProd({ ...formProd, barcode: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Kategori</label>
              <select
                id="aprod-cat"
                value={formProd.kategori}
                onChange={(e) => setFormProd({ ...formProd, kategori: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="Sembako">Sembako</option>
                <option value="Minyak & Gas">Minyak &amp; Gas</option>
                <option value="UMKM Desa">UMKM Desa</option>
                <option value="Konsumsi">Konsumsi</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="font-bold text-slate-700">Nama Produk</label>
            <input
              type="text"
              id="aprod-name"
              required
              value={formProd.nama}
              onChange={(e) => setFormProd({ ...formProd, nama: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Origin Produk</label>
              <select
                id="aprod-origin"
                value={formProd.origin}
                onChange={(e) => setFormProd({ ...formProd, origin: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="Pabrikan">Pabrikan</option>
                <option value="UMKM Desa">UMKM Desa</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Satuan</label>
              <input
                type="text"
                id="aprod-satuan"
                required
                value={formProd.satuan}
                onChange={(e) => setFormProd({ ...formProd, satuan: e.target.value })}
                placeholder="Karung / Kg / Box / Unit"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Harga Beli (Rp)</label>
              <input
                type="number"
                id="aprod-hpp"
                required
                value={formProd.hpp}
                onChange={(e) => setFormProd({ ...formProd, hpp: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Harga Jual Nasional (Rp)</label>
              <input
                type="number"
                id="aprod-jual"
                required
                value={formProd.harga_jual}
                onChange={(e) => setFormProd({ ...formProd, harga_jual: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white font-extrabold shadow-sm transition-colors">
            Simpan &amp; Sebarkan ke 5 Node
          </button>
        </form>
      </Modal>
    </section>
  );
}
