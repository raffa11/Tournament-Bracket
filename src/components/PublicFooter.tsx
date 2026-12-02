import type { PublicPage } from '../types/tournament';

interface PublicFooterProps {
  tournamentName: string;
  timezone: string;
  onNavigate: (page: PublicPage) => void;
  onOpenAdmin: () => void;
}

export function PublicFooter({
  tournamentName,
  onNavigate,
  onOpenAdmin,
}: PublicFooterProps) {
  return (
    <footer className="border-t border-white/10 bg-[#0B0D0F] py-10 text-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div>
          <p className="font-display text-xl font-extrabold tracking-tight text-white uppercase">
            RUANG <span className="text-[#C4F135]">GAMING</span>
          </p>
          <p className="mt-1 text-sm text-white/65">
            {tournamentName} · Turnamen eFootball Sistem Gugur
          </p>
        </div>

        <nav
          aria-label="Navigasi footer"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium text-white/75"
        >
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="whitespace-nowrap transition-colors hover:text-[#C4F135]"
          >
            Pendaftaran
          </button>
          <button
            type="button"
            onClick={() => onNavigate('bracket')}
            className="whitespace-nowrap transition-colors hover:text-[#C4F135]"
          >
            Bracket
          </button>
          <button
            type="button"
            onClick={() => onNavigate('matches')}
            className="whitespace-nowrap transition-colors hover:text-[#C4F135]"
          >
            Pertandingan
          </button>
          <button
            type="button"
            onClick={() => onNavigate('results')}
            className="whitespace-nowrap transition-colors hover:text-[#C4F135]"
          >
            Hasil
          </button>
          <button
            type="button"
            onClick={() => onNavigate('rules')}
            className="whitespace-nowrap transition-colors hover:text-[#C4F135]"
          >
            Peraturan
          </button>
          <button
            type="button"
            onClick={() => onNavigate('champion')}
            className="whitespace-nowrap transition-colors hover:text-[#C4F135]"
          >
            Juara
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="whitespace-nowrap font-semibold text-[#C4F135] transition-colors hover:text-white"
          >
            Panel Admin
          </button>
        </nav>
      </div>
    </footer>
  );
}
