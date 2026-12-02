import {
  BarChart3,
  BookOpen,
  Calculator,
  ClipboardCheck,
  GitCommitHorizontal,
  IdCard,
  LayoutGrid,
  LogOut,
  Package,
  Radio,
  Search,
  ShieldCheck,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import LogoKopdes from './LogoKopdes.jsx';

// Sidebar navigasi portal operasional — gaya maroon gelap sesuai referensi Panduan,
// mempertahankan semua menu dinamis per peran, ID DOM, profil, dan tombol Keluar.
export default function Sidebar({
  open,
  onClose,
  user,
  route,
  nodeCard,
  posCategory,
  onSetPosCategory,
  onOpenMemberPicker,
  spvTab,
  onSetSpvTab,
  admTab,
  onSetAdmTab,
  onRefreshDashboard,
  onLogout,
}) {
  const navigate = useNavigate();

  const initials = (() => {
    const parts = String(user?.nama || '')
      .split(/\s+/)
      .map((t) => t.replace(/[^A-Za-z]/g, '')[0])
      .filter(Boolean)
      .slice(0, 2);
    return (parts.join('') || String(user?.kode || 'KM').slice(0, 2)).toUpperCase();
  })();

  const POS_CATS = [
    { id: 'SEMUA', label: 'Semua' },
    { id: 'Sembako', label: 'Sembako' },
    { id: 'Minyak & Gas', label: 'Minyak & Gas' },
    { id: 'UMKM Desa', label: 'UMKM Desa' },
    { id: 'Konsumsi', label: 'Konsumsi' },
  ];

  const activeNavCls =
    'bg-gradient-to-r from-[#d61f26] to-[#c41b22] text-white shadow-sm font-bold cursor-pointer active:scale-[0.98]';
  const idleNavCls =
    'text-white/80 hover:bg-white/[0.1] hover:text-white font-semibold cursor-pointer active:scale-[0.98]';

  const renderMenu = () => {
    if (route === '/pos') {
      return (
        <>
          <p className="px-2 pb-1 text-[9px] font-extrabold uppercase tracking-[0.14em] text-white/45">
            Terminal Kasir
          </p>
          <button
            type="button"
            onClick={onClose}
            className={`w-full min-h-[44px] px-4 py-3 rounded-lg text-[11.5px] flex items-center gap-2.5 transition-all ${activeNavCls}`}
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>Terminal Kasir POS</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenMemberPicker();
              onClose();
            }}
            className={`w-full min-h-[44px] px-4 py-3 rounded-lg text-[11.5px] flex items-center gap-2.5 transition-all ${idleNavCls}`}
          >
            <IdCard className="w-4 h-4 text-white/70 shrink-0" />
            <span>Scan KTA Member [F2]</span>
          </button>
          <div className="pt-3 mt-2 border-t border-white/10 space-y-2">
            <p className="px-2 pb-1 text-[9px] font-extrabold uppercase tracking-[0.14em] text-white/45">
              Kategori Produk
            </p>
            {POS_CATS.map((c) => {
              const isSelected = posCategory === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSetPosCategory(c.id);
                    onClose();
                  }}
                  className={`pos-cat-btn w-full min-h-[44px] px-4 py-3 rounded-lg text-[11.5px] text-left flex items-center justify-between cursor-pointer active:scale-[0.98] transition-all ${
                    isSelected
                      ? 'bg-white/15 text-white font-bold border border-white/20 shadow-sm'
                      : 'text-white/75 hover:bg-white/[0.1] hover:text-white font-semibold'
                  }`}
                >
                  <span>{c.label}</span>
                  {isSelected && <span className="w-2 h-2 rounded-full bg-[#ff6b70]" />}
                </button>
              );
            })}
          </div>
        </>
      );
    }

    if (route === '/supervisor') {
      const items = [
        { id: 'void', num: '01', icon: ShieldCheck, label: 'Persetujuan Void PIN' },
        { id: 'stock5', num: '02', icon: Search, label: 'Cek Stok 5 Wilayah' },
        { id: 'mutasi', num: '03', icon: Truck, label: 'Minta Mutasi Stok' },
        { id: 'eod', num: '04', icon: Calculator, label: 'Tutup Shift (EOD)' },
      ];
      return (
        <>
          <p className="px-2 pb-1 text-[9px] font-extrabold uppercase tracking-[0.14em] text-white/45">
            Menu Supervisor
          </p>
          {items.map((it) => {
            const isActive = spvTab === it.id;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => {
                  onSetSpvTab(it.id);
                  onClose();
                }}
                className={`w-full min-h-[44px] lg:min-h-[36px] px-2.5 py-2 rounded-lg text-[11.5px] flex items-center gap-2.5 transition-all ${
                  isActive ? activeNavCls : idleNavCls
                }`}
              >
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold shrink-0 ${
                    isActive ? 'bg-black/25 text-white' : 'bg-white/[0.08] text-white/65'
                  }`}
                >
                  {it.num}
                </span>
                <span className="truncate">{it.label}</span>
              </button>
            );
          })}
        </>
      );
    }

    if (route === '/admin-gudang') {
      const items = [
        { id: 'katalog', num: '01', icon: Package, label: 'Master Katalog Produk' },
        { id: 'broadcast', num: '02', icon: Radio, label: 'Broadcast Update Harga' },
        { id: 'matriks', num: '03', icon: LayoutGrid, label: 'Matriks Stok 5 Wilayah' },
        { id: 'mutasi2pc', num: '04', icon: GitCommitHorizontal, label: 'Mutasi Stok 2PC' },
        { id: 'inbound', num: '05', icon: ClipboardCheck, label: 'Inbound PO Supplier' },
      ];
      return (
        <>
          <p className="px-2 pb-1 text-[9px] font-extrabold uppercase tracking-[0.14em] text-white/45">
            Menu Gudang Pusat
          </p>
          {items.map((it) => {
            const isActive = admTab === it.id;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => {
                  onSetAdmTab(it.id);
                  onClose();
                }}
                className={`w-full min-h-[44px] lg:min-h-[36px] px-2.5 py-2 rounded-lg text-[11.5px] flex items-center gap-2.5 transition-all ${
                  isActive ? activeNavCls : idleNavCls
                }`}
              >
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold shrink-0 ${
                    isActive ? 'bg-black/25 text-white' : 'bg-white/[0.08] text-white/65'
                  }`}
                >
                  {it.num}
                </span>
                <span className="truncate">{it.label}</span>
              </button>
            );
          })}
        </>
      );
    }

    return (
      <>
        <p className="px-2 pb-1 text-[9px] font-extrabold uppercase tracking-[0.14em] text-white/45">
          Menu Eksekutif HQ
        </p>
        <button
          type="button"
          onClick={() => {
            onRefreshDashboard();
            onClose();
          }}
          className={`w-full min-h-[44px] lg:min-h-[36px] px-2.5 py-2 rounded-lg text-[11.5px] flex items-center gap-2.5 transition-all ${activeNavCls}`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" />
          <span>Ringkasan &amp; Audit DIY</span>
        </button>
      </>
    );
  };

  return (
    <aside
      id="sidebar"
      className={`fixed lg:sticky lg:top-0 lg:self-start top-0 left-0 z-40 h-[100dvh] pb-safe w-[258px] shrink-0 bg-[#48090e] text-white border-r border-black/15 flex flex-col justify-between transition-transform duration-200 ${
        open ? 'translate-x-0' : '-translate-x-full'
      } lg:translate-x-0`}
    >
      <div className="flex-1 flex flex-col min-h-0">
        {/* Header Logo Putih */}
        <div className="px-4 pt-4 pb-3 border-b border-white/10 space-y-3">
          <div className="relative rounded-xl bg-white px-4 py-2.5 flex items-center justify-center shadow-sm">
            <LogoKopdes size="sm" />
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden absolute right-2 top-2 p-1 rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label="Tutup menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Info Node Aktif */}
          <div id="sidebar-node-card" className="p-2.5 rounded-xl border border-white/15 bg-white/[0.08]">
            <div className="flex items-center justify-between font-mono text-[9.5px] font-bold">
              <span className="px-1.5 py-0.5 rounded bg-[#d61f26] text-white">{nodeCard.kode}</span>
              <span className="text-white/75">{nodeCard.region}</span>
            </div>
            <p className="text-[11.5px] font-extrabold text-white mt-1.5 truncate">{nodeCard.nama}</p>
          </div>
        </div>

        {/* Menu Dinamis Sesuai Peran */}
        <nav id="sidebar-nav" className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5 panduan-scroll">
          {renderMenu()}
        </nav>
      </div>

      {/* Profil & Tombol Aksi */}
      <div className="p-3.5 border-t border-white/10 space-y-2.5">
        <div className="flex items-center gap-2.5 px-1">
          <div
            id="sidebar-user-avatar"
            className="w-9 h-9 rounded-xl bg-white/15 border border-white/15 text-white font-extrabold text-xs flex items-center justify-center shrink-0"
          >
            {initials}
          </div>
          <div className="min-w-0">
            <p id="sidebar-user-name" className="text-xs font-extrabold text-white truncate">
              {user?.nama}
            </p>
            <p id="sidebar-user-role" className="font-mono text-[10px] text-white/65 truncate">
              {user?.role} &bull; {user?.cabang_kode}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            navigate('/panduan');
          }}
          className="w-full min-h-[44px] px-4 py-3 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.12] active:scale-[0.98] cursor-pointer text-white/85 text-[11.5px] font-semibold flex items-center justify-center gap-2 transition-all"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Buku Panduan Resmi</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[44px] px-4 py-3 rounded-lg bg-[#d61f26] hover:bg-[#e1272e] active:scale-[0.98] cursor-pointer text-white text-[11.5px] font-extrabold flex items-center justify-center gap-2 shadow-sm transition-all"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar (Logout)</span>
        </button>
      </div>
    </aside>
  );
}
