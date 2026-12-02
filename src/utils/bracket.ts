import type {
  BracketMatch,
  BracketPlayerSlot,
  Participant,
  TournamentConfig,
} from '../types/tournament';
import { computeBracketStructure, normalizeBracketPreset } from './tournament';

export interface GeneratedRoundPlan {
  roundIndex: number;
  roundName: string;
  matchCount: number;
}

export interface GeneratedBracketPlan {
  rounds: GeneratedRoundPlan[];
  matches: (BracketMatch & {
    matchCode: string;
    nextMatchSlot: 'A' | 'B' | null;
    scheduledAtIso: string | null;
  })[];
}

/**
 * Produces standard single-elimination tournament seeding order for any power-of-2 capacity.
 * Example (8): [1, 8, 4, 5, 2, 7, 3, 6]
 */
export function buildSeedOrder(bracketSize: number): number[] {
  let order = [1, 2];
  while (order.length < bracketSize) {
    const nextSum = order.length * 2 + 1;
    const next: number[] = [];
    for (const seed of order) {
      next.push(seed, nextSum - seed);
    }
    order = next;
  }
  return order;
}

/**
 * Sorts confirmed participants by explicit seed (ascending) then registration order (earliest first).
 */
export function sortConfirmedParticipants(participants: Participant[]): Participant[] {
  return participants
    .filter((p) => p.status === 'Confirmed')
    .slice()
    .sort((a, b) => {
      const seedA = a.seed ?? Number.MAX_SAFE_INTEGER;
      const seedB = b.seed ?? Number.MAX_SAFE_INTEGER;
      if (seedA !== seedB) return seedA - seedB;
      return new Date(a.registeredAt).getTime() - new Date(b.registeredAt).getTime();
    });
}

export interface BracketSlotRef {
  matchId: string;
  slot: 'A' | 'B';
}

export function participantToSlot(
  participant: Participant,
  fallbackSeed?: number
): BracketPlayerSlot {
  return {
    participantId: participant.id,
    displayName: participant.fullName,
    efootballUsername: participant.efootballUsername,
    clubName: participant.clubName,
    seed: participant.seed ?? fallbackSeed,
    isBye: false,
    arrivalState: 'Not Arrived',
  };
}

function toPlayerSlot(participant: Participant, fallbackSeed: number): BracketPlayerSlot {
  return participantToSlot(participant, fallbackSeed);
}

export function createByeSlot(): BracketPlayerSlot {
  return {
    participantId: null,
    displayName: 'BYE',
    efootballUsername: 'Lolos Otomatis',
    isBye: true,
  };
}

export function createWaitingOpponentSlot(
  label = 'Menunggu Pendaftar Baru'
): BracketPlayerSlot {
  return {
    participantId: null,
    displayName: label,
    efootballUsername: 'Slot Terbuka',
    isBye: false,
  };
}

function cloneMatches(matches: BracketMatch[]): BracketMatch[] {
  return matches.map((m) => ({
    ...m,
    playerA: { ...m.playerA },
    playerB: { ...m.playerB },
  }));
}

function getSlotValue(match: BracketMatch, slot: 'A' | 'B'): BracketPlayerSlot {
  return slot === 'A' ? match.playerA : match.playerB;
}

function setSlotValue(
  match: BracketMatch,
  slot: 'A' | 'B',
  value: BracketPlayerSlot
): void {
  if (slot === 'A') {
    match.playerA = value;
  } else {
    match.playerB = value;
  }
}

function getFeederPlaceholderForSlot(
  matches: BracketMatch[],
  targetMatchId: string,
  targetSlot: 'A' | 'B'
): string {
  const feeders = matches
    .filter((m) => m.nextMatchId === targetMatchId)
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const feeder =
    feeders.find((f) =>
      targetSlot === 'A' ? f.slotIndex % 2 === 0 : f.slotIndex % 2 === 1
    ) || null;

  if (feeder) {
    return `Pemenang ${feeder.matchCode || `M-${String(feeder.matchNumber).padStart(2, '0')}`}`;
  }
  return 'Menunggu Pendaftar Baru';
}

export function isMatchLockedForStructureEdit(match: BracketMatch): boolean {
  return (
    match.status === 'Live' ||
    match.status === 'AwaitingResult' ||
    match.status === 'Completed'
  );
}

