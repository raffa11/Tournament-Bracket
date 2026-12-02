import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityLogEntry,
  AdminMutationResult,
  AdminParticipantInput,
  AdminProfile,
  BracketMatch,
  BracketPlayerSlot,
  Participant,
  PaymentMethod,
  PaymentProofStatus,
  PaymentRecord,
  RegistrationFormInput,
  RegistrationStatus,
  RegistrationSubmitResult,
  TimerStage,
  TournamentConfig,
} from '../types/tournament';
import { generateSingleEliminationBracket } from '../utils/bracket';
import {
  buildPaymentProofStoragePath,
  generateRegistrationId,
  mapSupabaseRegistrationError,
  normalizeLegacyTournamentFields,
  normalizeWhatsappNumber,
  resolvePaymentProofMimeType,
  sanitizeSafeMediaUrl,
  validatePaymentStepInput,
  validateRegistrationInput,
} from '../utils/tournament';
import { getStageDurationSeconds, TIMER_STAGE_LABELS } from '../utils/realtime';
import { broadcastTournamentUpdate } from './realtime';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    /^https?:\/\//i.test(supabaseUrl)
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DbTournamentRow {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  format: 'Single Elimination';
  max_participants: number;
  entry_fee_idr: number;
  registration_open_at: string;
  registration_close_at: string;
  tournament_start_at: string;
  timezone: string;
  is_public: boolean;
  champion_participant_id: string | null;
  rules: TournamentConfig['rules'] | null;
  tournament_settings?:
    | {
        arrival_minutes: number;
        preparation_minutes: number;
        main_match_minutes: number;
        first_extra_time_minutes: number;
        second_extra_time_minutes: number;
        penalty_prep_minutes: number;
        transition_buffer_minutes: number;
        registration_open?: boolean;
        payment_mode?: 'manual' | 'midtrans' | 'xendit';
      }
    | {
        arrival_minutes: number;
        preparation_minutes: number;
        main_match_minutes: number;
        first_extra_time_minutes: number;
        second_extra_time_minutes: number;
        penalty_prep_minutes: number;
        transition_buffer_minutes: number;
        registration_open?: boolean;
        payment_mode?: 'manual' | 'midtrans' | 'xendit';
      }[]
    | null;
}

interface DbPublicParticipantRow {
  id: string;
  registration_id: string;
  full_name: string;
  efootball_username: string;
  club_name: string | null;
  seed: number | null;
  status: Participant['status'];
  eliminated: boolean;
  created_at: string;
}

interface DbAdminParticipantRow extends DbPublicParticipantRow {
  whatsapp_number: string;
  email: string;
  agreed_to_rules: boolean;
}

interface DbPaymentRow {
  id?: string;
  participant_id: string;
  registration_id?: string;
  provider?: 'manual' | 'midtrans' | 'xendit';
  payment_method?: PaymentMethod | null;
  amount_idr?: number;
  status: PaymentProofStatus;
  payer_account_name?: string | null;
  proof_storage_path?: string | null;
  proof_file_name?: string | null;
  proof_mime_type?: string | null;
  proof_file_size?: number | null;
  notes?: string | null;
  paid_at?: string | null;
  created_at?: string;
}

interface DbActivityLogRow {
  id: string;
  actor_label: string;
  category: ActivityLogEntry['category'];
  action: string;
  created_at: string;
}

function mapPaymentStatusToUi(
  dbStatus?: DbPaymentRow['status']
): Participant['paymentStatus'] {
  if (dbStatus === 'Verified') return 'Verified';
  if (dbStatus === 'Manual') return 'Manual';
  return 'Pending';
}

function formatLogTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  })
    .format(date)
    .replace('.', ':');
}

export async function resolveTournamentUuid(
  currentTournamentId: string
): Promise<string | null> {
  if (!supabase) return null;
  if (UUID_REGEX.test(currentTournamentId)) {
    return currentTournamentId;
  }

  const { data } = await supabase
    .from('tournaments')
    .select('id')
    .eq('is_public', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as { id: string } | null)?.id ?? null;
}

interface DbRoundRow {
  id: string;
  round_index: number;
  round_name: string;
  match_count: number;
}

interface DbMatchRow {
  id: string;
  round_id: string;
  match_code: string;
  match_number: number;
  slot_index: number;
  status: BracketMatch['status'];
  is_bye: boolean;
  scheduled_at: string | null;
  next_match_id: string | null;
  next_match_slot: 'A' | 'B' | null;
  winner_participant_id: string | null;
}

interface DbMatchParticipantRow {
  match_id: string;
  participant_id: string | null;
  slot: 'A' | 'B';
  is_bye: boolean;
  arrival_state: 'Not Arrived' | 'Arrived' | 'Ready';
}

interface DbMatchResultRow {
  match_id: string;
  score_a: number;
  score_b: number;
  penalty_a: number | null;
  penalty_b: number | null;
  winner_participant_id: string;
  is_walkover?: boolean;
  notes?: string | null;
  confirmed_at?: string | null;
}

interface DbMatchTimerRow {
  match_id: string;
  stage: TimerStage;
  duration_seconds: number;
  remaining_seconds: number;
  status: 'idle' | 'running' | 'paused' | 'expired';
  ends_at: string | null;
}

export async function fetchTournamentBracket(
  tournamentUuid: string,
  participants: Participant[],
  timezone = 'Asia/Jakarta'
): Promise<BracketMatch[]> {
  if (!supabase) return [];

  try {
    const [{ data: roundsData, error: rErr }, { data: matchesData, error: mErr }] =
      await Promise.all([
        supabase
          .from('rounds')
          .select('id, round_index, round_name, match_count')
          .eq('tournament_id', tournamentUuid)
          .order('round_index', { ascending: true }),
        supabase
          .from('matches')
          .select(
            'id, round_id, match_code, match_number, slot_index, status, is_bye, scheduled_at, next_match_id, next_match_slot, winner_participant_id'
          )
          .eq('tournament_id', tournamentUuid)
          .order('match_number', { ascending: true }),
      ]);

    if (rErr || mErr || !Array.isArray(matchesData) || matchesData.length === 0) {
      return [];
    }

    const roundMap = new Map<string, DbRoundRow>();
    for (const r of (roundsData as DbRoundRow[]) || []) {
      roundMap.set(r.id, r);
    }

    const participantMap = new Map<string, Participant>();
    for (const p of participants) {
      participantMap.set(p.id, p);
    }

    const dbMatches = matchesData as DbMatchRow[];
    const matchIds = dbMatches.map((m) => m.id);

    const [mpRes, resRes, timerRes] = await Promise.all([
      supabase
        .from('match_participants')
        .select('match_id, participant_id, slot, is_bye, arrival_state')
        .in('match_id', matchIds),
      supabase
        .from('match_results')
        .select(
          'match_id, score_a, score_b, penalty_a, penalty_b, winner_participant_id, is_walkover, notes, confirmed_at'
        )
        .in('match_id', matchIds),
      supabase
        .from('match_timers')
        .select('match_id, stage, duration_seconds, remaining_seconds, status, ends_at')
        .in('match_id', matchIds),
    ]);

    const slotMap = new Map<string, DbMatchParticipantRow>();
    for (const mp of (mpRes.data as DbMatchParticipantRow[] | null) || []) {
      slotMap.set(`${mp.match_id}:${mp.slot}`, mp);
    }

    const resultMap = new Map<string, DbMatchResultRow>();
    for (const r of (resRes.data as DbMatchResultRow[] | null) || []) {
      resultMap.set(r.match_id, r);
    }

    const timerMap = new Map<string, DbMatchTimerRow>();
    for (const t of (timerRes.data as DbMatchTimerRow[] | null) || []) {
      timerMap.set(t.match_id, t);
    }

    const feederMap = new Map<string, string>();
    for (const m of dbMatches) {
      if (m.next_match_id && m.next_match_slot) {
        feederMap.set(`${m.next_match_id}:${m.next_match_slot}`, m.match_code);
      }
    }

    const buildSlot = (
      matchId: string,
      slotKey: 'A' | 'B'
    ): BracketPlayerSlot => {
      const mp = slotMap.get(`${matchId}:${slotKey}`);
      if (mp?.is_bye) {
        return {
          participantId: null,
          displayName: 'BYE',
          efootballUsername: 'Lolos Otomatis',
          isBye: true,
        };
      }
      if (mp?.participant_id) {
        const p = participantMap.get(mp.participant_id);
        if (p) {
          return {
            participantId: p.id,
            displayName: p.fullName,
            efootballUsername: p.efootballUsername,
            clubName: p.clubName,
            seed: p.seed,
            isBye: false,
            arrivalState: mp.arrival_state,
          };
        }
      }

      const feederCode = feederMap.get(`${matchId}:${slotKey}`);
      return {
        participantId: null,
        displayName: feederCode ? `Pemenang ${feederCode}` : 'Menunggu Pendaftar Baru',
        efootballUsername: feederCode ? 'Menunggu Hasil' : 'Slot Terbuka',
        isBye: false,
      };
    };

    return dbMatches.map((m) => {
      const round = roundMap.get(m.round_id);
      const res = resultMap.get(m.id);
      const timer = timerMap.get(m.id);

      return {
        id: m.id,
        matchCode: m.match_code,
        matchNumber: m.match_number,
        roundIndex: round?.round_index ?? 0,
        roundName: round?.round_name ?? 'Babak 1',
        slotIndex: m.slot_index,
        playerA: buildSlot(m.id, 'A'),
        playerB: buildSlot(m.id, 'B'),
        scoreA: res ? res.score_a : null,
        scoreB: res ? res.score_b : null,
        penaltyA: res?.penalty_a ?? null,
        penaltyB: res?.penalty_b ?? null,
        isWalkover: res?.is_walkover ?? false,
        resultNotes: res?.notes ?? null,
        confirmedAt: res?.confirmed_at ?? null,
        winnerId: res?.winner_participant_id ?? m.winner_participant_id,
        status: m.status,
        currentStage: timer?.stage,
        remainingSeconds: timer?.remaining_seconds,
        timerStatus: timer?.status,
        timerEndsAt: timer?.ends_at ?? null,
        timerDurationSeconds: timer?.duration_seconds,
        scheduledTime: '',
        nextMatchId: m.next_match_id,
      };
    });
  } catch {
    return [];
  }
}

