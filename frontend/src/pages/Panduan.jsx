import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import LogoKopdes from '../components/LogoKopdes.jsx';

const NAV_GROUPS = [
  {
    title: 'Fondasi Sistem',
    items: [
      { id: 'topologi', number: '01', label: 'Topologi & Arsitektur', keywords: 'topologi node wilayah horizontal fragmentation database tabel kopdes_node1 kopdes_mart mysql 3311 3315' },
      { id: 'menjalankan', number: '02', label: 'Menjalankan Aplikasi', keywords: 'instalasi setup docker compose mysql schema seed env express vite port 3000 5173 db:init-5node' },
      { id: 'login', number: '03', label: 'Login & Akun Uji Coba', keywords: 'login akun demo jwt rbac budi sari hendro rian joko pin member kta' },
    ],
  },
  {
    title: 'Panduan 4 Portal RBAC',
    items: [
      { id: 'kasir', number: '04', label: 'Portal Kasir (/pos)', keywords: 'kasir pos checkout tunai qris f1 f2 f9 f10 member 5% offline store forward auto-sync backoff void 2 langkah struk' },
      { id: 'supervisor', number: '05', label: 'Portal Supervisor', keywords: 'supervisor void pin 123456 stok 5 wilayah mutasi tutup shift eod cetak laporan closing' },
      { id: 'admin', number: '06', label: 'Portal Admin Gudang', keywords: 'admin gudang katalog produk broadcast harga outbox worker daemon matriks stok mutasi 2pc two-phase commit inbound po supplier' },
      { id: 'manajer', number: '07', label: 'Portal Manajer DIY', keywords: 'manajer diy hq kpi omzet per jam umkm pabrikan cluster health putus sambungkan audit trail filter csv rat laporan' },
    ],
  },
  {
    title: 'Pengujian & Bantuan',
    items: [
      { id: 'demo', number: '08', label: 'Skenario Demo Terpadu', keywords: 'demo skenario end to end offline auto-sync void pin 2pc rat' },
      { id: 'troubleshoot', number: '09', label: 'Troubleshooting', keywords: 'troubleshooting error mysql cors port 3000 antrean offline auto-sync backoff popup' },
    ],
  },
];

const ALL_CHAPTER_IDS = NAV_GROUPS.flatMap((g) => g.items.map((it) => it.id));

const HERO_TAGS = [
  { label: 'React + Express + MySQL', cls: 'bg-red-50 border-red-200 text-[#b91c1c]' },
  { label: 'JWT RBAC 4 Portal', cls: 'bg-emerald-50 border-emerald-200 text-emerald-700' },
  { label: 'Offline Idempoten', cls: 'bg-amber-50 border-amber-200 text-amber-800' },
  { label: '2PC Coordinator', cls: 'bg-blue-50 border-blue-200 text-blue-700' },
];

const HERO_STATS = [
  ['5 Node', '1 Hub Pusat + 4 Gerai'],
  ['4 Portal', 'Kasir, SPV, Admin, Manajer'],
  ['5× MySQL', 'Server Fisik (:3311–:3315)'],
  ['100% Live', 'Auto-Sync + Outbox Worker'],
];

const PORTAL_CARDS = [
  {
    id: 'kasir',
    title: 'Kasir POS',
    badge: 'NODE-2',
    badgeCls: 'bg-blue-50 border-blue-200 text-blue-700',
    desc: 'Checkout Tunai/QRIS, Member 5%, Offline Auto-Sync & Ajukan Void.',
  },
  {
    id: 'supervisor',
    title: 'Supervisor',
    badge: 'NODE-2',
    badgeCls: 'bg-amber-50 border-amber-200 text-amber-700',
    desc: 'Otorisasi Void PIN, Stok 5 Wilayah, Minta Mutasi & Tutup Shift.',
  },
  {
    id: 'admin',
    title: 'Admin Gudang',
    badge: 'NODE-1',
    badgeCls: 'bg-red-50 border-red-200 text-[#b91c1c]',
    desc: 'Katalog Induk, Broadcast Harga, Outbox Worker, Mutasi 2PC & Inbound PO.',
  },
  {
    id: 'manajer',
    title: 'Manajer DIY',
    badge: 'HQ',
    badgeCls: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    desc: 'KPI Eksekutif, Cluster Health 5 Node, Audit Trail & Ekspor RAT.',
  },
];

const NODES = [
  ['NODE-1', 'Gudang Pusat Umbulharjo', 'Kota Yogyakarta', 'PUSAT', '103.11.20.1', ':3311 / kopdes_node1', '12 ms'],
  ['NODE-2', 'Gerai Depok', 'Sleman', 'CABANG', '192.168.2.1', ':3312 / kopdes_node2', '18 ms'],
  ['NODE-3', 'Gerai Sewon', 'Bantul', 'CABANG', '192.168.3.1', ':3313 / kopdes_node3', '24 ms'],
  ['NODE-4', 'Gerai Wates', 'Kulon Progo', 'CABANG', '192.168.4.1', ':3314 / kopdes_node4', '38 ms'],
  ['NODE-5', 'Gerai Wonosari', 'Gunungkidul', 'CABANG', '192.168.5.1', ':3315 / kopdes_node5', '42 ms'],
];

