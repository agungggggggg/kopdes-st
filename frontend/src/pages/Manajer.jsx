import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { api, formatRp, rpShort } from '../api.js';
import { useToast } from '../components/Toaster.jsx';
import { NODE_ORDER, metaOf, useNodes } from '../nodes.jsx';

export default function Manajer() {
  const toast = useToast();
  const { nodes, setNodeOnline } = useNodes();
  const ctx = useOutletContext();
  const nonce = ctx?.dashNonce;

  const [kpi, setKpi] = useState({
    total_diy: 0,
    per_node: [],
    total_transaksi: 0,
    void_count: 0,
    avg_basket: 0,
    pending_sync: 0,
    outbox_new: 0,
    outbox_sent: 0,
  });
  const [hourly, setHourly] = useState([]);
  const [composition, setComposition] = useState({ umkm: { nilai: 0, pct: 0 }, pabrikan: { nilai: 0, pct: 0 } });
  const [audit, setAudit] = useState([]);
  const [auditFilter, setAuditFilter] = useState('SEMUA');

  const loadAll = useCallback(async () => {
    if (!nonce && nonce !== 0) return;
    try {
      const [k, h, c, a] = await Promise.all([
        api.get('/api/manajer/kpi'),
        api.get('/api/manajer/hourly'),
        api.get('/api/manajer/composition'),
        api.get('/api/manajer/audit?limit=50'),
      ]);
      setKpi({
        total_diy: 0,
        per_node: [],
        total_transaksi: 0,
        void_count: 0,
        avg_basket: 0,
        pending_sync: 0,
        outbox_new: 0,
        outbox_sent: 0,
        ...(k || {}),
      });
      setHourly(Array.isArray(h) ? h : []);
      setComposition({
        umkm: { nilai: 0, pct: 0, ...(c?.umkm || {}) },
        pabrikan: { nilai: 0, pct: 0, ...(c?.pabrikan || {}) },
      });
      setAudit(Array.isArray(a) ? a : []);
    } catch (err) {
      toast(err?.message || 'Gagal memuat dashboard manajer.', 'error');
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll, nonce]);

  // Ekspor Excel (CSV): fetch blob dari endpoint lalu unduh sebagai attachment.
  const exportCsv = async () => {
    try {
      const res = await api.raw('/api/manajer/export/csv');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Laporan_Keuangan_RAT_Kopdes_Mart_DIY.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast('Laporan keuangan format Excel (CSV) berhasil diunduh.', 'success');
    } catch (err) {
      toast(err?.message || 'Ekspor CSV gagal.', 'error');
    }
  };

  // Cetak laporan RAT: HTML dari server dibuka di tab baru lalu memanggil print.
  const printRat = async () => {
    try {
      const res = await api.raw('/api/manajer/report.html');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const w = window.open(url, '_blank');
      if (!w) {
        toast('Popup diblokir browser. Izinkan popup untuk mencetak laporan RAT.', 'warning');
        return;
      }
      setTimeout(() => {
        try {
          w.focus();
          w.print();
        } catch {
          /* user dapat mencetak manual (Ctrl+P) */
        }
      }, 700);
    } catch (err) {
      toast(err?.message || 'Cetak laporan RAT gagal.', 'error');
    }
  };

  // Grafik per jam: pakai 8 bucket langsung dari API (fallback 09:00–16:00 bila kosong)
  const buckets = hourly.length
    ? hourly.map((r) => ({ jam: r.jam, val: Number(r.omzet || 0) }))
    : Array.from({ length: 8 }, (_, idx) => ({
        jam: `${String(9 + idx).padStart(2, '0')}:00`,
        val: 0,
      }));
  const maxVal = Math.max(1, ...buckets.map((b) => b.val));
  const activeHours = buckets.filter((b) => b.val > 0).map((b) => b.jam);

  const perNode = NODE_ORDER.map((n) => {
    const row = (kpi.per_node || []).find((x) => x.node_kode === n);
    return { kode: n, region: row?.region || metaOf(n).region, omzet: Number(row?.omzet || 0) };
  });

  const auditTypes = Array.from(new Set(audit.map((l) => l.tipe).filter(Boolean)));
  const filteredAudit = auditFilter === 'SEMUA' ? audit : audit.filter((l) => l.tipe === auditFilter);

  return (
    <section id="view-manajer" className="space-y-5 fade-in">
      {/* Banner KPI Total & Ekspor RAT — gaya Hero Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />
        <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#f5c6c8] bg-[#fff5f5] text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#b91c1c]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#d61f26]" />
              Omzet Konsolidasi Gabungan Se-DIY
            </div>
            <p id="mgr-kpi-total-diy" className="font-mono text-3xl sm:text-4xl font-extrabold text-[#c81e25] mt-2.5">
              {formatRp(kpi.total_diy)}
            </p>
            <div className="flex flex-wrap gap-2 mt-3 text-[11px] font-mono tabular-nums">
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/90 text-slate-600">
                Transaksi Valid: <strong className="text-slate-900">{kpi.total_transaksi}</strong> (Void: {kpi.void_count})
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/90 text-slate-600">
                Rata-Rata Keranjang: <strong className="text-slate-900">{formatRp(kpi.avg_basket)}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/90 text-slate-600">
                Pending Sync: <strong className="text-slate-900">{kpi.pending_sync}</strong> &bull; Outbox NEW/SENT:{' '}
                <strong className="text-slate-900">{kpi.outbox_new}/{kpi.outbox_sent}</strong>
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={exportCsv}
              className="px-4 py-2.5 rounded-xl bg-[#48090e] hover:bg-[#5f0d14] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Ekspor Excel (CSV)</span>
            </button>
            <button
              type="button"
              onClick={printRat}
              className="px-4 py-2.5 rounded-xl bg-[#d61f26] hover:bg-[#b91920] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Laporan RAT (PDF)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Rincian Omzet 5 Wilayah */}
      <div id="mgr-branch-kpi-grid" className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {perNode.map((n) => (
          <div key={n.kode} className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between gap-1">
              <span
                className={`px-1.5 py-0.5 rounded border font-mono text-[9px] font-bold ${
                  n.kode === 'NODE-1'
                    ? 'bg-red-50 border-red-200 text-[#b91c1c]'
                    : 'bg-blue-50 border-blue-200 text-blue-700'
                }`}
              >
                {n.kode}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-800 truncate mt-2">{n.region}</p>
            <p className="font-mono text-sm font-extrabold text-[#c81e25] mt-1">{formatRp(n.omzet)}</p>
          </div>
        ))}
      </div>

      {/* 5-Node Cluster Health Check */}
      <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#d61f26] text-white font-mono text-[9.5px] font-extrabold">
              CLUSTER
            </span>
            <h3 className="text-sm font-extrabold text-slate-900">Pantau Kesehatan Server (5-Node Cluster Health Check)</h3>
          </div>
          <span className="hidden sm:inline-flex px-3 py-1 rounded-full border border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-600">
            5 Wilayah DIY
          </span>
        </div>
        <div id="mgr-cluster-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {NODE_ORDER.map((n) => {
            const live = nodes.find((x) => x.kode === n || x.id === n);
            const on = live ? live.online !== false : true;
            const ip = live?.ip_address || metaOf(n).ip;
            const ping = live?.ping_ms != null ? live.ping_ms : metaOf(n).ping;
            const roleDesc = n === 'NODE-1' ? 'Master Hub Coordinator' : 'Edge POS Local Database';
            return (
              <div
                key={n}
                className={`p-3.5 rounded-xl border ${
                  on ? 'border-slate-200/90 bg-[#fcfcfc]' : 'border-amber-300 bg-amber-50'
                } space-y-2 flex flex-col justify-between`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="px-1.5 py-0.5 rounded border border-red-100 bg-red-50/70 font-bold text-[#c81e25]">
                      {n}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full border font-bold text-[9px] ${
                        on
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-amber-100 border-amber-300 text-amber-800'
                      }`}
                    >
                      {on ? `ONLINE (${ping}ms)` : 'OFFLINE'}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-slate-900">{metaOf(n).region}</p>
                  <p className="font-mono text-[10px] text-slate-500">IP: {ip}</p>
                  {live?.db_port && (
                    <p className="font-mono text-[10px] font-bold text-slate-600">
                      MySQL :{live.db_port} &middot; {live.db_name}
                    </p>
                  )}
                  <p className="text-[10px] font-semibold text-slate-500">{roleDesc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNodeOnline(n, !on)
                      .then(() => {
                        toast(`${n} diubah menjadi ${!on ? 'ONLINE' : 'OFFLINE'}.`, !on ? 'success' : 'warning');
                        loadAll();
                      })
                      .catch((err) => toast(err?.message || `Gagal mengubah status ${n}.`, 'error'));
                  }}
                  className={`w-full py-1.5 px-2.5 rounded-lg text-[10px] font-bold border transition-colors ${
                    on ? 'border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 text-slate-700' : 'border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {on ? 'Putus' : 'Sambungkan'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Grafik Tren & Komposisi UMKM */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 p-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-slate-900">Grafik Tren Transaksi Harian Per Jam</h3>
            <span id="mgr-hourly-range" className="font-mono text-[11px] font-bold text-slate-400">
              {activeHours.length ? `${activeHours[0]} – ${activeHours[activeHours.length - 1]} WIB` : 'Belum ada transaksi hari ini'}
            </span>
          </div>
          <div id="mgr-hourly-chart" className="h-48 pt-6 px-2 border-b border-slate-200 flex items-end gap-3">
            {buckets.map((h) => {
              const pct = h.val > 0 ? Math.max(6, Math.round((h.val / maxVal) * 100)) : 2;
              return (
                <div key={h.jam} className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 group">
                  <span className="font-mono text-[10px] font-bold text-slate-600 group-hover:text-[#c81e25] transition-colors">{h.val > 0 ? rpShort(h.val) : '—'}</span>
                  <div className="w-full h-32 bg-slate-100/80 rounded-t-xl flex items-end p-0.5">
                    <div
                      className={`w-full rounded-t-lg ${h.val > 0 ? 'bg-gradient-to-t from-[#48090e] to-[#d61f26] group-hover:brightness-110' : 'bg-slate-200'} transition-all duration-300`}
                      style={{ height: `${pct}%` }}
                    ></div>
                  </div>
                  <span className="font-mono text-[10px] font-bold text-slate-500">{h.jam}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="lg:col-span-6 p-5 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-4">
          <h3 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
            Komposisi Penjualan: UMKM Desa vs Ritel Pabrikan
          </h3>
          <div id="mgr-composition-bars" className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-bold">
                <span className="text-emerald-800">Produk UMKM Desa</span>
                <span className="font-mono">
                  {composition.umkm.pct}% ({formatRp(composition.umkm.nilai)})
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${composition.umkm.pct}%` }}></div>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-bold">
                <span className="text-slate-800">Ritel Pabrikan</span>
                <span className="font-mono">
                  {composition.pabrikan.pct}% ({formatRp(composition.pabrikan.nilai)})
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-[#d61f26] rounded-full" style={{ width: `${composition.pabrikan.pct}%` }}></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Distributed Audit Trail Log */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-extrabold text-slate-900">Riwayat Jejak Audit (Distributed Audit Trail Log)</h3>
            <span className="px-2.5 py-0.5 rounded-full border border-slate-200 bg-white font-mono text-[10px] font-semibold text-slate-500">
              APPEND-ONLY
            </span>
          </div>
          <select
            value={auditFilter}
            onChange={(e) => setAuditFilter(e.target.value)}
            aria-label="Filter tipe audit"
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono text-xs font-bold text-slate-700 focus:outline-none focus:border-[#d61f26]"
          >
            <option value="SEMUA">Semua Tipe ({audit.length})</option>
            {auditTypes.map((tp) => (
              <option key={tp} value={tp}>
                {tp}
              </option>
            ))}
          </select>
        </div>
        <div id="mgr-audit-list" className="divide-y divide-slate-100 font-mono text-xs max-h-72 overflow-y-auto">
          {filteredAudit.length === 0 && <p className="px-5 py-6 text-center text-slate-400">Belum ada jejak audit.</p>}
          {filteredAudit.map((l, i) => (
            <div key={l.id || i} className="px-5 py-2.5 flex flex-wrap items-center gap-2 hover:bg-slate-50/70">
              <span className="text-slate-400">{l.waktu}</span>
              <span className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 font-bold text-slate-800">
                {l.aktor_kode || l.aktor_nama}
              </span>
              <span className="px-2 py-0.5 rounded border border-red-100 bg-red-50/70 font-bold text-[#c81e25]">
                {l.tipe}
              </span>
              <span className="font-sans text-slate-700">{l.detail}{l.node ? ` • ${l.node}` : ''}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