interface DbPublicRegistrationRpcRow {
  out_participant_id: string;
  out_payment_id: string;
  out_registration_id: string;
  out_full_name: string;
  out_efootball_username: string;
  out_club_name: string | null;
  out_seed: number | null;
  out_status: Participant['status'];
  out_eliminated: boolean;
  out_created_at: string;
  out_amount_idr: number;
}

function isMissingRpcFunctionError(error: {
  code?: string;
  message?: string;
  details?: string;
} | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code || '').toUpperCase();
  const text = `${error.message || ''} ${error.details || ''}`.toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    text.includes('could not find the function') ||
    text.includes('does not exist')
  );
}

async function fetchPublicRosterRows(
  tournamentUuid: string
): Promise<DbPublicParticipantRow[] | null> {
  if (!supabase) return null;

  const { data: rpcData, error: rpcError } = await supabase.rpc(
    'get_public_participants',
    { p_tournament_id: tournamentUuid }
  );

  if (!rpcError && Array.isArray(rpcData)) {
    return rpcData as DbPublicParticipantRow[];
  }

  const { data: rosterData, error: viewError } = await supabase
    .from('public_participants_view')
    .select(
      'id, registration_id, full_name, efootball_username, club_name, seed, status, eliminated, created_at'
    )
    .eq('tournament_id', tournamentUuid)
    .order('created_at', { ascending: false });

  if (!viewError && Array.isArray(rosterData)) {
    return rosterData as DbPublicParticipantRow[];
  }

  return null;
}

/**
 * Fetches public tournament configuration, public-safe participant roster,
 * and persisted bracket matches from Supabase when configured.
 */
export async function fetchPublicTournamentSnapshot(): Promise<{
  config: Partial<TournamentConfig> | null;
  participants: Participant[] | null;
  matches: BracketMatch[] | null;
}> {
  if (!supabase) {
    return { config: null, participants: null, matches: null };
  }

  try {
    const { data: tournamentData, error: tournamentError } = await supabase
      .from('tournaments')
      .select(
        `
        id,
        slug,
        name,
        subtitle,
        description,
        format,
        max_participants,
        entry_fee_idr,
        registration_open_at,
        registration_close_at,
        tournament_start_at,
        timezone,
        is_public,
        champion_participant_id,
        rules,
        tournament_settings (
          arrival_minutes,
          preparation_minutes,
          main_match_minutes,
          first_extra_time_minutes,
          second_extra_time_minutes,
          penalty_prep_minutes,
          transition_buffer_minutes,
          registration_open,
          payment_mode
        )
      `
      )
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (tournamentError || !tournamentData) {
      return { config: null, participants: null, matches: null };
    }

    const row = tournamentData as unknown as DbTournamentRow;
    const settings = Array.isArray(row.tournament_settings)
      ? row.tournament_settings[0]
      : row.tournament_settings;

    const normalizedFields = normalizeLegacyTournamentFields({
      entryFeeIdr: row.entry_fee_idr,
      tournamentStartAt: row.tournament_start_at,
    });

    const config: Partial<TournamentConfig> = {
      id: row.id,
      name: row.name,
      subtitle: row.subtitle,
      description: row.description,
      format: row.format,
      maxParticipants: row.max_participants,
      entryFeeIdr: normalizedFields.entryFeeIdr,
      registrationOpenAt: row.registration_open_at,
      registrationCloseAt: row.registration_close_at,
      tournamentStartAt: normalizedFields.tournamentStartAt,
      timezone: row.timezone,
      isPublic: row.is_public,
      registrationOpen: settings?.registration_open ?? true,
      paymentMode: settings?.payment_mode ?? 'manual',
      championId: row.champion_participant_id,
      ...(Array.isArray(row.rules) && row.rules.length > 0 ? { rules: row.rules } : {}),
      ...(settings
        ? {
            timers: {
              arrivalMinutes: settings.arrival_minutes,
              preparationMinutes: settings.preparation_minutes,
              mainMatchMinutes: settings.main_match_minutes,
              firstExtraTimeMinutes: settings.first_extra_time_minutes,
              secondExtraTimeMinutes: settings.second_extra_time_minutes,
              penaltyPrepMinutes: settings.penalty_prep_minutes,
              transitionBufferMinutes: settings.transition_buffer_minutes,
            },
          }
        : {}),
    };

    const rosterData = await fetchPublicRosterRows(row.id);

    const participants: Participant[] | null = Array.isArray(rosterData)
      ? rosterData.map((p) => ({
          id: p.id,
          registrationId: p.registration_id,
          fullName: p.full_name,
          efootballUsername: p.efootball_username,
          whatsappNumber: '',
          email: '',
          clubName: p.club_name || undefined,
          status: p.status,
          seed: p.seed ?? undefined,
          eliminated: p.eliminated,
          registeredAt: p.created_at,
          paymentStatus: 'Pending',
        }))
      : null;

    const bracketMatches = await fetchTournamentBracket(
      row.id,
      participants || [],
      row.timezone
    );

    return { config, participants, matches: bracketMatches };
  } catch {
    return { config: null, participants: null, matches: null };
  }
}

/**
 * Submits a new public participant registration to Supabase `public.participants`.
 * Uses anonymous INSERT (PII-safe: no `.select()` on `participants` table) and reads back
 * the public-safe projection via `public_participants_view`.
 */
