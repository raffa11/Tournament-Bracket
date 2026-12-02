import {
  Activity,
  ArrowLeft,
  CalendarClock,
  Check,
  CreditCard,
  Download,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminBracketEditor } from '../components/AdminBracketEditor';
import { AdminMatchControlPanel } from '../components/AdminMatchControlPanel';
import {
  AdminParticipantModal,
  DeleteParticipantDialog,
} from '../components/AdminParticipantModal';
import type { MatchTimerControlAction } from '../lib/supabase';
import type {
  ActivityLogEntry,
  AdminMutationResult,
  AdminParticipantInput,
  AdminProfile,
  AdminSection,
  BracketMatch,
  Participant,
  RegistrationStatus,
  TournamentConfig,
} from '../types/tournament';
import type { MatchResultConfirmationInput } from '../utils/bracket';
import {
  BRACKET_SIZE_PRESETS,
  filterParticipants,
  formatCountdown,
  formatIdr,
  type BracketCapacityPreset,
} from '../utils/tournament';

interface AdminDashboardProps {
  config: TournamentConfig;
  participants: Participant[];
  matches: BracketMatch[];
  logs: ActivityLogEntry[];
  adminProfile?: AdminProfile | null;
  onUpdateParticipantStatus: (
    id: string,
    status: RegistrationStatus
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onCreateParticipant: (
    payload: AdminParticipantInput
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onUpdateParticipant: (
    id: string,
    payload: AdminParticipantInput
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onDeleteParticipant: (
    id: string
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onRegenerateBracket?: (
    force?: boolean
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onChangeBracketSize?: (
    nextSize: BracketCapacityPreset,
    force?: boolean
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onCommitEditedBracket: (params: {
    nextMatches: BracketMatch[];
    auditAction: string;
    auditMetadata?: Record<string, unknown>;
    clearMatchResults?: boolean;
  }) => Promise<AdminMutationResult> | AdminMutationResult;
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
  onRefreshAdminData?: () => Promise<void> | void;
  onUpdateConfig: (
    updated: TournamentConfig
  ) => Promise<AdminMutationResult | void> | AdminMutationResult | void;
  onSignOut?: () => void;
  onExitAdmin: () => void;
}

const ADMIN_NAV: {
  id: AdminSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'registrations', label: 'Pendaftaran', icon: Users },
  { id: 'bracket', label: 'Manajemen Bracket', icon: GitBranch },
  { id: 'matches', label: 'Kontrol Pertandingan', icon: CalendarClock },
  { id: 'payments', label: 'Pembayaran', icon: CreditCard },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
  { id: 'logs', label: 'Log Aktivitas', icon: Activity },
];

export function AdminDashboard({
  config,
  participants,
  matches,
  logs,
  adminProfile,
  onUpdateParticipantStatus,
  onCreateParticipant,
  onUpdateParticipant,
  onDeleteParticipant,
  onRegenerateBracket,
  onChangeBracketSize,
  onCommitEditedBracket,
  onConfirmMatchResult,
  onRevertMatchResult,
  onControlMatchTimer,
  onRefreshAdminData,
  onUpdateConfig,
  onSignOut,
  onExitAdmin,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [regSearch, setRegSearch] = useState('');
  const [regFilter, setRegFilter] = useState<'Semua' | RegistrationStatus>('Semua');
  const [settingsSavedNotice, setSettingsSavedNotice] = useState(false);
  const [draftConfig, setDraftConfig] = useState<TournamentConfig>(config);
  const [busyParticipantId, setBusyParticipantId] = useState<string | null>(null);
  const [refreshingData, setRefreshingData] = useState(false);
  const [participantNotice, setParticipantNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [modalState, setModalState] = useState<{
    mode: 'create' | 'edit';
    participant: Participant | null;
    defaultStatus?: RegistrationStatus;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Participant | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setDraftConfig(config);
  }, [config]);

  const confirmedCount = participants.filter((p) => p.status === 'Confirmed').length;
  const pendingCount = participants.filter((p) => p.status === 'Pending').length;
  const activeMatchesCount = matches.filter(
    (m) =>
      m.status === 'Live' ||
      m.status === 'Waiting' ||
      m.status === 'Preparation' ||
      m.status === 'AwaitingResult'
  ).length;
  const verifiedPaymentsCount = participants.filter(
    (p) => p.paymentStatus === 'Verified'
  ).length;

  const statusCounts = useMemo(
    () => ({
      Semua: participants.length,
      Pending: participants.filter((p) => p.status === 'Pending').length,
      Confirmed: participants.filter((p) => p.status === 'Confirmed').length,
      Rejected: participants.filter((p) => p.status === 'Rejected').length,
      Cancelled: participants.filter((p) => p.status === 'Cancelled').length,
    }),
    [participants]
  );

  const filteredRegistrations = useMemo(() => {
    return filterParticipants(participants, {
      query: regSearch,
      statusFilter: regFilter,
      includePrivateFieldsInSearch: true,
    });
  }, [participants, regFilter, regSearch]);

  const handleStatusChange = async (
    participant: Participant,
    nextStatus: RegistrationStatus
  ) => {
    if (busyParticipantId) return;
    if (
      nextStatus === 'Confirmed' &&
      participant.status !== 'Confirmed' &&
      confirmedCount >= config.maxParticipants
    ) {
      setParticipantNotice({
        type: 'error',
        message: `Kapasitas peserta terkonfirmasi sudah penuh (${confirmedCount}/${config.maxParticipants}).`,
      });
      return;
    }

    setBusyParticipantId(participant.id);
    setParticipantNotice(null);
    try {
      const result = await onUpdateParticipantStatus(participant.id, nextStatus);
      if (!result.ok) {
        setParticipantNotice({
          type: 'error',
          message: result.error || 'Gagal memperbarui status peserta.',
        });
      } else {
        setParticipantNotice({
          type: 'success',
          message: `Status ${participant.fullName} (${participant.registrationId}) diubah menjadi ${nextStatus}.`,
        });
      }
    } finally {
      setBusyParticipantId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setParticipantNotice(null);
    try {
      const result = await onDeleteParticipant(deleteTarget.id);
      if (!result.ok) {
        setParticipantNotice({
          type: 'error',
          message: result.error || 'Gagal menghapus peserta.',
        });
      } else {
        setParticipantNotice({
          type: 'success',
          message: `Peserta ${deleteTarget.fullName} (${deleteTarget.registrationId}) telah dihapus.`,
        });
      }
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleRefreshRegistrations = async () => {
    if (!onRefreshAdminData || refreshingData) return;
    setRefreshingData(true);
    try {
      await onRefreshAdminData();
    } finally {
      setRefreshingData(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID Pendaftaran',
      'Nama Lengkap',
      'Username eFootball',
      'WhatsApp',
      'Email',
      'Klub',
      'Status',
      'Status Pembayaran',
    ];
    const rows = participants.map((p) => [
      p.registrationId,
      `"${p.fullName.replace(/"/g, '""')}"`,
      `"${p.efootballUsername.replace(/"/g, '""')}"`,
      `"${p.whatsappNumber}"`,
      `"${p.email}"`,
      `"${(p.clubName || '').replace(/"/g, '""')}"`,
      p.status,
      p.paymentStatus,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'peserta-ruang-gaming.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onUpdateConfig(draftConfig);
    if (res && !res.ok) {
      return;
    }
    setSettingsSavedNotice(true);
    setTimeout(() => setSettingsSavedNotice(false), 3000);
  };

  const activeNavMeta = ADMIN_NAV.find((n) => n.id === section);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5">
      <div>
        <div className="flex items-center justify-between border-b-2 border-[#0F1115] pb-4">
          <div>
            <p className="font-display text-2xl font-bold tracking-tight text-[#0F1115]">
              RUANG <span className="text-[#DC2626]">GAMING</span>
            </p>
            <p className="text-xs font-medium text-[#525866]">Panel Kontrol Admin</p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup menu admin"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#525866] hover:text-[#0F1115] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Menu admin" className="mt-5 flex flex-col gap-1">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#DC2626] text-white'
                    : 'text-[#525866] hover:bg-[#F7F6F1] hover:text-[#0F1115]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-[#DDD9CE] pt-4">
        <button
          type="button"
          onClick={onExitAdmin}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-sm font-semibold text-[#0F1115] transition-colors hover:border-[#15803D] hover:text-[#15803D]"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span>Kembali ke Situs Publik</span>
        </button>
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-[#DDD9CE] bg-white px-3 py-2 text-sm font-medium text-[#525866] transition-colors hover:border-[#DC2626] hover:text-[#DC2626]"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Keluar (Logout)</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F6F1] text-[#0F1115]">
      {/* Sidebar Desktop */}
      <aside className="hidden w-64 shrink-0 border-r border-[#DDD9CE] bg-white lg:block">
        {sidebarContent}
      </aside>

      {/* Sidebar Seluler */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 border-r border-[#DDD9CE] bg-white">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Tutup latar sidebar"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-[#0F1115]/50 backdrop-blur-xs"
          />
        </div>
      )}

      {/* Konten Utama Admin */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#DDD9CE] bg-white/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Buka menu admin"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#0F1115] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="hidden text-[#525866] sm:inline">Panel Admin</span>
              <span className="hidden text-[#525866] sm:inline">/</span>
              <h1 className="font-bold text-[#0F1115]">
                {activeNavMeta?.label || 'Ringkasan'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {adminProfile ? (
              <span className="hidden text-xs text-[#525866] md:inline">
                {adminProfile.email} · {adminProfile.role}
              </span>
            ) : (
              <span className="hidden text-xs text-[#525866] md:inline">
                Admin Ruang Gaming
              </span>
            )}
            <button
              type="button"
              onClick={onExitAdmin}
              className="whitespace-nowrap rounded-lg border border-[#0F1115] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1115] transition-colors hover:bg-[#0F1115] hover:text-white"
            >
              Situs Publik
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {/* RINGKASAN */}
          {section === 'overview' && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-3xl font-bold tracking-tight text-[#0F1115] uppercase">
                  Ringkasan Operasional Turnamen
                </h2>
                <p className="mt-1 text-sm text-[#525866]">
                  {config.name} · Sistem Gugur · Maksimal {config.maxParticipants} Peserta
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
                  <p className="text-xs font-medium text-[#525866]">
                    Peserta Terkonfirmasi
                  </p>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-[#15803D]">
                    {confirmedCount}{' '}
                    <span className="text-base font-normal text-[#525866]">
                      / {config.maxParticipants}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
                  <p className="text-xs font-medium text-[#525866]">
                    Menunggu Verifikasi
                  </p>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-[#B45309]">
                    {pendingCount}
                  </p>
                </div>

                <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
                  <p className="text-xs font-medium text-[#525866]">
                    Pertandingan Aktif
                  </p>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-[#DC2626]">
                    {activeMatchesCount}
                  </p>
                </div>

                <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
                  <p className="text-xs font-medium text-[#525866]">
                    Biaya Terverifikasi
                  </p>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-[#0F1115]">
                    {config.entryFeeIdr <= 0
                      ? 'Gratis'
                      : `Rp ${(verifiedPaymentsCount * config.entryFeeIdr).toLocaleString('id-ID')}`}
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-[#DDD9CE] bg-white p-6 lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-[#DDD9CE] pb-4">
                    <h3 className="font-display text-2xl font-bold text-[#0F1115] uppercase">
                      Antrean Pertandingan
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('matches')}
                      className="text-xs font-semibold text-[#DC2626] hover:text-[#B91C1C]"
                    >
                      Buka Kontrol Laga →
                    </button>
                  </div>

                  {matches.length === 0 ? (
                    <div className="py-10 text-center">
                      <p className="text-sm font-semibold text-[#0F1115]">
                        Belum Ada Pertandingan Berjalan
                      </p>
                      <p className="mt-1 text-xs text-[#525866]">
                        Pertandingan aktif dan jadwal berikutnya akan tampil di sini
                        setelah bracket dibuat.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#DDD9CE]">
                      {matches
                        .filter(
                          (m) =>
                            m.status === 'Live' ||
                            m.status === 'Waiting' ||
                            m.status === 'Upcoming'
                        )
                        .slice(0, 4)
                        .map((m) => (
                          <div
                            key={m.id}
                            className="flex flex-wrap items-center justify-between gap-4 py-4"
                          >
                            <div>
                              <p className="text-xs font-medium text-[#525866]">
                                {m.matchCode || m.id} · {m.roundName}
                              </p>
                              <p className="mt-1 text-sm font-semibold text-[#0F1115]">
                                {m.playerA.displayName} vs {m.playerB.displayName}
                              </p>
                            </div>
                            <div className="text-right">
                              <p
                                className={`text-xs font-bold ${
                                  m.status === 'Live'
                                    ? 'text-[#DC2626]'
                                    : m.status === 'Waiting'
                                      ? 'text-[#B45309]'
                                      : 'text-[#525866]'
                                }`}
                              >
                                {m.status.toUpperCase()}
                              </p>
                              {m.remainingSeconds !== undefined && (
                                <p className="font-mono-tabular text-sm font-bold text-[#0F1115]">
                                  {formatCountdown(m.remainingSeconds)}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#DDD9CE] bg-white p-6 lg:col-span-5">
                  <div className="flex items-center justify-between border-b border-[#DDD9CE] pb-4">
                    <h3 className="font-display text-2xl font-bold text-[#0F1115] uppercase">
                      Aktivitas Terbaru
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('logs')}
                      className="text-xs font-semibold text-[#15803D] hover:text-[#0F1115]"
                    >
                      Semua Log →
                    </button>
                  </div>
                  {logs.length === 0 ? (
                    <div className="py-10 text-center">
                      <p className="text-sm font-semibold text-[#0F1115]">
                        Belum Ada Aktivitas
                      </p>
                      <p className="mt-1 text-xs text-[#525866]">
                        Seluruh catatan pendaftaran, perubahan bracket, dan aksi admin
                        akan terekam di sini.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#DDD9CE]">
                      {logs.slice(0, 4).map((log) => (
                        <div key={log.id} className="py-3.5">
                          <p className="text-xs text-[#525866]">
                            <span className="font-mono-tabular">{log.timestamp}</span> ·{' '}
                            {log.category}
                          </p>
                          <p className="mt-1 text-sm text-[#0F1115]">{log.action}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PENDAFTARAN */}
          {section === 'registrations' && (
            <div className="space-y-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="font-display text-3xl font-bold text-[#0F1115] uppercase">
                    Manajemen & Verifikasi Peserta
                  </h2>
                  <p className="mt-1 text-sm text-[#525866]">
                    Kelola pendaftar turnamen ({confirmedCount}/{config.maxParticipants}{' '}
                    terkonfirmasi · {pendingCount} menunggu). Hanya peserta berstatus
                    Confirmed yang dapat masuk ke bracket.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {onRefreshAdminData && (
                    <button
                      type="button"
                      onClick={handleRefreshRegistrations}
                      disabled={refreshingData}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#DDD9CE] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1115] transition-colors hover:border-[#0F1115] disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${refreshingData ? 'animate-spin' : ''}`}
                      />
                      <span>{refreshingData ? 'Menyinkronkan...' : 'Muat Ulang'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={participants.length === 0}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#DDD9CE] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1115] transition-colors hover:border-[#0F1115] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Ekspor CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalState({ mode: 'create', participant: null })}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B91C1C]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tambah Peserta</span>
                  </button>
                </div>
              </div>

              {participantNotice && (
                <div
                  role={participantNotice.type === 'error' ? 'alert' : 'status'}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
                    participantNotice.type === 'error'
                      ? 'border-[#DC2626]/40 bg-[#FEF2F2] text-[#991B1B]'
                      : 'border-[#15803D]/40 bg-[#ECFDF3] text-[#15803D]'
                  }`}
                >
                  <span>{participantNotice.message}</span>
                  <button
                    type="button"
                    onClick={() => setParticipantNotice(null)}
                    aria-label="Tutup notifikasi peserta"
                    className="text-[#525866] hover:text-[#0F1115]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="relative w-full md:max-w-sm">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#525866]"
                  />
                  <input
                    type="search"
                    value={regSearch}
                    onChange={(e) => setRegSearch(e.target.value)}
                    aria-label="Cari pendaftaran peserta"
                    placeholder="Cari nama, username, email, WA, ID..."
                    className="w-full rounded-lg border border-[#DDD9CE] bg-white py-2 pr-9 pl-10 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:outline-none"
                  />
                  {regSearch && (
                    <button
                      type="button"
                      onClick={() => setRegSearch('')}
                      aria-label="Hapus pencarian peserta admin"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#525866] hover:text-[#0F1115]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DDD9CE] bg-white p-1">
                  {(
                    ['Semua', 'Pending', 'Confirmed', 'Rejected', 'Cancelled'] as (
                      | 'Semua'
                      | RegistrationStatus
                    )[]
                  ).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setRegFilter(tab)}
                      className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        regFilter === tab
                          ? 'bg-[#DC2626] text-white'
                          : 'text-[#525866] hover:text-[#0F1115]'
                      }`}
                    >
                      {tab} ({statusCounts[tab]})
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#DDD9CE] bg-white">
                {filteredRegistrations.length === 0 ? (
                  <div className="p-12 text-center">
                    <p className="text-base font-semibold text-[#0F1115]">
                      {participants.length === 0
                        ? 'Belum Ada Data Pendaftaran'
                        : 'Tidak Ada Peserta yang Cocok'}
                    </p>
                    <p className="mt-1 text-sm text-[#525866]">
                      {participants.length === 0
                        ? 'Peserta yang mendaftar melalui halaman publik atau ditambahkan manual akan muncul di tabel ini.'
                        : 'Ubah kata kunci pencarian atau pilih filter status lainnya.'}
                    </p>
                    {(regSearch || regFilter !== 'Semua') && participants.length > 0 && (
                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={() => {
                            setRegSearch('');
                            setRegFilter('Semua');
                          }}
                          className="inline-flex min-h-10 items-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-4 py-2 text-xs font-semibold text-[#0F1115] hover:border-[#0F1115]"
                        >
                          Reset Filter
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#DDD9CE] bg-[#EFECE4]/70 text-xs font-semibold text-[#525866]">
                        <th className="px-4 py-3.5">ID</th>
                        <th className="px-4 py-3.5">Pemain</th>
                        <th className="px-4 py-3.5">ID eFootball</th>
                        <th className="px-4 py-3.5">Kontak (Privat)</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DDD9CE]">
                      {filteredRegistrations.map((p) => {
                        const rowBusy = busyParticipantId === p.id;
                        return (
                          <tr key={p.id} className="hover:bg-[#F7F6F1]">
                            <td className="font-mono-tabular px-4 py-3.5 text-xs text-[#525866]">
                              <p>{p.registrationId}</p>
                              {p.seed !== undefined && (
                                <p className="mt-0.5 font-semibold text-[#15803D]">
                                  Seed #{p.seed}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-[#0F1115]">{p.fullName}</p>
                              <p className="text-xs text-[#525866]">
                                {p.clubName || 'Independen'}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 font-medium text-[#0F1115]">
                              {p.efootballUsername}
                            </td>
                            <td className="px-4 py-3.5 text-xs text-[#525866]">
                              <p className="font-mono-tabular">
                                {p.whatsappNumber || '—'}
                              </p>
                              <p>{p.email || '—'}</p>
                            </td>
                            <td className="px-4 py-3.5 text-xs font-bold">
                              <span
                                className={
                                  p.status === 'Confirmed'
                                    ? 'text-[#15803D]'
                                    : p.status === 'Pending'
                                      ? 'text-[#B45309]'
                                      : 'text-[#DC2626]'
                                }
                              >
                                {p.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {p.status !== 'Confirmed' && (
                                  <button
                                    type="button"
                                    disabled={rowBusy}
                                    aria-label={`Konfirmasi ${p.fullName}`}
                                    onClick={() => handleStatusChange(p, 'Confirmed')}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#15803D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Konfirmasi</span>
                                  </button>
                                )}
                                {p.status !== 'Pending' && (
                                  <button
                                    type="button"
                                    disabled={rowBusy}
                                    aria-label={`Kembalikan ${p.fullName} ke Pending`}
                                    onClick={() => handleStatusChange(p, 'Pending')}
                                    className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B]/40 bg-[#FEF3C7] px-2.5 py-1.5 text-xs font-semibold text-[#92400E] hover:border-[#B45309] disabled:opacity-50"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    <span>Pending</span>
                                  </button>
                                )}
                                {p.status !== 'Rejected' && (
                                  <button
                                    type="button"
                                    disabled={rowBusy}
                                    aria-label={`Tolak ${p.fullName}`}
                                    onClick={() => handleStatusChange(p, 'Rejected')}
                                    className="rounded-md border border-[#DDD9CE] bg-[#F7F6F1] px-2.5 py-1.5 text-xs font-semibold text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115] disabled:opacity-50"
                                  >
                                    Tolak
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  aria-label={`Edit ${p.fullName}`}
                                  onClick={() =>
                                    setModalState({ mode: 'edit', participant: p })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-[#DDD9CE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F1115] hover:border-[#0F1115] disabled:opacity-50"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  aria-label={`Hapus ${p.fullName}`}
                                  onClick={() => setDeleteTarget(p)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#DC2626]/40 bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-semibold text-[#991B1B] hover:border-[#DC2626] hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Hapus</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* MANAJEMEN BRACKET (PHASE 5 INTERACTIVE EDITOR) */}
          {section === 'bracket' && (
            <AdminBracketEditor
              participants={participants}
              matches={matches}
              logs={logs}
              maxParticipants={config.maxParticipants}
              onCommitEditedBracket={onCommitEditedBracket}
              onRegenerateBracket={onRegenerateBracket}
              onChangeBracketSize={onChangeBracketSize}
              onOpenAddParticipant={() =>
                setModalState({
                  mode: 'create',
                  participant: null,
                  defaultStatus: 'Confirmed',
                })
              }
              onOpenEditParticipant={(p) =>
                setModalState({ mode: 'edit', participant: p })
              }
              onRequestDeleteParticipant={(p) => setDeleteTarget(p)}
            />
          )}

          {/* KONTROL PERTANDINGAN (PHASE 7 MATCH RESULTS & PHASE 8 LIVE TIMERS) */}
          {section === 'matches' && (
            <AdminMatchControlPanel
              matches={matches}
              participants={participants}
              logs={logs}
              championId={config.championId}
              onConfirmMatchResult={onConfirmMatchResult}
              onRevertMatchResult={onRevertMatchResult}
              onControlMatchTimer={onControlMatchTimer}
            />
          )}

          {/* PEMBAYARAN */}
          {section === 'payments' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-3xl font-bold text-[#0F1115] uppercase">
                  Catatan Biaya & Pembayaran
                </h2>
                <p className="mt-1 text-sm text-[#525866]">
                  Verifikasi pembayaran manual dan integrasi payment gateway (
                  {formatIdr(config.entryFeeIdr)} per peserta).
                </p>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#DDD9CE] bg-white">
                {participants.length === 0 ? (
                  <div className="p-12 text-center">
                    <p className="text-base font-semibold text-[#0F1115]">
                      Belum Ada Transaksi Pembayaran
                    </p>
                    <p className="mt-1 text-sm text-[#525866]">
                      Riwayat pembayaran biaya pendaftaran peserta akan muncul di sini.
                    </p>
                  </div>
                ) : (
                  <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#DDD9CE] bg-[#EFECE4]/70 text-xs font-semibold text-[#525866]">
                        <th className="px-5 py-3.5">ID Pendaftaran</th>
                        <th className="px-5 py-3.5">Peserta</th>
                        <th className="px-5 py-3.5">Nominal</th>
                        <th className="px-5 py-3.5 text-right">Status Pembayaran</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DDD9CE]">
                      {participants.map((p) => (
                        <tr key={p.id} className="hover:bg-[#F7F6F1]">
                          <td className="font-mono-tabular px-5 py-3.5 text-xs text-[#525866]">
                            {p.registrationId}
                          </td>
                          <td className="px-5 py-3.5 font-semibold text-[#0F1115]">
                            {p.fullName}
                          </td>
                          <td className="font-mono-tabular px-5 py-3.5 text-[#0F1115]">
                            {formatIdr(config.entryFeeIdr)}
                          </td>
                          <td className="px-5 py-3.5 text-right text-xs font-bold">
                            <span
                              className={
                                p.paymentStatus === 'Verified'
                                  ? 'text-[#15803D]'
                                  : p.paymentStatus === 'Manual'
                                    ? 'text-[#B45309]'
                                    : 'text-[#525866]'
                              }
                            >
                              {p.paymentStatus}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* PENGATURAN */}
          {section === 'settings' && (
            <form onSubmit={handleSaveSettings} className="max-w-3xl space-y-6">
              <div>
                <h2 className="font-display text-3xl font-bold text-[#0F1115] uppercase">
                  Pengaturan Turnamen & Timer
                </h2>
                <p className="mt-1 text-sm text-[#525866]">
                  Atur nama turnamen, kapasitas peserta, biaya pendaftaran, dan durasi
                  timer tiap tahapan pertandingan.
                </p>
              </div>

              <div className="grid gap-5 rounded-xl border border-[#DDD9CE] bg-white p-6 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="cfg-name"
                    className="block text-sm font-semibold text-[#0F1115]"
                  >
                    Nama Turnamen
                  </label>
                  <input
                    id="cfg-name"
                    type="text"
                    value={draftConfig.name}
                    onChange={(e) =>
                      setDraftConfig({ ...draftConfig, name: e.target.value })
                    }
                    className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-max"
                    className="block text-sm font-semibold text-[#0F1115]"
                  >
                    Maksimal Peserta
                  </label>
                  <select
                    id="cfg-max"
                    value={draftConfig.maxParticipants}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        maxParticipants: Number(e.target.value),
                      })
                    }
                    className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
                  >
                    {BRACKET_SIZE_PRESETS.map((cap) => (
                      <option key={cap} value={cap}>
                        {cap} Peserta
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="cfg-fee"
                    className="block text-sm font-semibold text-[#0F1115]"
                  >
                    Biaya Pendaftaran (IDR)
                  </label>
                  <input
                    id="cfg-fee"
                    type="number"
                    min={0}
                    step={5000}
                    value={draftConfig.entryFeeIdr}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        entryFeeIdr: Number(e.target.value),
                      })
                    }
                    className="font-mono-tabular mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-arrival"
                    className="block text-sm font-semibold text-[#0F1115]"
                  >
                    Timer Kedatangan Pemain (menit)
                  </label>
                  <input
                    id="cfg-arrival"
                    type="number"
                    min={1}
                    value={draftConfig.timers.arrivalMinutes}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        timers: {
                          ...draftConfig.timers,
                          arrivalMinutes: Number(e.target.value),
                        },
                      })
                    }
                    className="font-mono-tabular mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-main"
                    className="block text-sm font-semibold text-[#0F1115]"
                  >
                    Timer Pertandingan Utama (menit)
                  </label>
                  <input
                    id="cfg-main"
                    type="number"
                    min={1}
                    value={draftConfig.timers.mainMatchMinutes}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        timers: {
                          ...draftConfig.timers,
                          mainMatchMinutes: Number(e.target.value),
                        },
                      })
                    }
                    className="font-mono-tabular mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-lg bg-[#DC2626] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
                >
                  Simpan Pengaturan
                </button>
                {settingsSavedNotice && (
                  <span className="text-sm font-semibold text-[#15803D]">
                    Pengaturan berhasil diperbarui untuk sesi ini.
                  </span>
                )}
              </div>
            </form>
          )}

          {/* LOG AKTIVITAS */}
          {section === 'logs' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-3xl font-bold text-[#0F1115] uppercase">
                  Log Aktivitas Turnamen
                </h2>
                <p className="mt-1 text-sm text-[#525866]">
                  Riwayat audit konfirmasi pendaftaran, perubahan bracket, dan kontrol
                  pertandingan.
                </p>
              </div>

              <div className="divide-y divide-[#DDD9CE] rounded-xl border border-[#DDD9CE] bg-white px-6">
                {logs.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-base font-semibold text-[#0F1115]">
                      Belum Ada Log Aktivitas
                    </p>
                    <p className="mt-1 text-sm text-[#525866]">
                      Aktivitas sistem akan tercatat otomatis saat pendaftaran atau
                      pengelolaan turnamen dimulai.
                    </p>
                  </div>
                ) : (
                  logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#0F1115]">{log.action}</p>
                        <p className="mt-0.5 text-xs text-[#525866]">
                          {log.actor} · {log.category}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-xs font-semibold text-[#525866]">
                        {log.timestamp}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {modalState && (
        <AdminParticipantModal
          mode={modalState.mode}
          participant={modalState.participant}
          defaultStatus={modalState.defaultStatus}
          existingParticipants={participants}
          maxParticipants={config.maxParticipants}
          confirmedCount={confirmedCount}
          onClose={() => setModalState(null)}
          onSubmit={async (payload) => {
            const res =
              modalState.mode === 'create'
                ? await onCreateParticipant(payload)
                : await onUpdateParticipant(modalState.participant!.id, payload);
            if (res.ok) {
              setParticipantNotice({
                type: 'success',
                message:
                  modalState.mode === 'create'
                    ? `Peserta ${payload.fullName} berhasil ditambahkan.`
                    : `Data peserta ${payload.fullName} berhasil diperbarui.`,
              });
            }
            return res;
          }}
        />
      )}

      {deleteTarget && (
        <DeleteParticipantDialog
          participant={deleteTarget}
          deleting={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
}