/**
 * Reconciles BYE status and automatic advancement into next rounds after manual edits,
 * without clobbering manual placements in non-BYE matches.
 */
export function reconcileBracketByeAndStatuses(
  inputMatches: BracketMatch[],
  prevMatchesSnapshot?: BracketMatch[]
): BracketMatch[] {
  const matches = cloneMatches(inputMatches);
  const prevById = new Map<string, BracketMatch>();
  for (const pm of prevMatchesSnapshot || []) {
    prevById.set(pm.id, pm);
  }

  const byId = new Map<string, BracketMatch>();
  for (const m of matches) {
    byId.set(m.id, m);
  }

  const sorted = matches
    .slice()
    .sort((a, b) => a.roundIndex - b.roundIndex || a.slotIndex - b.slotIndex);

  for (const m of sorted) {
    if (isMatchLockedForStructureEdit(m)) continue;

    const prev = prevById.get(m.id);
    const hasA = Boolean(m.playerA.participantId);
    const hasB = Boolean(m.playerB.participantId);
    const byeA = Boolean(m.playerA.isBye);
    const byeB = Boolean(m.playerB.isBye);

    const nextMatch = m.nextMatchId ? byId.get(m.nextMatchId) : undefined;
    const nextSlot: 'A' | 'B' = m.slotIndex % 2 === 0 ? 'A' : 'B';

    if (hasA && byeB) {
      m.status = 'Bye';
      m.winnerId = m.playerA.participantId;
      if (nextMatch && !isMatchLockedForStructureEdit(nextMatch)) {
        setSlotValue(nextMatch, nextSlot, { ...m.playerA, arrivalState: 'Not Arrived' });
      }
    } else if (hasB && byeA) {
      m.status = 'Bye';
      m.winnerId = m.playerB.participantId;
      if (nextMatch && !isMatchLockedForStructureEdit(nextMatch)) {
        setSlotValue(nextMatch, nextSlot, { ...m.playerB, arrivalState: 'Not Arrived' });
      }
    } else {
      if (m.status === 'Bye') {
        m.status = 'Upcoming';
        m.winnerId = null;
      }
      if (
        prev?.status === 'Bye' &&
        prev.winnerId &&
        nextMatch &&
        !isMatchLockedForStructureEdit(nextMatch)
      ) {
        const currentNextVal = getSlotValue(nextMatch, nextSlot);
        if (currentNextVal.participantId === prev.winnerId) {
          const code = m.matchCode || `M-${String(m.matchNumber).padStart(2, '0')}`;
          setSlotValue(
            nextMatch,
            nextSlot,
            createWaitingOpponentSlot(`Pemenang ${code}`)
          );
        }
      }
    }
  }

  return matches;
}

/**
 * Assigns a participant from the pool into a specific match slot.
 * If the participant is already placed in another unlocked match in the same round,
 * their previous slot in that round is vacated cleanly so they cannot appear twice in one round.
 */
export function assignParticipantToMatchSlot(
  inputMatches: BracketMatch[],
  target: BracketSlotRef,
  participant: Participant
): BracketMatch[] {
  const matches = cloneMatches(inputMatches);
  const targetMatch = matches.find((m) => m.id === target.matchId);
  if (!targetMatch || isMatchLockedForStructureEdit(targetMatch)) {
    return inputMatches;
  }

  // Vacate any existing slot held by this participant in the same round
  for (const m of matches) {
    if (m.roundIndex !== targetMatch.roundIndex || isMatchLockedForStructureEdit(m)) {
      continue;
    }
    if (
      m.playerA.participantId === participant.id &&
      !(m.id === target.matchId && target.slot === 'A')
    ) {
      const placeholder = getFeederPlaceholderForSlot(matches, m.id, 'A');
      m.playerA = createWaitingOpponentSlot(placeholder);
    }
    if (
      m.playerB.participantId === participant.id &&
      !(m.id === target.matchId && target.slot === 'B')
    ) {
      const placeholder = getFeederPlaceholderForSlot(matches, m.id, 'B');
      m.playerB = createWaitingOpponentSlot(placeholder);
    }
  }

  setSlotValue(targetMatch, target.slot, participantToSlot(participant));
  return reconcileBracketByeAndStatuses(matches, inputMatches);
}

