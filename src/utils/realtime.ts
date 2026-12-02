import type {
  BracketMatch,
  MatchStatus,
  Participant,
  TimerStage,
  TimerStageConfig,
  TournamentConfig,
} from '../types/tournament';

export const TIMER_STAGE_LABELS: Record<TimerStage, string> = {
  'Player Arrival': 'Check-In Kedatangan',
  'Match Preparation': 'Persiapan Laga',
  'Main Match': 'Pertandingan Utama',
  'First Extra Time': 'Extra Time 1',
  'Second Extra Time': 'Extra Time 2',
  'Penalty Preparation': 'Persiapan Penalti',
  'Match Transition': 'Transisi Babak',
};

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  Upcoming: 'Terjadwal',
  Waiting: 'Check-In Pemain',
  Preparation: 'Persiapan Laga',
  Live: 'Sedang Berlangsung',
  AwaitingResult: 'Menunggu Pengesahan Skor',
  Completed: 'Selesai',
  Bye: 'Lolos Otomatis (BYE)',
};

export function getTimerStageLabel(stage?: TimerStage): string {
  if (!stage) return 'Timer Pertandingan';
  return TIMER_STAGE_LABELS[stage] || stage;
}

export function getMatchStatusLabel(match: Pick<BracketMatch, 'status' | 'isWalkover'>): string {
  if (match.status === 'Completed' && match.isWalkover) {
    return 'Selesai · Walkover (WO)';
  }
  return MATCH_STATUS_LABELS[match.status] || match.status;
}

/**
 * Returns default duration (in seconds) for a timer stage from tournament settings.
 */
export function getStageDurationSeconds(
  stage: TimerStage,
  timers: TimerStageConfig
): number {
  const minutesMap: Record<TimerStage, number> = {
    'Player Arrival': timers.arrivalMinutes,
    'Match Preparation': timers.preparationMinutes,
    'Main Match': timers.mainMatchMinutes,
    'First Extra Time': timers.firstExtraTimeMinutes,
    'Second Extra Time': timers.secondExtraTimeMinutes,
    'Penalty Preparation': timers.penaltyPrepMinutes,
    'Match Transition': timers.transitionBufferMinutes,
  };
  const mins = minutesMap[stage] ?? 5;
  return Math.max(0, Math.round(mins * 60));
}

/**
 * Computes live countdown seconds anchored to server `timerEndsAt` when running,
 * avoiding cumulative client timer drift across tabs and devices.
 */
export function computeServerSyncedRemainingSeconds(
  match: Pick<
    BracketMatch,
    'remainingSeconds' | 'timerStatus' | 'timerEndsAt' | 'status'
  >,
  nowMs = Date.now()
): number | undefined {
  if (match.status === 'Completed' || match.status === 'Bye') {
    return undefined;
  }

  if (match.timerStatus === 'running' && match.timerEndsAt) {
    const endsAtMs = Date.parse(match.timerEndsAt);
    if (Number.isFinite(endsAtMs)) {
      return Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
    }
  }

  if (match.timerStatus === 'expired') {
    return 0;
  }

  if (typeof match.remainingSeconds === 'number' && Number.isFinite(match.remainingSeconds)) {
    return Math.max(0, Math.floor(match.remainingSeconds));
  }

  return undefined;
}

/**
 * Selects the highest-priority spotlight match for the public broadcast hero card.
 */
export function selectSpotlightMatch(matches: BracketMatch[]): BracketMatch | null {
  if (matches.length === 0) return null;

  const live = matches.find((m) => m.status === 'Live');
  if (live) return live;

  const awaiting = matches.find((m) => m.status === 'AwaitingResult');
  if (awaiting) return awaiting;

  const prep = matches.find((m) => m.status === 'Preparation');
  if (prep) return prep;

  const waiting = matches.find((m) => m.status === 'Waiting');
  if (waiting) return waiting;

  const readyUpcoming = matches.find(
    (m) =>
      m.status === 'Upcoming' &&
      Boolean(m.playerA.participantId) &&
      Boolean(m.playerB.participantId)
  );
  if (readyUpcoming) return readyUpcoming;

  const partialUpcoming = matches.find(
    (m) =>
      m.status === 'Upcoming' &&
      (Boolean(m.playerA.participantId) || Boolean(m.playerB.participantId))
  );
  if (partialUpcoming) return partialUpcoming;

  const latestCompleted = matches
    .filter((m) => m.status === 'Completed')
    .slice()
    .sort((a, b) => b.roundIndex - a.roundIndex || b.matchNumber - a.matchNumber)[0];
  if (latestCompleted) return latestCompleted;

  return null;
}