export async function submitPublicRegistration(params: {
  tournamentId: string;
  input: RegistrationFormInput;
  existingParticipants: Participant[];
}): Promise<RegistrationSubmitResult> {
  const validation = validateRegistrationInput(
    params.input,
    params.existingParticipants,
    { requireRulesAgreement: true }
  );

  if (!validation.valid) {
    return {
      ok: false,
      fieldErrors: validation.errors,
    };
  }

  const paymentValidation = validatePaymentStepInput({
    paymentMethod: params.input.paymentMethod,
    payerAccountName: params.input.payerAccountName,
    paymentProofFile: params.input.paymentProofFile ?? null,
  });

  if (!paymentValidation.valid) {
    return {
      ok: false,
      fieldErrors: paymentValidation.errors,
      error:
        paymentValidation.errors.paymentMethod ||
        paymentValidation.errors.paymentProofFile ||
        paymentValidation.errors.payerAccountName,
    };
  }

  const paymentMethod = params.input.paymentMethod!;
  const proofFile = params.input.paymentProofFile!;
  const proofMimeType = resolvePaymentProofMimeType(proofFile);
  const payerAccountName = params.input.payerAccountName?.trim() || null;

  if (!supabase) {
    return {
      ok: false,
      error: 'Konfigurasi Supabase belum aktif. Hubungi penyelenggara turnamen.',
    };
  }

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return {
      ok: false,
      error: 'Data turnamen tidak ditemukan di server. Muat ulang halaman dan coba lagi.',
    };
  }

  try {
    // Check live registration settings & confirmed slot capacity
    const [{ data: tournamentMeta }, publicRosterRows] = await Promise.all([
      supabase
        .from('tournaments')
        .select('max_participants, entry_fee_idr, tournament_start_at, tournament_settings(registration_open)')
        .eq('id', tournamentUuid)
        .maybeSingle(),
      fetchPublicRosterRows(tournamentUuid),
    ]);

    const typedMeta = tournamentMeta as unknown as {
      max_participants?: number;
      entry_fee_idr?: number;
      tournament_start_at?: string;
      tournament_settings?:
        | { registration_open?: boolean }
        | { registration_open?: boolean }[]
        | null;
    } | null;

    const settingsObj = Array.isArray(typedMeta?.tournament_settings)
      ? typedMeta?.tournament_settings[0]
      : typedMeta?.tournament_settings;

    if (settingsObj && settingsObj.registration_open === false) {
      return {
        ok: false,
        error: 'Pendaftaran peserta saat ini sedang ditutup oleh panitia.',
      };
    }

    const liveRows = publicRosterRows || [];
    const confirmedCount = liveRows.filter((r) => r.status === 'Confirmed').length;
    const maxCap = typedMeta?.max_participants ?? 16;

    if (confirmedCount >= maxCap) {
      return {
        ok: false,
        error: 'Kapasitas peserta terkonfirmasi sudah penuh.',
      };
    }

    const { entryFeeIdr: normalizedFee } = normalizeLegacyTournamentFields({
      entryFeeIdr: typedMeta?.entry_fee_idr,
      tournamentStartAt: typedMeta?.tournament_start_at,
    });

    const seedIds = liveRows.map((r) => ({ registrationId: r.registration_id }));
    const cleanedFullName = params.input.fullName.trim();
    const cleanedUsername = params.input.efootballUsername.trim();
    const cleanedWhatsapp = normalizeWhatsappNumber(params.input.whatsappNumber);
    const cleanedEmail = params.input.email.trim().toLowerCase();
    const cleanedClub = params.input.clubName?.trim() || null;

    const initialCandidateId = generateRegistrationId(
      seedIds.length > 0 ? seedIds : params.existingParticipants,
      0
    );
    const proofStoragePath = buildPaymentProofStoragePath({
      tournamentId: tournamentUuid,
      registrationId: initialCandidateId,
      mimeType: proofMimeType,
      uniqueId: crypto.randomUUID().slice(0, 8),
    });

    // Upload payment proof image first so failed storage setup never leaves orphan participants
    const { error: uploadError } = await supabase.storage
      .from('payment-proofs')
      .upload(proofStoragePath, proofFile, {
        contentType: proofMimeType,
        upsert: false,
      });

    if (uploadError) {
      return {
        ok: false,
        error:
          'Gagal mengunggah bukti pembayaran ke penyimpanan Supabase. Pastikan migrasi 004_payment_proofs_storage.sql & 005_fix_public_registration_and_visibility.sql sudah dijalankan dan ukuran file maks. 5 MB.',
      };
    }

    // Prefer atomic SECURITY DEFINER RPC (inserts participant + registration + payment together)
    const { data: rpcRaw, error: rpcError } = await supabase.rpc(
      'submit_public_registration',
      {
        p_tournament_id: tournamentUuid,
        p_full_name: cleanedFullName,
        p_efootball_username: cleanedUsername,
        p_whatsapp_number: cleanedWhatsapp,
        p_email: cleanedEmail,
        p_club_name: cleanedClub,
        p_agreed_to_rules: true,
        p_payment_method: paymentMethod,
        p_payer_account_name: payerAccountName,
        p_proof_storage_path: proofStoragePath,
        p_proof_file_name: proofFile.name.slice(0, 140),
        p_proof_mime_type: proofMimeType,
        p_proof_file_size: proofFile.size,
      }
    );

    if (!rpcError) {
      const rpcRow = (
        Array.isArray(rpcRaw) ? rpcRaw[0] : rpcRaw
      ) as DbPublicRegistrationRpcRow | null | undefined;

      if (rpcRow) {
        const createdParticipant: Participant = {
          id: rpcRow.out_participant_id,
          registrationId: rpcRow.out_registration_id,
          fullName: rpcRow.out_full_name,
          efootballUsername: rpcRow.out_efootball_username,
          whatsappNumber: '',
          email: '',
          clubName:
            rpcRow.out_club_name && rpcRow.out_club_name !== 'Independen'
              ? rpcRow.out_club_name
              : cleanedClub || undefined,
          status: rpcRow.out_status,
          seed: rpcRow.out_seed ?? undefined,
          eliminated: rpcRow.out_eliminated,
          registeredAt: rpcRow.out_created_at,
          paymentStatus: 'Pending',
          agreedToRules: true,
        };

        const createdPayment: PaymentRecord = {
          id: rpcRow.out_payment_id,
          participantId: rpcRow.out_participant_id,
          registrationId: rpcRow.out_registration_id,
          participantName: rpcRow.out_full_name,
          efootballUsername: rpcRow.out_efootball_username,
          participantStatus: rpcRow.out_status,
          paymentMethod,
          provider: 'manual',
          amountIdr: Math.max(0, rpcRow.out_amount_idr ?? normalizedFee),
          status: 'Pending',
          payerAccountName,
          proofStoragePath,
          proofFileName: proofFile.name.slice(0, 140),
          proofMimeType,
          proofFileSize: proofFile.size,
          createdAt: rpcRow.out_created_at,
        };

        void broadcastTournamentUpdate(tournamentUuid, 'public_registration');
        return {
          ok: true,
          participant: createdParticipant,
          payment: createdPayment,
        };
      }
    } else if (!isMissingRpcFunctionError(rpcError)) {
      const mappedRpc = mapSupabaseRegistrationError(rpcError);
      if (mappedRpc.field) {
        return {
          ok: false,
          fieldErrors: { [mappedRpc.field]: mappedRpc.message },
          error: mappedRpc.message,
        };
      }
      return { ok: false, error: mappedRpc.message };
    }

    // Legacy fallback if migration 005_fix_public_registration_and_visibility.sql is not yet applied
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidateRegistrationId =
        attempt === 0
          ? initialCandidateId
          : attempt < 4
            ? generateRegistrationId(
                seedIds.length > 0 ? seedIds : params.existingParticipants,
                attempt
              )
            : `REG-RG26-${String(Date.now()).slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;

      const { error: insertError } = await supabase.from('participants').insert({
        tournament_id: tournamentUuid,
        registration_id: candidateRegistrationId,
        full_name: cleanedFullName,
        efootball_username: cleanedUsername,
        whatsapp_number: cleanedWhatsapp,
        email: cleanedEmail,
        club_name: cleanedClub,
        status: 'Pending',
        seed: null,
        eliminated: false,
        agreed_to_rules: true,
      });

      if (!insertError) {
        const { data: viewRow } = await supabase
          .from('public_participants_view')
          .select(
            'id, registration_id, full_name, efootball_username, club_name, seed, status, eliminated, created_at'
          )
          .eq('registration_id', candidateRegistrationId)
          .maybeSingle();

        const typedView = viewRow as DbPublicParticipantRow | null;
        if (!typedView?.id) {
          return {
            ok: false,
            error:
              'Data peserta tersimpan, namun akses baca public_participants_view diblokir. Jalankan migrasi 005_fix_public_registration_and_visibility.sql di Supabase SQL Editor.',
          };
        }

        const participantUuid = typedView.id;

        const { error: paymentInsertError } = await supabase.from('payments').insert({
          tournament_id: tournamentUuid,
          participant_id: participantUuid,
          registration_id: candidateRegistrationId,
          provider: 'manual',
          payment_method: paymentMethod,
          amount_idr: Math.max(0, normalizedFee),
          status: 'Pending',
          payer_account_name: payerAccountName,
          proof_storage_path: proofStoragePath,
          proof_file_name: proofFile.name.slice(0, 140),
          proof_mime_type: proofMimeType,
          proof_file_size: proofFile.size,
        });

        if (paymentInsertError) {
          return {
            ok: false,
            error:
              'Data peserta tersimpan, namun pencatatan bukti pembayaran ke tabel payments gagal. Jalankan migrasi SQL 005_fix_public_registration_and_visibility.sql di Supabase.',
          };
        }

        const createdParticipant: Participant = {
          id: typedView.id,
          registrationId: typedView.registration_id,
          fullName: typedView.full_name,
          efootballUsername: typedView.efootball_username,
          whatsappNumber: '',
          email: '',
          clubName:
            typedView.club_name && typedView.club_name !== 'Independen'
              ? typedView.club_name
              : cleanedClub || undefined,
          status: typedView.status,
          seed: typedView.seed ?? undefined,
          eliminated: typedView.eliminated,
          registeredAt: typedView.created_at,
          paymentStatus: 'Pending',
          agreedToRules: true,
        };

        const createdPayment: PaymentRecord = {
          id: `pay-${participantUuid}`,
          participantId: participantUuid,
          registrationId: candidateRegistrationId,
          participantName: cleanedFullName,
          efootballUsername: cleanedUsername,
          participantStatus: 'Pending',
          paymentMethod,
          provider: 'manual',
          amountIdr: Math.max(0, normalizedFee),
          status: 'Pending',
          payerAccountName,
          proofStoragePath,
          proofFileName: proofFile.name.slice(0, 140),
          proofMimeType,
          proofFileSize: proofFile.size,
          createdAt: new Date().toISOString(),
        };

        void broadcastTournamentUpdate(tournamentUuid, 'public_registration');
        return {
          ok: true,
          participant: createdParticipant,
          payment: createdPayment,
        };
      }

      const mapped = mapSupabaseRegistrationError(insertError);
      if (mapped.isRegistrationIdCollision) {
        continue;
      }

      if (mapped.field) {
        return {
          ok: false,
          fieldErrors: { [mapped.field]: mapped.message },
          error: mapped.message,
        };
      }

      return { ok: false, error: mapped.message };
    }

    return {
      ok: false,
      error: 'Gagal menghasilkan ID pendaftaran unik. Silakan coba kirim ulang.',
    };
  } catch {
    return {
      ok: false,
      error: 'Terjadi gangguan koneksi ke server saat mengirim pendaftaran.',
    };
  }
}

/**
 * Fetches full admin-only participant data (including private contacts),
 * payment proof records with signed storage URLs, and activity logs.
 * Requires active admin session via RLS.
 */
export async function fetchAdminDashboardData(
  tournamentId: string,
  timezone = 'Asia/Jakarta'
): Promise<{
  participants: Participant[] | null;
  paymentRecords: PaymentRecord[] | null;
  logs: ActivityLogEntry[] | null;
  matches: BracketMatch[] | null;
  error?: string;
}> {
  if (!supabase) {
    return { participants: null, paymentRecords: null, logs: null, matches: null };
  }

  const tournamentUuid = await resolveTournamentUuid(tournamentId);
  if (!tournamentUuid) {
    return { participants: null, paymentRecords: null, logs: null, matches: null };
  }

  try {
    const [participantsRes, extendedPaymentsRes, logsRes] = await Promise.all([
      supabase
        .from('participants')
        .select(
          'id, registration_id, full_name, efootball_username, whatsapp_number, email, club_name, seed, status, eliminated, agreed_to_rules, created_at'
        )
        .eq('tournament_id', tournamentUuid)
        .order('created_at', { ascending: false }),
      supabase
        .from('payments')
        .select(
          'id, participant_id, registration_id, provider, payment_method, amount_idr, status, payer_account_name, proof_storage_path, proof_file_name, proof_mime_type, proof_file_size, notes, paid_at, created_at'
        )
        .eq('tournament_id', tournamentUuid)
        .order('created_at', { ascending: false }),
      supabase
        .from('tournament_activity_logs')
        .select('id, actor_label, category, action, created_at')
        .eq('tournament_id', tournamentUuid)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    let paymentRowsData: DbPaymentRow[] = [];
    if (!extendedPaymentsRes.error && Array.isArray(extendedPaymentsRes.data)) {
      paymentRowsData = extendedPaymentsRes.data as DbPaymentRow[];
    } else if (extendedPaymentsRes.error) {
      // Graceful fallback before 004_payment_proofs_storage.sql is applied
      const fallbackPaymentsRes = await supabase
        .from('payments')
        .select('id, participant_id, registration_id, provider, amount_idr, status, paid_at, created_at')
        .eq('tournament_id', tournamentUuid)
        .order('created_at', { ascending: false });
      if (Array.isArray(fallbackPaymentsRes.data)) {
        paymentRowsData = fallbackPaymentsRes.data as DbPaymentRow[];
      }
    }

    if (participantsRes.error) {
      return {
        participants: null,
        paymentRecords: null,
        logs: null,
        matches: null,
        error: 'Gagal memuat data peserta admin dari Supabase.',
      };
    }

    const paymentMap = new Map<string, DbPaymentRow['status']>();
    for (const row of paymentRowsData) {
      if (!paymentMap.has(row.participant_id)) {
        paymentMap.set(row.participant_id, row.status);
      }
    }

    const participants: Participant[] = (
      (participantsRes.data as DbAdminParticipantRow[]) || []
    ).map((p) => ({
      id: p.id,
      registrationId: p.registration_id,
      fullName: p.full_name,
      efootballUsername: p.efootball_username,
      whatsappNumber: p.whatsapp_number,
      email: p.email,
      clubName: p.club_name || undefined,
      seed: p.seed ?? undefined,
      status: p.status,
      eliminated: p.eliminated,
      registeredAt: p.created_at,
      paymentStatus: mapPaymentStatusToUi(paymentMap.get(p.id)),
      agreedToRules: p.agreed_to_rules,
    }));

    const participantById = new Map(participants.map((p) => [p.id, p]));
    const storagePaths = Array.from(
      new Set(
        paymentRowsData
          .map((row) => row.proof_storage_path)
          .filter((p): p is string => Boolean(p))
      )
    );

    const signedUrlMap = new Map<string, string>();
    if (storagePaths.length > 0) {
      const { data: signedData } = await supabase.storage
        .from('payment-proofs')
        .createSignedUrls(storagePaths, 3600);
      if (Array.isArray(signedData)) {
        for (const item of signedData) {
          const safeUrl = sanitizeSafeMediaUrl(item.signedUrl);
          if (item.path && safeUrl) {
            signedUrlMap.set(item.path, safeUrl);
          }
        }
      }
    }

    const paymentRecords: PaymentRecord[] = paymentRowsData.map((row) => {
      const owner = participantById.get(row.participant_id);
      const previewUrl = row.proof_storage_path
        ? signedUrlMap.get(row.proof_storage_path) ?? null
        : null;
      return {
        id: row.id || `pay-${row.participant_id}`,
        participantId: row.participant_id,
        registrationId: row.registration_id || owner?.registrationId || '—',
        participantName: owner?.fullName || 'Peserta Terdaftar',
        efootballUsername: owner?.efootballUsername || '—',
        whatsappNumber: owner?.whatsappNumber,
        participantStatus: owner?.status || 'Pending',
        paymentMethod: row.payment_method || 'manual',
        provider: row.provider || 'manual',
        amountIdr: row.amount_idr ?? 30000,
        status: row.status,
        payerAccountName: row.payer_account_name ?? null,
        proofStoragePath: row.proof_storage_path ?? null,
        proofFileName: row.proof_file_name ?? null,
        proofMimeType: row.proof_mime_type ?? null,
        proofFileSize: row.proof_file_size ?? null,
        proofPreviewUrl: previewUrl,
        notes: row.notes ?? null,
        paidAt: row.paid_at ?? null,
        createdAt: row.created_at || new Date().toISOString(),
      };
    });

    const logs: ActivityLogEntry[] | null = Array.isArray(logsRes.data)
      ? (logsRes.data as DbActivityLogRow[]).map((log) => ({
          id: log.id,
          timestamp: formatLogTimestamp(log.created_at),
          actor: log.actor_label,
          category: log.category,
          action: log.action,
        }))
      : null;

    const matches = await fetchTournamentBracket(
      tournamentUuid,
      participants,
      timezone
    );

    return { participants, paymentRecords, logs, matches };
  } catch {
    return {
      participants: null,
      paymentRecords: null,
      logs: null,
      matches: null,
      error: 'Terjadi kesalahan saat menyinkronkan data admin.',
    };
  }
}

async function insertAdminActivityLog(params: {
  tournamentUuid: string;
  adminProfile: AdminProfile | null;
  category: ActivityLogEntry['category'];
  action: string;
  metadata?: Record<string, unknown>;
}) {
  if (!supabase) return;
  const actorLabel =
    params.adminProfile?.fullName || params.adminProfile?.email || 'Panel Admin';

  await supabase.from('tournament_activity_logs').insert({
    tournament_id: params.tournamentUuid,
    actor_id: params.adminProfile?.id ?? null,
    actor_label: actorLabel,
    category: params.category,
    action: params.action,
    metadata: params.metadata ?? {},
  });
}

export async function adminUpdateParticipantStatus(params: {
  tournamentId: string;
  participant: Participant;
  nextStatus: RegistrationStatus;
  entryFeeIdr: number;
  adminProfile: AdminProfile | null;
}): Promise<AdminMutationResult> {
  if (!supabase) return { ok: true };

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  const { error: updateError } = await supabase
    .from('participants')
    .update({ status: params.nextStatus })
    .eq('id', params.participant.id)
    .eq('tournament_id', tournamentUuid);

  if (updateError) {
    const mapped = mapSupabaseRegistrationError(updateError);
    return { ok: false, error: mapped.message };
  }

  await supabase.from('registrations').upsert(
    {
      tournament_id: tournamentUuid,
      participant_id: params.participant.id,
      registration_code: params.participant.registrationId,
      status: params.nextStatus,
      reviewed_by: params.adminProfile?.id ?? null,
      reviewed_at: new Date().toISOString(),
    },
    { onConflict: 'participant_id' }
  );

  if (params.nextStatus === 'Confirmed') {
    const { data: existingPay } = await supabase
      .from('payments')
      .select('id')
      .eq('participant_id', params.participant.id)
      .maybeSingle();

    if (!existingPay) {
      await supabase.from('payments').insert({
        tournament_id: tournamentUuid,
        participant_id: params.participant.id,
        registration_id: params.participant.registrationId,
        provider: 'manual',
        amount_idr: Math.max(0, params.entryFeeIdr),
        status: params.entryFeeIdr <= 0 ? 'Verified' : 'Pending',
      });
    }
  }

  await insertAdminActivityLog({
    tournamentUuid,
    adminProfile: params.adminProfile,
    category: 'Registration',
    action: `Status peserta ${params.participant.registrationId} (${params.participant.fullName}) diubah menjadi ${params.nextStatus}.`,
    metadata: {
      participantId: params.participant.id,
      previousStatus: params.participant.status,
      nextStatus: params.nextStatus,
    },
  });

  void broadcastTournamentUpdate(tournamentUuid, 'participant_status');
  return { ok: true };
}

export async function adminCreateParticipant(params: {
  tournamentId: string;
  input: AdminParticipantInput;
  existingParticipants: Participant[];
  entryFeeIdr: number;
  adminProfile: AdminProfile | null;
}): Promise<{ ok: boolean; participant?: Participant; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase belum terkonfigurasi.' };

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  const cleanedFullName = params.input.fullName.trim();
  const cleanedUsername = params.input.efootballUsername.trim();
  const cleanedWhatsapp = normalizeWhatsappNumber(params.input.whatsappNumber);
  const cleanedEmail = params.input.email.trim().toLowerCase();
  const cleanedClub = params.input.clubName?.trim() || null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidateId =
      attempt < 4
        ? generateRegistrationId(params.existingParticipants, attempt)
        : `REG-RG26-${String(Date.now()).slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;

    const { data, error } = await supabase
      .from('participants')
      .insert({
        tournament_id: tournamentUuid,
        registration_id: candidateId,
        full_name: cleanedFullName,
        efootball_username: cleanedUsername,
        whatsapp_number: cleanedWhatsapp,
        email: cleanedEmail,
        club_name: cleanedClub,
        seed: params.input.seed ?? null,
        status: params.input.status,
        eliminated: false,
        agreed_to_rules: true,
      })
      .select(
        'id, registration_id, full_name, efootball_username, whatsapp_number, email, club_name, seed, status, eliminated, agreed_to_rules, created_at'
      )
      .single();

    if (!error && data) {
      const row = data as DbAdminParticipantRow;

      await supabase.from('registrations').upsert(
        {
          tournament_id: tournamentUuid,
          participant_id: row.id,
          registration_code: row.registration_id,
          status: row.status,
          reviewed_by: params.adminProfile?.id ?? null,
          reviewed_at: new Date().toISOString(),
          notes: 'Ditambahkan langsung oleh admin.',
        },
        { onConflict: 'participant_id' }
      );

      if (row.status === 'Confirmed') {
        await supabase.from('payments').insert({
          tournament_id: tournamentUuid,
          participant_id: row.id,
          registration_id: row.registration_id,
          provider: 'manual',
          amount_idr: Math.max(0, params.entryFeeIdr),
          status: params.entryFeeIdr <= 0 ? 'Verified' : 'Pending',
        });
      }

      await insertAdminActivityLog({
        tournamentUuid,
        adminProfile: params.adminProfile,
        category: 'Registration',
        action: `Admin menambahkan peserta baru: ${row.full_name} (${row.registration_id}) berstatus ${row.status}.`,
        metadata: { participantId: row.id },
      });

      void broadcastTournamentUpdate(tournamentUuid, 'participant_created');
      return {
        ok: true,
        participant: {
          id: row.id,
          registrationId: row.registration_id,
          fullName: row.full_name,
          efootballUsername: row.efootball_username,
          whatsappNumber: row.whatsapp_number,
          email: row.email,
          clubName: row.club_name || undefined,
          seed: row.seed ?? undefined,
          status: row.status,
          eliminated: row.eliminated,
          registeredAt: row.created_at,
          paymentStatus: params.entryFeeIdr <= 0 && row.status === 'Confirmed' ? 'Verified' : 'Pending',
          agreedToRules: row.agreed_to_rules,
        },
      };
    }

    if (error) {
      const mapped = mapSupabaseRegistrationError(error);
      if (mapped.isRegistrationIdCollision) continue;
      return { ok: false, error: mapped.message };
    }
  }

  return { ok: false, error: 'Gagal menambahkan peserta ke database.' };
}