/**
 * Swaps two slots across the same match or two different matches.
 * Handles real participants, open slots, and BYE slots cleanly.
 */
export function swapMatchParticipantSlots(
  inputMatches: BracketMatch[],
  source: BracketSlotRef,
  target: BracketSlotRef
): BracketMatch[] {
  if (source.matchId === target.matchId && source.slot === target.slot) {
    return inputMatches;
  }

  const matches = cloneMatches(inputMatches);
  const sourceMatch = matches.find((m) => m.id === source.matchId);
  const targetMatch = matches.find((m) => m.id === target.matchId);

  if (
    !sourceMatch ||
    !targetMatch ||
    isMatchLockedForStructureEdit(sourceMatch) ||
    isMatchLockedForStructureEdit(targetMatch)
  ) {
    return inputMatches;
  }

  const sourceVal = getSlotValue(sourceMatch, source.slot);
  const targetVal = getSlotValue(targetMatch, target.slot);

  const normalizePlaceholder = (
    val: BracketPlayerSlot,
    destMatchId: string,
    destSlot: 'A' | 'B'
  ): BracketPlayerSlot => {
    if (val.participantId || val.isBye) return { ...val };
    return createWaitingOpponentSlot(
      getFeederPlaceholderForSlot(matches, destMatchId, destSlot)
    );
  };

  setSlotValue(
    sourceMatch,
    source.slot,
    normalizePlaceholder(targetVal, source.matchId, source.slot)
  );
  setSlotValue(
    targetMatch,
    target.slot,
    normalizePlaceholder(sourceVal, target.matchId, target.slot)
  );

  return reconcileBracketByeAndStatuses(matches, inputMatches);
}

/**
 * Clears a specific slot to an open waiting slot or sets it to BYE.
 */
export function clearMatchParticipantSlot(
  inputMatches: BracketMatch[],
  target: BracketSlotRef,
  mode: 'open' | 'bye' = 'open'
): BracketMatch[] {
  const matches = cloneMatches(inputMatches);
  const targetMatch = matches.find((m) => m.id === target.matchId);
  if (!targetMatch || isMatchLockedForStructureEdit(targetMatch)) {
    return inputMatches;
  }

  const nextVal =
    mode === 'bye'
      ? createByeSlot()
      : createWaitingOpponentSlot(
          getFeederPlaceholderForSlot(matches, target.matchId, target.slot)
        );
  setSlotValue(targetMatch, target.slot, nextVal);

  return reconcileBracketByeAndStatuses(matches, inputMatches);
}

export interface PairingSlotChoice {
  mode: 'participant' | 'bye' | 'open';
  participant?: Participant;
}

/**
 * Updates both slots of a match simultaneously (Edit Pairing modal).
 */
export function updateMatchPairingSlots(
  inputMatches: BracketMatch[],
  matchId: string,
  slotA: PairingSlotChoice,
  slotB: PairingSlotChoice
): BracketMatch[] {
  let working = cloneMatches(inputMatches);
  const targetMatch = working.find((m) => m.id === matchId);
  if (!targetMatch || isMatchLockedForStructureEdit(targetMatch)) {
    return inputMatches;
  }

  const applyChoice = (
    slot: 'A' | 'B',
    choice: PairingSlotChoice
  ) => {
    const matchObj = working.find((m) => m.id === matchId)!;
    if (choice.mode === 'participant' && choice.participant) {
      // Remove duplicate of this participant in the same round
      for (const m of working) {
        if (m.roundIndex !== matchObj.roundIndex || isMatchLockedForStructureEdit(m)) {
          continue;
        }
        if (
          m.playerA.participantId === choice.participant.id &&
          !(m.id === matchId && slot === 'A')
        ) {
          m.playerA = createWaitingOpponentSlot(
            getFeederPlaceholderForSlot(working, m.id, 'A')
          );
        }
        if (
          m.playerB.participantId === choice.participant.id &&
          !(m.id === matchId && slot === 'B')
        ) {
          m.playerB = createWaitingOpponentSlot(
            getFeederPlaceholderForSlot(working, m.id, 'B')
          );
        }
      }
      setSlotValue(matchObj, slot, participantToSlot(choice.participant));
    } else if (choice.mode === 'bye') {
      setSlotValue(matchObj, slot, createByeSlot());
    } else {
      setSlotValue(
        matchObj,
        slot,
        createWaitingOpponentSlot(getFeederPlaceholderForSlot(working, matchId, slot))
      );
    }
  };

  applyChoice('A', slotA);
  applyChoice('B', slotB);

  return reconcileBracketByeAndStatuses(working, inputMatches);
}

