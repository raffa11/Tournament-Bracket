import {
  Award,
  CheckCircle2,
  Clock,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  Trophy,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MatchTimerControlAction } from '../lib/supabase';
import type {
  ActivityLogEntry,
  AdminMutationResult,
  BracketMatch,
  Participant,
  TimerStage,
} from '../types/tournament';
import type { MatchResultConfirmationInput } from '../utils/bracket';
import { getTimerStageLabel } from '../utils/realtime';
import { formatCountdown } from '../utils/tournament';
import { MatchResultModal } from './MatchResultModal';

interface AdminMatchControlPanelProps {
  matches: BracketMatch[];
  participants: Participant[];
  logs: ActivityLogEntry[];
  championId: string | null;
  onConfirmMatchResult: (
    input: MatchResultConfirmationInput
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onRevertMatchResult: (
    matchId: string
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onControlMatchTimer?: (
    match: BracketMatch,
    action: MatchTimerControlAction
  ) => Promise<AdminMutationResult> | AdminMutationResult;
}

type ControlFilter = 'Semua' | 'Berlangsung' | 'Siap' | 'Menunggu' | 'Selesai' | 'BYE';

const TIMER_STAGE_OPTIONS: { stage: TimerStage; shortLabel: string }[] = [
  { stage: 'Player Arrival', shortLabel: 'Check-In' },
  { stage: 'Match Preparation', shortLabel: 'Persiapan' },
  { stage: 'Main Match', shortLabel: 'Match Utama' },
  { stage: 'First Extra Time', shortLabel: 'Extra Time 1' },
  { stage: 'Second Extra Time', shortLabel: 'Extra Time 2' },
  { stage: 'Penalty Preparation', shortLabel: 'Penalti' },
];

export function AdminMatchControlPanel({
  matches,
  participants,
  logs,
  championId,
  onConfirmMatchResult,
  onRevertMatchResult,
  onControlMatchTimer,
}: AdminMatchControlPanelProps) {
  const [filter, setFilter] = useState<ControlFilter>('Semua');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [modalTarget, setModalTarget] = useState<{
    match: BracketMatch;
    initialMode: 'score' | 'walkover';
  } | null>(null);

  const champion = useMemo(
    () => (championId ? participants.find((p) => p.id === championId) || null : null),
    [championId, participants]
  );

  const stats = useMemo(() => {
    const liveCount = matches.filter(
      (m) =>
        m.status === 'Live' ||
        m.status === 'Waiting' ||
        m.status === 'Preparation' ||
        m.status === 'AwaitingResult'
    ).length;
    const readyCount = matches.filter(
      (m) =>
        m.status !== 'Completed' &&
        m.status !== 'Bye' &&
        Boolean(m.playerA.participantId) &&
        Boolean(m.playerB.participantId)
    ).length;
    const completedCount = matches.filter((m) => m.status === 'Completed').length;
    const woCount = matches.filter(
      (m) => m.status === 'Completed' && Boolean(m.isWalkover)
    ).length;
    const waitingCount = matches.filter(
      (m) =>
        m.status !== 'Completed' &&
        m.status !== 'Bye' &&
        (!m.playerA.participantId || !m.playerB.participantId)
    ).length;
    return {
      total: matches.length,
      liveCount,
      readyCount,
      completedCount,
      woCount,
      waitingCount,
    };
  }, [matches]);

  const filteredMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matches
      .slice()
      .sort((a, b) => a.roundIndex - b.roundIndex || a.matchNumber - b.matchNumber)
      .filter((m) => {
        const isLiveOrPrep =
          m.status === 'Live' ||
          m.status === 'Waiting' ||
          m.status === 'Preparation' ||
          m.status === 'AwaitingResult';
        const isReady =
          m.status !== 'Completed' &&
          m.status !== 'Bye' &&
          Boolean(m.playerA.participantId) &&
          Boolean(m.playerB.participantId);
        const isWaiting =
          m.status !== 'Completed' &&
          m.status !== 'Bye' &&
          (!m.playerA.participantId || !m.playerB.participantId);

        if (filter === 'Berlangsung' && !isLiveOrPrep) return false;
        if (filter === 'Siap' && !isReady) return false;
        if (filter === 'Menunggu' && !isWaiting) return false;
        if (filter === 'Selesai' && m.status !== 'Completed') return false;
        if (filter === 'BYE' && m.status !== 'Bye') return false;

        if (!q) return true;
        const code = (m.matchCode || `M-${String(m.matchNumber).padStart(2, '0')}`).toLowerCase();
        return (
          code.includes(q) ||
          m.roundName.toLowerCase().includes(q) ||
          m.playerA.displayName.toLowerCase().includes(q) ||
          m.playerB.displayName.toLowerCase().includes(q) ||
          m.playerA.efootballUsername.toLowerCase().includes(q) ||
          m.playerB.efootballUsername.toLowerCase().includes(q)
        );
      });
  }, [filter, matches, query]);