export async function adminUpdateParticipant(params: {
  tournamentId: string;
  participant: Participant;
  updates: AdminParticipantInput;
  adminProfile: AdminProfile | null;
}): Promise<{ ok: boolean; participant?: Participant; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase belum terkonfigurasi.' };

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  const cleanedFullName = params.updates.fullName.trim();
  const cleanedUsername = params.updates.efootballUsername.trim();
  const cleanedWhatsapp = normalizeWhatsappNumber(params.updates.whatsappNumber);
  const cleanedEmail = params.updates.email.trim().toLowerCase();
  const cleanedClub = params.updates.clubName?.trim() || null;

  const { data, error } = await supabase
    .from('participants')
    .update({
      full_name: cleanedFullName,
      efootball_username: cleanedUsername,
      whatsapp_number: cleanedWhatsapp,
      email: cleanedEmail,
      club_name: cleanedClub,
      seed: params.updates.seed ?? null,
      status: params.updates.status,
    })
    .eq('id', params.participant.id)
    .eq('tournament_id', tournamentUuid)
    .select(
      'id, registration_id, full_name, efootball_username, whatsapp_number, email, club_name, seed, status, eliminated, agreed_to_rules, created_at'
    )
    .single();

  if (error || !data) {
    const mapped = mapSupabaseRegistrationError(error || {});
    return { ok: false, error: mapped.message };
  }

  const row = data as DbAdminParticipantRow;

  await supabase.from('registrations').upsert(
    {
      tournament_id: tournamentUuid,
      participant_id: row.id,
      registration_code: row.registration_id,
      status: row.status,
      reviewed_by: params.adminProfile?.id ?? null,
      reviewed_at: new Date().toISOString(),
    },
    { onConflict: 'participant_id' }
  );

  await insertAdminActivityLog({
    tournamentUuid,
    adminProfile: params.adminProfile,
    category: 'Registration',
    action: `Data peserta ${row.registration_id} (${row.full_name}) diperbarui oleh admin.`,
    metadata: { participantId: row.id },
  });

  void broadcastTournamentUpdate(tournamentUuid, 'participant_updated');
  return {
    ok: true,
    participant: {
      ...params.participant,
      fullName: row.full_name,
      efootballUsername: row.efootball_username,
      whatsappNumber: row.whatsapp_number,
      email: row.email,
      clubName: row.club_name || undefined,
      seed: row.seed ?? undefined,
      status: row.status,
      eliminated: row.eliminated,
    },
  };
}