/**
 * Clears all participant placements across all bracket matches so admin can manually
 * drag-and-drop every participant from scratch.
 */
export function clearAllBracketMatchSlots(
  inputMatches: BracketMatch[]
): BracketMatch[] {
  const matches = cloneMatches(inputMatches);
  for (const m of matches) {
    m.playerA = createWaitingOpponentSlot(
      getFeederPlaceholderForSlot(matches, m.id, 'A')
    );
    m.playerB = createWaitingOpponentSlot(
      getFeederPlaceholderForSlot(matches, m.id, 'B')
    );
    m.scoreA = null;
    m.scoreB = null;
    m.penaltyA = null;
    m.penaltyB = null;
    m.isWalkover = false;
    m.resultNotes = null;
    m.winnerId = null;
    m.status = 'Upcoming';
  }
  return matches;
}

export interface MatchResultConfirmationInput {
  matchId: string;
  scoreA: number;
  scoreB: number;
  penaltyA?: number | null;
  penaltyB?: number | null;
  isWalkover?: boolean;
  walkoverWinnerSide?: 'A' | 'B';
  notes?: string;
}

export interface MatchProgressionOutcome {
  ok: boolean;
  error?: string;
  matches: BracketMatch[];
  eliminatedParticipantIds: Set<string>;
  championId: string | null;
  winnerId?: string;
  loserId?: string;
  affectedMatchIds: string[];
  revertedMatchIds: string[];
}

export function computeEliminatedParticipantIds(matches: BracketMatch[]): Set<string> {
  const eliminated = new Set<string>();
  for (const m of matches) {
    if (m.status === 'Completed' && m.winnerId) {
      if (m.playerA.participantId && m.playerA.participantId !== m.winnerId) {
        eliminated.add(m.playerA.participantId);
      }
      if (m.playerB.participantId && m.playerB.participantId !== m.winnerId) {
        eliminated.add(m.playerB.participantId);
      }
    }
  }
  const championId = computeTournamentChampionId(matches);
  if (championId) {
    eliminated.delete(championId);
  }
  return eliminated;
}

export function computeTournamentChampionId(matches: BracketMatch[]): string | null {
  if (matches.length === 0) return null;
  const maxRoundIndex = Math.max(...matches.map((m) => m.roundIndex));
  const finalMatches = matches.filter((m) => m.roundIndex === maxRoundIndex);
  if (finalMatches.length !== 1) return null;
  const grandFinal = finalMatches[0];
  if (grandFinal.status === 'Completed' && grandFinal.winnerId) {
    return grandFinal.winnerId;
  }
  return null;
}

function resetDownstreamChain(
  matches: BracketMatch[],
  fromMatch: BracketMatch,
  affectedMatchIds: Set<string>,
  revertedMatchIds: Set<string>
): void {
  const byId = new Map<string, BracketMatch>();
  for (const m of matches) {
    byId.set(m.id, m);
  }

  let current: BracketMatch | undefined = fromMatch;
  while (current && current.nextMatchId) {
    const nextMatch = byId.get(current.nextMatchId);
    if (!nextMatch) break;

    const nextSlot: 'A' | 'B' = current.slotIndex % 2 === 0 ? 'A' : 'B';
    const currentCode =
      current.matchCode || `M-${String(current.matchNumber).padStart(2, '0')}`;

    setSlotValue(
      nextMatch,
      nextSlot,
      createWaitingOpponentSlot(`Pemenang ${currentCode}`)
    );
    affectedMatchIds.add(nextMatch.id);

    const hadProgress =
      nextMatch.status === 'Completed' ||
      nextMatch.status === 'Live' ||
      nextMatch.status === 'AwaitingResult' ||
      nextMatch.status === 'Bye' ||
      Boolean(nextMatch.winnerId);

    if (hadProgress) {
      nextMatch.status = 'Upcoming';
      nextMatch.scoreA = null;
      nextMatch.scoreB = null;
      nextMatch.penaltyA = null;
      nextMatch.penaltyB = null;
      nextMatch.isWalkover = false;
      nextMatch.resultNotes = null;
      nextMatch.winnerId = null;
      nextMatch.remainingSeconds = undefined;
      nextMatch.currentStage = undefined;
      revertedMatchIds.add(nextMatch.id);
      current = nextMatch;
    } else {
      break;
    }
  }
}

