import { Clock } from 'lucide-react';
import type { BracketMatch } from '../types/tournament';
import { getTimerStageLabel } from '../utils/realtime';
import { formatCountdown } from '../utils/tournament';

interface LiveMatchCardProps {
  match: BracketMatch;
  onSelect?: (match: BracketMatch) => void;
}

export function LiveMatchCard({ match, onSelect }: LiveMatchCardProps) {
  const isLive = match.status === 'Live';
  const isPrep = match.status === 'Preparation';
  const isWaiting = match.status === 'Waiting';
  const isAwaitingResult = match.status === 'AwaitingResult';
  const isCompleted = match.status === 'Completed';
  const hasWinnerA = match.winnerId && match.winnerId === match.playerA.participantId;
  const hasWinnerB = match.winnerId && match.winnerId === match.playerB.participantId;

  const statusText = isLive
    ? 'LIVE SEKARANG'
    : isPrep
      ? 'PERSIAPAN'
      : isWaiting
        ? 'CHECK-IN'
        : isAwaitingResult
          ? 'VERIFIKASI SKOR'
          : isCompleted
            ? match.isWalkover
              ? 'SELESAI · WO'
              : 'SKOR AKHIR'
            : match.status === 'Bye'
              ? 'LOLOS BYE'
              : 'TERJADWAL';

  const statusTextColor = isLive
    ? 'text-[#E11D48]'
    : isPrep || isWaiting
      ? 'text-[#15803D]'
      : isAwaitingResult
        ? 'text-[#B45309]'
        : isCompleted
          ? 'text-[#0B0D0F]'
          : 'text-[#525A65]';

  const cardBorder = isLive
    ? 'border-[#E11D48]'
    : isPrep || isWaiting
      ? 'border-[#15803D]/60'
      : 'border-[#E2E6DF] hover:border-[#0B0D0F]';

  const content = (
    <div
      className={`flex flex-col gap-4 rounded-2xl border bg-white p-5 text-left transition-colors ${cardBorder}`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#E2E6DF] pb-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[#525A65]">
          <span className="font-mono-tabular font-bold text-[#0B0D0F]">
            {match.matchCode || match.id}
          </span>
          <span aria-hidden="true">·</span>
          <span>{match.roundName}</span>
        </div>

        <span className={`text-xs font-bold tracking-wider ${statusTextColor}`}>
          {statusText}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <div
          className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ${
            hasWinnerA ? 'bg-[#ECFDF3]' : 'bg-[#F4F5F2]'
          }`}
        >
          <div className="min-w-0">
            <p
              className={`truncate text-base font-semibold ${
                hasWinnerB
                  ? 'text-[#525A65] line-through decoration-[#525A65]/50'
                  : 'text-[#0B0D0F]'
              }`}
            >
              {match.playerA.seed ? `#${match.playerA.seed} ` : ''}
              {match.playerA.displayName}
            </p>
            <p className="truncate text-xs text-[#525A65]">
              {match.playerA.efootballUsername}
              {match.playerA.clubName ? ` · ${match.playerA.clubName}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {hasWinnerA && (
              <span className="text-xs font-bold tracking-wide text-[#15803D]">MENANG</span>
            )}
            <span
              className={`font-mono-tabular min-w-[2rem] text-right text-xl font-bold ${
                hasWinnerA ? 'text-[#15803D]' : 'text-[#0B0D0F]'
              }`}
            >
              {match.scoreA !== null ? match.scoreA : '-'}
            </span>
          </div>
        </div>

        <div
          className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ${
            hasWinnerB ? 'bg-[#ECFDF3]' : 'bg-[#F4F5F2]'
          }`}
        >
          <div className="min-w-0">
            <p
              className={`truncate text-base font-semibold ${
                hasWinnerA
                  ? 'text-[#525A65] line-through decoration-[#525A65]/50'
                  : 'text-[#0B0D0F]'
              }`}
            >
              {match.playerB.seed ? `#${match.playerB.seed} ` : ''}
              {match.playerB.displayName}
            </p>
            <p className="truncate text-xs text-[#525A65]">
              {match.playerB.efootballUsername}
              {match.playerB.clubName ? ` · ${match.playerB.clubName}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {hasWinnerB && (
              <span className="text-xs font-bold tracking-wide text-[#15803D]">MENANG</span>
            )}
            <span
              className={`font-mono-tabular min-w-[2rem] text-right text-xl font-bold ${
                hasWinnerB ? 'text-[#15803D]' : 'text-[#0B0D0F]'
              }`}
            >
              {match.scoreB !== null ? match.scoreB : '-'}
            </span>
          </div>
        </div>
      </div>

      {(match.remainingSeconds !== undefined ||
        (match.penaltyA !== undefined && match.penaltyA !== null) ||
        match.resultNotes) && (
        <div className="flex items-center justify-between gap-2 border-t border-[#E2E6DF] pt-3 text-xs text-[#525A65]">
          {match.remainingSeconds !== undefined ? (
            <div className="flex items-center gap-1.5 font-medium text-[#0B0D0F]">
              <Clock className="h-3.5 w-3.5 text-[#E11D48]" />
              <span>
                {getTimerStageLabel(match.currentStage)}
                {match.timerStatus === 'paused' ? ' · Dijeda' : ''}
              </span>
            </div>
          ) : match.penaltyA !== undefined && match.penaltyA !== null ? (
            <span>Adu Penalti</span>
          ) : (
            <span className="truncate">{match.resultNotes}</span>
          )}

          {match.remainingSeconds !== undefined ? (
            <span className="font-mono-tabular text-sm font-bold text-[#E11D48]">
              {formatCountdown(match.remainingSeconds)}
            </span>
          ) : match.penaltyA !== undefined && match.penaltyA !== null ? (
            <span className="font-mono-tabular font-bold text-[#15803D]">
              PEN {match.penaltyA} - {match.penaltyB}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );

  if (onSelect) {
    return (
      <button
        type="button"
        onClick={() => onSelect(match)}
        className="w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B0D0F]"
      >
        {content}
      </button>
    );
  }

  return content;
}