export async function adminDeleteParticipant(params: {
  tournamentId: string;
  participant: Participant;
  adminProfile: AdminProfile | null;
}): Promise<AdminMutationResult> {
  if (!supabase) return { ok: true };

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  const { error } = await supabase
    .from('participants')
    .delete()
    .eq('id', params.participant.id)
    .eq('tournament_id', tournamentUuid);

  if (error) {
    return {
      ok: false,
      error: 'Gagal menghapus peserta dari database. Coba muat ulang dan ulangi.',
    };
  }

  await insertAdminActivityLog({
    tournamentUuid,
    adminProfile: params.adminProfile,
    category: 'Registration',
    action: `Peserta ${params.participant.registrationId} (${params.participant.fullName}) dihapus dari turnamen.`,
    metadata: { deletedParticipantId: params.participant.id },
  });

  void broadcastTournamentUpdate(tournamentUuid, 'participant_deleted');
  return { ok: true };
}

/**
 * Automatically generates or updates Single Elimination rounds, matches, and match_participants
 * in Supabase from all Confirmed participants. Skips overwriting if matches are already Live/Completed
 * unless `forceRegenerate` is true.
 */
export async function syncTournamentBracketInSupabase(params: {
  tournamentId: string;
  participants: Participant[];
  config: Pick<TournamentConfig, 'tournamentStartAt' | 'timezone' | 'maxParticipants'>;
  adminProfile: AdminProfile | null;
  forceRegenerate?: boolean;
}): Promise<{
  ok: boolean;
  matches?: BracketMatch[];
  skippedBecauseStarted?: boolean;
  error?: string;
}> {
  if (!supabase) {
    const plan = generateSingleEliminationBracket(params.participants, params.config);
    return { ok: true, matches: plan.matches };
  }

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  try {
    const { data: existingMatches } = await supabase
      .from('matches')
      .select('id, status')
      .eq('tournament_id', tournamentUuid);

    const existingList =
      (existingMatches as { id: string; status: string }[] | null) || [];
    const hasStartedMatches = existingList.some(
      (m) =>
        m.status === 'Live' ||
        m.status === 'AwaitingResult' ||
        m.status === 'Completed'
    );

    if (hasStartedMatches && !params.forceRegenerate) {
      const current = await fetchTournamentBracket(
        tournamentUuid,
        params.participants,
        params.config.timezone
      );
      return { ok: true, skippedBecauseStarted: true, matches: current };
    }

    const plan = generateSingleEliminationBracket(params.participants, params.config);

    // Clear existing rounds (cascades to matches & match_participants)
    const { error: deleteErr } = await supabase
      .from('rounds')
      .delete()
      .eq('tournament_id', tournamentUuid);

    if (deleteErr) {
      return {
        ok: false,
        error: 'Gagal membersihkan struktur bracket sebelumnya di database.',
      };
    }

    await Promise.all([
      supabase
        .from('participants')
        .update({ eliminated: false })
        .eq('tournament_id', tournamentUuid),
      supabase
        .from('tournaments')
        .update({ champion_participant_id: null })
        .eq('id', tournamentUuid),
    ]);

    const confirmedCount = params.participants.filter(
      (p) => p.status === 'Confirmed'
    ).length;

    if (plan.rounds.length === 0) {
      return { ok: true, matches: [] };
    }

    const { data: insertedRounds, error: roundsErr } = await supabase
      .from('rounds')
      .insert(
        plan.rounds.map((r) => ({
          tournament_id: tournamentUuid,
          round_index: r.roundIndex,
          round_name: r.roundName,
          match_count: r.matchCount,
        }))
      )
      .select('id, round_index');

    if (roundsErr || !Array.isArray(insertedRounds)) {
      return {
        ok: false,
        error: 'Gagal menyimpan babak bracket ke database.',
      };
    }

    const roundIdByIndex = new Map<number, string>();
    for (const r of insertedRounds as { id: string; round_index: number }[]) {
      roundIdByIndex.set(r.round_index, r.id);
    }

    const matchUuidByCode = new Map<string, string>();
    for (const m of plan.matches) {
      matchUuidByCode.set(m.matchCode, crypto.randomUUID());
    }

    // Insert from Grand Final backward to Round 0 so next_match_id FK always exists
    for (let r = plan.rounds.length - 1; r >= 0; r--) {
      const roundMatches = plan.matches.filter((m) => m.roundIndex === r);
      const roundUuid = roundIdByIndex.get(r);
      if (!roundUuid || roundMatches.length === 0) continue;

      const { error: matchesErr } = await supabase.from('matches').insert(
        roundMatches.map((m) => ({
          id: matchUuidByCode.get(m.matchCode)!,
          tournament_id: tournamentUuid,
          round_id: roundUuid,
          match_code: m.matchCode,
          match_number: m.matchNumber,
          slot_index: m.slotIndex,
          status: m.status,
          is_bye: m.status === 'Bye',
          scheduled_at: m.scheduledAtIso,
          next_match_id: m.nextMatchId
            ? matchUuidByCode.get(m.nextMatchId) ?? null
            : null,
          next_match_slot: m.nextMatchSlot,
          winner_participant_id: m.winnerId,
        }))
      );

      if (matchesErr) {
        return {
          ok: false,
          error: 'Gagal menyimpan jadwal pertandingan bracket ke database.',
        };
      }
    }

    const participantRows = plan.matches.flatMap((m) => {
      const matchUuid = matchUuidByCode.get(m.matchCode)!;
      return [
        {
          match_id: matchUuid,
          participant_id: m.playerA.participantId,
          slot: 'A',
          is_bye: Boolean(m.playerA.isBye),
          arrival_state: 'Not Arrived',
        },
        {
          match_id: matchUuid,
          participant_id: m.playerB.participantId,
          slot: 'B',
          is_bye: Boolean(m.playerB.isBye),
          arrival_state: 'Not Arrived',
        },
      ];
    });

    const { error: mpErr } = await supabase
      .from('match_participants')
      .insert(participantRows);

    if (mpErr) {
      return {
        ok: false,
        error: 'Gagal menyimpan slot peserta pertandingan ke database.',
      };
    }

    const bracketCapacity = (plan.rounds[0]?.matchCount ?? 4) * 2;
    await insertAdminActivityLog({
      tournamentUuid,
      adminProfile: params.adminProfile,
      category: 'Bracket',
      action:
        confirmedCount > 0
          ? `Struktur bracket ${bracketCapacity} peserta (${plan.matches.length} pertandingan) disinkronkan untuk ${confirmedCount} peserta terkonfirmasi.`
          : `Struktur awal bracket ${bracketCapacity} peserta (${plan.matches.length} pertandingan) dibuat dan siap diisi pendaftar.`,
      metadata: { confirmedCount, matchCount: plan.matches.length, bracketCapacity },
    });

    const persisted = await fetchTournamentBracket(
      tournamentUuid,
      params.participants,
      params.config.timezone
    );
    void broadcastTournamentUpdate(tournamentUuid, 'bracket_synced');
    return { ok: true, matches: persisted };
  } catch {
    return {
      ok: false,
      error: 'Terjadi gangguan koneksi saat membuat bracket otomatis.',
    };
  }
}