/**
 * Confirms or corrects a match result (normal, penalty shootout, or walkover),
 * automatically advances the winner into the next round, reverts stale downstream
 * results if a correction changed the winner, and recomputes eliminations + champion.
 */
export function confirmMatchResultInBracket(
  inputMatches: BracketMatch[],
  input: MatchResultConfirmationInput
): MatchProgressionOutcome {
  const matches = cloneMatches(inputMatches);
  const targetMatch = matches.find((m) => m.id === input.matchId);

  if (!targetMatch) {
    return {
      ok: false,
      error: 'Pertandingan tidak ditemukan di bracket.',
      matches: inputMatches,
      eliminatedParticipantIds: computeEliminatedParticipantIds(inputMatches),
      championId: computeTournamentChampionId(inputMatches),
      affectedMatchIds: [],
      revertedMatchIds: [],
    };
  }

  if (targetMatch.status === 'Bye' || targetMatch.playerA.isBye || targetMatch.playerB.isBye) {
    return {
      ok: false,
      error: 'Pertandingan BYE lolos otomatis dan tidak memerlukan input skor.',
      matches: inputMatches,
      eliminatedParticipantIds: computeEliminatedParticipantIds(inputMatches),
      championId: computeTournamentChampionId(inputMatches),
      affectedMatchIds: [],
      revertedMatchIds: [],
    };
  }

  if (!targetMatch.playerA.participantId || !targetMatch.playerB.participantId) {
    return {
      ok: false,
      error: 'Kedua slot pemain harus terisi peserta sebelum hasil dapat dikonfirmasi.',
      matches: inputMatches,
      eliminatedParticipantIds: computeEliminatedParticipantIds(inputMatches),
      championId: computeTournamentChampionId(inputMatches),
      affectedMatchIds: [],
      revertedMatchIds: [],
    };
  }

  let finalScoreA = input.scoreA;
  let finalScoreB = input.scoreB;
  let finalPenaltyA: number | null = null;
  let finalPenaltyB: number | null = null;
  let winnerSide: 'A' | 'B';

  if (input.isWalkover) {
    if (input.walkoverWinnerSide !== 'A' && input.walkoverWinnerSide !== 'B') {
      return {
        ok: false,
        error: 'Pilih pemenang Walkover (Pemain A atau Pemain B).',
        matches: inputMatches,
        eliminatedParticipantIds: computeEliminatedParticipantIds(inputMatches),
        championId: computeTournamentChampionId(inputMatches),
        affectedMatchIds: [],
        revertedMatchIds: [],
      };
    }
    winnerSide = input.walkoverWinnerSide;
    const validManualScore =
      Number.isInteger(finalScoreA) &&
      finalScoreA >= 0 &&
      Number.isInteger(finalScoreB) &&
      finalScoreB >= 0 &&
      ((winnerSide === 'A' && finalScoreA > finalScoreB) ||
        (winnerSide === 'B' && finalScoreB > finalScoreA));

    if (!validManualScore) {
      finalScoreA = winnerSide === 'A' ? 3 : 0;
      finalScoreB = winnerSide === 'B' ? 3 : 0;
    }
  } else {
    if (
      !Number.isInteger(finalScoreA) ||
      finalScoreA < 0 ||
      !Number.isInteger(finalScoreB) ||
      finalScoreB < 0
    ) {
      return {
        ok: false,
        error: 'Skor pertandingan harus berupa angka bulat non-negatif (0 atau lebih).',
        matches: inputMatches,
        eliminatedParticipantIds: computeEliminatedParticipantIds(inputMatches),
        championId: computeTournamentChampionId(inputMatches),
        affectedMatchIds: [],
        revertedMatchIds: [],
      };
    }

    if (finalScoreA > finalScoreB) {
      winnerSide = 'A';
    } else if (finalScoreB > finalScoreA) {
      winnerSide = 'B';
    } else {
      const penA = input.penaltyA;
      const penB = input.penaltyB;
      if (
        penA === null ||
        penA === undefined ||
        penB === null ||
        penB === undefined ||
        !Number.isInteger(penA) ||
        penA < 0 ||
        !Number.isInteger(penB) ||
        penB < 0 ||
        penA === penB
      ) {
        return {
          ok: false,
          error:
            'Skor waktu normal/tambahan imbang. Masukkan skor adu penalti dengan pemenang yang jelas.',
          matches: inputMatches,
          eliminatedParticipantIds: computeEliminatedParticipantIds(inputMatches),
          championId: computeTournamentChampionId(inputMatches),
          affectedMatchIds: [],
          revertedMatchIds: [],
        };
      }
      finalPenaltyA = penA;
      finalPenaltyB = penB;
      winnerSide = penA > penB ? 'A' : 'B';
    }
  }

  const prevWinnerId = targetMatch.winnerId;
  const winnerSlot = winnerSide === 'A' ? targetMatch.playerA : targetMatch.playerB;
  const loserSlot = winnerSide === 'A' ? targetMatch.playerB : targetMatch.playerA;
  const winnerId = winnerSlot.participantId!;
  const loserId = loserSlot.participantId!;

  targetMatch.scoreA = finalScoreA;
  targetMatch.scoreB = finalScoreB;
  targetMatch.penaltyA = finalPenaltyA;
  targetMatch.penaltyB = finalPenaltyB;
  targetMatch.isWalkover = Boolean(input.isWalkover);
  targetMatch.resultNotes = input.notes?.trim() || null;
  targetMatch.winnerId = winnerId;
  targetMatch.status = 'Completed';
  targetMatch.remainingSeconds = undefined;
  targetMatch.currentStage = undefined;

  const affectedMatchIds = new Set<string>([targetMatch.id]);
  const revertedMatchIds = new Set<string>();

  if (targetMatch.nextMatchId) {
    const nextMatch = matches.find((m) => m.id === targetMatch.nextMatchId);
    if (nextMatch) {
      const nextSlot: 'A' | 'B' = targetMatch.slotIndex % 2 === 0 ? 'A' : 'B';
      const winnerChanged = Boolean(prevWinnerId && prevWinnerId !== winnerId);
      const nextMatchHadResult =
        nextMatch.status === 'Completed' ||
        nextMatch.status === 'Live' ||
        nextMatch.status === 'AwaitingResult' ||
        nextMatch.status === 'Bye';

      if (winnerChanged && nextMatchHadResult) {
        // Clear stale results from nextMatch onward before inserting new winner
        nextMatch.status = 'Upcoming';
        nextMatch.scoreA = null;
        nextMatch.scoreB = null;
        nextMatch.penaltyA = null;
        nextMatch.penaltyB = null;
        nextMatch.isWalkover = false;
        nextMatch.resultNotes = null;
        nextMatch.winnerId = null;
        nextMatch.remainingSeconds = undefined;
        nextMatch.currentStage = undefined;
        revertedMatchIds.add(nextMatch.id);
        resetDownstreamChain(matches, nextMatch, affectedMatchIds, revertedMatchIds);
      }

      setSlotValue(nextMatch, nextSlot, {
        ...winnerSlot,
        arrivalState: 'Not Arrived',
      });
      affectedMatchIds.add(nextMatch.id);
    }
  }

  const reconciled = reconcileBracketByeAndStatuses(matches, inputMatches);

  return {
    ok: true,
    matches: reconciled,
    eliminatedParticipantIds: computeEliminatedParticipantIds(reconciled),
    championId: computeTournamentChampionId(reconciled),
    winnerId,
    loserId,
    affectedMatchIds: Array.from(affectedMatchIds),
    revertedMatchIds: Array.from(revertedMatchIds),
  };
}

