import { useEffect } from 'react';
import { X } from 'lucide-react';

// Modal operasional generik — mempertahankan API & behavior ESC, dengan gaya kartu Kopdes terbaru.
export default function Modal({ open, onClose, title, maxWidth = 'max-w-md', children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] items-center justify-center p-4 pb-safe flex">
      <div className={`bg-white rounded-2xl border border-slate-200/90 ${maxWidth} w-full max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden fade-in`}>
        <div className="h-1.5 w-full bg-gradient-to-r from-[#d61f26] via-[#c81e25] to-[#881318] shrink-0" />
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <h3 className="text-[15px] font-extrabold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors"
            aria-label="Tutup dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
