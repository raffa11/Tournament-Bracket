import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProtectedAdminRoute } from './components/ProtectedAdminRoute';
import { PublicFooter } from './components/PublicFooter';
import { PublicHeader } from './components/PublicHeader';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import {
  INITIAL_ACTIVITY_LOGS,
  INITIAL_BRACKET_MATCHES,
  INITIAL_PARTICIPANTS,
  INITIAL_TOURNAMENT_CONFIG,
} from './data/mockTournament';
import { parseAppRoute, routeToPath, type AppEnvironment } from './lib/auth';
import { subscribeTournamentRealtime } from './lib/realtime';
import {
  adminCreateParticipant,
  adminDeleteParticipant,
  adminUpdateParticipant,
  adminUpdateParticipantStatus,
  adminUpdatePaymentStatus,
  fetchAdminDashboardData,
  fetchPublicTournamentSnapshot,
  isSupabaseConfigured,
  saveEditedBracketToSupabase,
  saveMatchResultToSupabase,
  saveMatchTimerControlToSupabase,
  saveTournamentSettingsToSupabase,
  submitPublicRegistration,
  syncTournamentBracketInSupabase,
  type MatchTimerControlAction,
} from './lib/supabase';
import { AdminDashboard } from './pages/AdminDashboard';
import { BracketPage } from './pages/BracketPage';
import { HomePage } from './pages/HomePage';
import { MatchesPage } from './pages/MatchesPage';
import { ParticipantsPage } from './pages/ParticipantsPage';
import { RegisterPage } from './pages/RegisterPage';
import { ChampionPage, ResultsPage, RulesPage } from './pages/SecondaryPublicPages';
import type {
  ActivityLogEntry,
  AdminMutationResult,
  AdminParticipantInput,
  BracketMatch,
  Participant,
  PaymentRecord,
  PublicPage,
  RegistrationFormInput,
  RegistrationStatus,
  RegistrationSubmitResult,
  TournamentConfig,
} from './types/tournament';
import {
  confirmMatchResultInBracket,
  generateSingleEliminationBracket,
  revertMatchResultInBracket,
  type MatchResultConfirmationInput,
} from './utils/bracket';
import {
  computeServerSyncedRemainingSeconds,
  getStageDurationSeconds,
  TIMER_STAGE_LABELS,
} from './utils/realtime';
import {
  generateRegistrationId,
  normalizeBracketPreset,
  normalizeWhatsappNumber,
  sanitizeSafeMediaUrl,
  validatePaymentStepInput,
  validateRegistrationInput,
  type BracketCapacityPreset,
} from './utils/tournament';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function TournamentShell() {
  const initialRoute = parseAppRoute(window.location.pathname);
  const [environment, setEnvironment] = useState<AppEnvironment>(
    initialRoute.environment
  );
  const [publicPage, setPublicPage] = useState<PublicPage>(initialRoute.publicPage);
  const [config, setConfig] = useState<TournamentConfig>(INITIAL_TOURNAMENT_CONFIG);
  const [participants, setParticipants] = useState<Participant[]>(INITIAL_PARTICIPANTS);
  const [paymentRecords, setPaymentRecords] = useState<PaymentRecord[]>([]);
  const [matches, setMatches] = useState<BracketMatch[]>(INITIAL_BRACKET_MATCHES);
  const [logs, setLogs] = useState<ActivityLogEntry[]>(INITIAL_ACTIVITY_LOGS);
  const { profile, accessStatus, signOut } = useAuth();

  // Sync browser back/forward navigation with route state
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseAppRoute(window.location.pathname);
      setEnvironment(parsed.environment);
      setPublicPage(parsed.publicPage);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const refreshPublicData = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const {
      config: dbConfig,
      participants: dbRoster,
      matches: dbMatches,
    } = await fetchPublicTournamentSnapshot();
    if (dbConfig) {
      setConfig((prev) => ({ ...prev, ...dbConfig }));
    }
    if (dbRoster) {
      setParticipants(dbRoster);
    }
    if (dbMatches) {
      setMatches(dbMatches);
    }
  }, []);

  const refreshAdminData = useCallback(async () => {
    if (!isSupabaseConfigured || accessStatus !== 'authorized') return;
    const {
      participants: adminParticipants,
      paymentRecords: adminPayments,
      logs: adminLogs,
      matches: dbMatches,
    } = await fetchAdminDashboardData(config.id, config.timezone);

    if (adminPayments) {
      setPaymentRecords(adminPayments);
    }

    if (adminParticipants) {
      setParticipants(adminParticipants);
      const expectedPreset = normalizeBracketPreset(config.maxParticipants);
      const expectedMatchCount = expectedPreset - 1;
      const hasStarted = (dbMatches || []).some(
        (m) =>
          m.status === 'Live' ||
          m.status === 'AwaitingResult' ||
          m.status === 'Completed' ||
          m.status === 'Waiting' ||
          m.status === 'Preparation'
      );

      if (
        dbMatches &&
        !hasStarted &&
        dbMatches.length !== expectedMatchCount
      ) {
        const syncRes = await syncTournamentBracketInSupabase({
          tournamentId: config.id,
          participants: adminParticipants,
          config: {
            tournamentStartAt: config.tournamentStartAt,
            timezone: config.timezone,
            maxParticipants: expectedPreset,
          },
          adminProfile: profile,
        });
        if (syncRes.ok && syncRes.matches) {
          setMatches(syncRes.matches);
          if (!syncRes.skippedBecauseStarted) {
            setConfig((prev) => ({ ...prev, championId: null }));
          }
          const refreshed = await fetchAdminDashboardData(config.id, config.timezone);
          if (refreshed.paymentRecords) setPaymentRecords(refreshed.paymentRecords);
          if (refreshed.logs) setLogs(refreshed.logs);
          return;
        }
      }
    }
    if (dbMatches) {
      setMatches(dbMatches);
    }
    if (adminLogs) {
      setLogs(adminLogs);
    }
  }, [
    accessStatus,
    config.id,
    config.maxParticipants,
    config.timezone,
    config.tournamentStartAt,
    profile,
  ]);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const environmentRef = useRef<AppEnvironment>(environment);
  environmentRef.current = environment;

  // Load public tournament config and public-safe participant roster on mount
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    refreshPublicData();
  }, [refreshPublicData]);

  // Load full admin roster (with private contacts) and audit logs when authorized
  useEffect(() => {
    if (isSupabaseConfigured && accessStatus === 'authorized') {
      refreshAdminData();
    }
  }, [accessStatus, refreshAdminData]);

  // Subscribe to Supabase Realtime (Postgres CDC + broadcast sync + reconnect reconciliation)
  useEffect(() => {
    if (!isSupabaseConfigured || !UUID_REGEX.test(config.id)) return;

    const isAdminAuthorized = accessStatus === 'authorized';
    const unsubscribe = subscribeTournamentRealtime({
      tournamentUuid: config.id,
      isAdmin: isAdminAuthorized,
      onSync: () => {
        void refreshPublicData();
        if (isAdminAuthorized && environmentRef.current === 'admin') {
          void refreshAdminData();
        }
      },
    });

    return () => unsubscribe();
  }, [accessStatus, config.id, refreshAdminData, refreshPublicData]);

  // Reconcile state across devices when returning to tab or browser window
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let lastSyncAt = 0;
    const triggerFocusSync = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastSyncAt < 2500) return;
      lastSyncAt = now;
      void refreshPublicData();
      if (accessStatus === 'authorized' && environmentRef.current === 'admin') {
        void refreshAdminData();
      }
    };

    window.addEventListener('focus', triggerFocusSync);
    document.addEventListener('visibilitychange', triggerFocusSync);
    return () => {
      window.removeEventListener('focus', triggerFocusSync);
      document.removeEventListener('visibilitychange', triggerFocusSync);
    };
  }, [accessStatus, refreshAdminData, refreshPublicData]);

  // Server-anchored 1-second display tick when any match has a running timer
  const hasRunningTimer = useMemo(
    () => matches.some((m) => m.timerStatus === 'running' && m.status !== 'Completed'),
    [matches]
  );

  useEffect(() => {
    if (!hasRunningTimer) return;
    setNowMs(Date.now());
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [hasRunningTimer]);

  const effectiveMatches = useMemo(() => {
    const expectedPreset = normalizeBracketPreset(config.maxParticipants);
    const expectedMatchCount = expectedPreset - 1;
    const hasStarted = matches.some(
      (m) =>
        m.status === 'Live' ||
        m.status === 'AwaitingResult' ||
        m.status === 'Completed' ||
        m.status === 'Waiting' ||
        m.status === 'Preparation'
    );

    if (!hasStarted && matches.length !== expectedMatchCount) {
      return generateSingleEliminationBracket(participants, {
        tournamentStartAt: config.tournamentStartAt,
        timezone: config.timezone,
        maxParticipants: expectedPreset,
      }).matches;
    }

    return matches;
  }, [
    config.maxParticipants,
    config.timezone,
    config.tournamentStartAt,
    matches,
    participants,
  ]);

  const syncedMatches = useMemo(
    () =>
      effectiveMatches.map((m) => {
        const computedRemaining = computeServerSyncedRemainingSeconds(m, nowMs);
        if (computedRemaining === m.remainingSeconds) return m;
        return {
          ...m,
          remainingSeconds: computedRemaining,
        };
      }),
    [effectiveMatches, nowMs]
  );

  const syncHistory = useCallback((nextEnv: AppEnvironment, nextPage: PublicPage) => {
    const targetPath = routeToPath(nextEnv, nextPage);
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  }, []);

  const navigatePublic = useCallback(
    (page: PublicPage) => {
      setPublicPage(page);
      setEnvironment('public');
      syncHistory('public', page);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (
        isSupabaseConfigured &&
        (page === 'participants' ||
          page === 'register' ||
          page === 'home' ||
          page === 'bracket' ||
          page === 'matches' ||
          page === 'results' ||
          page === 'champion')
      ) {
        refreshPublicData();
      }
    },
    [refreshPublicData, syncHistory]
  );

  const openAdmin = useCallback(() => {
    setEnvironment('admin');
    syncHistory('admin', publicPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [publicPage, syncHistory]);

  const handleRegisterParticipant = async (
    input: RegistrationFormInput
  ): Promise<RegistrationSubmitResult> => {
    if (isSupabaseConfigured) {
      const result = await submitPublicRegistration({
        tournamentId: config.id,
        input,
        existingParticipants: participants,
      });

      if (result.ok && result.participant) {
        setParticipants((prev) => [result.participant!, ...prev]);
        setLogs((prev) => [
          {
            id: `log-${Date.now()}`,
            timestamp: 'Baru saja',
            actor: 'Portal Publik',
            category: 'Registration',
            action: `Pendaftaran peserta baru diterima: ${result.participant!.fullName} (${result.participant!.registrationId}).`,
          },
          ...prev,
        ]);
        refreshPublicData();
      }

      return result;
    }

    const validation = validateRegistrationInput(input, participants, {
      requireRulesAgreement: true,
    });
    if (!validation.valid) {
      return { ok: false, fieldErrors: validation.errors };
    }

    const paymentValidation = validatePaymentStepInput({
      paymentMethod: input.paymentMethod,
      payerAccountName: input.payerAccountName,
      paymentProofFile: input.paymentProofFile ?? null,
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

    const registrationId = generateRegistrationId(participants);
    const participantId = `p-${Date.now()}`;
    const created: Participant = {
      id: participantId,
      registrationId,
      fullName: input.fullName.trim(),
      efootballUsername: input.efootballUsername.trim(),
      whatsappNumber: normalizeWhatsappNumber(input.whatsappNumber),
      email: input.email.trim().toLowerCase(),
      clubName: input.clubName?.trim() || undefined,
      status: 'Pending',
      eliminated: false,
      registeredAt: new Date().toISOString(),
      paymentStatus: 'Pending',
      agreedToRules: true,
    };

    const proofFile = input.paymentProofFile!;
    const localBlobUrl = sanitizeSafeMediaUrl(URL.createObjectURL(proofFile), {
      allowBlob: true,
    });
    const createdPayment: PaymentRecord = {
      id: `pay-${Date.now()}`,
      participantId,
      registrationId,
      participantName: created.fullName,
      efootballUsername: created.efootballUsername,
      whatsappNumber: created.whatsappNumber,
      participantStatus: 'Pending',
      paymentMethod: input.paymentMethod!,
      provider: 'manual',
      amountIdr: config.entryFeeIdr,
      status: 'Pending',
      payerAccountName: input.payerAccountName?.trim() || null,
      proofStoragePath: null,
      proofFileName: proofFile.name,
      proofMimeType: proofFile.type,
      proofFileSize: proofFile.size,
      proofPreviewUrl: localBlobUrl,
      createdAt: new Date().toISOString(),
    };

    setParticipants((prev) => [created, ...prev]);
    setPaymentRecords((prev) => [createdPayment, ...prev]);
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Portal Publik',
        category: 'Registration',
        action: `Pendaftaran & bukti pembayaran (${input.paymentMethod?.toUpperCase()}) diterima: ${created.fullName} (${created.registrationId}).`,
      },
      ...prev,
    ]);
    return { ok: true, participant: created, payment: createdPayment };
  };

  const syncLocalBracket = useCallback(
    (
      nextParticipants: Participant[],
      forceRegenerate = false,
      overrideCapacity?: number
    ): AdminMutationResult => {
      const hasStarted = matches.some(
        (m) =>
          m.status === 'Live' ||
          m.status === 'AwaitingResult' ||
          m.status === 'Completed'
      );
      if (hasStarted && !forceRegenerate) {
        return {
          ok: false,
          error:
            'Sebagian pertandingan sudah berlangsung atau selesai, sehingga bracket tidak ditimpa otomatis.',
        };
      }
      const targetCapacity = normalizeBracketPreset(
        overrideCapacity ?? config.maxParticipants
      );
      const plan = generateSingleEliminationBracket(nextParticipants, {
        tournamentStartAt: config.tournamentStartAt,
        timezone: config.timezone,
        maxParticipants: targetCapacity,
      });
      setMatches(plan.matches);
      setConfig((prev) => ({ ...prev, championId: null }));
      setParticipants(nextParticipants.map((p) => ({ ...p, eliminated: false })));
      const confirmedTotal = nextParticipants.filter(
        (p) => p.status === 'Confirmed'
      ).length;
      setLogs((prev) => [
        {
          id: `log-br-${Date.now()}`,
          timestamp: 'Baru saja',
          actor: 'Panel Admin',
          category: 'Bracket',
          action:
            confirmedTotal > 0
              ? `Struktur bracket ${targetCapacity} peserta (${plan.matches.length} pertandingan) disinkronkan untuk ${confirmedTotal} peserta terkonfirmasi.`
              : `Struktur awal bracket ${targetCapacity} peserta (${plan.matches.length} pertandingan) dibuat dan siap diisi pendaftar.`,
        },
        ...prev,
      ]);
      return { ok: true };
    },
    [config.maxParticipants, config.timezone, config.tournamentStartAt, matches]
  );

  const syncRemoteBracket = useCallback(
    async (
      fallbackParticipants: Participant[],
      forceRegenerate = false,
      overrideCapacity?: number
    ): Promise<{
      ok: boolean;
      skippedBecauseStarted?: boolean;
      error?: string;
    }> => {
      const latest = await fetchAdminDashboardData(config.id, config.timezone);
      const rosterToUse = latest.participants || fallbackParticipants;
      if (latest.participants) {
        setParticipants(latest.participants);
      }

      const targetCapacity = normalizeBracketPreset(
        overrideCapacity ?? config.maxParticipants
      );
      const syncRes = await syncTournamentBracketInSupabase({
        tournamentId: config.id,
        participants: rosterToUse,
        config: {
          tournamentStartAt: config.tournamentStartAt,
          timezone: config.timezone,
          maxParticipants: targetCapacity,
        },
        adminProfile: profile,
        forceRegenerate,
      });

      if (!syncRes.ok) {
        return { ok: false, error: syncRes.error };
      }
      if (syncRes.matches) {
        setMatches(syncRes.matches);
      }
      if (!syncRes.skippedBecauseStarted) {
        setConfig((prev) => ({ ...prev, championId: null }));
      }

      const postSync = await fetchAdminDashboardData(config.id, config.timezone);
      if (postSync.participants) setParticipants(postSync.participants);
      if (postSync.logs) setLogs(postSync.logs);
      if (postSync.matches) setMatches(postSync.matches);

      return {
        ok: true,
        skippedBecauseStarted: syncRes.skippedBecauseStarted,
      };
    },
    [
      config.id,
      config.maxParticipants,
      config.timezone,
      config.tournamentStartAt,
      profile,
    ]
  );

  const handleRegenerateBracket = async (
    forceRegenerate = false
  ): Promise<AdminMutationResult> => {
    if (isSupabaseConfigured) {
      const res = await syncRemoteBracket(participants, forceRegenerate);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      if (res.skippedBecauseStarted) {
        return {
          ok: false,
          error:
            'Sebagian pertandingan sudah berlangsung atau selesai. Gunakan sinkron ulang paksa jika ingin mereset bagan.',
        };
      }
      return { ok: true };
    }

    return syncLocalBracket(participants, forceRegenerate);
  };

  const handleCommitEditedBracket = async (params: {
    nextMatches: BracketMatch[];
    auditAction: string;
    auditMetadata?: Record<string, unknown>;
    clearMatchResults?: boolean;
  }): Promise<AdminMutationResult> => {
    if (isSupabaseConfigured) {
      const res = await saveEditedBracketToSupabase({
        tournamentId: config.id,
        matches: params.nextMatches,
        participants,
        adminProfile: profile,
        auditAction: params.auditAction,
        auditMetadata: params.auditMetadata,
        clearMatchResults: params.clearMatchResults,
      });

      if (!res.ok) {
        return { ok: false, error: res.error };
      }

      setMatches(res.matches || params.nextMatches);
      if (params.clearMatchResults) {
        setConfig((prev) => ({ ...prev, championId: null }));
        setParticipants((prev) => prev.map((p) => ({ ...p, eliminated: false })));
      }
      await refreshAdminData();
      return { ok: true };
    }

    setMatches(params.nextMatches);
    if (params.clearMatchResults) {
      setConfig((prev) => ({ ...prev, championId: null }));
      setParticipants((prev) => prev.map((p) => ({ ...p, eliminated: false })));
    }
    setLogs((prev) => [
      {
        id: `log-br-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Bracket',
        action: params.auditAction,
      },
      ...prev,
    ]);
    return { ok: true };
  };

  const handleConfirmMatchResult = async (
    input: MatchResultConfirmationInput
  ): Promise<AdminMutationResult> => {
    const existingMatch = matches.find((m) => m.id === input.matchId);
    const outcome = confirmMatchResultInBracket(matches, input);
    if (!outcome.ok) {
      return { ok: false, error: outcome.error };
    }

    const updatedTarget = outcome.matches.find((m) => m.id === input.matchId);
    const code =
      updatedTarget?.matchCode ||
      `M-${String(updatedTarget?.matchNumber ?? 0).padStart(2, '0')}`;
    const winnerName =
      outcome.winnerId === updatedTarget?.playerA.participantId
        ? updatedTarget?.playerA.displayName
        : updatedTarget?.playerB.displayName;
    const penSuffix =
      updatedTarget?.penaltyA !== null && updatedTarget?.penaltyA !== undefined
        ? ` (PEN ${updatedTarget.penaltyA}-${updatedTarget.penaltyB})`
        : '';
    const woSuffix = updatedTarget?.isWalkover ? ' [WO]' : '';
    const prefix =
      existingMatch?.status === 'Completed' ? 'Koreksi hasil' : 'Konfirmasi hasil';

    const auditAction = `${prefix} ${code}: ${updatedTarget?.playerA.displayName} ${updatedTarget?.scoreA}-${updatedTarget?.scoreB} ${updatedTarget?.playerB.displayName}${penSuffix}${woSuffix}. Pemenang: ${winnerName || '—'}.`;

    if (isSupabaseConfigured) {
      const res = await saveMatchResultToSupabase({
        tournamentId: config.id,
        targetMatchId: input.matchId,
        matches: outcome.matches,
        participants,
        eliminatedParticipantIds: outcome.eliminatedParticipantIds,
        championId: outcome.championId,
        affectedMatchIds: outcome.affectedMatchIds,
        revertedMatchIds: outcome.revertedMatchIds,
        adminProfile: profile,
        auditAction,
        auditMetadata: {
          matchId: input.matchId,
          winnerId: outcome.winnerId,
          loserId: outcome.loserId,
          isWalkover: Boolean(input.isWalkover),
          revertedMatchIds: outcome.revertedMatchIds,
        },
      });

      if (!res.ok) {
        return { ok: false, error: res.error };
      }

      setMatches(res.matches || outcome.matches);
      setParticipants((prev) =>
        prev.map((p) => ({
          ...p,
          eliminated: outcome.eliminatedParticipantIds.has(p.id),
        }))
      );
      setConfig((prev) => ({
        ...prev,
        championId: outcome.championId,
      }));
      await refreshAdminData();
      return { ok: true };
    }

    setMatches(outcome.matches);
    setParticipants((prev) =>
      prev.map((p) => ({
        ...p,
        eliminated: outcome.eliminatedParticipantIds.has(p.id),
      }))
    );
    setConfig((prev) => ({
      ...prev,
      championId: outcome.championId,
    }));
    setLogs((prev) => [
      {
        id: `log-mr-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Match',
        action: auditAction,
      },
      ...prev,
    ]);
    return { ok: true };
  };

  const handleRevertMatchResult = async (
    matchId: string
  ): Promise<AdminMutationResult> => {
    const existingMatch = matches.find((m) => m.id === matchId);
    const outcome = revertMatchResultInBracket(matches, matchId);
    if (!outcome.ok) {
      return { ok: false, error: outcome.error };
    }

    const code =
      existingMatch?.matchCode ||
      `M-${String(existingMatch?.matchNumber ?? 0).padStart(2, '0')}`;
    const auditAction = `Hasil pertandingan ${code} dibatalkan dan status bracket dikembalikan ke Terjadwal.`;

    if (isSupabaseConfigured) {
      const res = await saveMatchResultToSupabase({
        tournamentId: config.id,
        targetMatchId: matchId,
        matches: outcome.matches,
        participants,
        eliminatedParticipantIds: outcome.eliminatedParticipantIds,
        championId: outcome.championId,
        affectedMatchIds: outcome.affectedMatchIds,
        revertedMatchIds: outcome.revertedMatchIds,
        adminProfile: profile,
        auditAction,
        auditMetadata: {
          operation: 'revert_result',
          matchId,
          revertedMatchIds: outcome.revertedMatchIds,
        },
      });

      if (!res.ok) {
        return { ok: false, error: res.error };
      }

      setMatches(res.matches || outcome.matches);
      setParticipants((prev) =>
        prev.map((p) => ({
          ...p,
          eliminated: outcome.eliminatedParticipantIds.has(p.id),
        }))
      );
      setConfig((prev) => ({
        ...prev,
        championId: outcome.championId,
      }));
      await refreshAdminData();
      return { ok: true };
    }

    setMatches(outcome.matches);
    setParticipants((prev) =>
      prev.map((p) => ({
        ...p,
        eliminated: outcome.eliminatedParticipantIds.has(p.id),
      }))
    );
    setConfig((prev) => ({
      ...prev,
      championId: outcome.championId,
    }));
    setLogs((prev) => [
      {
        id: `log-mr-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Match',
        action: auditAction,
      },
      ...prev,
    ]);
    return { ok: true };
  };

  const handleControlMatchTimer = async (
    match: BracketMatch,
    action: MatchTimerControlAction
  ): Promise<AdminMutationResult> => {
    if (isSupabaseConfigured) {
      const res = await saveMatchTimerControlToSupabase({
        tournamentId: config.id,
        match,
        action,
        timersConfig: config.timers,
        participants,
        adminProfile: profile,
      });
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      if (res.matches) {
        setMatches(res.matches);
      }
      await refreshAdminData();
      return { ok: true };
    }

    const code = match.matchCode || `M-${String(match.matchNumber).padStart(2, '0')}`;
    let logMessage = `Timer ${code} diperbarui.`;
    setMatches((prev) =>
      prev.map((m) => {
        if (m.id !== match.id) return m;
        if (action.type === 'reset') {
          logMessage = `Timer pertandingan ${code} direset.`;
          return {
            ...m,
            status: 'Upcoming',
            currentStage: undefined,
            remainingSeconds: undefined,
            timerStatus: undefined,
            timerEndsAt: null,
          };
        }
        if (action.type === 'pause') {
          logMessage = `Timer pertandingan ${code} dijeda.`;
          return {
            ...m,
            timerStatus: 'paused',
            remainingSeconds: action.remainingSeconds,
            timerEndsAt: null,
          };
        }
        const stage = action.stage;
        const duration =
          action.type === 'resume'
            ? action.remainingSeconds
            : getStageDurationSeconds(stage, config.timers);
        const nextStatus: BracketMatch['status'] =
          stage === 'Player Arrival'
            ? 'Waiting'
            : stage === 'Match Preparation'
              ? 'Preparation'
              : 'Live';
        logMessage = `Pertandingan ${code} memulai tahap ${TIMER_STAGE_LABELS[stage]}.`;
        return {
          ...m,
          status: nextStatus,
          currentStage: stage,
          remainingSeconds: duration,
          timerDurationSeconds: duration,
          timerStatus: 'running',
          timerEndsAt: new Date(Date.now() + duration * 1000).toISOString(),
        };
      })
    );
    setLogs((prev) => [
      {
        id: `log-tm-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Timer',
        action: logMessage,
      },
      ...prev,
    ]);
    return { ok: true };
  };

  const handleUpdateConfig = async (
    updated: TournamentConfig
  ): Promise<AdminMutationResult> => {
    const normalizedUpdated: TournamentConfig = {
      ...updated,
      maxParticipants: normalizeBracketPreset(updated.maxParticipants),
    };
    const sizeChanged = normalizedUpdated.maxParticipants !== config.maxParticipants;

    if (isSupabaseConfigured) {
      const res = await saveTournamentSettingsToSupabase({
        config: normalizedUpdated,
        adminProfile: profile,
      });
      if (!res.ok) return res;
      setConfig(normalizedUpdated);
      if (sizeChanged) {
        await syncRemoteBracket(participants, false, normalizedUpdated.maxParticipants);
      }
      return { ok: true };
    }

    setConfig(normalizedUpdated);
    if (sizeChanged) {
      syncLocalBracket(participants, false, normalizedUpdated.maxParticipants);
    }
    return { ok: true };
  };

  const handleChangeBracketSize = async (
    nextSize: BracketCapacityPreset,
    force = false
  ): Promise<AdminMutationResult> => {
    const hasStarted = matches.some(
      (m) =>
        m.status === 'Live' ||
        m.status === 'AwaitingResult' ||
        m.status === 'Completed'
    );
    if (hasStarted && !force) {
      return {
        ok: false,
        error:
          'Sebagian pertandingan sudah berlangsung atau selesai. Gunakan Reset Bracket jika ingin mengubah kapasitas bagan.',
      };
    }

    const updatedConfig: TournamentConfig = {
      ...config,
      maxParticipants: nextSize,
      championId: null,
    };

    if (isSupabaseConfigured) {
      const settingsRes = await saveTournamentSettingsToSupabase({
        config: updatedConfig,
        adminProfile: profile,
      });
      if (!settingsRes.ok) return settingsRes;
      setConfig(updatedConfig);
      const syncRes = await syncRemoteBracket(participants, force, nextSize);
      if (!syncRes.ok) {
        return { ok: false, error: syncRes.error };
      }
      return { ok: true };
    }

    setConfig(updatedConfig);
    return syncLocalBracket(participants, force, nextSize);
  };

  const handleUpdateParticipantStatus = async (
    id: string,
    status: RegistrationStatus
  ): Promise<AdminMutationResult> => {
    const target = participants.find((p) => p.id === id);
    if (!target) {
      return { ok: false, error: 'Data peserta tidak ditemukan.' };
    }

    const affectsBracket = status === 'Confirmed' || target.status === 'Confirmed';

    if (isSupabaseConfigured) {
      const res = await adminUpdateParticipantStatus({
        tournamentId: config.id,
        participant: target,
        nextStatus: status,
        entryFeeIdr: config.entryFeeIdr,
        adminProfile: profile,
      });
      if (!res.ok) return res;

      if (affectsBracket) {
        const nextRoster = participants.map((p) =>
          p.id === id ? { ...p, status } : p
        );
        await syncRemoteBracket(nextRoster, false);
      } else {
        await refreshAdminData();
      }
      return { ok: true };
    }

    const nextParticipants = participants.map((p) =>
      p.id === id ? { ...p, status } : p
    );
    setParticipants(nextParticipants);
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Registration',
        action: `Status pendaftaran ${target.registrationId} (${target.fullName}) diubah menjadi ${status}.`,
      },
      ...prev,
    ]);
    if (affectsBracket) {
      syncLocalBracket(nextParticipants, false);
    }
    return { ok: true };
  };

  const handleCreateParticipant = async (
    payload: AdminParticipantInput
  ): Promise<AdminMutationResult> => {
    const affectsBracket = payload.status === 'Confirmed';

    if (isSupabaseConfigured) {
      const res = await adminCreateParticipant({
        tournamentId: config.id,
        input: payload,
        existingParticipants: participants,
        entryFeeIdr: config.entryFeeIdr,
        adminProfile: profile,
      });
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      if (affectsBracket) {
        const nextRoster = res.participant
          ? [res.participant, ...participants]
          : participants;
        await syncRemoteBracket(nextRoster, false);
      } else {
        await refreshAdminData();
      }
      return { ok: true };
    }

    const registrationId = generateRegistrationId(participants);
    const created: Participant = {
      id: `p-${Date.now()}`,
      registrationId,
      fullName: payload.fullName.trim(),
      efootballUsername: payload.efootballUsername.trim(),
      whatsappNumber: normalizeWhatsappNumber(payload.whatsappNumber),
      email: payload.email.trim().toLowerCase(),
      clubName: payload.clubName?.trim() || undefined,
      seed: payload.seed ?? undefined,
      status: payload.status,
      eliminated: false,
      registeredAt: new Date().toISOString(),
      paymentStatus:
        config.entryFeeIdr <= 0 && payload.status === 'Confirmed' ? 'Verified' : 'Pending',
      agreedToRules: true,
    };
    const nextParticipants = [created, ...participants];
    setParticipants(nextParticipants);
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Registration',
        action: `Admin menambahkan peserta baru: ${created.fullName} (${created.registrationId}) berstatus ${created.status}.`,
      },
      ...prev,
    ]);
    if (affectsBracket) {
      syncLocalBracket(nextParticipants, false);
    }
    return { ok: true };
  };

  const handleUpdateParticipant = async (
    id: string,
    payload: AdminParticipantInput
  ): Promise<AdminMutationResult> => {
    const target = participants.find((p) => p.id === id);
    if (!target) {
      return { ok: false, error: 'Data peserta tidak ditemukan.' };
    }

    const affectsBracket =
      payload.status === 'Confirmed' || target.status === 'Confirmed';

    if (isSupabaseConfigured) {
      const res = await adminUpdateParticipant({
        tournamentId: config.id,
        participant: target,
        updates: payload,
        adminProfile: profile,
      });
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      if (affectsBracket) {
        const nextRoster = participants.map((p) =>
          p.id === id && res.participant ? res.participant : p
        );
        await syncRemoteBracket(nextRoster, false);
      } else {
        await refreshAdminData();
      }
      return { ok: true };
    }

    const nextParticipants = participants.map((p) =>
      p.id === id
        ? {
            ...p,
            fullName: payload.fullName.trim(),
            efootballUsername: payload.efootballUsername.trim(),
            whatsappNumber: normalizeWhatsappNumber(payload.whatsappNumber),
            email: payload.email.trim().toLowerCase(),
            clubName: payload.clubName?.trim() || undefined,
            seed: payload.seed ?? undefined,
            status: payload.status,
          }
        : p
    );
    setParticipants(nextParticipants);
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Registration',
        action: `Data peserta ${target.registrationId} (${payload.fullName}) diperbarui oleh admin.`,
      },
      ...prev,
    ]);
    if (affectsBracket) {
      syncLocalBracket(nextParticipants, false);
    }
    return { ok: true };
  };

  const handleDeleteParticipant = async (
    id: string
  ): Promise<AdminMutationResult> => {
    const target = participants.find((p) => p.id === id);
    if (!target) {
      return { ok: false, error: 'Data peserta tidak ditemukan.' };
    }

    const affectsBracket = target.status === 'Confirmed';

    if (isSupabaseConfigured) {
      const res = await adminDeleteParticipant({
        tournamentId: config.id,
        participant: target,
        adminProfile: profile,
      });
      if (!res.ok) return res;
      if (affectsBracket) {
        const nextRoster = participants.filter((p) => p.id !== id);
        await syncRemoteBracket(nextRoster, false);
      } else {
        await refreshAdminData();
      }
      return { ok: true };
    }

    const nextParticipants = participants.filter((p) => p.id !== id);
    setParticipants(nextParticipants);
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Registration',
        action: `Peserta ${target.registrationId} (${target.fullName}) dihapus dari turnamen.`,
      },
      ...prev,
    ]);
    if (affectsBracket) {
      syncLocalBracket(nextParticipants, false);
    }
    return { ok: true };
  };

  const handleUpdatePaymentStatus = async (params: {
    payment: PaymentRecord;
    nextStatus: 'Verified' | 'Failed' | 'Pending';
    confirmParticipant?: boolean;
    notes?: string;
  }): Promise<AdminMutationResult> => {
    const shouldConfirm =
      Boolean(params.confirmParticipant) &&
      params.nextStatus === 'Verified' &&
      params.payment.participantStatus !== 'Confirmed';

    if (isSupabaseConfigured) {
      const res = await adminUpdatePaymentStatus({
        tournamentId: config.id,
        payment: params.payment,
        nextStatus: params.nextStatus,
        confirmParticipant: shouldConfirm,
        notes: params.notes,
        adminProfile: profile,
      });
      if (!res.ok) return res;

      if (shouldConfirm) {
        const nextRoster = participants.map((p) =>
          p.id === params.payment.participantId
            ? { ...p, status: 'Confirmed' as const, paymentStatus: 'Verified' as const }
            : p
        );
        await syncRemoteBracket(nextRoster, false);
      } else {
        await refreshAdminData();
      }
      return { ok: true };
    }

    const nextParticipants = participants.map((p) => {
      if (p.id !== params.payment.participantId) return p;
      return {
        ...p,
        ...(shouldConfirm ? { status: 'Confirmed' as const } : {}),
        paymentStatus:
          params.nextStatus === 'Verified'
            ? ('Verified' as const)
            : ('Pending' as const),
      };
    });

    setParticipants(nextParticipants);
    setPaymentRecords((prev) =>
      prev.map((rec) =>
        rec.id === params.payment.id
          ? {
              ...rec,
              status: params.nextStatus,
              participantStatus: shouldConfirm ? 'Confirmed' : rec.participantStatus,
              notes: params.notes ?? rec.notes,
              paidAt: params.nextStatus === 'Verified' ? new Date().toISOString() : null,
            }
          : rec
      )
    );
    setLogs((prev) => [
      {
        id: `log-pay-${Date.now()}`,
        timestamp: 'Baru saja',
        actor: 'Panel Admin',
        category: 'Payment',
        action: `Bukti pembayaran ${params.payment.registrationId} (${params.payment.participantName}) diubah menjadi ${params.nextStatus}.`,
      },
      ...prev,
    ]);
    if (shouldConfirm) {
      syncLocalBracket(nextParticipants, false);
    }
    return { ok: true };
  };

  if (environment === 'admin') {
    return (
      <ProtectedAdminRoute onBackToPublic={() => navigatePublic('home')}>
        <AdminDashboard
          config={config}
          participants={participants}
          paymentRecords={paymentRecords}
          matches={syncedMatches}
          logs={logs}
          adminProfile={profile}
          onUpdateParticipantStatus={handleUpdateParticipantStatus}
          onUpdatePaymentStatus={handleUpdatePaymentStatus}
          onCreateParticipant={handleCreateParticipant}
          onUpdateParticipant={handleUpdateParticipant}
          onDeleteParticipant={handleDeleteParticipant}
          onRegenerateBracket={handleRegenerateBracket}
          onChangeBracketSize={handleChangeBracketSize}
          onCommitEditedBracket={handleCommitEditedBracket}
          onConfirmMatchResult={handleConfirmMatchResult}
          onRevertMatchResult={handleRevertMatchResult}
          onControlMatchTimer={handleControlMatchTimer}
          onRefreshAdminData={refreshAdminData}
          onUpdateConfig={handleUpdateConfig}
          onSignOut={async () => {
            await signOut();
            setLogs([]);
            setPaymentRecords([]);
            await refreshPublicData();
          }}
          onExitAdmin={() => navigatePublic('home')}
        />
      </ProtectedAdminRoute>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F5F2] text-[#0B0D0F]">
      <PublicHeader
        currentPage={publicPage}
        onNavigate={navigatePublic}
        onOpenAdmin={openAdmin}
      />

      <main className="flex-1">
        {publicPage === 'home' && (
          <HomePage
            config={config}
            participants={participants}
            matches={syncedMatches}
            onNavigate={navigatePublic}
          />
        )}

        {publicPage === 'register' && (
          <RegisterPage
            config={config}
            participants={participants}
            onRegisterParticipant={handleRegisterParticipant}
            onNavigate={navigatePublic}
          />
        )}

        {publicPage === 'participants' && (
          <ParticipantsPage
            participants={participants}
            maxParticipants={config.maxParticipants}
            onNavigate={navigatePublic}
            onRefresh={isSupabaseConfigured ? refreshPublicData : undefined}
          />
        )}

        {publicPage === 'bracket' && (
          <BracketPage
            matches={syncedMatches}
            config={config}
            participants={participants}
            onNavigate={navigatePublic}
          />
        )}

        {publicPage === 'matches' && (
          <MatchesPage matches={syncedMatches} onNavigate={navigatePublic} />
        )}

        {publicPage === 'results' && (
          <ResultsPage matches={syncedMatches} onNavigate={navigatePublic} />
        )}

        {publicPage === 'rules' && (
          <RulesPage config={config} onNavigate={navigatePublic} />
        )}

        {publicPage === 'champion' && (
          <ChampionPage
            config={config}
            participants={participants}
            matches={syncedMatches}
            onNavigate={navigatePublic}
          />
        )}
      </main>

      <PublicFooter
        tournamentName={config.name}
        timezone={config.timezone}
        onNavigate={navigatePublic}
        onOpenAdmin={openAdmin}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <TournamentShell />
    </AuthProvider>
  );
}