/**
 * Reverts a completed match back to Upcoming, clears its result, and rolls back
 * downstream bracket advancement along that branch.
 */
export function revertMatchResultInBracket(
  inputMatches: BracketMatch[],
  matchId: string
): MatchProgressionOutcome {
  const matches = cloneMatches(inputMatches);
  const targetMatch = matches.find((m) => m.id === matchId);

  if (!targetMatch) {
    return {
      ok: false,
      error: 'Pertandingan tidak ditemukan.',
      matches: inputMatches,
      eliminatedParticipantIds: computeEliminatedParticipantIds(inputMatches),
      championId: computeTournamentChampionId(inputMatches),
      affectedMatchIds: [],
      revertedMatchIds: [],
    };
  }

  if (targetMatch.status === 'Bye') {
    return {
      ok: false,
      error: 'Status pertandingan BYE tidak dapat dibatalkan dari kontrol skor.',
      matches: inputMatches,
      eliminatedParticipantIds: computeEliminatedParticipantIds(inputMatches),
      championId: computeTournamentChampionId(inputMatches),
      affectedMatchIds: [],
      revertedMatchIds: [],
    };
  }

  const affectedMatchIds = new Set<string>([targetMatch.id]);
  const revertedMatchIds = new Set<string>([targetMatch.id]);

  targetMatch.scoreA = null;
  targetMatch.scoreB = null;
  targetMatch.penaltyA = null;
  targetMatch.penaltyB = null;
  targetMatch.isWalkover = false;
  targetMatch.resultNotes = null;
  targetMatch.winnerId = null;
  targetMatch.status = 'Upcoming';
  targetMatch.remainingSeconds = undefined;
  targetMatch.currentStage = undefined;

  resetDownstreamChain(matches, targetMatch, affectedMatchIds, revertedMatchIds);
  const reconciled = reconcileBracketByeAndStatuses(matches, inputMatches);

  return {
    ok: true,
    matches: reconciled,
    eliminatedParticipantIds: computeEliminatedParticipantIds(reconciled),
    championId: computeTournamentChampionId(reconciled),
    affectedMatchIds: Array.from(affectedMatchIds),
    revertedMatchIds: Array.from(revertedMatchIds),
  };
}

