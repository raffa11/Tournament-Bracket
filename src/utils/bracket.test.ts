import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignParticipantToMatchSlot,
  buildSeedOrder,
  clearAllBracketMatchSlots,
  clearMatchParticipantSlot,
  confirmMatchResultInBracket,
  generateSingleEliminationBracket,
  revertMatchResultInBracket,
  swapMatchParticipantSlots,
  updateMatchPairingSlots,
} from './bracket';
import type { Participant } from '../types/tournament';

function makeParticipant(
  idx: number,
  overrides: Partial<Participant> = {}
): Participant {
  return {
    id: `p-${idx}`,
    registrationId: `REG-RG26-${String(idx).padStart(4, '0')}`,
    fullName: `Pemain ${idx}`,
    efootballUsername: `User_${idx}`,
    whatsappNumber: `0812345678${String(idx).padStart(2, '0')}`,
    email: `player${idx}@example.com`,
    clubName: `Klub ${idx}`,
    status: 'Confirmed',
    eliminated: false,
    registeredAt: `2026-11-20T10:${String(idx).padStart(2, '0')}:00Z`,
    paymentStatus: 'Verified',
    ...overrides,
  };
}

const sampleConfig = {
  tournamentStartAt: '2026-12-12T19:00:00+07:00',
  timezone: 'Asia/Jakarta',
};

