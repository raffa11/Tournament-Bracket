import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMatchHistoryStats,
  computeServerSyncedRemainingSeconds,
  createCoalescedScheduler,
  deriveChampionSummary,
  filterMatchHistory,
  getStageDurationSeconds,
  selectSpotlightMatch,
} from './realtime';
import type { BracketMatch, Participant, TimerStageConfig } from '../types/tournament';

const timerConfig: TimerStageConfig = {
  arrivalMinutes: 5,
  preparationMinutes: 5,
  mainMatchMinutes: 10,
  firstExtraTimeMinutes: 3,
  secondExtraTimeMinutes: 3,
  penaltyPrepMinutes: 1,
  transitionBufferMinutes: 2,
};

function makeMatch(overrides: Partial<BracketMatch> = {}): BracketMatch {
  return {
    id: 'm-1',
    matchCode: 'M-01',
    matchNumber: 1,
    roundIndex: 0,
    roundName: 'Semi Final',
    slotIndex: 0,
    playerA: {
      participantId: 'p-1',
      displayName: 'Rizky Pratama',
      efootballUsername: 'RizkyPro',
    },
    playerB: {
      participantId: 'p-2',
      displayName: 'Fajar Ramadhan',
      efootballUsername: 'FajarFC',
    },
    scoreA: null,
    scoreB: null,
    winnerId: null,
    status: 'Upcoming',
    scheduledTime: '',
    nextMatchId: null,
    ...overrides,
  };
}

const sampleParticipants: Participant[] = [
  {
    id: 'p-1',
    registrationId: 'REG-RG26-0001',
    fullName: 'Rizky Pratama',
    efootballUsername: 'RizkyPro',
    whatsappNumber: '08123',
    email: 'rizky@example.com',
    clubName: 'Garuda FC',
    status: 'Confirmed',
    seed: 1,
    eliminated: false,
    registeredAt: '2026-11-20T10:00:00Z',
    paymentStatus: 'Verified',
  },
  {
    id: 'p-2',
    registrationId: 'REG-RG26-0002',
    fullName: 'Fajar Ramadhan',
    efootballUsername: 'FajarFC',
    whatsappNumber: '08124',
    email: 'fajar@example.com',
    clubName: 'Nusantara United',
    status: 'Confirmed',
    seed: 2,
    eliminated: true,
    registeredAt: '2026-11-20T10:05:00Z',
    paymentStatus: 'Verified',
  },
];

test('getStageDurationSeconds converts tournament settings minutes into exact seconds', () => {
  assert.equal(getStageDurationSeconds('Player Arrival', timerConfig), 300);
  assert.equal(getStageDurationSeconds('Main Match', timerConfig), 600);
  assert.equal(getStageDurationSeconds('First Extra Time', timerConfig), 180);
  assert.equal(getStageDurationSeconds('Penalty Preparation', timerConfig), 60);
});

test('computeServerSyncedRemainingSeconds derives accurate countdown from server endsAt without drift', () => {
  const now = Date.parse('2026-12-01T12:00:00.000Z');
  const running = makeMatch({
    status: 'Live',
    timerStatus: 'running',
    timerEndsAt: '2026-12-01T12:04:15.200Z',
    remainingSeconds: 600,
  });
  assert.equal(computeServerSyncedRemainingSeconds(running, now), 256);

  const expired = makeMatch({
    status: 'Live',
    timerStatus: 'running',
    timerEndsAt: '2026-12-01T11:59:55.000Z',
    remainingSeconds: 10,
  });
  assert.equal(computeServerSyncedRemainingSeconds(expired, now), 0);

  const paused = makeMatch({
    status: 'Waiting',
    timerStatus: 'paused',
    remainingSeconds: 145,
    timerEndsAt: null,
  });
  assert.equal(computeServerSyncedRemainingSeconds(paused, now), 145);

  const completed = makeMatch({
    status: 'Completed',
    timerStatus: 'running',
    remainingSeconds: 99,
  });
  assert.equal(computeServerSyncedRemainingSeconds(completed, now), undefined);
});

