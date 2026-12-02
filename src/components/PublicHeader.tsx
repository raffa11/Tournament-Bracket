import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { PublicPage } from '../types/tournament';

interface PublicHeaderProps {
  currentPage: PublicPage;
  onNavigate: (page: PublicPage) => void;
  onOpenAdmin: () => void;
}

const PRIMARY_NAV_ITEMS: { id: PublicPage; label: string }[] = [
  { id: 'home', label: 'Beranda' },
  { id: 'bracket', label: 'Bracket' },
  { id: 'matches', label: 'Pertandingan' },
  { id: 'participants', label: 'Peserta' },
];

const MOBILE_ALL_LINKS: { id: PublicPage; label: string }[] = [
  { id: 'home', label: 'Beranda' },
  { id: 'register', label: 'Pendaftaran' },
  { id: 'bracket', label: 'Bracket' },
  { id: 'matches', label: 'Pertandingan' },
  { id: 'participants', label: 'Peserta' },
  { id: 'results', label: 'Hasil' },
  { id: 'rules', label: 'Peraturan Turnamen' },
  { id: 'champion', label: 'Juara' },
];

export function PublicHeader({
  currentPage,
  onNavigate,
  onOpenAdmin,
}: PublicHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (page: PublicPage) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  const handleAdminClick = () => {
    setMobileMenuOpen(false);
    onOpenAdmin();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0D0F]/95 text-white backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="font-display shrink-0 whitespace-nowrap text-xl font-extrabold tracking-tight text-white uppercase transition-colors hover:text-[#C4F135] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C4F135] sm:text-2xl"
        >
          RUANG <span className="text-[#C4F135]">GAMING</span>
        </button>

        {/* Zone 2: 5 concise single-line text links */}
        <nav
          aria-label="Navigasi utama"
          className="hidden items-center gap-7 md:flex"
        >
          {PRIMARY_NAV_ITEMS.map((item) => {
            const isActive = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`relative shrink-0 whitespace-nowrap py-1 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C4F135] ${
                  isActive
                    ? 'text-white'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[20px] h-[3px] bg-[#C4F135]"
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleAdminClick}
            className="shrink-0 whitespace-nowrap py-1 text-sm font-semibold text-white/70 transition-colors hover:text-[#C4F135] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C4F135]"
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: 1 primary CTA + Mobile Drawer Trigger */}
        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={() => handleNavClick('register')}
            className="hidden shrink-0 whitespace-nowrap rounded-full bg-[#C4F135] px-5 py-2 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:inline-flex"
          >
            Daftar Sekarang
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors hover:border-[#C4F135] hover:text-[#C4F135] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="border-t border-white/10 bg-[#13171B] px-4 py-4 md:hidden">
          <nav aria-label="Navigasi seluler" className="flex flex-col gap-1">
            {MOBILE_ALL_LINKS.map((item) => {
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex min-h-11 items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#C4F135] text-[#0B0D0F]'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span className="text-xs font-bold text-[#0B0D0F]">Aktif</span>
                  )}
                </button>
              );
            })}
            <div className="my-2 border-t border-white/10" />
            <button
              type="button"
              onClick={handleAdminClick}
              className="flex min-h-11 items-center justify-between rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-left text-sm font-semibold text-[#C4F135] transition-colors hover:border-[#C4F135]"
            >
              <span>Panel Admin Turnamen</span>
              <span className="text-xs text-white/60">Panitia</span>
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