test('buildSeedOrder balances top seeds on opposite halves', () => {
  assert.deepEqual(buildSeedOrder(2), [1, 2]);
  assert.deepEqual(buildSeedOrder(4), [1, 4, 2, 3]);
  assert.deepEqual(buildSeedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
});

test('generateSingleEliminationBracket pre-builds 8/16/32 branches and puts 1-2 confirmed players in opening round (never Grand Final)', () => {
  const onlyPending = [makeParticipant(1, { status: 'Pending' })];
  const empty16Plan = generateSingleEliminationBracket(onlyPending, {
    ...sampleConfig,
    maxParticipants: 16,
  });
  assert.deepEqual(
    empty16Plan.rounds.map((r) => r.roundName),
    ['Babak 16 Besar', 'Perempat Final', 'Semi Final', 'Grand Final']
  );
  assert.equal(empty16Plan.matches.length, 15);
  assert.equal(empty16Plan.matches[0].playerA.participantId, null);
  assert.equal(empty16Plan.matches[0].playerA.displayName, 'Menunggu Pendaftar Baru');

  const twoConfirmed16 = [
    makeParticipant(1, { status: 'Confirmed' }),
    makeParticipant(2, { status: 'Confirmed' }),
  ];
  const twoPlan16 = generateSingleEliminationBracket(twoConfirmed16, {
    ...sampleConfig,
    maxParticipants: 16,
  });
  assert.equal(twoPlan16.rounds.length, 4);
  assert.equal(twoPlan16.matches.length, 15);
  assert.equal(twoPlan16.matches[0].roundName, 'Babak 16 Besar');
  assert.equal(twoPlan16.matches[0].playerA.participantId, 'p-1');
  assert.equal(twoPlan16.matches[0].playerB.participantId, 'p-2');
  assert.equal(twoPlan16.matches[0].scheduledTime, '');
  assert.equal(twoPlan16.matches[0].scheduledAtIso, null);
  assert.equal(twoPlan16.matches[1].playerA.displayName, 'Menunggu Pendaftar Baru');
  assert.equal(twoPlan16.matches[1].status, 'Upcoming');

  const oneConfirmed8 = [
    makeParticipant(1, { status: 'Confirmed' }),
    makeParticipant(2, { status: 'Pending' }),
  ];
  const onePlan8 = generateSingleEliminationBracket(oneConfirmed8, {
    ...sampleConfig,
    targetCapacity: 8,
  });
  assert.deepEqual(
    onePlan8.rounds.map((r) => r.roundName),
    ['Perempat Final', 'Semi Final', 'Grand Final']
  );
  assert.equal(onePlan8.matches.length, 7);
  assert.equal(onePlan8.matches[0].roundName, 'Perempat Final');
  assert.equal(onePlan8.matches[0].playerA.participantId, 'p-1');
  assert.equal(onePlan8.matches[0].playerB.participantId, null);
  assert.equal(onePlan8.matches[0].playerB.isBye, false);
  assert.equal(onePlan8.matches[0].playerB.displayName, 'Menunggu Pendaftar Baru');
});

test('generateSingleEliminationBracket builds full 32-player tree with 5 rounds and fills pair-by-pair', () => {
  const threePlayers = [
    makeParticipant(1),
    makeParticipant(2),
    makeParticipant(3),
  ];
  const plan32 = generateSingleEliminationBracket(threePlayers, {
    ...sampleConfig,
    targetCapacity: 32,
  });
  assert.deepEqual(
    plan32.rounds.map((r) => r.roundName),
    ['Babak 32 Besar', 'Babak 16 Besar', 'Perempat Final', 'Semi Final', 'Grand Final']
  );
  assert.equal(plan32.matches.length, 31);
  assert.equal(plan32.matches[0].playerA.participantId, 'p-1');
  assert.equal(plan32.matches[0].playerB.participantId, 'p-2');
  assert.equal(plan32.matches[1].playerA.participantId, 'p-3');
  assert.equal(plan32.matches[1].playerB.participantId, null);
  assert.equal(plan32.matches[1].playerB.displayName, 'Menunggu Pendaftar Baru');
  assert.equal(plan32.matches[1].status, 'Upcoming');
});

test('generateSingleEliminationBracket distributes BYEs cleanly when fillEmptyWithBye is enabled', () => {
  const fivePlayers = [
    makeParticipant(1, { seed: 5 }),
    makeParticipant(2, { seed: 2 }),
    makeParticipant(3, { seed: 1 }),
    makeParticipant(4, { seed: 3 }),
    makeParticipant(5, { seed: 4 }),
  ];
  const plan = generateSingleEliminationBracket(fivePlayers, {
    ...sampleConfig,
    targetCapacity: 8,
    fillEmptyWithBye: true,
  });
  assert.equal(plan.rounds.length, 3);
  assert.equal(plan.matches.length, 7);

  const roundZero = plan.matches.filter((m) => m.roundIndex === 0);
  const byeMatches = roundZero.filter((m) => m.status === 'Bye');
  const activeMatches = roundZero.filter((m) => m.status === 'Upcoming');

  assert.equal(byeMatches.length, 3);
  assert.equal(activeMatches.length, 1);

  // Seeds 1 (p-3), 2 (p-2), 3 (p-4) advance; Seeds 4 (p-5) vs 5 (p-1) play in Round 0
  assert.equal(activeMatches[0].playerA.participantId, 'p-5');
  assert.equal(activeMatches[0].playerB.participantId, 'p-1');

  const semi1 = plan.matches.find((m) => m.matchCode === 'M-05')!;
  const semi2 = plan.matches.find((m) => m.matchCode === 'M-06')!;
  assert.equal(semi1.playerA.participantId, 'p-3');
  assert.equal(semi2.playerA.participantId, 'p-2');
  assert.equal(semi2.playerB.participantId, 'p-4');
});

test('swapMatchParticipantSlots swaps players within and across matches cleanly', () => {
  const fourPlayers = [
    makeParticipant(1),
    makeParticipant(2),
    makeParticipant(3),
    makeParticipant(4),
  ];
  const initial = generateSingleEliminationBracket(fourPlayers, {
    ...sampleConfig,
    targetCapacity: 8,
  }).matches;
  // M-01: p-1 vs p-2, M-02: p-3 vs p-4
  const swappedAcross = swapMatchParticipantSlots(
    initial,
    { matchId: 'M-01', slot: 'B' },
    { matchId: 'M-02', slot: 'A' }
  );
  const m1 = swappedAcross.find((m) => m.id === 'M-01')!;
  const m2 = swappedAcross.find((m) => m.id === 'M-02')!;
  assert.equal(m1.playerA.participantId, 'p-1');
  assert.equal(m1.playerB.participantId, 'p-3');
  assert.equal(m2.playerA.participantId, 'p-2');
  assert.equal(m2.playerB.participantId, 'p-4');

  // Swap A <-> B inside same match
  const swappedInside = swapMatchParticipantSlots(
    swappedAcross,
    { matchId: 'M-01', slot: 'A' },
    { matchId: 'M-01', slot: 'B' }
  );
  const m1After = swappedInside.find((m) => m.id === 'M-01')!;
  assert.equal(m1After.playerA.participantId, 'p-3');
  assert.equal(m1After.playerB.participantId, 'p-1');
});

test('clearMatchParticipantSlot and assignParticipantToMatchSlot reconcile BYEs and rollback next round cleanly', () => {
  const players = [
    makeParticipant(1),
    makeParticipant(2),
    makeParticipant(3),
    makeParticipant(4),
  ];
  const initial = generateSingleEliminationBracket(players, {
    ...sampleConfig,
    targetCapacity: 8,
  }).matches;

  // Set M-01 Slot B to BYE -> p-1 advances to M-05 (Semi Final) Slot A
  const withBye = clearMatchParticipantSlot(
    initial,
    { matchId: 'M-01', slot: 'B' },
    'bye'
  );
  const m1Bye = withBye.find((m) => m.id === 'M-01')!;
  const m5Bye = withBye.find((m) => m.id === 'M-05')!;
  assert.equal(m1Bye.status, 'Bye');
  assert.equal(m1Bye.winnerId, 'p-1');
  assert.equal(m5Bye.playerA.participantId, 'p-1');

  // Now assign p-2 back into M-01 Slot B -> M-01 returns to Upcoming & M-05 Slot A rolls back to Pemenang M-01
  const restored = assignParticipantToMatchSlot(
    withBye,
    { matchId: 'M-01', slot: 'B' },
    players[1]
  );
  const m1Restored = restored.find((m) => m.id === 'M-01')!;
  const m5Restored = restored.find((m) => m.id === 'M-05')!;
  assert.equal(m1Restored.status, 'Upcoming');
  assert.equal(m1Restored.winnerId, null);
  assert.equal(m1Restored.playerB.participantId, 'p-2');
  assert.equal(m5Restored.playerA.participantId, null);
  assert.equal(m5Restored.playerA.displayName, 'Pemenang M-01');
});

test('updateMatchPairingSlots prevents duplicate placement in the same round and clearAllBracketMatchSlots resets all slots', () => {
  const players = [
    makeParticipant(1),
    makeParticipant(2),
    makeParticipant(3),
    makeParticipant(4),
  ];
  const initial = generateSingleEliminationBracket(players, {
    ...sampleConfig,
    targetCapacity: 8,
  }).matches;

  // Assign p-3 (currently in M-02 Slot A) into M-01 Slot B -> M-02 Slot A must vacate cleanly
  const edited = updateMatchPairingSlots(
    initial,
    'M-01',
    { mode: 'participant', participant: players[0] },
    { mode: 'participant', participant: players[2] }
  );
  const m1 = edited.find((m) => m.id === 'M-01')!;
  const m2 = edited.find((m) => m.id === 'M-02')!;
  assert.equal(m1.playerB.participantId, 'p-3');
  assert.equal(m2.playerA.participantId, null);

  const cleared = clearAllBracketMatchSlots(edited);
  for (const m of cleared) {
    assert.equal(m.playerA.participantId, null);
    assert.equal(m.playerB.participantId, null);
    assert.equal(m.status, 'Upcoming');
    assert.equal(m.winnerId, null);
  }
});

test('confirmMatchResultInBracket validates draws, confirms scores/penalties, advances winners, and eliminates losers', () => {
  const players = [
    makeParticipant(1),
    makeParticipant(2),
    makeParticipant(3),
    makeParticipant(4),
    makeParticipant(5),
    makeParticipant(6),
    makeParticipant(7),
    makeParticipant(8),
  ];
  const initial = generateSingleEliminationBracket(players, {
    ...sampleConfig,
    targetCapacity: 8,
  }).matches;
  // M-01: p-1 vs p-2 -> M-05 Slot A
  // M-02: p-3 vs p-4 -> M-05 Slot B
  // M-05 -> M-07 (Grand Final) Slot A

  const tiedWithoutPen = confirmMatchResultInBracket(initial, {
    matchId: 'M-01',
    scoreA: 2,
    scoreB: 2,
  });
  assert.equal(tiedWithoutPen.ok, false);

  const penTie = confirmMatchResultInBracket(initial, {
    matchId: 'M-01',
    scoreA: 2,
    scoreB: 2,
    penaltyA: 4,
    penaltyB: 4,
  });
  assert.equal(penTie.ok, false);

  // Confirm M-01 via penalty shootout (p-2 wins 4-5 PEN)
  const afterM1 = confirmMatchResultInBracket(initial, {
    matchId: 'M-01',
    scoreA: 1,
    scoreB: 1,
    penaltyA: 4,
    penaltyB: 5,
  });
  assert.equal(afterM1.ok, true);
  assert.equal(afterM1.winnerId, 'p-2');
  assert.equal(afterM1.loserId, 'p-1');
  assert.equal(afterM1.eliminatedParticipantIds.has('p-1'), true);
  assert.equal(afterM1.eliminatedParticipantIds.has('p-2'), false);
  assert.equal(afterM1.championId, null);

  const m1 = afterM1.matches.find((m) => m.id === 'M-01')!;
  const m5AfterM1 = afterM1.matches.find((m) => m.id === 'M-05')!;
  assert.equal(m1.status, 'Completed');
  assert.equal(m1.penaltyA, 4);
  assert.equal(m1.penaltyB, 5);
  assert.equal(m5AfterM1.playerA.participantId, 'p-2');

  // Confirm M-02 via Walkover (p-3 wins WO)
  const afterM2 = confirmMatchResultInBracket(afterM1.matches, {
    matchId: 'M-02',
    scoreA: 0,
    scoreB: 0,
    isWalkover: true,
    walkoverWinnerSide: 'A',
    notes: 'Lawan tidak hadir 5 menit',
  });
  assert.equal(afterM2.ok, true);
  assert.equal(afterM2.winnerId, 'p-3');
  assert.equal(afterM2.eliminatedParticipantIds.has('p-4'), true);
  const m2 = afterM2.matches.find((m) => m.id === 'M-02')!;
  const m5Ready = afterM2.matches.find((m) => m.id === 'M-05')!;
  assert.equal(m2.isWalkover, true);
  assert.equal(m2.scoreA, 3);
  assert.equal(m2.scoreB, 0);
  assert.equal(m5Ready.playerA.participantId, 'p-2');
  assert.equal(m5Ready.playerB.participantId, 'p-3');

  // Confirm Semi Final M-05 (p-3 wins 2-0 -> advances to Grand Final M-07)
  const afterSemi = confirmMatchResultInBracket(afterM2.matches, {
    matchId: 'M-05',
    scoreA: 0,
    scoreB: 2,
  });
  assert.equal(afterSemi.ok, true);
  assert.equal(afterSemi.championId, null);
  assert.equal(afterSemi.eliminatedParticipantIds.has('p-2'), true);
  assert.equal(
    afterSemi.matches.find((m) => m.id === 'M-07')!.playerA.participantId,
    'p-3'
  );

  // Correct M-01 result so p-1 wins instead of p-2 -> cascades reset of M-05, updates eliminated
  const correctedM1 = confirmMatchResultInBracket(afterSemi.matches, {
    matchId: 'M-01',
    scoreA: 3,
    scoreB: 1,
  });
  assert.equal(correctedM1.ok, true);
  assert.equal(correctedM1.championId, null);
  assert.equal(correctedM1.revertedMatchIds.includes('M-05'), true);
  assert.equal(correctedM1.eliminatedParticipantIds.has('p-1'), false);
  assert.equal(correctedM1.eliminatedParticipantIds.has('p-2'), true);

  const m5Reset = correctedM1.matches.find((m) => m.id === 'M-05')!;
  assert.equal(m5Reset.status, 'Upcoming');
  assert.equal(m5Reset.winnerId, null);
  assert.equal(m5Reset.playerA.participantId, 'p-1');
  assert.equal(m5Reset.playerB.participantId, 'p-3');

  // Revert M-02 result -> rolls back M-05 Slot B to Pemenang M-02 and un-eliminates p-4
  const revertedM2 = revertMatchResultInBracket(correctedM1.matches, 'M-02');
  assert.equal(revertedM2.ok, true);
  const m2AfterRevert = revertedM2.matches.find((m) => m.id === 'M-02')!;
  const m5AfterRevert = revertedM2.matches.find((m) => m.id === 'M-05')!;
  assert.equal(m2AfterRevert.status, 'Upcoming');
  assert.equal(m2AfterRevert.winnerId, null);
  assert.equal(m5AfterRevert.playerB.participantId, null);
  assert.equal(m5AfterRevert.playerB.displayName, 'Pemenang M-02');
  assert.equal(revertedM2.eliminatedParticipantIds.has('p-4'), false);
});


