import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, Lock, User } from 'lucide-react';
import LogoKopdes from '../components/LogoKopdes.jsx';
import LoginIllustration from './LoginIllustration.jsx';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toaster.jsx';

export const ROLE_ROUTE = {
  KASIR: '/pos',
  SUPERVISOR: '/supervisor',
  ADMIN_PUSAT: '/admin-gudang',
  MANAJER: '/manajer',
};

// 4 kartu akun uji — klik mengisi form (username), password diketik manual
// dan ditampilkan sebagai teks kecil 'demo' di kartu.
const TEST_ACCOUNTS = [
  { label: 'Kasir (/pos)', user: 'budi.sleman', demoPass: 'Budi#Sleman26', node: 'NODE-2', nodeCls: 'text-amber-300' },
  { label: 'Supervisor', user: 'hendro.spv', demoPass: 'Hendro#Spv26', node: 'NODE-2', nodeCls: 'text-amber-300' },
  { label: 'Admin Gudang', user: 'rian.pusat', demoPass: 'Rian#Pusat26', node: 'NODE-1', nodeCls: 'text-emerald-300' },
  { label: 'Manajer DIY', user: 'joko.manajer', demoPass: 'Joko#Mgr26', node: 'HQ', nodeCls: 'text-emerald-300' },
];

