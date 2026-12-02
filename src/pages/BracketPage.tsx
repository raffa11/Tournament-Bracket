import { GitBranch, Minus, Plus, RotateCcw, Trophy, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BracketMatch,
  Participant,
  PublicPage,
  TournamentConfig,
} from '../types/tournament';
import { generateSingleEliminationBracket } from '../utils/bracket';
import {
  deriveChampionSummary,
  getMatchStatusLabel,
  getTimerStageLabel,
} from '../utils/realtime';
import {
  BRACKET_SIZE_PRESETS,
  formatCountdown,
  normalizeBracketPreset,
  type BracketCapacityPreset,
} from '../utils/tournament';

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
  const activeTournamentPreset = normalizeBracketPreset(config?.maxParticipants);
  const [selectedPreset, setSelectedPreset] = useState<BracketCapacityPreset>(
    activeTournamentPreset
  );
  const userToggledPresetRef = useRef(false);
  const [zoom, setZoom] = useState(1);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!userToggledPresetRef.current) {
      setSelectedPreset(activeTournamentPreset);
    }
  }, [activeTournamentPreset]);

  const persistedCapacity = useMemo(() => {
    const round0Matches = matches.filter((m) => m.roundIndex === 0);
    return round0Matches.length * 2;
  }, [matches]);

  const isViewingPersistedBracket =
    matches.length > 0 && persistedCapacity === selectedPreset;

  const displayedMatches = useMemo(() => {
    if (isViewingPersistedBracket) {
      return matches;
    }
    return generateSingleEliminationBracket(participants, {
      targetCapacity: selectedPreset,
      tournamentStartAt: config?.tournamentStartAt,
      timezone: config?.timezone,
    }).matches;
  }, [
    config?.timezone,
    config?.tournamentStartAt,
    isViewingPersistedBracket,
    matches,
    participants,
    selectedPreset,
  ]);

  const selectedMatch = selectedMatchId
    ? displayedMatches.find((m) => m.id === selectedMatchId) || null
    : null;

  const championSummary = deriveChampionSummary(
    { championId: config?.championId ?? null },
    participants,
    matches
  );

  const uniqueRoundIndexes = Array.from(
    new Set(displayedMatches.map((m) => m.roundIndex))
  ).sort((a, b) => a - b);

  const rounds = uniqueRoundIndexes.map((idx) => {
    const roundMatches = displayedMatches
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
      <div className="flex flex-col gap-4 border-b border-[#E2E6DF] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-bold tracking-widest text-[#15803D]">
            BAGAN SISTEM GUGUR (SINGLE ELIMINATION)
          </p>
          <h1 className="font-display mt-1 text-4xl font-extrabold tracking-tight text-[#0B0D0F]">
            Bracket Turnamen
          </h1>
          <p className="mt-1 text-sm text-[#525A65]">
            Struktur bagan disiapkan lengkap sejak awal untuk kategori 8, 16, dan 32
            peserta hingga Grand Final.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Pilih ukuran bagan turnamen"
            className="flex flex-wrap items-center gap-1 rounded-full border border-[#E2E6DF] bg-white p-1"
          >
            {BRACKET_SIZE_PRESETS.map((preset) => {
              const selected = selectedPreset === preset;
              const isTournamentActive = activeTournamentPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    userToggledPresetRef.current = true;
                    setSelectedPreset(preset);
                    setSelectedMatchId(null);
                  }}
                  aria-pressed={selected}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    selected
                      ? 'bg-[#0B0D0F] text-[#C4F135]'
                      : 'text-[#525A65] hover:text-[#0B0D0F]'
                  }`}
                >
                  <span>{preset} Peserta</span>
                  {isTournamentActive && (
                    <span
                      className={`text-[10px] font-extrabold ${
                        selected ? 'text-white/80' : 'text-[#15803D]'
                      }`}
                    >
                      · Aktif
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {displayedMatches.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleZoomOut}
                aria-label="Perkecil tampilan bracket"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E2E6DF] bg-white text-[#0B0D0F] transition-colors hover:border-[#0B0D0F]"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="font-mono-tabular min-w-[3.5rem] text-center text-xs font-semibold text-[#0B0D0F]">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                aria-label="Perbesar tampilan bracket"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E2E6DF] bg-white text-[#0B0D0F] transition-colors hover:border-[#0B0D0F]"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleResetZoom}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#E2E6DF] bg-white px-4 text-xs font-semibold text-[#525A65] transition-colors hover:border-[#0B0D0F] hover:text-[#0B0D0F]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Info strip for selected 8 / 16 / 32 bracket branch */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2E6DF] bg-white px-4 py-3 text-xs text-[#525A65]">
        <p>
          <strong className="text-[#0B0D0F]">
            Struktur {selectedPreset} Peserta ({rounds.length} Babak ·{' '}
            {displayedMatches.length} Laga):
          </strong>{' '}
          {rounds.map((r) => r.roundName).join(' → ')}
        </p>
        {selectedPreset !== activeTournamentPreset ? (
          <span className="font-semibold text-[#B45309]">
            Pratinjau cabang {selectedPreset} peserta · Turnamen aktif saat ini:{' '}
            {activeTournamentPreset} peserta
          </span>
        ) : (
          <span className="font-semibold text-[#15803D]">
            Bagan aktif turnamen ({participants.filter((p) => p.status === 'Confirmed').length}/
            {activeTournamentPreset} peserta terkonfirmasi)
          </span>
        )}
      </div>

      {/* Real-Time Champion Banner inside Bracket View */}
      {championSummary.champion && (
        <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-[#C4F135]/40 bg-[#0B0D0F] p-5 text-white sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#C4F135] text-[#0B0D0F]">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-widest text-[#C4F135]">
                JUARA TURNAMEN RESMI
              </p>
              <p className="font-display text-2xl font-extrabold text-white">
                {championSummary.champion.fullName}{' '}
                <span className="text-sm font-normal text-white/70">
                  ({championSummary.champion.efootballUsername})
                </span>
              </p>
              {championSummary.finalScoreLabel && (
                <p className="text-xs font-medium text-white/70">
                  Skor Grand Final: {championSummary.finalScoreLabel}
                </p>
              )}
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('champion')}
              className="inline-flex min-h-10 items-center justify-center rounded-full bg-[#C4F135] px-5 py-2 text-xs font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
            >
              Lihat Halaman Juara
            </button>
          )}
        </div>
      )}

      {/* Empty State when bracket has not been generated yet */}
      {displayedMatches.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-[#E2E6DF] bg-white px-6 py-16 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B0D0F] text-[#C4F135]">
            <GitBranch className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-4 text-3xl font-extrabold text-[#0B0D0F]">
            Bracket Belum Dibuat
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#525A65]">
            Bagan pertandingan masih kosong karena proses pendaftaran dan verifikasi
            peserta sedang berlangsung. Bagan akan muncul di sini setelah panitia
            melakukan pengundian bracket.
          </p>
          {onNavigate && (
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex min-h-11 items-center rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
              >
                Daftar Turnamen
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rules')}
                className="inline-flex min-h-11 items-center rounded-full border border-[#0B0D0F] bg-white px-6 py-2.5 text-sm font-semibold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white"
              >
                Baca Peraturan
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Unboxed Legend Strip */}
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#525A65]">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#E11D48]" />
              <span>Pertandingan Berlangsung</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#15803D]" />
              <span>Pemenang / Check-In</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#E2E6DF]" />
              <span>Terjadwal / Selesai</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular font-bold text-[#0B0D0F]">BYE</span>
              <span>Lolos Otomatis</span>
            </div>
          </div>

          {/* Horizontal Interactive Bracket Canvas */}
          <div
            ref={scrollRef}
            className="bracket-scroll mt-6 overflow-x-auto rounded-3xl border border-[#E2E6DF] bg-white p-6"
          >
            <div
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
                minWidth:
                  rounds.length <= 2
                    ? '680px'
                    : rounds.length === 3
                      ? '920px'
                      : rounds.length === 4
                        ? '1140px'
                        : '1160px',
              }}
              className="transition-transform duration-150"
            >
              <div
                className={`mb-6 grid ${rounds.length >= 5 ? 'gap-6' : 'gap-10'}`}
                style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))` }}
              >
                {rounds.map((round) => (
                  <div key={round.roundName} className="border-b-2 border-[#0B0D0F] pb-2.5">
                    <h2 className="font-display text-xl font-extrabold tracking-tight text-[#0B0D0F]">
                      {round.roundName}
                    </h2>
                    <p className="text-xs font-medium text-[#525A65]">
                      {round.matches.length} Pertandingan
                    </p>
                  </div>
                ))}
              </div>

              <div
                className={`grid ${rounds.length >= 5 ? 'gap-6' : 'gap-10'}`}
                style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))` }}
              >
                {rounds.map((round, rIdx) => {
                  const isLastRound = rIdx === rounds.length - 1;
                  const isFiveRounds = rounds.length >= 5;
                  return (
                    <div
                      key={round.roundName}
                      className="grid"
                      style={{
                        gridTemplateRows: `repeat(${round.matches.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {round.matches.map((match, mIdx) => {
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
                          ? 'border-[#E11D48]'
                          : isWaiting
                            ? 'border-[#15803D]'
                            : 'border-[#E2E6DF] hover:border-[#0B0D0F]';

                        return (
                          <div key={match.id} className="relative flex items-center py-2">
                            {rIdx > 0 && (
                              <span
                                aria-hidden="true"
                                data-connector="incoming"
                                className={`pointer-events-none absolute top-1/2 h-[1.5px] -translate-y-1/2 bg-[#949D8F] ${
                                  isFiveRounds
                                    ? '-left-[13px] w-[13px]'
                                    : '-left-[21px] w-[21px]'
                                }`}
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => setSelectedMatchId(match.id)}
                              aria-label={`Lihat Detail Pertandingan ${match.matchCode || match.id}: ${match.playerA.displayName} melawan ${match.playerB.displayName}`}
                              className={`group flex w-full flex-col rounded-2xl border bg-white p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B0D0F] ${borderClass}`}
                            >
                              <div className="mb-2 flex items-center justify-between text-[11px] text-[#525A65]">
                                <span className="font-mono-tabular font-bold text-[#0B0D0F]">
                                  {match.matchCode ||
                                    `M-${String(match.matchNumber).padStart(2, '0')}`}
                                </span>
                                <span
                                  className={
                                    isLive
                                      ? 'font-mono-tabular font-bold text-[#E11D48]'
                                      : isWaiting
                                        ? 'font-mono-tabular font-bold text-[#15803D]'
                                        : isCompleted
                                          ? 'font-bold text-[#0B0D0F]'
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
                                className={`flex items-center justify-between gap-2 rounded-t-xl px-2.5 py-2 ${
                                  winA ? 'bg-[#ECFDF3]' : 'bg-[#F4F5F2]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p
                                    className={`truncate text-sm font-semibold ${
                                      match.playerA.isBye || !match.playerA.participantId
                                        ? 'text-[#525A65] italic'
                                        : winB
                                          ? 'text-[#525A65]/70 line-through'
                                          : winA
                                            ? 'text-[#15803D]'
                                            : 'text-[#0B0D0F]'
                                    }`}
                                  >
                                    {match.playerA.seed ? (
                                      <span className="font-mono-tabular mr-1.5 text-xs font-bold text-[#525A65]">
                                        #{match.playerA.seed}
                                      </span>
                                    ) : null}
                                    {match.playerA.displayName}
                                  </p>
                                </div>
                                <span
                                  className={`font-mono-tabular text-sm font-bold ${
                                    winA ? 'text-[#15803D]' : 'text-[#0B0D0F]'
                                  }`}
                                >
                                  {match.scoreA !== null ? match.scoreA : '-'}
                                </span>
                              </div>

                              <div className="my-0.5 border-t border-[#E2E6DF]" />

                              <div
                                className={`flex items-center justify-between gap-2 rounded-b-xl px-2.5 py-2 ${
                                  winB ? 'bg-[#ECFDF3]' : 'bg-[#F4F5F2]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p
                                    className={`truncate text-sm font-semibold ${
                                      match.playerB.isBye || !match.playerB.participantId
                                        ? 'text-[#525A65] italic'
                                        : winA
                                          ? 'text-[#525A65]/70 line-through'
                                          : winB
                                            ? 'text-[#15803D]'
                                            : 'text-[#0B0D0F]'
                                    }`}
                                  >
                                    {match.playerB.seed ? (
                                      <span className="font-mono-tabular mr-1.5 text-xs font-bold text-[#525A65]">
                                        #{match.playerB.seed}
                                      </span>
                                    ) : null}
                                    {match.playerB.displayName}
                                  </p>
                                </div>
                                <span
                                  className={`font-mono-tabular text-sm font-bold ${
                                    winB ? 'text-[#15803D]' : 'text-[#0B0D0F]'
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
                                  data-connector="outgoing"
                                  className={`pointer-events-none absolute top-1/2 h-[1.5px] -translate-y-1/2 bg-[#949D8F] ${
                                    isFiveRounds
                                      ? '-right-[13px] w-[13px]'
                                      : '-right-[21px] w-[21px]'
                                  }`}
                                />
                                {mIdx % 2 === 0 && round.matches[mIdx + 1] && (
                                  <span
                                    aria-hidden="true"
                                    data-connector="vertical"
                                    className={`pointer-events-none absolute top-[calc(50%-0.75px)] h-[calc(100%+1.5px)] w-[1.5px] bg-[#949D8F] ${
                                      isFiveRounds ? '-right-[12.75px]' : '-right-[20.75px]'
                                    }`}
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
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B0D0F]/65 p-4 backdrop-blur-xs sm:items-center"
        >
          <div className="w-full max-w-lg rounded-3xl border border-[#E2E6DF] bg-white p-6 text-[#0B0D0F]">
            <div className="flex items-start justify-between border-b border-[#E2E6DF] pb-4">
              <div>
                <p className="text-xs font-bold tracking-widest text-[#15803D]">
                  {selectedMatch.roundName.toUpperCase()} ·{' '}
                  {selectedMatch.matchCode || selectedMatch.id}
                </p>
                <h3 className="font-display mt-1 text-2xl font-extrabold text-[#0B0D0F]">
                  Detail Pertandingan
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatchId(null)}
                aria-label="Tutup detail pertandingan"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E2E6DF] bg-[#F4F5F2] text-[#525A65] hover:border-[#0B0D0F] hover:text-[#0B0D0F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3.5">
              <div
                className={`flex items-center justify-between rounded-2xl border p-4 ${
                  selectedMatch.winnerId === selectedMatch.playerA.participantId
                    ? 'border-[#15803D]/50 bg-[#ECFDF3]'
                    : 'border-[#E2E6DF] bg-[#F4F5F2]'
                }`}
              >
                <div>
                  <p className="text-base font-semibold text-[#0B0D0F]">
                    {selectedMatch.playerA.displayName}
                  </p>
                  <p className="text-xs text-[#525A65]">
                    {selectedMatch.playerA.efootballUsername}
                  </p>
                </div>
                <span className="font-mono-tabular text-2xl font-bold text-[#0B0D0F]">
                  {selectedMatch.scoreA ?? '-'}
                </span>
              </div>

              <div
                className={`flex items-center justify-between rounded-2xl border p-4 ${
                  selectedMatch.winnerId === selectedMatch.playerB.participantId
                    ? 'border-[#15803D]/50 bg-[#ECFDF3]'
                    : 'border-[#E2E6DF] bg-[#F4F5F2]'
                }`}
              >
                <div>
                  <p className="text-base font-semibold text-[#0B0D0F]">
                    {selectedMatch.playerB.displayName}
                  </p>
                  <p className="text-xs text-[#525A65]">
                    {selectedMatch.playerB.efootballUsername}
                  </p>
                </div>
                <span className="font-mono-tabular text-2xl font-bold text-[#0B0D0F]">
                  {selectedMatch.scoreB ?? '-'}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-4 border-t border-[#E2E6DF] pt-4 text-sm">
                <div>
                  <dt className="text-xs text-[#525A65]">Status Pertandingan</dt>
                  <dd className="mt-0.5 font-semibold text-[#0B0D0F]">
                    {getMatchStatusLabel(selectedMatch)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#525A65]">
                    {selectedMatch.remainingSeconds !== undefined
                      ? getTimerStageLabel(selectedMatch.currentStage)
                      : 'Babak'}
                  </dt>
                  <dd className="font-mono-tabular mt-0.5 font-semibold text-[#E11D48]">
                    {selectedMatch.remainingSeconds !== undefined
                      ? formatCountdown(selectedMatch.remainingSeconds)
                      : selectedMatch.roundName}
                  </dd>
                </div>
              </dl>

              {selectedMatch.resultNotes && (
                <p className="border-t border-[#E2E6DF] pt-3 text-xs text-[#525A65]">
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
