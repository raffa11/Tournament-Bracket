import { ArrowLeft, Eye, EyeOff, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext';

interface AdminLoginPageProps {
  onBackToPublic: () => void;
}

export function AdminLoginPage({ onBackToPublic }: AdminLoginPageProps) {
  const {
    accessStatus,
    authError,
    profile,
    user,
    submitting,
    signIn,
    signOut,
    clearAuthError,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const isUnconfigured = accessStatus === 'unconfigured';
  const isForbidden = accessStatus === 'forbidden';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await signIn(email, password);
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F7F6F1] px-4 py-12 text-[#0F1115] sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={onBackToPublic}
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-[#525866] transition-colors hover:text-[#15803D]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Situs Publik</span>
        </button>

        <div className="rounded-xl border border-[#DDD9CE] bg-white p-6 shadow-xs sm:p-8">
          <div className="border-b-2 border-[#0F1115] pb-5">
            <p className="text-xs font-bold tracking-widest text-[#DC2626]">
              RUANG GAMING · AKSES TERLINDUNGI
            </p>
            <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-[#0F1115] uppercase">
              Login Panel Admin
            </h1>
            <p className="mt-1.5 text-sm text-[#525866]">
              Masuk menggunakan akun admin resmi untuk mengelola peserta, bracket, dan
              hasil pertandingan.
            </p>
          </div>

          {isUnconfigured && (
            <div className="mt-6 rounded-lg border border-[#F59E0B]/40 bg-[#FEF3C7] p-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
                <div className="text-xs leading-relaxed text-[#92400E]">
                  <p className="font-semibold text-[#0F1115]">
                    Konfigurasi Supabase Belum Terpasang
                  </p>
                  <p className="mt-1">
                    Tambahkan <span className="font-mono text-[#0F1115]">VITE_SUPABASE_URL</span>{' '}
                    dan <span className="font-mono text-[#0F1115]">VITE_SUPABASE_ANON_KEY</span>{' '}
                    pada environment variables, lalu jalankan skema SQL di{' '}
                    <span className="font-mono text-[#0F1115]">
                      supabase/migrations/001_initial_schema.sql
                    </span>
                    .
                  </p>
                </div>
              </div>
            </div>
          )}

          {isForbidden ? (
            <div className="mt-6 space-y-5">
              <div className="rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] p-4">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
                  <div className="text-sm">
                    <p className="font-semibold text-[#991B1B]">Akses Admin Ditolak</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#991B1B]">
                      Akun{' '}
                      <span className="font-semibold text-[#0F1115]">
                        {profile?.email || user?.email}
                      </span>{' '}
                      berstatus <span className="font-mono">{profile?.role || 'viewer'}</span>{' '}
                      dan tidak memiliki izin administrator aktif. Hubungi pengelola
                      untuk mengaktifkan peran <span className="font-mono">admin</span>{' '}
                      pada tabel <span className="font-mono">public.profiles</span>.
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={signOut}
                disabled={submitting}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-4 py-2.5 text-sm font-semibold text-[#0F1115] transition-colors hover:border-[#0F1115] hover:bg-white"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar dari Akun Ini</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-sm font-semibold text-[#0F1115]"
                >
                  Email Admin
                </label>
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="admin@ruanggaming.id"
                  className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-sm font-semibold text-[#0F1115]"
                >
                  Kata Sandi
                </label>
                <div className="relative mt-2">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) clearAuthError();
                    }}
                    placeholder="Masukkan kata sandi"
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] py-2.5 pr-11 pl-3.5 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'
                    }
                    className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-[#525866] hover:text-[#0F1115]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || isUnconfigured}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                <span>{submitting ? 'Memverifikasi...' : 'Masuk ke Panel Admin'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