export default function Login() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [loginInput, setLoginInput] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [showDemo, setShowDemo] = useState(false);

  if (user) {
    return <Navigate to={ROLE_ROUTE[user.role] || '/login'} replace />;
  }

  const fillCredential = (u) => {
    setLoginInput(u);
    toast(`Kredensial ${u} diisikan. Masukkan kata sandi demo lalu klik LOGIN.`, 'info');
  };

  const handleManualLogin = async (e) => {
    e.preventDefault();
    const raw = loginInput.trim();
    if (!raw || !password) return;
    setBusy(true);
    try {
      const acc = await login(raw, password);
      setLoginInput('');
      setPassword('');
      toast(`Berhasil masuk sebagai ${acc?.nama || raw} (${ROLE_ROUTE[acc?.role] || '/pos'})`, 'success');
      navigate(ROLE_ROUTE[acc?.role] || '/login', { replace: true });
    } catch (err) {
      toast(
        err?.message?.includes('HTTP')
          ? 'Login gagal. Periksa username/ID karyawan dan kata sandi Anda.'
          : err?.message || 'Login gagal. Periksa username/ID karyawan dan kata sandi Anda.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="login-gateway" className="min-h-screen bg-white flex flex-col lg:flex-row relative overflow-hidden font-sans">
      {/* SISI KIRI: Logo Kopdes Merah Putih & Ilustrasi Belanja */}
      <div className="lg:w-[58%] bg-white p-6 sm:p-10 lg:px-12 lg:py-8 flex flex-col justify-between relative z-10">
        {/* Pojok Kiri Atas: Hanya Logo Resmi Kopdes Merah Putih */}
        <div className="flex items-center justify-between">
          <div className="kopdes-logo-slot" data-logo-size="lg">
            <LogoKopdes size="lg" />
          </div>
        </div>

        {/* Tengah Kiri: Ilustrasi Blob & Keranjang Belanja */}
        <div className="my-auto py-2 flex items-center justify-center lg:pr-8">
          <LoginIllustration />
        </div>

        {/* Footer Minimalis: Wilayah & Tautan Panduan */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>Umbulharjo YK &bull; Depok Sleman &bull; Sewon Bantul &bull; Wates &bull; Wonosari</span>
          <button
            type="button"
            onClick={() => navigate('/panduan')}
            className="font-semibold text-slate-500 hover:text-[#d61f26] transition-colors"
          >
            Buku Panduan &rarr;
          </button>
        </div>
      </div>

      {/* SISI KANAN: Panel Gelombang Maroon & Form LOGIN Bersih */}
      <div className="lg:w-[42%] bg-[#48090e] text-white p-8 sm:p-12 lg:px-14 lg:py-10 flex flex-col justify-between relative z-10">
        {/* Pembatas Gelombang Organik Halus (Desktop) */}
        <svg
          viewBox="0 0 120 900"
          preserveAspectRatio="none"
          className="hidden lg:block absolute top-0 -left-[118px] h-full w-[120px] text-[#48090e] pointer-events-none"
          fill="currentColor"
        >
          <path d="M120 0 H10 C42 120, 64 210, 42 320 C20 430, 108 530, 104 680 C101 790, 74 850, 50 900 H120 Z" />
        </svg>

        {/* Spacer Atas agar Form Tepat di Tengah Vertikal */}
        <div className="hidden lg:block" />

        {/* Form Login Utama — Persis Struktur Gambar Referensi */}
        <div className="max-w-[360px] w-full mx-auto my-auto space-y-6">
          <h2 className="text-3xl sm:text-[34px] font-extrabold tracking-[0.06em] text-center text-white">
            LOGIN
          </h2>

          <form onSubmit={handleManualLogin} className="space-y-4">
            <div>
              <label htmlFor="login-emp-id" className="block text-xs sm:text-sm font-medium text-white/90 pl-1.5 mb-1.5">
                Username
              </label>
              <div className="relative">
                <div className="w-8 h-8 rounded-full bg-[#48090e] flex items-center justify-center absolute left-1.5 top-1/2 -translate-y-1/2 text-red-100/85">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  id="login-emp-id"
                  required
                  value={loginInput}
                  onChange={(e) => setLoginInput(e.target.value)}
                  autoComplete="username"
                  className="w-full h-11 pl-12 pr-5 rounded-full bg-[#8B262B] hover:bg-[#9F2D33] focus:bg-[#9F2D33] text-white placeholder-red-200/40 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-white/30 transition-colors"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs sm:text-sm font-medium text-white/90 pl-1.5 mb-1.5">
                Password
              </label>
              <div className="relative">
                <div className="w-8 h-8 rounded-full bg-[#48090e] flex items-center justify-center absolute left-1.5 top-1/2 -translate-y-1/2 text-red-100/85">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  id="login-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full h-11 pl-12 pr-5 rounded-full bg-[#8B262B] hover:bg-[#9F2D33] focus:bg-[#9F2D33] text-white placeholder-red-200/40 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-white/30 transition-colors"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-center">
              <button
                type="submit"
                disabled={busy}
                className="w-44 h-11 rounded-lg bg-[#d61f26] hover:bg-[#e1272e] text-white font-extrabold text-xs sm:text-sm tracking-[0.1em] uppercase shadow-[0_6px_14px_rgba(0,0,0,0.28)] border border-white/10 transition-all disabled:opacity-60"
              >
                {busy ? 'MEMUAT...' : 'LOGIN'}
              </button>
            </div>
          </form>
        </div>

        {/* Akun Uji Coba Tersembunyi Rapi di Bawah (Klik untuk Membuka) */}
        <div className="pt-4 max-w-[360px] w-full mx-auto">
          <button
            type="button"
            onClick={() => setShowDemo((v) => !v)}
            className="w-full flex items-center justify-center gap-1.5 text-[11px] font-semibold text-red-200/65 hover:text-white transition-colors"
          >
            <span>Akun Uji Coba 4 Portal</span>
            {showDemo ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showDemo && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] fade-in">
              {TEST_ACCOUNTS.map((acc) => (
                <button
                  key={acc.user}
                  type="button"
                  onClick={() => fillCredential(acc.user)}
                  className="p-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-left transition-colors"
                >
                  <div className="flex items-center justify-between font-bold text-white">
                    <span>{acc.label}</span>
                    <span className={`font-mono text-[10px] ${acc.nodeCls}`}>{acc.node}</span>
                  </div>
                  <p className="font-mono text-[10px] text-red-200 mt-0.5 truncate">{acc.user}</p>
                  <p className="font-mono text-[10px] text-amber-200/90 mt-0.5 truncate">demo: {acc.demoPass}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
