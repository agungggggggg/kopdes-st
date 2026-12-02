import { Menu } from 'lucide-react';

// Topbar aplikasi — pill route, label terminal, judul halaman, dan heartbeat control box (Zero CLS & antislip).
export default function Topbar({
  route,
  terminalLabel,
  pageTitle,
  isOnline,
  pending,
  isToggling = false,
  onToggleOnline,
  onOpenSidebar,
}) {
  const isBranchPortal = route === '/pos' || route === '/supervisor';

  return (
    <header className="sticky top-0 z-20 pt-safe bg-white/95 backdrop-blur border-b border-slate-200/90 border-t-[3px] border-t-[#d61f26] px-3 sm:px-6 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="lg:hidden min-h-[44px] min-w-[44px] px-3 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 active:scale-[0.98] cursor-pointer transition-all flex items-center justify-center"
          aria-label="Buka menu"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              id="topbar-route-pill"
              className="px-2 py-0.5 rounded-md bg-red-50 border border-red-200 font-mono text-[10px] font-extrabold text-[#b91c1c]"
            >
              {route}
            </span>
            <span id="topbar-terminal-label" className="text-[11px] font-medium text-slate-500 truncate">
              {terminalLabel}
            </span>
          </div>
          <h1 id="topbar-page-title" className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
            {pageTitle}
          </h1>
        </div>
      </div>

      {/* Dimensi responsif pada indikator Online/Offline & tombol toggle: full-width rapi di HP, fixed-width di tablet/desktop (Zero CLS) */}
      <div id="heartbeat-control-box" className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2 sm:gap-3">
        {isBranchPortal ? (
          isOnline ? (
            <>
              <span className="flex-1 sm:flex-initial sm:min-w-[172px] min-h-[44px] inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                <span>ONLINE</span>
              </span>
              <button
                type="button"
                disabled={isToggling}
                onClick={() => onToggleOnline(false)}
                className="flex-1 sm:flex-initial sm:min-w-[156px] min-h-[44px] px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:pointer-events-none disabled:active:scale-100 text-xs font-bold text-slate-700 transition-all inline-flex items-center justify-center whitespace-nowrap"
              >
                {isToggling ? 'Memproses...' : 'Simulasi Offline'}
              </button>
            </>
          ) : (
            <>
              <span className="flex-1 sm:flex-initial sm:min-w-[172px] min-h-[44px] inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-full bg-amber-50 border border-amber-300 text-[11px] font-extrabold text-amber-900 tabular-nums whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping shrink-0"></span>
                <span>{route === '/pos' ? `OFFLINE (${pending} Antrean)` : 'OFFLINE'}</span>
              </span>
              <button
                type="button"
                disabled={isToggling}
                onClick={() => onToggleOnline(true)}
                className="flex-1 sm:flex-initial sm:min-w-[156px] min-h-[44px] px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:pointer-events-none disabled:active:scale-100 text-white text-xs font-extrabold shadow-sm transition-all inline-flex items-center justify-center whitespace-nowrap"
              >
                {isToggling ? 'Menghubungkan...' : 'Hubungkan'}
              </button>
            </>
          )
        ) : isOnline ? (
          <span className="w-full sm:w-auto sm:min-w-[172px] min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
            <span>MASTER HUB ONLINE</span>
          </span>
        ) : (
          <>
            <span className="flex-1 sm:flex-initial sm:min-w-[172px] min-h-[44px] inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-full bg-amber-50 border border-amber-300 text-[11px] font-extrabold text-amber-900 tabular-nums whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping shrink-0"></span>
              <span>MASTER HUB OFFLINE</span>
            </span>
            <button
              type="button"
              disabled={isToggling}
              onClick={() => onToggleOnline(true)}
              className="flex-1 sm:flex-initial sm:min-w-[156px] min-h-[44px] px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:pointer-events-none disabled:active:scale-100 text-white text-xs font-extrabold shadow-sm transition-all inline-flex items-center justify-center whitespace-nowrap"
            >
              {isToggling ? 'Menghubungkan...' : 'Hubungkan'}
            </button>
          </>
        )}
      </div>
    </header>
  );
}