export interface ChampionSummary {
  champion: Participant | null;
  grandFinal: BracketMatch | null;
  finalScoreLabel: string | null;
  winningMatches: BracketMatch[];
}

/**
 * Derives the official tournament champion showcase details, Grand Final scoreline,
 * and knockout journey matches won by the champion.
 */
export function deriveChampionSummary(
  config: Pick<TournamentConfig, 'championId'>,
  participants: Participant[],
  matches: BracketMatch[]
): ChampionSummary {
  const maxRoundIndex =
    matches.length > 0 ? Math.max(...matches.map((m) => m.roundIndex)) : -1;
  const grandFinal =
    matches.find((m) => m.roundIndex === maxRoundIndex) ||
    matches.find((m) => m.roundName === 'Grand Final') ||
    null;

  const championId =
    config.championId ||
    (grandFinal?.status === 'Completed' ? grandFinal.winnerId : null);

  const champion = championId
    ? participants.find((p) => p.id === championId) || null
    : null;

  let finalScoreLabel: string | null = null;
  if (
    grandFinal &&
    grandFinal.status === 'Completed' &&
    grandFinal.scoreA !== null &&
    grandFinal.scoreB !== null
  ) {
    finalScoreLabel = `${grandFinal.scoreA} - ${grandFinal.scoreB}`;
    if (grandFinal.penaltyA !== null && grandFinal.penaltyA !== undefined) {
      finalScoreLabel += ` (PEN ${grandFinal.penaltyA} - ${grandFinal.penaltyB})`;
    } else if (grandFinal.isWalkover) {
      finalScoreLabel += ' (WO)';
    }
  }

  const winningMatches = championId
    ? matches
        .filter((m) => m.winnerId === championId && m.status === 'Completed')
        .slice()
        .sort((a, b) => a.roundIndex - b.roundIndex || a.matchNumber - b.matchNumber)
    : [];

  return {
    champion,
    grandFinal,
    finalScoreLabel,
    winningMatches,
  };
}

/**
 * Filters and orders completed matches for the public match history page.
 */
export function filterMatchHistory(
  matches: BracketMatch[],
  options?: {
    roundName?: string;
    query?: string;
  }
): BracketMatch[] {
  const roundFilter = options?.roundName && options.roundName !== 'Semua'
    ? options.roundName
    : null;
  const q = (options?.query || '').trim().toLowerCase();

  return matches
    .filter((m) => m.status === 'Completed')
    .filter((m) => {
      if (roundFilter && m.roundName !== roundFilter) return false;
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
    })
    .slice()
    .sort((a, b) => {
      if (a.confirmedAt && b.confirmedAt) {
        const diff = Date.parse(b.confirmedAt) - Date.parse(a.confirmedAt);
        if (Number.isFinite(diff) && diff !== 0) return diff;
      }
      return b.roundIndex - a.roundIndex || b.matchNumber - a.matchNumber;
    });
}

export interface MatchHistoryStats {
  completedCount: number;
  totalGoals: number;
  penaltyCount: number;
  walkoverCount: number;
}

export function computeMatchHistoryStats(matches: BracketMatch[]): MatchHistoryStats {
  const completed = matches.filter((m) => m.status === 'Completed');
  let totalGoals = 0;
  let penaltyCount = 0;
  let walkoverCount = 0;

  for (const m of completed) {
    totalGoals += (m.scoreA ?? 0) + (m.scoreB ?? 0);
    if (m.penaltyA !== null && m.penaltyA !== undefined) {
      penaltyCount += 1;
    }
    if (m.isWalkover) {
      walkoverCount += 1;
    }
  }

  return {
    completedCount: completed.length,
    totalGoals,
    penaltyCount,
    walkoverCount,
  };
}

/**
 * Coalesces burst Realtime Postgres events into a single refresh call so rapid multi-table
 * writes (e.g., match + match_participants + match_results) trigger one snapshot sync.
 */
export function createCoalescedScheduler(
  task: () => void,
  delayMs = 180
): {
  trigger: () => void;
  cancel: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | null = null;

  return {
    trigger: () => {
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        task();
      }, delayMs);
    },
    cancel: () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
