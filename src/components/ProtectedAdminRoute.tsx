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
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F2] px-4 text-[#0B0D0F]">
        <div className="w-full max-w-sm rounded-3xl border border-[#E2E6DF] bg-white p-6 text-center">
          <p className="text-xs font-bold tracking-widest text-[#15803D]">
            RUANG GAMING
          </p>
          <p className="mt-2 text-sm font-semibold text-[#0B0D0F]">
            Memverifikasi sesi admin...
          </p>
          <p className="mt-1 text-xs text-[#525A65]">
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