  const matchLogs = useMemo(
    () => logs.filter((l) => l.category === 'Match').slice(0, 8),
    [logs]
  );

  const downstreamHasResult = (match: BracketMatch): boolean => {
    if (!match.nextMatchId) return false;
    const next = matches.find((m) => m.id === match.nextMatchId);
    if (!next) return false;
    return (
      next.status === 'Completed' ||
      next.status === 'Live' ||
      next.status === 'AwaitingResult'
    );
  };

  const handleConfirm = async (input: MatchResultConfirmationInput) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await onConfirmMatchResult(input);
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: res.error || 'Gagal mengonfirmasi hasil pertandingan.',
        });
        return;
      }
      const target = matches.find((m) => m.id === input.matchId);
      const code = target?.matchCode || input.matchId;
      setNotice({
        type: 'success',
        message:
          target?.status === 'Completed'
            ? `Hasil pertandingan ${code} berhasil dikoreksi dan bracket diperbarui otomatis.`
            : `Hasil pertandingan ${code} dikonfirmasi. Pemenang melaju otomatis ke babak berikutnya.`,
      });
      setModalTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleRevert = async (matchId: string) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await onRevertMatchResult(matchId);
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: res.error || 'Gagal membatalkan hasil pertandingan.',
        });
        return;
      }
      const target = matches.find((m) => m.id === matchId);
      const code = target?.matchCode || matchId;
      setNotice({
        type: 'success',
        message: `Hasil pertandingan ${code} dibatalkan dan slot babak lanjutan direset.`,
      });
      setModalTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleTimerControl = async (
    match: BracketMatch,
    action: MatchTimerControlAction
  ) => {
    if (!onControlMatchTimer || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await onControlMatchTimer(match, action);
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: res.error || 'Gagal memperbarui timer pertandingan.',
        });
        return;
      }
      const code = match.matchCode || `M-${String(match.matchNumber).padStart(2, '0')}`;
      setNotice({
        type: 'success',
        message:
          action.type === 'reset'
            ? `Timer ${code} direset.`
            : action.type === 'pause'
              ? `Timer ${code} dijeda.`
              : `Timer live ${code} diperbarui dan disiarkan ke penonton.`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold tracking-widest text-[#DC2626]">
          HASIL PERTANDINGAN & PROGRES TURNAMEN
        </p>
        <h2 className="font-display mt-1 text-3xl font-bold text-[#0F1115] uppercase">
          Pusat Kontrol Pertandingan & Skor
        </h2>
        <p className="mt-1 text-sm text-[#525866]">
          Input skor pertandingan, sahkan pemenang atau Walkover (WO), dan koreksi hasil
          laga. Bracket, eliminasi pemain, dan penentuan juara otomatis diperbarui.
        </p>
      </div>

      {/* Champion Banner */}
      {champion && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#15803D]/40 bg-[#ECFDF3]/60 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#15803D]/30 bg-white text-[#15803D]">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-widest text-[#15803D]">
                JUARA TURNAMEN RESMI
              </p>
              <p className="font-display text-2xl font-bold text-[#0F1115] uppercase">
                {champion.fullName}{' '}
                <span className="text-sm font-normal normal-case text-[#525866]">
                  ({champion.efootballUsername})
                </span>
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-[#15803D]">
            Grand Final Selesai
          </span>
        </div>
      )}

      {/* Feedback Banner */}
      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
            notice.type === 'error'
              ? 'border-[#DC2626]/40 bg-[#FEF2F2] text-[#991B1B]'
              : 'border-[#15803D]/40 bg-[#ECFDF3] text-[#15803D]'
          }`}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup notifikasi kontrol pertandingan"
            className="text-[#525866] hover:text-[#0F1115]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4 Summary Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
          <p className="text-xs font-medium text-[#525866]">Siap Input Hasil</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#DC2626]">
            {stats.readyCount} Laga
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
          <p className="text-xs font-medium text-[#525866]">Hasil Dikonfirmasi</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#15803D]">
            {stats.completedCount} Laga
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
          <p className="text-xs font-medium text-[#525866]">Menunggu Lawan</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#0F1115]">
            {stats.waitingCount} Laga
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
          <p className="text-xs font-medium text-[#525866]">Keputusan Walkover (WO)</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#B45309]">
            {stats.woCount} Laga
          </p>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#525866]"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Cari pertandingan atau pemain"
            placeholder="Cari kode laga, babak, atau nama pemain..."
            className="w-full rounded-lg border border-[#DDD9CE] bg-white py-2 pr-9 pl-10 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Hapus pencarian pertandingan"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#525866] hover:text-[#0F1115]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter laga admin"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DDD9CE] bg-white p-1"
        >
          {(
            [
              { id: 'Semua', label: `Semua (${stats.total})` },
              { id: 'Berlangsung', label: `Live (${stats.liveCount})` },
              { id: 'Siap', label: `Siap (${stats.readyCount})` },
              { id: 'Menunggu', label: `Menunggu (${stats.waitingCount})` },
              { id: 'Selesai', label: `Selesai (${stats.completedCount})` },
              { id: 'BYE', label: 'BYE' },
            ] as { id: ControlFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                filter === tab.id
                  ? 'bg-[#DC2626] text-white'
                  : 'text-[#525866] hover:text-[#0F1115]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Matches Grid */}
      {matches.length === 0 ? (
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-12 text-center">
          <p className="text-base font-semibold text-[#0F1115]">
            Belum Ada Pertandingan untuk Dikontrol
          </p>
          <p className="mt-1 text-sm text-[#525866]">
            Konfirmasi minimal 1–2 peserta terlebih dahulu agar bagan pertandingan terbentuk
            secara otomatis.
          </p>
        </div>
      ) : filteredMatches.length === 0 ? (
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#0F1115]">
            Tidak Ada Pertandingan yang Cocok
          </p>
          <p className="mt-1 text-xs text-[#525866]">
            Ubah filter atau kata kunci pencarian Anda.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {filteredMatches.map((m) => {
            const code = m.matchCode || `M-${String(m.matchNumber).padStart(2, '0')}`;
            const isBye = m.status === 'Bye';
            const isCompleted = m.status === 'Completed';
            const canRecordResult =
              !isBye &&
              Boolean(m.playerA.participantId) &&
              Boolean(m.playerB.participantId);
            const winA = Boolean(m.winnerId && m.winnerId === m.playerA.participantId);
            const winB = Boolean(m.winnerId && m.winnerId === m.playerB.participantId);

            return (
              <div
                key={m.id}
                className={`flex flex-col justify-between rounded-xl border bg-white p-5 ${
                  isCompleted ? 'border-[#15803D]/40' : 'border-[#DDD9CE]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-[#DDD9CE] pb-3">
                    <span className="text-xs font-semibold text-[#525866]">
                      <strong className="font-mono-tabular text-[#DC2626]">{code}</strong>{' '}
                      · {m.roundName}
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        isCompleted
                          ? 'text-[#15803D]'
                          : canRecordResult
                            ? 'text-[#DC2626]'
                            : 'text-[#525866]'
                      }`}
                    >
                      {isBye
                        ? 'LOLOS BYE'
                        : isCompleted
                          ? m.isWalkover
                            ? 'SELESAI · WO'
                            : 'SELESAI'
                          : canRecordResult
                            ? 'SIAP DIMAIN'
                            : 'MENUNGGU LAWAN'}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    {/* Player A */}
                    <div
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 ${
                        winA
                          ? 'border-[#15803D]/50 bg-[#ECFDF3]'
                          : 'border-[#DDD9CE] bg-[#F7F6F1]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm font-semibold ${
                            winB
                              ? 'text-[#525866] line-through'
                              : !m.playerA.participantId
                                ? 'text-[#525866] italic'
                                : 'text-[#0F1115]'
                          }`}
                        >
                          {m.playerA.seed ? `#${m.playerA.seed} ` : ''}
                          {m.playerA.displayName}
                        </p>
                        <p className="truncate text-xs text-[#525866]">
                          {m.playerA.efootballUsername}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {winA && (
                          <span className="text-[11px] font-bold text-[#15803D]">
                            MENANG
                          </span>
                        )}
                        {winB && m.playerA.participantId && (
                          <span className="text-[11px] font-semibold text-[#DC2626]">
                            GUGUR
                          </span>
                        )}
                        <span
                          className={`font-mono-tabular min-w-[1.5rem] text-right text-lg font-bold ${
                            winA ? 'text-[#15803D]' : 'text-[#0F1115]'
                          }`}
                        >
                          {m.scoreA !== null ? m.scoreA : '-'}
                        </span>
                      </div>
                    </div>

                    {/* Player B */}
                    <div
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 ${
                        winB
                          ? 'border-[#15803D]/50 bg-[#ECFDF3]'
                          : 'border-[#DDD9CE] bg-[#F7F6F1]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm font-semibold ${
                            winA
                              ? 'text-[#525866] line-through'
                              : !m.playerB.participantId
                                ? 'text-[#525866] italic'
                                : 'text-[#0F1115]'
                          }`}
                        >
                          {m.playerB.seed ? `#${m.playerB.seed} ` : ''}
                          {m.playerB.displayName}
                        </p>
                        <p className="truncate text-xs text-[#525866]">
                          {m.playerB.efootballUsername}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {winB && (
                          <span className="text-[11px] font-bold text-[#15803D]">
                            MENANG
                          </span>
                        )}
                        {winA && m.playerB.participantId && (
                          <span className="text-[11px] font-semibold text-[#DC2626]">
                            GUGUR
                          </span>
                        )}
                        <span
                          className={`font-mono-tabular min-w-[1.5rem] text-right text-lg font-bold ${
                            winB ? 'text-[#15803D]' : 'text-[#0F1115]'
                          }`}
                        >
                          {m.scoreB !== null ? m.scoreB : '-'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {(m.penaltyA !== null && m.penaltyA !== undefined) || m.resultNotes ? (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#525866]">
                      {m.resultNotes ? (
                        <span className="truncate">Catatan: {m.resultNotes}</span>
                      ) : (
                        <span />
                      )}
                      {m.penaltyA !== null && m.penaltyA !== undefined && (
                        <span className="font-mono-tabular font-semibold text-[#15803D]">
                          PEN {m.penaltyA} - {m.penaltyB}
                        </span>
                      )}
                    </div>
                  ) : null}

                  {/* Live Match & Timer Controls for Ready / Active Matches */}
                  {onControlMatchTimer && canRecordResult && !isCompleted && (
                    <div className="mt-4 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F1115]">
                          <Clock className="h-3.5 w-3.5 text-[#DC2626]" />
                          <span>
                            {m.currentStage
                              ? getTimerStageLabel(m.currentStage)
                              : 'Timer Siaran Langsung'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular text-sm font-bold text-[#DC2626]">
                            {m.remainingSeconds !== undefined
                              ? formatCountdown(m.remainingSeconds)
                              : '00:00'}
                          </span>
                          {m.timerStatus === 'running' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleTimerControl(m, {
                                  type: 'pause',
                                  remainingSeconds: m.remainingSeconds ?? 0,
                                })
                              }
                              aria-label={`Jeda timer ${code}`}
                              className="inline-flex items-center gap-1 rounded border border-[#DDD9CE] bg-white px-2 py-1 text-[11px] font-semibold text-[#0F1115] hover:border-[#0F1115] disabled:opacity-50"
                            >
                              <Pause className="h-3 w-3" />
                              <span>Jeda</span>
                            </button>
                          ) : m.timerStatus === 'paused' && m.currentStage ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleTimerControl(m, {
                                  type: 'resume',
                                  stage: m.currentStage!,
                                  remainingSeconds: m.remainingSeconds ?? 60,
                                })
                              }
                              aria-label={`Lanjutkan timer ${code}`}
                              className="inline-flex items-center gap-1 rounded border border-[#15803D] bg-[#ECFDF3] px-2 py-1 text-[11px] font-semibold text-[#15803D] hover:bg-[#15803D] hover:text-white disabled:opacity-50"
                            >
                              <Play className="h-3 w-3" />
                              <span>Lanjut</span>
                            </button>
                          ) : null}
                          {m.currentStage && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleTimerControl(m, { type: 'reset' })}
                              aria-label={`Reset timer ${code}`}
                              className="inline-flex items-center gap-1 rounded border border-[#DDD9CE] bg-white px-2 py-1 text-[11px] font-semibold text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115] disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {TIMER_STAGE_OPTIONS.map((opt) => {
                          const isCurrent =
                            m.currentStage === opt.stage &&
                            m.timerStatus === 'running';
                          return (
                            <button
                              key={opt.stage}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleTimerControl(m, {
                                  type: 'start_stage',
                                  stage: opt.stage,
                                })
                              }
                              className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                isCurrent
                                  ? 'bg-[#DC2626] text-white'
                                  : 'border border-[#DDD9CE] bg-white text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]'
                              }`}
                            >
                              {opt.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#DDD9CE] pt-3.5">
                  {isBye ? (
                    <span className="text-xs text-[#525866]">
                      Pemenang otomatis lolos ke babak berikutnya (BYE).
                    </span>
                  ) : !canRecordResult ? (
                    <span className="text-xs text-[#525866]">
                      Menunggu kedua slot terisi pemain untuk menginput hasil.
                    </span>
                  ) : isCompleted ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>
                          {m.nextMatchId
                            ? 'Pemenang telah maju ke babak berikutnya'
                            : 'Juara turnamen ditetapkan'}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setModalTarget({
                            match: m,
                            initialMode: m.isWalkover ? 'walkover' : 'score',
                          })
                        }
                        aria-label={`Koreksi hasil ${code}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-1.5 text-xs font-semibold text-[#0F1115] transition-colors hover:border-[#0F1115] disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#DC2626]" />
                        <span>Koreksi Hasil</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setModalTarget({ match: m, initialMode: 'walkover' })
                        }
                        aria-label={`Walkover untuk ${code}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/40 bg-[#FEF3C7] px-3 py-1.5 text-xs font-semibold text-[#92400E] transition-colors hover:border-[#B45309] disabled:opacity-50"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>Walkover (WO)</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setModalTarget({ match: m, initialMode: 'score' })
                        }
                        aria-label={`Input hasil ${code}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-50"
                      >
                        <Award className="h-3.5 w-3.5" />
                        <span>Input & Konfirmasi Hasil</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Match Results Audit Log */}
      <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
        <div className="flex items-center justify-between border-b border-[#DDD9CE] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#0F1115]">
              Audit Log Hasil & Keputusan Laga
            </h3>
            <p className="text-xs text-[#525866]">
              Riwayat konfirmasi skor, kemenangan WO, koreksi hasil, dan penentuan juara.
            </p>
          </div>
          <span className="font-mono-tabular text-xs font-semibold text-[#525866]">
            {matchLogs.length} Catatan
          </span>
        </div>

        {matchLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#525866]">
            Belum ada catatan hasil pertandingan.
          </p>
        ) : (
          <div className="divide-y divide-[#DDD9CE]">
            {matchLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-xs font-medium text-[#0F1115]">{log.action}</p>
                  <p className="text-[11px] text-[#525866]">{log.actor}</p>
                </div>
                <span className="font-mono-tabular text-[11px] text-[#525866]">
                  {log.timestamp}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalTarget && (
        <MatchResultModal
          match={modalTarget.match}
          initialMode={modalTarget.initialMode}
          saving={busy}
          downstreamHasResult={downstreamHasResult(modalTarget.match)}
          onClose={() => setModalTarget(null)}
          onConfirm={handleConfirm}
          onRevert={handleRevert}
        />
      )}
    </div>
  );
}