/**
 * Persists manual Phase 5 bracket edits (drag-and-drop, swap, pairing edit, slot clear/reset)
 * to Supabase `matches`, `match_participants`, and `tournament_activity_logs`.
 */
export async function saveEditedBracketToSupabase(params: {
  tournamentId: string;
  matches: BracketMatch[];
  participants: Participant[];
  adminProfile: AdminProfile | null;
  auditAction: string;
  auditMetadata?: Record<string, unknown>;
  clearMatchResults?: boolean;
}): Promise<{
  ok: boolean;
  matches?: BracketMatch[];
  error?: string;
}> {
  if (!supabase) {
    return { ok: true, matches: params.matches };
  }

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  if (params.matches.length === 0) {
    return { ok: true, matches: [] };
  }

  const hasNonUuid = params.matches.some((m) => !UUID_REGEX.test(m.id));
  if (hasNonUuid) {
    return {
      ok: false,
      error:
        'Struktur bracket belum tersinkron dengan database. Klik "Sinkronkan Otomatis" terlebih dahulu.',
    };
  }

  try {
    if (params.clearMatchResults) {
      const matchIds = params.matches.map((m) => m.id);
      await Promise.all([
        supabase.from('match_results').delete().in('match_id', matchIds),
        supabase.from('match_timers').delete().in('match_id', matchIds),
        supabase
          .from('participants')
          .update({ eliminated: false })
          .eq('tournament_id', tournamentUuid),
        supabase
          .from('tournaments')
          .update({ champion_participant_id: null })
          .eq('id', tournamentUuid),
      ]);
    }

    const matchUpdates = params.matches.map((m) =>
      supabase!
        .from('matches')
        .update({
          status: m.status,
          is_bye: m.status === 'Bye',
          winner_participant_id: m.winnerId,
        })
        .eq('id', m.id)
        .eq('tournament_id', tournamentUuid)
    );

    const updateResults = await Promise.all(matchUpdates);
    const failedUpdate = updateResults.find((r) => r.error);
    if (failedUpdate?.error) {
      return {
        ok: false,
        error: 'Gagal menyimpan status pertandingan hasil edit ke database.',
      };
    }

    const participantRows = params.matches.flatMap((m) => [
      {
        match_id: m.id,
        participant_id: m.playerA.participantId,
        slot: 'A',
        is_bye: Boolean(m.playerA.isBye),
        arrival_state: m.playerA.arrivalState || 'Not Arrived',
      },
      {
        match_id: m.id,
        participant_id: m.playerB.participantId,
        slot: 'B',
        is_bye: Boolean(m.playerB.isBye),
        arrival_state: m.playerB.arrivalState || 'Not Arrived',
      },
    ]);

    const { error: mpErr } = await supabase
      .from('match_participants')
      .upsert(participantRows, { onConflict: 'match_id,slot' });

    if (mpErr) {
      return {
        ok: false,
        error: 'Gagal menyimpan perubahan slot peserta bracket ke database.',
      };
    }

    await insertAdminActivityLog({
      tournamentUuid,
      adminProfile: params.adminProfile,
      category: 'Bracket',
      action: params.auditAction,
      metadata: params.auditMetadata ?? {},
    });

    const persisted = await fetchTournamentBracket(
      tournamentUuid,
      params.participants
    );
    void broadcastTournamentUpdate(tournamentUuid, 'bracket_edited');
    return { ok: true, matches: persisted };
  } catch {
    return {
      ok: false,
      error: 'Terjadi gangguan koneksi saat menyimpan perubahan bracket.',
    };
  }
}

/**
 * Persists Phase 7 match result confirmation, walkover, or result correction/reversion
 * along with automatic winner advancement, participant eliminations, champion ID,
 * and audit logging.
 */