const DEMO_ACCOUNTS = [
  { role: 'KASIR', portal: '/pos', user: 'budi.sleman', pass: 'Budi#Sleman26', node: 'NODE-2', note: 'Gerai Depok, Sleman' },
  { role: 'KASIR', portal: '/pos', user: 'sari.bantul', pass: 'Sari#Btl26', node: 'NODE-3', note: 'Gerai Sewon, Bantul' },
  { role: 'SUPERVISOR', portal: '/supervisor', user: 'hendro.spv', pass: 'Hendro#Spv26', node: 'NODE-2', note: 'PIN Void: 123456' },
  { role: 'ADMIN_PUSAT', portal: '/admin-gudang', user: 'rian.pusat', pass: 'Rian#Pusat26', node: 'NODE-1', note: 'Master Hub Umbulharjo' },
  { role: 'MANAJER', portal: '/manajer', user: 'joko.manajer', pass: 'Joko#Mgr26', node: 'HQ', note: 'Eksekutif DIY (NODE-1)' },
];

const DB_TABLES = [
  ['cabang', 'Master 5 node & status online/latensi'],
  ['karyawan', 'Akun RBAC, bcrypt password & PIN'],
  ['member', 'Data KTA anggota (diskon 5% & poin)'],
  ['supplier', 'Daftar pemasok barang (PO Inbound)'],
  ['produk', 'Katalog induk barang & harga jual'],
  ['stok_cabang', 'Partisi stok per cabang_kode (FOR UPDATE)'],
  ['transaksi_pos', 'Header struk (no_struk PK idempoten)'],
  ['detail_transaksi', 'Rincian item terjual & origin UMKM'],
  ['void_request', 'Antrean persetujuan pembatalan struk'],
  ['mutasi_request', 'Pengajuan permintaan mutasi dari SPV'],
  ['mutasi_stok', 'Log eksekusi mutasi antar-node 2PC'],
  ['broadcast_harga', 'Riwayat sinkronisasi perubahan harga'],
  ['outbox_sync', 'Antrean outbox distribusi ke node'],
  ['audit_log', 'Jejak aktivitas lintas portal & node'],
  ['inbound_po', 'Penerimaan barang supplier & retur'],
];

function CodeChip({ children }) {
  return (
    <span className="inline-block px-1.5 py-0.5 rounded border border-red-100 bg-red-50/80 font-mono text-[10.5px] font-semibold text-[#c81e25]">
      {children}
    </span>
  );
}

function SubHeading({ children }) {
  return (
    <h3 className="mt-6 mb-3 pl-3 border-l-[3px] border-[#d61f26] text-[13.5px] font-extrabold text-slate-900">
      {children}
    </h3>
  );
}