test('selectSpotlightMatch prioritizes Live > AwaitingResult > Preparation > Waiting > Ready Upcoming > Completed', () => {
  const mUpcoming = makeMatch({ id: 'm-u', status: 'Upcoming' });
  const mWait = makeMatch({ id: 'm-w', status: 'Waiting' });
  const mPrep = makeMatch({ id: 'm-p', status: 'Preparation' });
  const mLive = makeMatch({ id: 'm-l', status: 'Live' });
  const mDone = makeMatch({ id: 'm-d', status: 'Completed', roundIndex: 1 });

  assert.equal(selectSpotlightMatch([mUpcoming, mWait, mLive, mDone])?.id, 'm-l');
  assert.equal(selectSpotlightMatch([mUpcoming, mWait, mPrep, mDone])?.id, 'm-p');
  assert.equal(selectSpotlightMatch([mUpcoming, mWait, mDone])?.id, 'm-w');
  assert.equal(selectSpotlightMatch([mDone, mUpcoming])?.id, 'm-u');
  assert.equal(selectSpotlightMatch([mDone])?.id, 'm-d');
  assert.equal(
    selectSpotlightMatch([
      makeMatch({
        id: 'm-empty',
        status: 'Upcoming',
        playerA: { participantId: null, displayName: 'Menunggu Pendaftar Baru', efootballUsername: 'Slot Terbuka' },
        playerB: { participantId: null, displayName: 'Menunggu Pendaftar Baru', efootballUsername: 'Slot Terbuka' },
      }),
    ]),
    null
  );
  assert.equal(selectSpotlightMatch([]), null);
});

test('deriveChampionSummary resolves champion profile, Grand Final scoreline, and knockout wins', () => {
  const semi = makeMatch({
    id: 'm-1',
    matchCode: 'M-01',
    roundIndex: 0,
    roundName: 'Semi Final',
    status: 'Completed',
    scoreA: 3,
    scoreB: 1,
    winnerId: 'p-1',
  });
  const final = makeMatch({
    id: 'm-2',
    matchCode: 'M-02',
    roundIndex: 1,
    roundName: 'Grand Final',
    status: 'Completed',
    scoreA: 2,
    scoreB: 2,
    penaltyA: 5,
    penaltyB: 4,
    winnerId: 'p-1',
  });

  const summary = deriveChampionSummary(
    { championId: 'p-1' },
    sampleParticipants,
    [semi, final]
  );

  assert.equal(summary.champion?.fullName, 'Rizky Pratama');
  assert.equal(summary.grandFinal?.id, 'm-2');
  assert.equal(summary.finalScoreLabel, '2 - 2 (PEN 5 - 4)');
  assert.equal(summary.winningMatches.length, 2);
});

test('filterMatchHistory and computeMatchHistoryStats filter by round/query and summarize stats', () => {
  const m1 = makeMatch({
    id: 'm-1',
    matchCode: 'M-01',
    roundIndex: 0,
    roundName: 'Semi Final',
    status: 'Completed',
    scoreA: 4,
    scoreB: 1,
    winnerId: 'p-1',
    confirmedAt: '2026-12-01T10:00:00Z',
  });
  const m2 = makeMatch({
    id: 'm-2',
    matchCode: 'M-02',
    matchNumber: 2,
    roundIndex: 1,
    roundName: 'Grand Final',
    status: 'Completed',
    scoreA: 3,
    scoreB: 0,
    isWalkover: true,
    winnerId: 'p-1',
    confirmedAt: '2026-12-01T11:00:00Z',
  });
  const m3 = makeMatch({ id: 'm-3', status: 'Upcoming' });

  const allCompleted = filterMatchHistory([m1, m2, m3]);
  assert.equal(allCompleted.length, 2);
  assert.equal(allCompleted[0].id, 'm-2');

  const onlySemi = filterMatchHistory([m1, m2, m3], { roundName: 'Semi Final' });
  assert.equal(onlySemi.length, 1);
  assert.equal(onlySemi[0].id, 'm-1');

  const byCode = filterMatchHistory([m1, m2, m3], { query: 'm-02' });
  assert.equal(byCode.length, 1);
  assert.equal(byCode[0].id, 'm-2');

  assert.deepEqual(computeMatchHistoryStats([m1, m2, m3]), {
    completedCount: 2,
    totalGoals: 8,
    penaltyCount: 0,
    walkoverCount: 1,
  });
});

test('createCoalescedScheduler batches burst calls into one execution', async () => {
  let runs = 0;
  const scheduler = createCoalescedScheduler(() => {
    runs += 1;
  }, 20);

  scheduler.trigger();
  scheduler.trigger();
  scheduler.trigger();

  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.equal(runs, 1);

  scheduler.trigger();
  scheduler.cancel();
  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.equal(runs, 1);
});