/**
 * Generates a complete single-elimination bracket pre-built to the tournament's
 * configured capacity preset (8, 16, or 32 participants).
 * - Always builds the full round structure (e.g. 16 Besar -> Perempat Final -> Semi Final -> Grand Final)
 *   so 1 or 2 early participants enter the opening round instead of jumping to "Grand Final".
 * - Confirmed participants fill Round 0 slots sequentially pair-by-pair (M-01 A/B, M-02 A/B, ...);
 *   unfilled slots remain open ("Menunggu Pendaftar Baru") with no bots or premature BYEs.
 * - Optional `fillEmptyWithBye: true` distributes standard BYEs when closing an incomplete bracket.
 */
export function generateSingleEliminationBracket(
  participants: Participant[],
  config?: Partial<
    Pick<TournamentConfig, 'tournamentStartAt' | 'timezone' | 'maxParticipants'>
  > & {
    targetCapacity?: number;
    fillEmptyWithBye?: boolean;
  }
): GeneratedBracketPlan {
  const confirmed = sortConfirmedParticipants(participants);
  const presetCapacity = normalizeBracketPreset(
    config?.targetCapacity ?? config?.maxParticipants ?? 16
  );
  const effectiveTarget = Math.max(presetCapacity, confirmed.length);
  const { capacity, totalRounds, roundNames } =
    computeBracketStructure(effectiveTarget);

  const rounds: GeneratedRoundPlan[] = [];
  const matchesByRound: GeneratedBracketPlan['matches'][] = [];
  let runningMatchNumber = 1;

  for (let r = 0; r < totalRounds; r++) {
    const matchCount = capacity / Math.pow(2, r + 1);
    const roundName = roundNames[r] || `Babak ${r + 1}`;
    rounds.push({ roundIndex: r, roundName, matchCount });

    const roundMatches: GeneratedBracketPlan['matches'] = [];
    for (let s = 0; s < matchCount; s++) {
      const matchNumber = runningMatchNumber++;
      const matchCode = `M-${String(matchNumber).padStart(2, '0')}`;

      roundMatches.push({
        id: matchCode,
        matchCode,
        matchNumber,
        roundIndex: r,
        roundName,
        slotIndex: s,
        playerA: createWaitingOpponentSlot('Menunggu Pendaftar Baru'),
        playerB: createWaitingOpponentSlot('Menunggu Pendaftar Baru'),
        scoreA: null,
        scoreB: null,
        winnerId: null,
        status: 'Upcoming',
        scheduledTime: '',
        scheduledAtIso: null,
        nextMatchId: null,
        nextMatchSlot: null,
      });
    }
    matchesByRound.push(roundMatches);
  }

  // Link each match to its next round target match and update waiting labels
  for (let r = 0; r < totalRounds - 1; r++) {
    const currentRound = matchesByRound[r];
    const nextRound = matchesByRound[r + 1];
    for (let s = 0; s < currentRound.length; s++) {
      const m = currentRound[s];
      const targetMatch = nextRound[Math.floor(s / 2)];
      const targetSlot: 'A' | 'B' = s % 2 === 0 ? 'A' : 'B';
      m.nextMatchId = targetMatch.id;
      m.nextMatchSlot = targetSlot;

      const placeholder = createWaitingOpponentSlot(`Pemenang ${m.matchCode}`);
      if (targetSlot === 'A') {
        targetMatch.playerA = placeholder;
      } else {
        targetMatch.playerB = placeholder;
      }
    }
  }

  const roundZero = matchesByRound[0];
  const hasExplicitSeeds = confirmed.some((p) => p.seed !== undefined && p.seed !== null);
  const useSeededByeMode =
    Boolean(config?.fillEmptyWithBye && confirmed.length >= 2) ||
    (confirmed.length >= capacity && hasExplicitSeeds);

  if (useSeededByeMode) {
    const seedOrder = buildSeedOrder(capacity);
    for (let s = 0; s < roundZero.length; s++) {
      const m = roundZero[s];
      const seedNumA = seedOrder[s * 2];
      const seedNumB = seedOrder[s * 2 + 1];
      const pA = seedNumA <= confirmed.length ? confirmed[seedNumA - 1] : null;
      const pB = seedNumB <= confirmed.length ? confirmed[seedNumB - 1] : null;

      m.playerA = pA ? toPlayerSlot(pA, seedNumA) : createByeSlot();
      m.playerB = pB ? toPlayerSlot(pB, seedNumB) : createByeSlot();

      if (pA && !pB) {
        m.status = 'Bye';
        m.winnerId = pA.id;
        if (m.nextMatchId && totalRounds > 1) {
          const nextMatch = matchesByRound[1][Math.floor(s / 2)];
          const advancedSlot = toPlayerSlot(pA, seedNumA);
          if (m.nextMatchSlot === 'A') {
            nextMatch.playerA = advancedSlot;
          } else {
            nextMatch.playerB = advancedSlot;
          }
        }
      } else if (!pA && pB) {
        m.status = 'Bye';
        m.winnerId = pB.id;
        if (m.nextMatchId && totalRounds > 1) {
          const nextMatch = matchesByRound[1][Math.floor(s / 2)];
          const advancedSlot = toPlayerSlot(pB, seedNumB);
          if (m.nextMatchSlot === 'A') {
            nextMatch.playerA = advancedSlot;
          } else {
            nextMatch.playerB = advancedSlot;
          }
        }
      }
    }
  } else {
    // Default pre-built branch mode: fill Round 0 matches sequentially as participants confirm
    for (let s = 0; s < roundZero.length; s++) {
      const m = roundZero[s];
      const idxA = s * 2;
      const idxB = s * 2 + 1;
      const pA = idxA < confirmed.length ? confirmed[idxA] : null;
      const pB = idxB < confirmed.length ? confirmed[idxB] : null;

      m.playerA = pA
        ? toPlayerSlot(pA, pA.seed ?? idxA + 1)
        : createWaitingOpponentSlot('Menunggu Pendaftar Baru');
      m.playerB = pB
        ? toPlayerSlot(pB, pB.seed ?? idxB + 1)
        : createWaitingOpponentSlot('Menunggu Pendaftar Baru');
    }
  }

  return {
    rounds,
    matches: matchesByRound.flat(),
  };
}
