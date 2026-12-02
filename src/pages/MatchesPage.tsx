import { CalendarClock, Clock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LiveMatchCard } from '../components/LiveMatchCard';
import type { BracketMatch, PublicPage } from '../types/tournament';
import { getTimerStageLabel } from '../utils/realtime';
import { formatCountdown } from '../utils/tournament';

interface MatchesPageProps {
  matches: BracketMatch[];
  onNavigate: (page: PublicPage) => void;
}

type MatchFilter = 'Semua' | 'Berlangsung' | 'Terjadwal' | 'Selesai';

export function MatchesPage({ matches, onNavigate }: MatchesPageProps) {
  const [filter, setFilter] = useState<MatchFilter>('Semua');

  const activeLiveMatches = useMemo(
    () =>
      matches.filter(
        (m) =>
          m.status === 'Live' ||
          m.status === 'Preparation' ||
          m.status === 'Waiting' ||
          m.status === 'AwaitingResult'
      ),
    [matches]
  );

  const counts = useMemo(
    () => ({
      Semua: matches.length,
      Berlangsung: activeLiveMatches.length,
      Terjadwal: matches.filter((m) => m.status === 'Upcoming').length,
      Selesai: matches.filter((m) => m.status === 'Completed' || m.status === 'Bye').length,
    }),
    [activeLiveMatches.length, matches]
  );

  const filtered = useMemo(() => {
    return matches.filter((m) => {
      if (filter === 'Semua') return true;
      if (filter === 'Berlangsung') {
        return (
          m.status === 'Live' ||
          m.status === 'Preparation' ||
          m.status === 'Waiting' ||
          m.status === 'AwaitingResult'
        );
      }
      if (filter === 'Terjadwal') return m.status === 'Upcoming';
      return m.status === 'Completed' || m.status === 'Bye';
    });
  }, [matches, filter]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-[#DDD9CE] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-bold tracking-widest text-[#15803D]">
            JADWAL & TIMER PERTANDINGAN LANGSUNG
          </p>
          <h1 className="font-display mt-1 text-4xl font-bold tracking-tight text-[#0F1115] uppercase">
            Daftar Pertandingan
          </h1>
          <p className="mt-1 text-sm text-[#525866]">
            Pantau status check-in pemain, timer pertandingan berlangsung secara
            langsung, dan hasil babak gugur.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter status pertandingan"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DDD9CE] bg-white p-1"
        >
          {(['Semua', 'Berlangsung', 'Terjadwal', 'Selesai'] as MatchFilter[]).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === tab
                    ? 'bg-[#DC2626] text-white'
                    : 'text-[#525866] hover:text-[#0F1115]'
                }`}
              >
                {tab} ({counts[tab]})
              </button>
            )
          )}
        </div>
      </div>

      {/* Live & Active Match Broadcast Strip */}
      {activeLiveMatches.length > 0 && filter === 'Semua' && (
        <div className="mt-6 rounded-xl border border-[#DC2626] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD9CE] pb-3">
            <div>
              <p className="text-xs font-bold tracking-widest text-[#DC2626]">
                SEDANG BERLANGSUNG SEKARANG
              </p>
              <h2 className="font-display mt-0.5 text-2xl font-bold text-[#0F1115] uppercase">
                Siaran Laga Aktif ({activeLiveMatches.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bracket')}
              className="text-xs font-bold text-[#0F1115] transition-colors hover:text-[#DC2626]"
            >
              Pantau di Bagan →
            </button>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {activeLiveMatches.map((m) => (
              <div
                key={`spotlight-${m.id}`}
                className="flex flex-col justify-between gap-3 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-4"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#525866]">
                    <strong className="font-mono-tabular text-[#0F1115]">
                      {m.matchCode || m.id}
                    </strong>{' '}
                    · {m.roundName}
                  </span>
                  <span className="flex items-center gap-1.5 font-mono-tabular font-bold text-[#DC2626]">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {getTimerStageLabel(m.currentStage)}{' '}
                      {m.remainingSeconds !== undefined
                        ? `· ${formatCountdown(m.remainingSeconds)}`
                        : ''}
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#0F1115]">
                      {m.playerA.displayName}
                    </p>
                    <p className="truncate text-xs text-[#525866]">
                      {m.playerA.efootballUsername}
                    </p>
                  </div>
                  <span className="font-mono-tabular shrink-0 rounded bg-[#0F1115] px-2.5 py-1 text-sm font-bold text-white">
                    {m.scoreA ?? 0} : {m.scoreB ?? 0}
                  </span>
                  <div className="min-w-0 text-right">
                    <p className="truncate text-sm font-bold text-[#0F1115]">
                      {m.playerB.displayName}
                    </p>
                    <p className="truncate text-xs text-[#525866]">
                      {m.playerB.efootballUsername}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="mt-8 rounded-xl border border-[#DDD9CE] bg-white px-6 py-16 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#DDD9CE] bg-[#F7F6F1] text-[#15803D]">
            <CalendarClock className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-4 text-3xl font-bold text-[#0F1115]">
            {matches.length === 0
              ? 'Belum Ada Jadwal Pertandingan'
              : 'Tidak Ada Laga pada Filter Ini'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#525866]">
            {matches.length === 0
              ? 'Belum ada pertandingan yang dijadwalkan saat ini. Jadwal laga akan tersedia setelah pendaftaran ditutup dan bagan turnamen dibuat oleh panitia.'
              : 'Pilih kategori filter lain untuk melihat daftar pertandingan yang tersedia.'}
          </p>
          <div className="mt-6">
            {matches.length === 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex min-h-11 items-center rounded-lg bg-[#DC2626] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
              >
                Daftar Sebagai Peserta
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setFilter('Semua')}
                className="inline-flex min-h-11 items-center rounded-lg border border-[#0F1115] bg-white px-5 py-2.5 text-sm font-semibold text-[#0F1115] transition-colors hover:bg-[#0F1115] hover:text-white"
              >
                Tampilkan Semua Pertandingan
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((match) => (
            <LiveMatchCard
              key={match.id}
              match={match}
              onSelect={() => onNavigate('bracket')}
            />
          ))}
        </div>
      )}
    </section>
  );
}