export async function saveMatchResultToSupabase(params: {
  tournamentId: string;
  targetMatchId: string;
  matches: BracketMatch[];
  participants: Participant[];
  eliminatedParticipantIds: Set<string>;
  championId: string | null;
  affectedMatchIds: string[];
  revertedMatchIds: string[];
  adminProfile: AdminProfile | null;
  auditAction: string;
  auditMetadata?: Record<string, unknown>;
}): Promise<{
  ok: boolean;
  matches?: BracketMatch[];
  championId?: string | null;
  error?: string;
}> {
  if (!supabase) {
    return { ok: true, matches: params.matches, championId: params.championId };
  }

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  const hasNonUuid = params.matches.some((m) => !UUID_REGEX.test(m.id));
  if (hasNonUuid) {
    return {
      ok: false,
      error:
        'Struktur bracket belum tersinkron dengan database. Sinkronkan bracket terlebih dahulu.',
    };
  }

  try {
    const affectedSet = new Set(params.affectedMatchIds);
    const affectedMatches = params.matches.filter((m) => affectedSet.has(m.id));

    if (params.revertedMatchIds.length > 0) {
      const { error: delResultErr } = await supabase
        .from('match_results')
        .delete()
        .in('match_id', params.revertedMatchIds);

      if (delResultErr) {
        return {
          ok: false,
          error: 'Gagal menghapus catatan hasil lama yang terdampak koreksi.',
        };
      }
    }

    const targetMatch = params.matches.find((m) => m.id === params.targetMatchId);
    if (
      targetMatch &&
      targetMatch.status === 'Completed' &&
      targetMatch.winnerId &&
      targetMatch.scoreA !== null &&
      targetMatch.scoreB !== null
    ) {
      if (
        !Number.isInteger(targetMatch.scoreA) ||
        targetMatch.scoreA < 0 ||
        !Number.isInteger(targetMatch.scoreB) ||
        targetMatch.scoreB < 0
      ) {
        return {
          ok: false,
          error: 'Skor pertandingan harus berupa bilangan bulat 0 atau lebih.',
        };
      }

      const cleanNotes = targetMatch.resultNotes
        ? targetMatch.resultNotes.trim().slice(0, 500) || null
        : null;

      const { error: upsertResErr } = await supabase.from('match_results').upsert(
        {
          match_id: targetMatch.id,
          score_a: targetMatch.scoreA,
          score_b: targetMatch.scoreB,
          penalty_a: targetMatch.penaltyA ?? null,
          penalty_b: targetMatch.penaltyB ?? null,
          winner_participant_id: targetMatch.winnerId,
          is_walkover: Boolean(targetMatch.isWalkover),
          notes: cleanNotes,
          confirmed_by: params.adminProfile?.id ?? null,
          confirmed_at: new Date().toISOString(),
        },
        { onConflict: 'match_id' }
      );

      if (upsertResErr) {
        return {
          ok: false,
          error: 'Gagal menyimpan skor resmi pertandingan ke database.',
        };
      }
    }

    const matchesToUpdate = affectedMatches.length > 0 ? affectedMatches : params.matches;
    const matchUpdateResults = await Promise.all(
      matchesToUpdate.map((m) =>
        supabase!
          .from('matches')
          .update({
            status: m.status,
            is_bye: m.status === 'Bye',
            winner_participant_id: m.winnerId,
          })
          .eq('id', m.id)
          .eq('tournament_id', tournamentUuid)
      )
    );

    const failedMatchUpdate = matchUpdateResults.find((r) => r.error);
    if (failedMatchUpdate?.error) {
      return {
        ok: false,
        error: 'Gagal memperbarui status progres pertandingan pada bracket.',
      };
    }

    const participantSlotRows = matchesToUpdate.flatMap((m) => [
      {
        match_id: m.id,
        participant_id: m.playerA.participantId,
        slot: 'A',
        is_bye: Boolean(m.playerA.isBye),
        arrival_state: m.playerA.arrivalState || 'Not Arrived',
      },
      {
        match_id: m.id,
        participant_id: m.playerB.participantId,
        slot: 'B',
        is_bye: Boolean(m.playerB.isBye),
        arrival_state: m.playerB.arrivalState || 'Not Arrived',
      },
    ]);

    if (participantSlotRows.length > 0) {
      const { error: mpErr } = await supabase
        .from('match_participants')
        .upsert(participantSlotRows, { onConflict: 'match_id,slot' });

      if (mpErr) {
        return {
          ok: false,
          error: 'Gagal memajukan pemenang ke slot babak berikutnya.',
        };
      }
    }

    // Clear active timer on target/reverted matches
    const timerCleanupIds = Array.from(
      new Set([params.targetMatchId, ...params.revertedMatchIds])
    );
    await supabase.from('match_timers').delete().in('match_id', timerCleanupIds);

    // Sync participant elimination states and champion ID
    const elimIds = Array.from(params.eliminatedParticipantIds);
    const activeIds = params.participants
      .map((p) => p.id)
      .filter((id) => !params.eliminatedParticipantIds.has(id));

    const [elimRes, activeRes, champRes] = await Promise.all([
      elimIds.length > 0
        ? supabase
            .from('participants')
            .update({ eliminated: true })
            .eq('tournament_id', tournamentUuid)
            .in('id', elimIds)
        : Promise.resolve({ error: null }),
      activeIds.length > 0
        ? supabase
            .from('participants')
            .update({ eliminated: false })
            .eq('tournament_id', tournamentUuid)
            .in('id', activeIds)
        : Promise.resolve({ error: null }),
      supabase
        .from('tournaments')
        .update({ champion_participant_id: params.championId })
        .eq('id', tournamentUuid),
    ]);

    if (elimRes.error || activeRes.error || champRes.error) {
      return {
        ok: false,
        error: 'Skor tersimpan, namun gagal memperbarui status eliminasi atau juara turnamen.',
      };
    }

    await insertAdminActivityLog({
      tournamentUuid,
      adminProfile: params.adminProfile,
      category: 'Match',
      action: params.auditAction,
      metadata: params.auditMetadata ?? {},
    });

    const refreshedParticipants = params.participants.map((p) => ({
      ...p,
      eliminated: params.eliminatedParticipantIds.has(p.id),
    }));
    const persisted = await fetchTournamentBracket(
      tournamentUuid,
      refreshedParticipants
    );
    void broadcastTournamentUpdate(tournamentUuid, 'match_result_saved');
    return {
      ok: true,
      matches: persisted,
      championId: params.championId,
    };
  } catch {
    return {
      ok: false,
      error: 'Terjadi gangguan koneksi saat mengonfirmasi hasil pertandingan.',
    };
  }
}

export type MatchTimerControlAction =
  | { type: 'start_stage'; stage: TimerStage }
  | { type: 'pause'; remainingSeconds: number }
  | { type: 'resume'; stage: TimerStage; remainingSeconds: number }
  | { type: 'reset' };

/**
 * Controls live match stage and server-anchored countdown timer in Supabase
 * (`matches.status` + `match_timers`), writes an audit log entry, and broadcasts
 * the live update to connected spectators.
 */
