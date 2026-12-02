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

  const displayMatches = useMemo(
    () =>
      matches.filter(
        (m) =>
          Boolean(m.playerA.participantId) ||
          Boolean(m.playerB.participantId) ||
          m.status !== 'Upcoming'
      ),
    [matches]
  );

  const activeLiveMatches = useMemo(
    () =>
      displayMatches.filter(
        (m) =>
          m.status === 'Live' ||
          m.status === 'Preparation' ||
          m.status === 'Waiting' ||
          m.status === 'AwaitingResult'
      ),
    [displayMatches]
  );

  const counts = useMemo(
    () => ({
      Semua: displayMatches.length,
      Berlangsung: activeLiveMatches.length,
      Terjadwal: displayMatches.filter((m) => m.status === 'Upcoming').length,
      Selesai: displayMatches.filter(
        (m) => m.status === 'Completed' || m.status === 'Bye'
      ).length,
    }),
    [activeLiveMatches.length, displayMatches]
  );

  const filtered = useMemo(() => {
    return displayMatches.filter((m) => {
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
  }, [displayMatches, filter]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-[#E2E6DF] pb-6 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-widest text-[#15803D] sm:text-xs">
            JADWAL & TIMER PERTANDINGAN LANGSUNG
          </p>
          <h1 className="font-display mt-1 text-[1.75rem] font-extrabold tracking-tight text-[#0B0D0F] sm:text-4xl">
            Daftar Pertandingan
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-[#525A65]">
            Pantau status check-in pemain, timer pertandingan berlangsung secara
            langsung, dan hasil babak gugur.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter status pertandingan"
          className="flex w-full flex-wrap items-center gap-1 overflow-x-auto rounded-full border border-[#E2E6DF] bg-white p-1 sm:w-auto"
        >
          {(['Semua', 'Berlangsung', 'Terjadwal', 'Selesai'] as MatchFilter[]).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  filter === tab
                    ? 'bg-[#0B0D0F] text-[#C4F135]'
                    : 'text-[#525A65] hover:text-[#0B0D0F]'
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
        <div className="mt-6 rounded-3xl bg-[#0B0D0F] p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-4">
            <div>
              <p className="text-xs font-bold tracking-widest text-[#C4F135]">
                SEDANG BERLANGSUNG SEKARANG
              </p>
              <h2 className="font-display mt-0.5 text-2xl font-extrabold text-white">
                Siaran Laga Aktif ({activeLiveMatches.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bracket')}
              className="text-xs font-bold text-[#C4F135] transition-colors hover:text-white"
            >
              Pantau di Bagan →
            </button>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {activeLiveMatches.map((m) => (
              <div
                key={`spotlight-${m.id}`}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-white/15 bg-[#15191F] p-4"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white/70">
                    <strong className="font-mono-tabular text-white">
                      {m.matchCode || m.id}
                    </strong>{' '}
                    · {m.roundName}
                  </span>
                  <span className="flex items-center gap-1.5 font-mono-tabular font-bold text-[#C4F135]">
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
                    <p className="truncate text-sm font-bold text-white">
                      {m.playerA.displayName}
                    </p>
                    <p className="truncate text-xs text-white/65">
                      {m.playerA.efootballUsername}
                    </p>
                  </div>
                  <span className="font-mono-tabular shrink-0 rounded-xl bg-[#C4F135] px-3 py-1 text-sm font-extrabold text-[#0B0D0F]">
                    {m.scoreA ?? 0} : {m.scoreB ?? 0}
                  </span>
                  <div className="min-w-0 text-right">
                    <p className="truncate text-sm font-bold text-white">
                      {m.playerB.displayName}
                    </p>
                    <p className="truncate text-xs text-white/65">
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
        <div className="mt-8 rounded-3xl border border-[#E2E6DF] bg-white px-6 py-16 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B0D0F] text-[#C4F135]">
            <CalendarClock className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-4 text-3xl font-extrabold text-[#0B0D0F]">
            {displayMatches.length === 0
              ? 'Belum Ada Jadwal Pertandingan'
              : 'Tidak Ada Laga pada Filter Ini'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#525A65]">
            {displayMatches.length === 0
              ? 'Belum ada pertandingan yang dijadwalkan saat ini. Jadwal laga akan tersedia setelah pendaftaran ditutup dan bagan turnamen dibuat oleh panitia.'
              : 'Pilih kategori filter lain untuk melihat daftar pertandingan yang tersedia.'}
          </p>
          <div className="mt-6">
            {displayMatches.length === 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex min-h-11 items-center rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
              >
                Daftar Sebagai Peserta
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setFilter('Semua')}
                className="inline-flex min-h-11 items-center rounded-full border border-[#0B0D0F] bg-white px-6 py-2.5 text-sm font-semibold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white"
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
