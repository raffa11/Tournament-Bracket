import { GitBranch, Minus, Plus, RotateCcw, Trophy, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  BracketMatch,
  Participant,
  PublicPage,
  TournamentConfig,
} from '../types/tournament';
import {
  deriveChampionSummary,
  getMatchStatusLabel,
  getTimerStageLabel,
} from '../utils/realtime';
import { formatCountdown } from '../utils/tournament';

interface BracketPageProps {
  matches: BracketMatch[];
  config?: TournamentConfig;
  participants?: Participant[];
  onNavigate?: (page: PublicPage) => void;
}

export function BracketPage({
  matches,
  config,
  participants = [],
  onNavigate,
}: BracketPageProps) {
  const [zoom, setZoom] = useState(1);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const selectedMatch = selectedMatchId
    ? matches.find((m) => m.id === selectedMatchId) || null
    : null;

  const championSummary = deriveChampionSummary(
    { championId: config?.championId ?? null },
    participants,
    matches
  );

  const uniqueRoundIndexes = Array.from(
    new Set(matches.map((m) => m.roundIndex))
  ).sort((a, b) => a - b);

  const rounds = uniqueRoundIndexes.map((idx) => {
    const roundMatches = matches
      .filter((m) => m.roundIndex === idx)
      .sort((a, b) => a.slotIndex - b.slotIndex);
    return {
      roundName: roundMatches[0]?.roundName || `Babak ${idx + 1}`,
      roundIndex: idx,
      matches: roundMatches,
    };
  });

  const handleZoomIn = () => setZoom((z) => Math.min(1.3, Number((z + 0.1).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))));
  const handleResetZoom = () => {
    setZoom(1);
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 border-b border-[#DDD9CE] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-bold tracking-widest text-[#15803D]">
            BAGAN SISTEM GUGUR (SINGLE ELIMINATION)
          </p>
          <h1 className="font-display mt-1 text-4xl font-bold tracking-tight text-[#0F1115] uppercase">
            Bracket Turnamen
          </h1>
          <p className="mt-1 text-sm text-[#525866]">
            Visualisasi bagan langsung untuk seluruh babak turnamen, timer aktif, dan
            penentuan juara.
          </p>
        </div>

        {matches.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleZoomOut}
              aria-label="Perkecil tampilan bracket"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DDD9CE] bg-white text-[#0F1115] transition-colors hover:border-[#0F1115]"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="font-mono-tabular min-w-[3.5rem] text-center text-xs font-semibold text-[#0F1115]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={handleZoomIn}
              aria-label="Perbesar tampilan bracket"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DDD9CE] bg-white text-[#0F1115] transition-colors hover:border-[#0F1115]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleResetZoom}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-white px-3 text-xs font-semibold text-[#525866] transition-colors hover:border-[#0F1115] hover:text-[#0F1115]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>

      {/* Real-Time Champion Banner inside Bracket View */}
      {championSummary.champion && (
        <div className="mt-6 flex flex-col gap-4 rounded-xl border border-[#15803D]/50 bg-[#ECFDF3] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#15803D]/30 bg-white text-[#15803D]">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-widest text-[#15803D]">
                JUARA TURNAMEN RESMI
              </p>
              <p className="font-display text-2xl font-bold text-[#0F1115] uppercase">
                {championSummary.champion.fullName}{' '}
                <span className="text-sm font-normal normal-case text-[#525866]">
                  ({championSummary.champion.efootballUsername})
                </span>
              </p>
              {championSummary.finalScoreLabel && (
                <p className="text-xs font-medium text-[#525866]">
                  Skor Grand Final: {championSummary.finalScoreLabel}
                </p>
              )}
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('champion')}
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#15803D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#166534]"
            >
              Lihat Halaman Juara
            </button>
          )}
        </div>
      )}

      {/* Empty State when bracket has not been generated yet */}
      {matches.length === 0 ? (
        <div className="mt-8 rounded-xl border border-[#DDD9CE] bg-white px-6 py-16 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#DDD9CE] bg-[#F7F6F1] text-[#15803D]">
            <GitBranch className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-4 text-3xl font-bold text-[#0F1115]">
            Bracket Belum Dibuat
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#525866]">
            Bagan pertandingan masih kosong karena proses pendaftaran dan verifikasi
            peserta sedang berlangsung. Bagan akan muncul di sini setelah panitia
            melakukan pengundian bracket.
          </p>
          {onNavigate && (
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex min-h-11 items-center rounded-lg bg-[#DC2626] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
              >
                Daftar Turnamen
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rules')}
                className="inline-flex min-h-11 items-center rounded-lg border border-[#0F1115] bg-white px-5 py-2.5 text-sm font-semibold text-[#0F1115] transition-colors hover:bg-[#0F1115] hover:text-white"
              >
                Baca Peraturan
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Unboxed Legend Strip */}
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#525866]">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#DC2626]" />
              <span>Pertandingan Berlangsung</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#15803D]" />
              <span>Pemenang / Check-In</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#DDD9CE]" />
              <span>Terjadwal / Selesai</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular font-bold text-[#0F1115]">BYE</span>
              <span>Lolos Otomatis</span>
            </div>
          </div>

          {/* Horizontal Interactive Bracket Canvas */}
          <div
            ref={scrollRef}
            className="bracket-scroll mt-6 overflow-x-auto rounded-xl border border-[#DDD9CE] bg-[#EFECE4]/60 p-6"
          >
            <div
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
                minWidth:
                  rounds.length <= 1
                    ? '320px'
                    : rounds.length === 2
                      ? '680px'
                      : '1120px',
                maxWidth: rounds.length === 1 ? '440px' : undefined,
              }}
              className="transition-transform duration-150"
            >
              <div
                className="mb-6 grid gap-10"
                style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))` }}
              >
                {rounds.map((round) => (
                  <div key={round.roundName} className="border-b-2 border-[#0F1115] pb-2.5">
                    <h2 className="font-display text-xl font-bold tracking-tight text-[#0F1115] uppercase">
                      {round.roundName}
                    </h2>
                    <p className="text-xs font-medium text-[#525866]">
                      {round.matches.length} Pertandingan
                    </p>
                  </div>
                ))}
              </div>

              <div
                className="grid gap-10"
                style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))` }}
              >
                {rounds.map((round, rIdx) => {
                  const isLastRound = rIdx === rounds.length - 1;
                  return (
                    <div
                      key={round.roundName}
                      className="flex flex-col justify-around gap-4"
                    >
                      {round.matches.map((match) => {
                        const isLive = match.status === 'Live';
                        const isWaiting =
                          match.status === 'Waiting' || match.status === 'Preparation';
                        const isBye = match.status === 'Bye';
                        const isCompleted = match.status === 'Completed';
                        const winA =
                          match.winnerId &&
                          match.winnerId === match.playerA.participantId;
                        const winB =
                          match.winnerId &&
                          match.winnerId === match.playerB.participantId;

                        const borderClass = isLive
                          ? 'border-[#DC2626]'
                          : isWaiting
                            ? 'border-[#15803D]'
                            : 'border-[#DDD9CE] hover:border-[#0F1115]';

                        return (
                          <div key={match.id} className="relative flex items-center">
                            {rIdx > 0 && (
                              <span
                                aria-hidden="true"
                                className="absolute -left-5 top-1/2 h-px w-5 bg-[#C7C2B4]"
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => setSelectedMatchId(match.id)}
                              aria-label={`Lihat Detail Pertandingan ${match.matchCode || match.id}: ${match.playerA.displayName} melawan ${match.playerB.displayName}`}
                              className={`group flex w-full flex-col rounded-lg border bg-white p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] ${borderClass}`}
                            >
                              <div className="mb-2 flex items-center justify-between text-[11px] text-[#525866]">
                                <span className="font-mono-tabular font-bold text-[#0F1115]">
                                  {match.matchCode ||
                                    `M-${String(match.matchNumber).padStart(2, '0')}`}
                                </span>
                                <span
                                  className={
                                    isLive
                                      ? 'font-mono-tabular font-bold text-[#DC2626]'
                                      : isWaiting
                                        ? 'font-mono-tabular font-bold text-[#15803D]'
                                        : isCompleted
                                          ? 'font-bold text-[#0F1115]'
                                          : 'font-medium'
                                  }
                                >
                                  {isLive
                                    ? `LIVE ${
                                        match.remainingSeconds !== undefined
                                          ? formatCountdown(match.remainingSeconds)
                                          : ''
                                      }`
                                    : isWaiting
                                      ? `${match.status === 'Preparation' ? 'SIAP' : 'CHECK-IN'} ${
                                          match.remainingSeconds !== undefined
                                            ? formatCountdown(match.remainingSeconds)
                                            : ''
                                        }`
                                      : isBye
                                        ? 'BYE'
                                        : isCompleted
                                          ? match.isWalkover
                                            ? 'SELESAI · WO'
                                            : 'SELESAI'
                                          : 'TERJADWAL'}
                                </span>
                              </div>

                              <div
                                className={`flex items-center justify-between gap-2 rounded-t px-2 py-1.5 ${
                                  winA ? 'bg-[#ECFDF3]' : 'bg-[#F7F6F1]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p
                                    className={`truncate text-sm font-semibold ${
                                      match.playerA.isBye || !match.playerA.participantId
                                        ? 'text-[#525866] italic'
                                        : winB
                                          ? 'text-[#525866]/70 line-through'
                                          : winA
                                            ? 'text-[#15803D]'
                                            : 'text-[#0F1115]'
                                    }`}
                                  >
                                    {match.playerA.seed ? `#${match.playerA.seed} ` : ''}
                                    {match.playerA.displayName}
                                  </p>
                                </div>
                                <span
                                  className={`font-mono-tabular text-sm font-bold ${
                                    winA ? 'text-[#15803D]' : 'text-[#0F1115]'
                                  }`}
                                >
                                  {match.scoreA !== null ? match.scoreA : '-'}
                                </span>
                              </div>

                              <div className="my-0.5 border-t border-[#DDD9CE]" />

                              <div
                                className={`flex items-center justify-between gap-2 rounded-b px-2 py-1.5 ${
                                  winB ? 'bg-[#ECFDF3]' : 'bg-[#F7F6F1]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p
                                    className={`truncate text-sm font-semibold ${
                                      match.playerB.isBye || !match.playerB.participantId
                                        ? 'text-[#525866] italic'
                                        : winA
                                          ? 'text-[#525866]/70 line-through'
                                          : winB
                                            ? 'text-[#15803D]'
                                            : 'text-[#0F1115]'
                                    }`}
                                  >
                                    {match.playerB.seed ? `#${match.playerB.seed} ` : ''}
                                    {match.playerB.displayName}
                                  </p>
                                </div>
                                <span
                                  className={`font-mono-tabular text-sm font-bold ${
                                    winB ? 'text-[#15803D]' : 'text-[#0F1115]'
                                  }`}
                                >
                                  {match.scoreB !== null ? match.scoreB : '-'}
                                </span>
                              </div>

                              {match.penaltyA !== undefined && match.penaltyA !== null && (
                                <p className="font-mono-tabular mt-1.5 text-right text-[11px] font-bold text-[#15803D]">
                                  Penalti: {match.penaltyA} - {match.penaltyB}
                                </p>
                              )}
                            </button>

                            {!isLastRound && (
                              <>
                                <span
                                  aria-hidden="true"
                                  className="absolute -right-5 top-1/2 h-px w-5 bg-[#C7C2B4]"
                                />
                                {match.slotIndex % 2 === 0 && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute -right-5 top-1/2 h-[calc(100%+1rem)] w-px bg-[#C7C2B4]"
                                  />
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Selected Match Inspection Panel (Auto-syncs live when bracket updates) */}
      {selectedMatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detail Pertandingan ${selectedMatch.matchCode || selectedMatch.id}`}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1115]/60 p-4 backdrop-blur-xs sm:items-center"
        >
          <div className="w-full max-w-lg rounded-xl border border-[#DDD9CE] bg-white p-6 text-[#0F1115]">
            <div className="flex items-start justify-between border-b border-[#DDD9CE] pb-4">
              <div>
                <p className="text-xs font-bold tracking-widest text-[#DC2626]">
                  {selectedMatch.roundName.toUpperCase()} ·{' '}
                  {selectedMatch.matchCode || selectedMatch.id}
                </p>
                <h3 className="font-display mt-1 text-2xl font-bold text-[#0F1115]">
                  Detail Pertandingan
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatchId(null)}
                aria-label="Tutup detail pertandingan"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div
                className={`flex items-center justify-between rounded-lg border p-4 ${
                  selectedMatch.winnerId === selectedMatch.playerA.participantId
                    ? 'border-[#15803D]/50 bg-[#ECFDF3]'
                    : 'border-[#DDD9CE] bg-[#F7F6F1]'
                }`}
              >
                <div>
                  <p className="text-base font-semibold text-[#0F1115]">
                    {selectedMatch.playerA.displayName}
                  </p>
                  <p className="text-xs text-[#525866]">
                    {selectedMatch.playerA.efootballUsername}
                  </p>
                </div>
                <span className="font-mono-tabular text-2xl font-bold text-[#0F1115]">
                  {selectedMatch.scoreA ?? '-'}
                </span>
              </div>

              <div
                className={`flex items-center justify-between rounded-lg border p-4 ${
                  selectedMatch.winnerId === selectedMatch.playerB.participantId
                    ? 'border-[#15803D]/50 bg-[#ECFDF3]'
                    : 'border-[#DDD9CE] bg-[#F7F6F1]'
                }`}
              >
                <div>
                  <p className="text-base font-semibold text-[#0F1115]">
                    {selectedMatch.playerB.displayName}
                  </p>
                  <p className="text-xs text-[#525866]">
                    {selectedMatch.playerB.efootballUsername}
                  </p>
                </div>
                <span className="font-mono-tabular text-2xl font-bold text-[#0F1115]">
                  {selectedMatch.scoreB ?? '-'}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-4 border-t border-[#DDD9CE] pt-4 text-sm">
                <div>
                  <dt className="text-xs text-[#525866]">Status Pertandingan</dt>
                  <dd className="mt-0.5 font-semibold text-[#0F1115]">
                    {getMatchStatusLabel(selectedMatch)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#525866]">
                    {selectedMatch.remainingSeconds !== undefined
                      ? getTimerStageLabel(selectedMatch.currentStage)
                      : 'Babak'}
                  </dt>
                  <dd className="font-mono-tabular mt-0.5 font-semibold text-[#DC2626]">
                    {selectedMatch.remainingSeconds !== undefined
                      ? formatCountdown(selectedMatch.remainingSeconds)
                      : selectedMatch.roundName}
                  </dd>
                </div>
              </dl>

              {selectedMatch.resultNotes && (
                <p className="border-t border-[#DDD9CE] pt-3 text-xs text-[#525866]">
                  Catatan panitia: {selectedMatch.resultNotes}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
