import type { ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { AdminLoginPage } from '../pages/AdminLoginPage';

interface ProtectedAdminRouteProps {
  onBackToPublic: () => void;
  children: ReactNode;
}

export function ProtectedAdminRoute({
  onBackToPublic,
  children,
}: ProtectedAdminRouteProps) {
  const { accessStatus } = useAuth();

  if (accessStatus === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F6F1] px-4 text-[#0F1115]">
        <div className="w-full max-w-sm rounded-xl border border-[#DDD9CE] bg-white p-6 text-center shadow-xs">
          <p className="text-xs font-bold tracking-widest text-[#DC2626]">
            RUANG GAMING
          </p>
          <p className="mt-2 text-sm font-semibold text-[#0F1115]">
            Memverifikasi sesi admin...
          </p>
          <p className="mt-1 text-xs text-[#525866]">
            Memeriksa autentikasi dan izin akses Supabase.
          </p>
        </div>
      </div>
    );
  }

  if (accessStatus !== 'authorized') {
    return <AdminLoginPage onBackToPublic={onBackToPublic} />;
  }

  return <>{children}</>;
}