export async function saveMatchTimerControlToSupabase(params: {
  tournamentId: string;
  match: BracketMatch;
  action: MatchTimerControlAction;
  timersConfig: TournamentConfig['timers'];
  participants: Participant[];
  adminProfile: AdminProfile | null;
}): Promise<{
  ok: boolean;
  matches?: BracketMatch[];
  error?: string;
}> {
  if (!supabase) {
    return { ok: true };
  }

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  if (!UUID_REGEX.test(params.match.id)) {
    return {
      ok: false,
      error: 'Pertandingan belum tersinkron dengan database.',
    };
  }

  try {
    const nowIso = new Date().toISOString();
    const code =
      params.match.matchCode ||
      `M-${String(params.match.matchNumber).padStart(2, '0')}`;

    if (params.action.type === 'reset') {
      const [{ error: matchErr }, { error: timerErr }] = await Promise.all([
        supabase
          .from('matches')
          .update({ status: 'Upcoming' })
          .eq('id', params.match.id)
          .eq('tournament_id', tournamentUuid),
        supabase.from('match_timers').delete().eq('match_id', params.match.id),
      ]);

      if (matchErr || timerErr) {
        return { ok: false, error: 'Gagal mereset timer pertandingan.' };
      }

      await insertAdminActivityLog({
        tournamentUuid,
        adminProfile: params.adminProfile,
        category: 'Timer',
        action: `Timer pertandingan ${code} direset dan status dikembalikan ke Terjadwal.`,
        metadata: { matchId: params.match.id },
      });
    } else if (params.action.type === 'pause') {
      const safeRemaining = Math.max(0, Math.floor(params.action.remainingSeconds));
      const { error: timerErr } = await supabase
        .from('match_timers')
        .update({
          status: 'paused',
          remaining_seconds: safeRemaining,
          paused_at: nowIso,
          ends_at: null,
          updated_by: params.adminProfile?.id ?? null,
        })
        .eq('match_id', params.match.id);

      if (timerErr) {
        return { ok: false, error: 'Gagal menjeda timer pertandingan.' };
      }

      await insertAdminActivityLog({
        tournamentUuid,
        adminProfile: params.adminProfile,
        category: 'Timer',
        action: `Timer pertandingan ${code} dijeda pada sisa ${safeRemaining} detik.`,
        metadata: { matchId: params.match.id, remainingSeconds: safeRemaining },
      });
    } else if (params.action.type === 'resume') {
      const safeRemaining = Math.max(1, Math.floor(params.action.remainingSeconds));
      const endsAtIso = new Date(Date.now() + safeRemaining * 1000).toISOString();
      const nextStatus: BracketMatch['status'] =
        params.action.stage === 'Player Arrival'
          ? 'Waiting'
          : params.action.stage === 'Match Preparation'
            ? 'Preparation'
            : 'Live';

      const [{ error: matchErr }, { error: timerErr }] = await Promise.all([
        supabase
          .from('matches')
          .update({ status: nextStatus })
          .eq('id', params.match.id)
          .eq('tournament_id', tournamentUuid),
        supabase.from('match_timers').upsert(
          {
            match_id: params.match.id,
            stage: params.action.stage,
            duration_seconds:
              params.match.timerDurationSeconds ??
              getStageDurationSeconds(params.action.stage, params.timersConfig),
            remaining_seconds: safeRemaining,
            status: 'running',
            started_at: nowIso,
            paused_at: null,
            ends_at: endsAtIso,
            updated_by: params.adminProfile?.id ?? null,
          },
          { onConflict: 'match_id' }
        ),
      ]);

      if (matchErr || timerErr) {
        return { ok: false, error: 'Gagal melanjutkan timer pertandingan.' };
      }

      await insertAdminActivityLog({
        tournamentUuid,
        adminProfile: params.adminProfile,
        category: 'Timer',
        action: `Timer pertandingan ${code} dilanjutkan (${TIMER_STAGE_LABELS[params.action.stage]}).`,
        metadata: { matchId: params.match.id, stage: params.action.stage },
      });
    } else {
      const stage = params.action.stage;
      const durationSeconds = Math.max(
        1,
        getStageDurationSeconds(stage, params.timersConfig)
      );
      const endsAtIso = new Date(Date.now() + durationSeconds * 1000).toISOString();
      const nextStatus: BracketMatch['status'] =
        stage === 'Player Arrival'
          ? 'Waiting'
          : stage === 'Match Preparation'
            ? 'Preparation'
            : 'Live';

      const [{ error: matchErr }, { error: timerErr }] = await Promise.all([
        supabase
          .from('matches')
          .update({ status: nextStatus })
          .eq('id', params.match.id)
          .eq('tournament_id', tournamentUuid),
        supabase.from('match_timers').upsert(
          {
            match_id: params.match.id,
            stage,
            duration_seconds: durationSeconds,
            remaining_seconds: durationSeconds,
            status: 'running',
            started_at: nowIso,
            paused_at: null,
            ends_at: endsAtIso,
            updated_by: params.adminProfile?.id ?? null,
          },
          { onConflict: 'match_id' }
        ),
      ]);

      if (matchErr || timerErr) {
        return {
          ok: false,
          error: 'Gagal memulai tahap timer pertandingan di database.',
        };
      }

      await insertAdminActivityLog({
        tournamentUuid,
        adminProfile: params.adminProfile,
        category: 'Timer',
        action: `Pertandingan ${code} memulai tahap ${TIMER_STAGE_LABELS[stage]} (${Math.round(durationSeconds / 60)} menit).`,
        metadata: { matchId: params.match.id, stage, durationSeconds },
      });
    }

    const persisted = await fetchTournamentBracket(
      tournamentUuid,
      params.participants
    );
    void broadcastTournamentUpdate(tournamentUuid, 'match_timer_updated');
    return { ok: true, matches: persisted };
  } catch {
    return {
      ok: false,
      error: 'Terjadi gangguan koneksi saat mengatur timer pertandingan.',
    };
  }
}

/**
 * Persists tournament metadata and stage timer durations to Supabase.
 */
export async function saveTournamentSettingsToSupabase(params: {
  config: TournamentConfig;
  adminProfile: AdminProfile | null;
}): Promise<AdminMutationResult> {
  if (!supabase) return { ok: true };

  const tournamentUuid = await resolveTournamentUuid(params.config.id);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  try {
    const [{ error: tErr }, { error: sErr }] = await Promise.all([
      supabase
        .from('tournaments')
        .update({
          name: params.config.name.trim(),
          max_participants: params.config.maxParticipants,
          entry_fee_idr: Math.max(0, params.config.entryFeeIdr),
        })
        .eq('id', tournamentUuid),
      supabase
        .from('tournament_settings')
        .upsert(
          {
            tournament_id: tournamentUuid,
            arrival_minutes: Math.max(1, params.config.timers.arrivalMinutes),
            preparation_minutes: Math.max(1, params.config.timers.preparationMinutes),
            main_match_minutes: Math.max(1, params.config.timers.mainMatchMinutes),
            first_extra_time_minutes: Math.max(
              1,
              params.config.timers.firstExtraTimeMinutes
            ),
            second_extra_time_minutes: Math.max(
              1,
              params.config.timers.secondExtraTimeMinutes
            ),
            penalty_prep_minutes: Math.max(1, params.config.timers.penaltyPrepMinutes),
            transition_buffer_minutes: Math.max(
              0,
              params.config.timers.transitionBufferMinutes
            ),
          },
          { onConflict: 'tournament_id' }
        ),
    ]);

    if (tErr || sErr) {
      return {
        ok: false,
        error: 'Gagal menyimpan pengaturan turnamen ke database.',
      };
    }

    await insertAdminActivityLog({
      tournamentUuid,
      adminProfile: params.adminProfile,
      category: 'Settings',
      action: 'Pengaturan turnamen dan standar durasi timer diperbarui oleh admin.',
    });

    void broadcastTournamentUpdate(tournamentUuid, 'settings_updated');
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Terjadi gangguan koneksi saat menyimpan pengaturan turnamen.',
    };
  }
}

export async function adminUpdatePaymentStatus(params: {
  tournamentId: string;
  payment: PaymentRecord;
  nextStatus: 'Verified' | 'Failed' | 'Pending';
  confirmParticipant?: boolean;
  notes?: string;
  adminProfile: AdminProfile | null;
}): Promise<AdminMutationResult> {
  if (!supabase) return { ok: true };

  const tournamentUuid = await resolveTournamentUuid(params.tournamentId);
  if (!tournamentUuid) {
    return { ok: false, error: 'Turnamen tidak ditemukan di database.' };
  }

  try {
    const nowIso = new Date().toISOString();
    const { error: payError } = await supabase
      .from('payments')
      .update({
        status: params.nextStatus,
        paid_at: params.nextStatus === 'Verified' ? nowIso : null,
        verified_by: params.adminProfile?.id ?? null,
        ...(params.notes !== undefined ? { notes: params.notes.trim() || null } : {}),
      })
      .eq('id', params.payment.id)
      .eq('tournament_id', tournamentUuid);

    if (payError) {
      return {
        ok: false,
        error: 'Gagal memperbarui status bukti pembayaran di database.',
      };
    }

    if (
      params.nextStatus === 'Verified' &&
      params.confirmParticipant &&
      params.payment.participantStatus !== 'Confirmed'
    ) {
      await supabase
        .from('participants')
        .update({ status: 'Confirmed' })
        .eq('id', params.payment.participantId)
        .eq('tournament_id', tournamentUuid);

      await supabase.from('registrations').upsert(
        {
          tournament_id: tournamentUuid,
          participant_id: params.payment.participantId,
          registration_code: params.payment.registrationId,
          status: 'Confirmed',
          reviewed_by: params.adminProfile?.id ?? null,
          reviewed_at: nowIso,
        },
        { onConflict: 'participant_id' }
      );
    }

    const actionLabel =
      params.nextStatus === 'Verified'
        ? params.confirmParticipant
          ? `Bukti pembayaran ${params.payment.registrationId} (${params.payment.participantName}) diverifikasi dan peserta dikonfirmasi.`
          : `Bukti pembayaran ${params.payment.registrationId} (${params.payment.participantName}) diverifikasi lunas.`
        : params.nextStatus === 'Failed'
          ? `Bukti pembayaran ${params.payment.registrationId} (${params.payment.participantName}) ditolak oleh admin.`
          : `Status bukti pembayaran ${params.payment.registrationId} dikembalikan ke Pending.`;

    await insertAdminActivityLog({
      tournamentUuid,
      adminProfile: params.adminProfile,
      category: 'Payment',
      action: actionLabel,
      metadata: {
        paymentId: params.payment.id,
        participantId: params.payment.participantId,
        nextStatus: params.nextStatus,
      },
    });

    void broadcastTournamentUpdate(tournamentUuid, 'payment_updated');
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Terjadi gangguan koneksi saat memperbarui status pembayaran.',
    };
  }
}