function ChapterCard({ id, number, title, pill, children }) {
  return (
    <section
      id={`bab-${id}`}
      data-chapter-id={id}
      className="scroll-mt-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)] break-inside-avoid-page"
    >
      <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
        <span className="px-2.5 py-1 rounded-md bg-[#d61f26] text-white font-mono text-[10px] font-extrabold tracking-wide shrink-0">
          BAB {number}
        </span>
        <h2 className="text-[16px] sm:text-[18px] font-extrabold text-slate-900 leading-snug">{title}</h2>
        {pill && (
          <span className="ml-auto hidden sm:inline-flex px-3 py-1 rounded-full border border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-600 shrink-0">
            {pill}
          </span>
        )}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function NavGroup({ title, items, active, onSelect }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="px-2 pt-2 pb-1 text-[9px] font-extrabold uppercase tracking-[0.14em] text-white/45">{title}</p>
      {items.map((item) => {
        const isActive = active === item.id;
        return (
          <button
            type="button"
            key={item.id}
            onClick={() => onSelect(item.id)}
            className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 transition-all ${
              isActive
                ? 'bg-gradient-to-r from-[#d61f26] to-[#c41b22] text-white shadow-sm'
                : 'text-white/80 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <span
              className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold shrink-0 ${
                isActive ? 'bg-black/25 text-white' : 'bg-white/[0.08] text-white/65'
              }`}
            >
              {item.number}
            </span>
            <span className={`text-[11.5px] truncate ${isActive ? 'font-bold' : 'font-semibold'}`}>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Panduan() {
  const navigate = useNavigate();
  const [active, setActive] = useState('topologi');
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return NAV_GROUPS;
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (it) =>
          it.label.toLowerCase().includes(normalizedQuery) ||
          it.number.includes(normalizedQuery) ||
          it.keywords.toLowerCase().includes(normalizedQuery)
      ),
    })).filter((g) => g.items.length > 0);
  }, [normalizedQuery]);

  const visibleIds = useMemo(() => {
    if (!normalizedQuery) return new Set(ALL_CHAPTER_IDS);
    return new Set(filteredGroups.flatMap((g) => g.items.map((it) => it.id)));
  }, [filteredGroups, normalizedQuery]);

  // Sinkronkan highlight sidebar saat pengguna menggulir halaman
  useEffect(() => {
    const sections = document.querySelectorAll('[data-chapter-id]');
    if (!sections.length) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = visible[0].target.getAttribute('data-chapter-id');
          if (id) setActive(id);
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0.01 }
    );
    sections.forEach((sec) => observer.observe(sec));
    return () => observer.disconnect();
  }, [visibleIds]);

  const selectSection = (id) => {
    setActive(id);
    setMobileOpen(false);
    const el = document.getElementById(`bab-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const sidebar = (
    <aside className="w-[258px] shrink-0 h-screen sticky top-0 bg-[#48090e] text-white flex flex-col border-r border-black/15">
      {/* Logo Box & Badge */}
      <div className="px-4 pt-4 pb-3 border-b border-white/10">
        <div className="rounded-xl bg-white px-4 py-3 flex items-center justify-center shadow-sm">
          <LogoKopdes size="lg" />
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[9px] font-extrabold uppercase tracking-[0.09em] text-white/85">
            Buku Panduan Resmi
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 font-mono text-[8.5px] font-bold text-white/90 shrink-0">
            DIY &bull; 5 NODE
          </span>
        </div>
      </div>

      {/* Pencarian Bab / Topik */}
      <div className="px-4 py-3 border-b border-white/10">
        <div className="relative">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari bab atau topik..."
            aria-label="Cari bab atau topik"
            className="w-full pl-3 pr-7 py-2 rounded-lg bg-white/[0.06] border border-white/15 text-[11px] text-white placeholder-white/45 focus:outline-none focus:bg-white/10 focus:border-white/35 transition-colors"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Bersihkan pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <Search className="w-3.5 h-3.5 text-white/35 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          )}
        </div>
      </div>

      {/* Daftar Bab */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-3 panduan-scroll">
        {filteredGroups.length > 0 ? (
          filteredGroups.map((group) => (
            <NavGroup
              key={group.title}
              title={group.title}
              items={group.items}
              active={active}
              onSelect={selectSection}
            />
          ))
        ) : (
          <div className="px-2 py-4 text-center space-y-2">
            <p className="text-[11px] text-white/60">Tidak ada bab yang cocok.</p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[10px] font-bold text-red-300 hover:text-white underline"
            >
              Reset pencarian
            </button>
          </div>
        )}
      </nav>

      {/* Tombol Aksi Bawah */}
      <div className="p-3.5 border-t border-white/10 space-y-2">
        <button
          type="button"
          onClick={() => window.print()}
          className="w-full h-10 rounded-lg bg-[#d61f26] hover:bg-[#e1272e] text-white text-[11.5px] font-extrabold shadow-sm transition-colors"
        >
          Cetak / Simpan PDF
        </button>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="w-full h-9 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-white/85 text-[11px] font-semibold transition-colors"
        >
          &larr; Kembali ke Aplikasi Kopdes
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-[#f7f7f8] text-slate-800 font-sans">
      {/* Header Mobile */}
      <div className="panduan-no-print lg:hidden sticky top-0 z-40 h-14 px-4 bg-[#48090e] text-white flex items-center justify-between shadow-sm">
        <button type="button" onClick={() => setMobileOpen(true)} className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-white/10">
          ☰ Menu Bab
        </button>
        <span className="text-xs font-extrabold tracking-wide">Buku Panduan Kopdes</span>
        <button type="button" onClick={() => navigate('/login')} className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-[#d61f26]">
          Login
        </button>
      </div>

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="panduan-no-print lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            className="fixed inset-0 z-40 bg-black/45"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed left-0 top-0 z-50">{sidebar}</div>
        </div>
      )}

      <div className="flex">
        <div className="panduan-no-print hidden lg:block">{sidebar}</div>

        <main id="panduan-printable" className="min-w-0 flex-1 px-4 sm:px-8 xl:px-10 py-6 bg-[#f7f7f8]">
          <div className="mx-auto max-w-[1040px] space-y-5">
            {/* HERO CARD */}
            <section className="rounded-2xl bg-white border border-slate-200/90 shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden">
              <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318]" />

              <div className="px-6 sm:px-8 pt-6 pb-6 grid lg:grid-cols-[1fr_240px] gap-6 items-center">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#f5c6c8] bg-[#fff5f5] text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#b91c1c]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#d61f26]" />
                    Dokumentasi Operasional &bull; Edisi 2026
                  </div>

                  <h1 className="mt-3.5 text-[26px] sm:text-[32px] leading-[1.16] font-extrabold tracking-tight text-slate-900">
                    Buku Panduan Penggunaan
                    <br />
                    <span className="text-[#d61f26]">Kopdes Mart DIY</span>
                  </h1>

                  <p className="mt-3 max-w-[600px] text-[12.5px] leading-[1.65] text-slate-600">
                    Panduan operasional resmi{' '}
                    <strong className="font-bold text-slate-800">Sistem Informasi Minimarket Koperasi Desa Merah Putih</strong>{' '}
                    berbasis arsitektur terdistribusi 5 node MySQL fisik &mdash; mencakup 4 portal RBAC, mekanisme{' '}
                    <em>Offline Store &amp; Forward (Auto-Sync)</em>, <em>Outbox Worker Daemon</em>, dan protokol <em>Two-Phase Commit (2PC)</em>.
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {HERO_TAGS.map((tag) => (
                      <span
                        key={tag.label}
                        className={`px-2.5 py-1 rounded-full border font-mono text-[10px] font-semibold ${tag.cls}`}
                      >
                        {tag.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="hidden lg:flex justify-end">
                  <div className="w-[232px] rounded-2xl border border-slate-200/90 bg-white px-5 py-5 shadow-[0_8px_24px_rgba(15,23,42,0.06)] flex flex-col items-center justify-center">
                    <LogoKopdes size="lg" />
                    <div className="w-full border-t border-dashed border-slate-200 my-3.5" />
                    <p className="text-[8.5px] font-extrabold uppercase tracking-[0.11em] text-slate-500 text-center">
                      Koperasi Desa Merah Putih &bull; DIY
                    </p>
                  </div>
                </div>
              </div>

              {/* Stats Strip */}
              <div className="border-t border-slate-100 grid grid-cols-2 lg:grid-cols-4">
                {HERO_STATS.map(([value, desc], index) => (
                  <div
                    key={value}
                    className={`px-6 py-4 ${index > 0 ? 'border-l border-slate-100' : ''} ${
                      index >= 2 ? 'border-t lg:border-t-0 border-slate-100' : ''
                    }`}
                  >
                    <p className="text-[17px] leading-tight font-extrabold text-[#c81e25]">{value}</p>
                    <p className="mt-1 text-[10.5px] text-slate-500">{desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* 4 PORTAL SUMMARY CARDS (DI LUAR HERO CARD) */}
            <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {PORTAL_CARDS.map((card) => (
                <button
                  type="button"
                  key={card.id}
                  onClick={() => selectSection(card.id)}
                  className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)] hover:border-red-300 hover:shadow-md transition-all text-left flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-[12.5px] font-extrabold text-slate-900">{card.title}</span>
                    <span className={`px-2 py-0.5 rounded border font-mono text-[9px] font-bold shrink-0 ${card.badgeCls}`}>
                      {card.badge}
                    </span>
                  </div>
                  <p className="mt-2 text-[10.5px] leading-[1.55] text-slate-500">{card.desc}</p>
                </button>
              ))}
            </section>

            {/* FILTER INDICATOR */}
            {normalizedQuery && (
              <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50/70 px-4 py-2.5 text-xs text-[#b91c1c]">
                <span>
                  Menampilkan <strong>{visibleIds.size}</strong> bab yang cocok dengan kata kunci{' '}
                  <strong className="font-mono">&ldquo;{query}&rdquo;</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="font-bold underline hover:text-red-900"
                >
                  Tampilkan Semua
                </button>
              </div>
            )}

            {/* BAB 01 */}
            {visibleIds.has('topologi') && (
              <ChapterCard
                id="topologi"
                number="01"
                title="Topologi 5 Node & Arsitektur Terdistribusi"
                pill="5 Wilayah DIY"
              >
                <p className="text-[12px] leading-[1.7] text-slate-600">
                  Kopdes Mart DIY menghubungkan <strong className="text-slate-800">1 Gudang Pusat (Master Hub)</strong> di Kota Yogyakarta
                  dengan <strong className="text-slate-800">4 Gerai Cabang Kecamatan</strong> di seluruh kabupaten DIY. Seluruh data stok
                  dipartisi secara horizontal (<em>Horizontal Fragmentation</em>) ke <strong className="text-slate-800">5 server MySQL independen</strong>{' '}
                  (<CodeChip>:3311</CodeChip>–<CodeChip>:3315</CodeChip>) per <CodeChip>cabang_kode</CodeChip>.
                </p>

                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[740px] text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="text-[9.5px] font-mono font-extrabold uppercase tracking-wider text-slate-500">
                        <th className="px-4 py-3">Kode Node</th>
                        <th className="px-4 py-3">Nama Lokasi</th>
                        <th className="px-4 py-3">Wilayah</th>
                        <th className="px-4 py-3">Jenis</th>
                        <th className="px-4 py-3">IP Simulasi</th>
                        <th className="px-4 py-3">Port MySQL</th>
                        <th className="px-4 py-3">Latensi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {NODES.map((node) => (
                        <tr key={node[0]} className="border-b border-slate-100 last:border-0 text-[11px] hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <span className="inline-flex px-2 py-0.5 rounded border border-red-200/80 bg-red-50/70 font-mono text-[10px] font-extrabold text-[#c81e25]">
                              {node[0]}
                            </span>
                          </td>
                          <td className={`px-4 py-3 ${node[3] === 'PUSAT' ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                            {node[1]}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{node[2]}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full border text-[9px] font-extrabold ${
                                node[3] === 'PUSAT'
                                  ? 'bg-red-50 border-red-200 text-[#b91c1c]'
                                  : 'bg-blue-50 border-blue-200 text-blue-700'
                              }`}
                            >
                              {node[3]}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex px-2 py-0.5 rounded bg-red-50/60 border border-red-100 font-mono text-[10px] font-semibold text-[#b91c1c]">
                              {node[4]}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[10.5px] font-semibold text-slate-700">{node[5]}</td>
                          <td className="px-4 py-3 font-mono text-[10.5px] text-slate-600">{node[6]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <SubHeading>Alur Keterhubungan Antar-Portal &amp; Basis Data</SubHeading>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    ['1. Gerai (Kasir)', 'Transaksi lokal + fallback Store-and-Forward ke localStorage & Auto-Sync backoff.'],
                    ['2. Gerai (Supervisor)', 'Validasi PIN pembatalan struk, pantau stok 5 node, ajukan mutasi & EOD.'],
                    ['3. Pusat (Admin NODE-1)', 'Koordinator 2PC mutasi stok lintas DB, katalog induk, broadcast & Outbox Worker.'],
                    ['4. Eksekutif (Manajer HQ)', 'Agregasi omzet seluruh cabang, kendali koneksi node, audit trail & ekspor RAT.'],
                  ].map(([title, body]) => (
                    <div key={title} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-[11px] font-extrabold text-slate-900">{title}</p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-slate-600">{body}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {DB_TABLES.map(([tbl, desc]) => (
                    <div key={tbl} className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2 text-[10.5px]">
                      <CodeChip>{tbl}</CodeChip>
                      <span className="text-slate-600 leading-snug">{desc}</span>
                    </div>
                  ))}
                </div>
              </ChapterCard>
            )}

            {/* BAB 02 */}
            {visibleIds.has('menjalankan') && (
              <ChapterCard
                id="menjalankan"
                number="02"
                title="Menjalankan Aplikasi (Klaster 5 Node & Development)"
                pill="Setup & Runtime"
              >
                <p className="text-[12px] leading-[1.7] text-slate-600">
                  Aplikasi mendukung <strong className="text-slate-800">Mode Terdistribusi 5 Node Fisik</strong> (<CodeChip>DB_MODE=distributed</CodeChip>)
                  dengan 5 kontainer MySQL terpisah (<CodeChip>:3311</CodeChip>–<CodeChip>:3315</CodeChip>) yang dilayani dari 1 Server Terpadu{' '}
                  <strong className="text-slate-800">Express (port 3000)</strong>, serta mode pengembangan Vite (<CodeChip>:5173</CodeChip>) atau fallback{' '}
                  <CodeChip>DB_MODE=single</CodeChip>.
                </p>

                <SubHeading>1. Mode Terdistribusi 5 Node (Rekomendasi — Docker Compose)</SubHeading>
                <div className="rounded-xl bg-slate-900 text-slate-100 p-4 font-mono text-[11px] leading-relaxed overflow-x-auto space-y-1">
                  <p className="text-slate-400"># Nyalakan klaster 5 server MySQL (:3311 s.d. :3315) &amp; inisialisasi skema + seed</p>
                  <p>docker compose up -d</p>
                  <p>cd backend &amp;&amp; npm install &amp;&amp; npm run db:init-5node</p>
                  <p className="text-slate-400 pt-1"># Build frontend &amp; jalankan server terpadu (UI + API di http://localhost:3000)</p>
                  <p>cd ../frontend &amp;&amp; npm install &amp;&amp; npm run build</p>
                  <p>cd ../backend &amp;&amp; npm start</p>
                </div>

                <SubHeading>2. Mode Development / Single-DB Fallback</SubHeading>
                <div className="grid md:grid-cols-2 gap-3.5">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="text-[11.5px] font-extrabold text-slate-900">Backend Express API (:3000)</p>
                    <p className="text-[11px] text-slate-600">
                      Salin <CodeChip>backend/.env.example</CodeChip> ke <CodeChip>backend/.env</CodeChip>. Untuk mode 1 DB lokal, atur{' '}
                      <CodeChip>DB_MODE=single</CodeChip> dan impor <CodeChip>backend/sql/schema.sql</CodeChip> + <CodeChip>seed.sql</CodeChip>.
                    </p>
                    <div className="rounded-lg bg-slate-900 text-slate-100 p-3 font-mono text-[10.5px]">
                      cd backend &amp;&amp; npm install &amp;&amp; npm run dev
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="text-[11.5px] font-extrabold text-slate-900">Frontend React + Vite (:5173)</p>
                    <p className="text-[11px] text-slate-600">
                      Vite mem-proxy seluruh request <CodeChip>/api/*</CodeChip> ke <CodeChip>http://localhost:3000</CodeChip>.
                    </p>
                    <div className="rounded-lg bg-slate-900 text-slate-100 p-3 font-mono text-[10.5px]">
                      cd frontend &amp;&amp; npm install &amp;&amp; npm run dev
                    </div>
                  </div>
                </div>
              </ChapterCard>
            )}

            {/* BAB 03 */}
            {visibleIds.has('login') && (
              <ChapterCard
                id="login"
                number="03"
                title="Login & Daftar Akun Uji Coba 4 Portal"
                pill="JWT & RBAC"
              >
                <p className="text-[12px] leading-[1.7] text-slate-600">
                  Otentikasi menggunakan endpoint <CodeChip>POST /api/auth/login</CodeChip> dengan verifikasi{' '}
                  <CodeChip>bcryptjs</CodeChip> dan token <strong className="text-slate-800">JWT (masa berlaku 8 jam)</strong>.
                  Setiap rute dilindungi oleh <CodeChip>RequireRole</CodeChip> sehingga pengguna otomatis diarahkan ke portal perannya.
                </p>

                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[640px] text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="text-[9.5px] font-mono font-extrabold uppercase tracking-wider text-slate-500">
                        <th className="px-4 py-3">Role / Peran</th>
                        <th className="px-4 py-3">Portal</th>
                        <th className="px-4 py-3">Username</th>
                        <th className="px-4 py-3">Password Demo</th>
                        <th className="px-4 py-3">Node</th>
                        <th className="px-4 py-3">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {DEMO_ACCOUNTS.map((acc) => (
                        <tr key={acc.user} className="border-b border-slate-100 last:border-0 text-[11px]">
                          <td className="px-4 py-3 font-mono text-[10px] font-extrabold text-[#c81e25]">{acc.role}</td>
                          <td className="px-4 py-3"><CodeChip>{acc.portal}</CodeChip></td>
                          <td className="px-4 py-3 font-mono font-bold text-slate-800">{acc.user}</td>
                          <td className="px-4 py-3 font-mono text-slate-700">{acc.pass}</td>
                          <td className="px-4 py-3 font-mono text-[10px] font-bold text-slate-700">{acc.node}</td>
                          <td className="px-4 py-3 text-slate-600">{acc.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <SubHeading>Kartu Anggota (Member KTA Diskon 5%)</SubHeading>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                  {[
                    ['MBR-0091', 'Suharto Wijaya', 'Depok, Sleman (145 poin)'],
                    ['MBR-0092', 'Ratna Sari Dewi', 'Sewon, Bantul (210 poin)'],
                    ['MBR-0093', 'Agus Setiawan', 'Wates, Kulon Progo (88 poin)'],
                    ['MBR-0094', 'Endang Sulastri', 'Wonosari, Gunungkidul (172 poin)'],
                  ].map(([kode, nama, info]) => (
                    <div key={kode} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <CodeChip>{kode}</CodeChip>
                      <p className="mt-1.5 font-bold text-slate-900">{nama}</p>
                      <p className="text-[10px] text-slate-500">{info}</p>
                    </div>
                  ))}
                </div>
              </ChapterCard>
            )}

            {/* BAB 04 */}
            {visibleIds.has('kasir') && (
              <ChapterCard
                id="kasir"
                number="04"
                title="Panduan Portal Kasir (/pos)"
                pill="NODE-2 / Gerai"
              >
                <p className="text-[12px] leading-[1.7] text-slate-600">
                  Portal kasir dirancang untuk transaksi cepat dengan dukungan pintasan keyboard (<em>hotkeys</em>), diskon member{' '}
                  <strong className="text-slate-800">5% otomatis</strong>, fitur <strong className="text-slate-800">Hold / Recall</strong>{' '}
                  keranjang, konfirmasi Reset Keranjang, cetak struk termal, serta ketahanan penuh saat koneksi ke Master Hub terputus.
                </p>

                <SubHeading>Pintasan Keyboard (Hotkeys) Kasir</SubHeading>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    ['F1', 'Fokus Scan / Cari', 'Arahkan kursor langsung ke input barcode atau nama barang.'],
                    ['F2', 'Scan KTA Member', 'Buka pemilih KTA Member (dilengkapi pencarian) untuk diskon 5%.'],
                    ['F9', 'Bayar Tunai', 'Buka modal pembayaran tunai dengan auto-fokus input & kalkulator kembalian.'],
                    ['F10', 'Bayar QRIS', 'Buka modal QRIS dinamis (120 detik) & konfirmasi dengan tombol Enter.'],
                  ].map(([key, label, desc]) => (
                    <div key={key} className="rounded-xl border border-slate-200 p-3.5">
                      <div className="flex items-center gap-2">
                        <kbd>{key}</kbd>
                        <span className="text-[11.5px] font-extrabold text-slate-900">{label}</span>
                      </div>
                      <p className="mt-1.5 text-[10.5px] text-slate-600 leading-relaxed">{desc}</p>
                    </div>
                  ))}
                </div>

                <SubHeading>Mekanisme Offline Store-and-Forward, Auto-Sync &amp; Void 2 Langkah</SubHeading>
                <ul className="space-y-1.5 text-[11.5px] text-slate-600 list-disc pl-5">
                  <li>
                    Klik <strong className="text-slate-800">Simulasi Offline</strong> di Topbar untuk memutus koneksi cabang dari pusat.
                  </li>
                  <li>
                    Transaksi tetap diproses dengan nomor urut cabang (<CodeChip>TRX-SLM-YYYYMMDD-NNNN</CodeChip>) &amp; disimpan ke antrean lokal (
                    <CodeChip>kopdes_offline_queue_v1</CodeChip>) berstatus <CodeChip>is_synced = 0</CodeChip>.
                  </li>
                  <li>
                    Saat koneksi dipulihkan, fitur <strong className="text-slate-800">Auto-Sync</strong> (dengan <em>exponential backoff</em> 5d/15d/45d bila gagal)
                    atau tombol <strong className="text-slate-800">Sync Antrean</strong> mengirim batch ke{' '}
                    <CodeChip>POST /api/sync/transactions</CodeChip>. Nomor struk (<CodeChip>no_struk</CodeChip>) menjadi{' '}
                    <em>Primary Key</em> sehingga sinkronisasi ulang dijamin bebas duplikasi (idempoten).
                  </li>
                  <li>
                    Pengajuan pembatalan struk tersinkron melewati <strong className="text-slate-800">konfirmasi 2 langkah</strong> sebelum dikirim via{' '}
                    <CodeChip>POST /api/pos/void-request</CodeChip> ke antrean PIN Supervisor.
                  </li>
                </ul>
              </ChapterCard>
            )}

            {/* BAB 05 */}
            {visibleIds.has('supervisor') && (
              <ChapterCard
                id="supervisor"
                number="05"
                title="Panduan Portal Supervisor (/supervisor)"
                pill="NODE-2 / SPV"
              >
                <p className="text-[12px] leading-[1.7] text-slate-600">
                  Supervisor bertugas menjaga integritas transaksi gerai, memantau ketersediaan stok lintas 5 wilayah,
                  mengajukan permintaan pasokan ke Gudang Pusat atau antar-gerai, dan melakukan rekonsiliasi tutup shift harian.
                </p>

                <div className="mt-4 grid sm:grid-cols-2 gap-3.5">
                  {[
                    [
                      'Persetujuan Void PIN',
                      'Memverifikasi PIN Supervisor (demo: 123456) terhadap pin_hash bcrypt. Jika valid, status transaksi berubah menjadi VOIDED dan stok barang dikembalikan secara atomik.',
                    ],
                    [
                      'Cek Stok 5 Wilayah',
                      'Menampilkan perbandingan stok produk dari NODE-1 hingga NODE-5 lewat GET /api/stock5, lengkap dengan penanda GERAI INI dan tombol pintas Ajukan Mutasi / Minta Kirim.',
                    ],
                    [
                      'Minta Mutasi Stok',
                      'Mengajukan permintaan pengiriman stok dari Gudang Pusat atau node lain ke gerai melalui POST /api/mutasi-requests agar dieksekusi Admin Gudang via 2PC.',
                    ],
                    [
                      'Tutup Shift (EOD) & Cetak Closing',
                      'Rekonsiliasi End-of-Day lewat GET /api/eod & POST /api/eod/close (mencatat ke audit log) beserta tombol Cetak Laporan Closing EOD.',
                    ],
                  ].map(([title, desc]) => (
                    <div key={title} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <p className="text-[12px] font-extrabold text-slate-900">{title}</p>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{desc}</p>
                    </div>
                  ))}
                </div>
              </ChapterCard>
            )}

            {/* BAB 06 */}
            {visibleIds.has('admin') && (
              <ChapterCard
                id="admin"
                number="06"
                title="Panduan Portal Admin Gudang (/admin-gudang)"
                pill="NODE-1 / Pusat"
              >
                <p className="text-[12px] leading-[1.7] text-slate-600">
                  Beroperasi pada <strong className="text-slate-800">NODE-1 (Gudang Pusat Umbulharjo)</strong> sebagai pusat kendali
                  katalog nasional, distribusi harga asinkron via <em>Transactional Outbox</em>, serta koordinator protokol <em>Two-Phase Commit (2PC)</em> lintas server MySQL.
                </p>

                <SubHeading>5 Modul Kendali Admin Gudang Pusat</SubHeading>
                <div className="space-y-2.5 text-[11.5px] text-slate-600">
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <strong className="text-slate-900">1. Master Katalog Produk:</strong> Tambah, ubah, atau hapus SKU di{' '}
                    <CodeChip>/api/admin/products</CodeChip> beserta atribut <em>Origin</em> (UMKM Desa / Pabrikan) &amp; <em>Satuan</em>.
                    Produk baru otomatis direplikasi ke 5 node (stok awal NODE-1 = 100, gerai = 20).
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <strong className="text-slate-900">2. Broadcast Harga &amp; Monitor Outbox Worker:</strong> Ubah harga langsung di tabel dan kirim ke{' '}
                    <CodeChip>outbox_sync</CodeChip> + <CodeChip>broadcast_harga</CodeChip>. Panel <em>Monitor Transactional Outbox &amp; Worker Daemon</em>{' '}
                    menampilkan status antrean <CodeChip>NEW</CodeChip>/<CodeChip>SENT</CodeChip>, status worker latar belakang, serta jadwal retry backoff bila node sedang offline.
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <strong className="text-slate-900">3. Matriks Stok 5 Wilayah:</strong> Peta stok silang seluruh SKU pada setiap node untuk
                    mendeteksi stok menipis (&lt; 20 unit).
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <strong className="text-slate-900">4. Mutasi Stok 2PC (Two-Phase Commit):</strong> Eksekusi <CodeChip>POST /api/admin/2pc/execute</CodeChip>{' '}
                    mengunci baris <CodeChip>stok_cabang</CodeChip> sumber &amp; tujuan antar database fisik memakai <CodeChip>SELECT ... FOR UPDATE</CodeChip> (Phase 1 Prepare),
                    lalu memindahkan kuantitas secara atomik dan mencatat <CodeChip>audit_log</CodeChip> (Phase 2 Commit) atau membatalkan seluruhnya (Rollback) bila timeout.
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <strong className="text-slate-900">5. Inbound PO Supplier:</strong> Pencatatan barang datang dari pemasok resmi (<CodeChip>/api/admin/suppliers</CodeChip>) di NODE-1 beserta
                    jumlah barang rusak/retur via <CodeChip>POST /api/admin/inbound</CodeChip>.
                  </div>
                </div>
              </ChapterCard>
            )}

            {/* BAB 07 */}
            {visibleIds.has('manajer') && (
              <ChapterCard
                id="manajer"
                number="07"
                title="Panduan Portal Manajer DIY (/manajer)"
                pill="HQ / Eksekutif"
              >
                <p className="text-[12px] leading-[1.7] text-slate-600">
                  Portal pemantauan tingkat pimpinan koperasi yang menyajikan agregasi kinerja keuangan seluruh cabang DIY,
                  kendali kesehatan cluster 5 server MySQL, komposisi UMKM Desa vs Pabrikan, jejak audit terfilter, dan dokumen Rapat Anggota Tahunan (RAT).
                </p>

                <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    ['KPI Omzet & Metrik DIY', 'Total omzet gabungan, transaksi valid/void, rata-rata keranjang, pending sync & status Outbox NEW/SENT.'],
                    ['Cluster Health & Kontrol Node', 'Status live 5 server MySQL (:3311–:3315) dengan tombol Putus / Sambungkan untuk uji failover langsung.'],
                    ['Grafik Jam & UMKM', 'Distribusi omzet per jam (8 bucket) serta persentase penjualan produk UMKM Desa vs Pabrikan.'],
                    ['Audit Filter & Ekspor RAT', 'Filter jejak audit berdasarkan tipe aksi, unduh Excel/CSV atau cetak laporan HTML resmi RAT.'],
                  ].map(([title, desc]) => (
                    <div key={title} className="rounded-xl border border-slate-200 p-3.5">
                      <p className="text-[11.5px] font-extrabold text-slate-900">{title}</p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-slate-600">{desc}</p>
                    </div>
                  ))}
                </div>
              </ChapterCard>
            )}

            {/* BAB 08 */}
            {visibleIds.has('demo') && (
              <ChapterCard
                id="demo"
                number="08"
                title="Skenario Demo Terpadu (End-to-End)"
                pill="End-to-End"
              >
                <p className="text-[12px] leading-[1.7] text-slate-600">
                  Ikuti urutan skenario berikut saat menguji atau mempresentasikan alur sistem terdistribusi Kopdes Mart DIY:
                </p>

                <ol className="mt-4 space-y-2.5 text-[11.5px] text-slate-700 list-decimal pl-5">
                  <li>
                    <strong className="text-slate-900">Simulasi Kasir Offline &amp; Auto-Sync:</strong> Masuk sebagai{' '}
                    <CodeChip>budi.sleman</CodeChip>, klik <strong>Simulasi Offline</strong> di Topbar, pilih member{' '}
                    <CodeChip>MBR-0091</CodeChip> (<kbd>F2</kbd>), lakukan checkout Tunai (<kbd>F9</kbd>), lalu klik{' '}
                    <strong>Hubungkan</strong> &amp; amati <strong>Auto-Sync</strong> (atau tekan <strong>Sync Antrean</strong>).
                  </li>
                  <li>
                    <strong className="text-slate-900">Pengajuan &amp; Otorisasi Void:</strong> Ajukan void dari riwayat struk kasir (melalui dialog konfirmasi 2 langkah),
                    lalu masuk sebagai <CodeChip>hendro.spv</CodeChip> dan setujui permintaan void menggunakan PIN{' '}
                    <CodeChip>123456</CodeChip>.
                  </li>
                  <li>
                    <strong className="text-slate-900">Permintaan Mutasi &amp; Eksekusi 2PC:</strong> Dari portal Supervisor, ajukan mutasi stok
                    dari <CodeChip>NODE-1</CodeChip> ke <CodeChip>NODE-2</CodeChip>. Masuk sebagai <CodeChip>rian.pusat</CodeChip>, buka tab{' '}
                    <strong>Mutasi Stok 2PC</strong>, lalu jalankan eksekusi 2PC (uji skenario normal maupun timeout).
                  </li>
                  <li>
                    <strong className="text-slate-900">Audit &amp; Ekspor Laporan RAT:</strong> Masuk sebagai{' '}
                    <CodeChip>joko.manajer</CodeChip>, periksa kenaikan omzet pada KPI, Cluster Health, &amp; Audit Trail, lalu klik{' '}
                    <strong>Ekspor CSV</strong> atau <strong>Cetak Laporan RAT</strong>.
                  </li>
                </ol>
              </ChapterCard>
            )}

            {/* BAB 09 */}
            {visibleIds.has('troubleshoot') && (
              <ChapterCard
                id="troubleshoot"
                number="09"
                title="Troubleshooting & FAQ Operasional"
                pill="FAQ & Solusi"
              >
                <div className="space-y-3">
                  {[
                    [
                      'Gagal login atau muncul pesan HTTP 500 dari /api/auth/login',
                      'Pastikan layanan MySQL aktif (5 kontainer Docker pada :3311–:3315 untuk DB_MODE=distributed, atau MySQL lokal untuk DB_MODE=single), inisialisasi data telah dijalankan (npm run db:init-5node), serta kredensial pada backend/.env sesuai.',
                    ],
                    [
                      'Endpoint /api mengembalikan 404 atau gagal terhubung di frontend',
                      'Pastikan backend Express berjalan di port 3000 (npm start atau npm run dev di folder backend) sebelum mengakses frontend Vite di port 5173 atau server terpadu di port 3000.',
                    ],
                    [
                      'Antrean offline masih tertahan setelah klik Hubungkan',
                      'Pastikan kotak centang Auto-Sync di panel Riwayat Struk aktif (menunggu jeda 3 detik setelah online), atau klik tombol "Sync Antrean" secara manual di halaman /pos. Bila ada item berstatus ABORT, periksa pesan stok lalu klik Sync Antrean ulang.',
                    ],
                    [
                      'Tombol Cetak Laporan RAT atau Cetak Closing EOD tidak membuka jendela baru',
                      'Periksa izin pop-up browser untuk localhost dan izinkan pop-up agar halaman pratinjau cetak dapat ditampilkan.',
                    ],
                  ].map(([q, a]) => (
                    <div key={q} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <p className="text-[12px] font-extrabold text-slate-900">{q}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{a}</p>
                    </div>
                  ))}
                </div>
              </ChapterCard>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
