import type { RealtimeChannel } from '@supabase/supabase-js';
import { createCoalescedScheduler } from '../utils/realtime';
import { supabase } from './supabase';

export type TournamentRealtimeEventReason =
  | 'postgres_change'
  | 'broadcast_sync'
  | 'reconnect_sync';

export interface SubscribeTournamentRealtimeOptions {
  tournamentUuid: string;
  isAdmin: boolean;
  onSync: (reason: TournamentRealtimeEventReason) => void;
}

const PUBLIC_REALTIME_TABLES = [
  'matches',
  'match_participants',
  'match_results',
  'match_timers',
  'rounds',
  'tournament_settings',
] as const;

export function getTournamentRealtimeTopic(tournamentUuid: string): string {
  return `tournament-live:${tournamentUuid}`;
}

/**
 * Subscribes to Supabase Realtime (Postgres CDC changes + low-latency broadcast sync)
 * for a specific tournament, coalescing bursts of multi-table writes into one authoritative
 * refresh and re-syncing automatically on reconnect.
 */
export function subscribeTournamentRealtime({
  tournamentUuid,
  isAdmin,
  onSync,
}: SubscribeTournamentRealtimeOptions): () => void {
  if (!supabase || !tournamentUuid) {
    return () => {};
  }

  let hasSubscribedOnce = false;
  let lastReason: TournamentRealtimeEventReason = 'postgres_change';

  const scheduler = createCoalescedScheduler(() => {
    onSync(lastReason);
  }, 180);

  const scheduleSync = (reason: TournamentRealtimeEventReason) => {
    lastReason = reason;
    scheduler.trigger();
  };

  const topic = getTournamentRealtimeTopic(tournamentUuid);
  let channel: RealtimeChannel = supabase.channel(topic, {
    config: {
      broadcast: { self: false },
    },
  });

  // Subscribe to root tournament record updates (e.g., champion_participant_id, name, max_participants)
  channel = channel.on(
    'postgres_changes',
    {
      event: '*',
      schema: 'public',
      table: 'tournaments',
      filter: `id=eq.${tournamentUuid}`,
    },
    () => scheduleSync('postgres_change')
  );

  // Subscribe to public tournament tables
  for (const table of PUBLIC_REALTIME_TABLES) {
    const filter =
      table === 'rounds' || table === 'matches' || table === 'tournament_settings'
        ? `tournament_id=eq.${tournamentUuid}`
        : undefined;

    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
        ...(filter ? { filter } : {}),
      },
      () => scheduleSync('postgres_change')
    );
  }

  // Admin sessions also receive live registration & payment proof updates
  if (isAdmin) {
    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'participants',
        filter: `tournament_id=eq.${tournamentUuid}`,
      },
      () => scheduleSync('postgres_change')
    );

    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'payments',
        filter: `tournament_id=eq.${tournamentUuid}`,
      },
      () => scheduleSync('postgres_change')
    );
  }

  // Broadcast accelerator/fallback for instant cross-client sync across tabs & devices
  channel = channel.on('broadcast', { event: 'tournament-sync' }, () => {
    scheduleSync('broadcast_sync');
  });

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      if (hasSubscribedOnce) {
        scheduleSync('reconnect_sync');
      }
      hasSubscribedOnce = true;
    }
  });

  return () => {
    scheduler.cancel();
    if (supabase) {
      void supabase.removeChannel(channel);
    }
  };
}

/**
 * Broadcasts a lightweight sync notification on the tournament's shared Realtime channel
 * immediately after any database write succeeds.
 */
export async function broadcastTournamentUpdate(
  tournamentUuid: string,
  reason: string
): Promise<void> {
  if (!supabase || !tournamentUuid) return;

  const topic = getTournamentRealtimeTopic(tournamentUuid);

  try {
    const existing = supabase
      .getChannels()
      .find((ch) => ch.topic === `realtime:${topic}` || ch.topic === topic);

    if (existing && existing.state === 'joined') {
      await existing.send({
        type: 'broadcast',
        event: 'tournament-sync',
        payload: { reason, at: Date.now() },
      });
      return;
    }

    const tempChannel = supabase.channel(topic);
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(resolve, 450);
      tempChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timeout);
          void tempChannel
            .send({
              type: 'broadcast',
              event: 'tournament-sync',
              payload: { reason, at: Date.now() },
            })
            .finally(resolve);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timeout);
          resolve();
        }
      });
    });
    await supabase.removeChannel(tempChannel);
  } catch {
    // Non-fatal: Postgres CDC or next navigation refresh still keeps clients consistent
  }
}
