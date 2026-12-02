import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type {
  ActivityLogEntry,
  AdminMutationResult,
  BracketMatch,
  BracketPlayerSlot,
  Participant,
} from '../types/tournament';
import {
  assignParticipantToMatchSlot,
  clearAllBracketMatchSlots,
  clearMatchParticipantSlot,
  isMatchLockedForStructureEdit,
  swapMatchParticipantSlots,
  updateMatchPairingSlots,
  type PairingSlotChoice,
} from '../utils/bracket';
import {
  BRACKET_SIZE_PRESETS,
  computeBracketStructure,
  normalizeBracketPreset,
  type BracketCapacityPreset,
} from '../utils/tournament';
import { EditPairingModal } from './EditPairingModal';

interface AdminBracketEditorProps {
  participants: Participant[];
  matches: BracketMatch[];
  logs: ActivityLogEntry[];
  maxParticipants?: number;
  onCommitEditedBracket: (params: {
    nextMatches: BracketMatch[];
    auditAction: string;
    auditMetadata?: Record<string, unknown>;
    clearMatchResults?: boolean;
  }) => Promise<AdminMutationResult> | AdminMutationResult;
  onRegenerateBracket?: (
    force?: boolean
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onChangeBracketSize?: (
    nextSize: BracketCapacityPreset,
    force?: boolean
  ) => Promise<AdminMutationResult> | AdminMutationResult;
  onOpenAddParticipant: () => void;
  onOpenEditParticipant: (participant: Participant) => void;
  onRequestDeleteParticipant: (participant: Participant) => void;
}

type DragPayload =
  | { type: 'pool'; participantId: string }
  | { type: 'slot'; matchId: string; slot: 'A' | 'B' };

export function AdminBracketEditor({
  participants,
  matches,
  logs,
  maxParticipants = 16,
  onCommitEditedBracket,
  onRegenerateBracket,
  onChangeBracketSize,
  onOpenAddParticipant,
  onOpenEditParticipant,
  onRequestDeleteParticipant,
}: AdminBracketEditorProps) {
  const [poolSearch, setPoolSearch] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<DragPayload | null>(null);
  const [editingMatch, setEditingMatch] = useState<BracketMatch | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const roundColHeaderRefs = useRef<(HTMLDivElement | null)[]>([]);

  const scrollAdminCanvasToRound = (rIdx: number) => {
    const container = canvasScrollRef.current;
    const header = roundColHeaderRefs.current[rIdx];
    if (!container || !header) return;
    const containerRect = container.getBoundingClientRect();
    const headerRect = header.getBoundingClientRect();
    container.scrollTo({
      left: Math.max(0, container.scrollLeft + (headerRect.left - containerRect.left) - 16),
      behavior: 'smooth',
    });
  };

  const scrollAdminCanvasBy = (direction: 'left' | 'right') => {
    const container = canvasScrollRef.current;
    if (!container) return;
    const step = Math.max(240, Math.round(container.clientWidth * 0.72));
    container.scrollBy({
      left: direction === 'right' ? step : -step,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    if (!resetDialogOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        setResetDialogOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busyAction, resetDialogOpen]);

  const confirmedParticipants = useMemo(
    () =>
      participants
        .filter((p) => p.status === 'Confirmed')
        .slice()
        .sort((a, b) => {
          const seedA = a.seed ?? Number.MAX_SAFE_INTEGER;
          const seedB = b.seed ?? Number.MAX_SAFE_INTEGER;
          if (seedA !== seedB) return seedA - seedB;
          return a.fullName.localeCompare(b.fullName, 'id-ID');
        }),
    [participants]
  );

  const activePreset = normalizeBracketPreset(maxParticipants);

  const bracketPlan = useMemo(
    () =>
      computeBracketStructure(
        Math.max(activePreset, confirmedParticipants.length)
      ),
    [activePreset, confirmedParticipants.length]
  );

  // Map participantId -> active slot badge(s) in current bracket
  const assignmentMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const m of matches) {
      const code = m.matchCode || `M-${String(m.matchNumber).padStart(2, '0')}`;
      if (m.playerA.participantId) {
        const list = map.get(m.playerA.participantId) || [];
        list.push(`${code} · Slot A`);
        map.set(m.playerA.participantId, list);
      }
      if (m.playerB.participantId) {
        const list = map.get(m.playerB.participantId) || [];
        list.push(`${code} · Slot B`);
        map.set(m.playerB.participantId, list);
      }
    }
    return map;
  }, [matches]);

  const filteredPool = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    if (!q) return confirmedParticipants;
    return confirmedParticipants.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.efootballUsername.toLowerCase().includes(q) ||
        p.registrationId.toLowerCase().includes(q) ||
        (p.clubName || '').toLowerCase().includes(q)
    );
  }, [confirmedParticipants, poolSearch]);

  const rounds = useMemo(() => {
    const uniqueRoundIndexes = Array.from(
      new Set(matches.map((m) => m.roundIndex))
    ).sort((a, b) => a - b);

    return uniqueRoundIndexes.map((idx) => {
      const roundMatches = matches
        .filter((m) => m.roundIndex === idx)
        .sort((a, b) => a.slotIndex - b.slotIndex);
      return {
        roundIndex: idx,
        roundName: roundMatches[0]?.roundName || `Babak ${idx + 1}`,
        matches: roundMatches,
      };
    });
  }, [matches]);

  const bracketLogs = useMemo(
    () => logs.filter((l) => l.category === 'Bracket').slice(0, 10),
    [logs]
  );

  const getMatchCode = (m: BracketMatch) =>
    m.matchCode || `M-${String(m.matchNumber).padStart(2, '0')}`;

  const commitBracketChange = async (
    nextMatches: BracketMatch[],
    auditAction: string,
    auditMetadata?: Record<string, unknown>,
    successMessage?: string,
    clearMatchResults = false
  ) => {
    if (busyAction) return;
    setBusyAction(true);
    setNotice(null);
    try {
      const res = await onCommitEditedBracket({
        nextMatches,
        auditAction,
        auditMetadata,
        clearMatchResults,
      });
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: res.error || 'Gagal menyimpan perubahan bracket.',
        });
      } else {
        setNotice({
          type: 'success',
          message: successMessage || auditAction,
        });
      }
    } finally {
      setBusyAction(false);
      setSelectedSource(null);
      setDragPayload(null);
      setDropTargetKey(null);
    }
  };

  const applyPlacementOrSwap = async (
    source: DragPayload,
    targetMatch: BracketMatch,
    targetSlot: 'A' | 'B'
  ) => {
    if (isMatchLockedForStructureEdit(targetMatch)) {
      setNotice({
        type: 'error',
        message: `Pertandingan ${getMatchCode(targetMatch)} sudah berjalan/selesai dan terkunci.`,
      });
      return;
    }

    const targetCode = getMatchCode(targetMatch);

    if (source.type === 'pool') {
      const participant = confirmedParticipants.find(
        (p) => p.id === source.participantId
      );
      if (!participant) return;

      const nextMatches = assignParticipantToMatchSlot(
        matches,
        { matchId: targetMatch.id, slot: targetSlot },
        participant
      );
      await commitBracketChange(
        nextMatches,
        `Menempatkan ${participant.fullName} ke ${targetCode} Slot ${targetSlot}.`,
        {
          operation: 'assign',
          participantId: participant.id,
          targetMatchId: targetMatch.id,
          targetSlot,
        },
        `${participant.fullName} ditempatkan ke ${targetCode} (Slot ${targetSlot}).`
      );
      return;
    }

    if (source.matchId === targetMatch.id && source.slot === targetSlot) {
      setSelectedSource(null);
      return;
    }

    const sourceMatch = matches.find((m) => m.id === source.matchId);
    if (!sourceMatch || isMatchLockedForStructureEdit(sourceMatch)) {
      setNotice({
        type: 'error',
        message: 'Pertandingan asal sudah terkunci dan tidak dapat diubah.',
      });
      return;
    }

    const sourceCode = getMatchCode(sourceMatch);
    const sourceSlotObj =
      source.slot === 'A' ? sourceMatch.playerA : sourceMatch.playerB;
    const targetSlotObj =
      targetSlot === 'A' ? targetMatch.playerA : targetMatch.playerB;

    const nextMatches = swapMatchParticipantSlots(
      matches,
      { matchId: source.matchId, slot: source.slot },
      { matchId: targetMatch.id, slot: targetSlot }
    );

    const isSameMatch = source.matchId === targetMatch.id;
    const auditAction = isSameMatch
      ? `Menukar posisi pemain pada ${targetCode} (${sourceSlotObj.displayName} ↔ ${targetSlotObj.displayName}).`
      : `Memindahkan/menukar ${sourceSlotObj.displayName} (${sourceCode} Slot ${source.slot}) dengan ${targetSlotObj.displayName} (${targetCode} Slot ${targetSlot}).`;

    await commitBracketChange(
      nextMatches,
      auditAction,
      {
        operation: 'swap',
        sourceMatchId: source.matchId,
        sourceSlot: source.slot,
        targetMatchId: targetMatch.id,
        targetSlot,
      },
      auditAction
    );
  };

  const handleQuickSwapInsideMatch = async (match: BracketMatch) => {
    if (isMatchLockedForStructureEdit(match) || busyAction) return;
    const code = getMatchCode(match);
    const nextMatches = swapMatchParticipantSlots(
      matches,
      { matchId: match.id, slot: 'A' },
      { matchId: match.id, slot: 'B' }
    );
    await commitBracketChange(
      nextMatches,
      `Menukar Slot A ↔ Slot B pada ${code} (${match.playerA.displayName} ↔ ${match.playerB.displayName}).`,
      { operation: 'swap_match_sides', matchId: match.id },
      `Posisi Slot A dan Slot B pada ${code} berhasil ditukar.`
    );
  };

  const handleClearSlot = async (
    match: BracketMatch,
    slot: 'A' | 'B',
    mode: 'open' | 'bye'
  ) => {
    if (isMatchLockedForStructureEdit(match) || busyAction) return;
    const code = getMatchCode(match);
    const currentSlot = slot === 'A' ? match.playerA : match.playerB;
    const nextMatches = clearMatchParticipantSlot(
      matches,
      { matchId: match.id, slot },
      mode
    );
    const auditAction =
      mode === 'bye'
        ? `Mengatur ${code} Slot ${slot} menjadi BYE (sebelumnya: ${currentSlot.displayName}).`
        : `Mengosongkan ${code} Slot ${slot} (sebelumnya: ${currentSlot.displayName}).`;

    await commitBracketChange(
      nextMatches,
      auditAction,
      { operation: mode === 'bye' ? 'set_bye' : 'clear_slot', matchId: match.id, slot },
      auditAction
    );
  };

  const handleSavePairing = async (
    matchId: string,
    slotA: PairingSlotChoice,
    slotB: PairingSlotChoice
  ) => {
    const targetMatch = matches.find((m) => m.id === matchId);
    if (!targetMatch) return;
    const code = getMatchCode(targetMatch);
    const nextMatches = updateMatchPairingSlots(matches, matchId, slotA, slotB);

    const labelOf = (c: PairingSlotChoice) =>
      c.mode === 'participant' && c.participant
        ? c.participant.fullName
        : c.mode === 'bye'
          ? 'BYE'
          : 'Slot Terbuka';

    await commitBracketChange(
      nextMatches,
      `Mengubah pairing ${code} menjadi ${labelOf(slotA)} vs ${labelOf(slotB)}.`,
      { operation: 'edit_pairing', matchId },
      `Pairing ${code} berhasil diperbarui.`
    );
    setEditingMatch(null);
  };

  const handleSyncBracketAuto = async (force = false) => {
    if (!onRegenerateBracket || busyAction) return;
    setBusyAction(true);
    setNotice(null);
    try {
      const res = await onRegenerateBracket(force);
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: res.error || 'Gagal menyusun ulang bracket.',
        });
      } else {
        setNotice({
          type: 'success',
          message:
            confirmedParticipants.length === 0
              ? `Struktur bracket ${activePreset} peserta (${activePreset - 1} pertandingan) disiapkan.`
              : `Bracket ${activePreset} peserta berhasil disinkronkan untuk ${confirmedParticipants.length} peserta terkonfirmasi.`,
        });
      }
    } finally {
      setBusyAction(false);
      setResetDialogOpen(false);
    }
  };

  const handleSelectBracketSize = async (preset: BracketCapacityPreset) => {
    if (!onChangeBracketSize || busyAction) return;
    setBusyAction(true);
    setNotice(null);
    try {
      const res = await onChangeBracketSize(preset, false);
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: res.error || 'Gagal mengubah kapasitas bagan.',
        });
      } else {
        setNotice({
          type: 'success',
          message: `Bagan diubah ke struktur ${preset} peserta (${preset - 1} pertandingan: ${computeBracketStructure(preset).roundNames.join(' → ')}).`,
        });
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearAllSlots = async () => {
    if (matches.length === 0 || busyAction) return;
    const nextMatches = clearAllBracketMatchSlots(matches);
    await commitBracketChange(
      nextMatches,
      `Mereset seluruh slot peserta pada bracket (${matches.length} pertandingan dikosongkan untuk penyusunan manual).`,
      { operation: 'reset_all_slots', matchCount: matches.length },
      'Semua slot bracket dikosongkan. Seret peserta dari daftar ke slot pertandingan.',
      true
    );
    setResetDialogOpen(false);
  };

  const handleDragStart = (e: DragEvent, payload: DragPayload) => {
    setDragPayload(payload);
    setSelectedSource(payload);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', JSON.stringify(payload));
  };

  const parseDragPayload = (e: DragEvent): DragPayload | null => {
    if (dragPayload) return dragPayload;
    try {
      const raw = e.dataTransfer.getData('text/plain');
      if (!raw) return null;
      return JSON.parse(raw) as DragPayload;
    } catch {
      return null;
    }
  };

  const renderSlotRow = (
    match: BracketMatch,
    slot: 'A' | 'B',
    slotData: BracketPlayerSlot
  ) => {
    const locked = isMatchLockedForStructureEdit(match);
    const key = `${match.id}:${slot}`;
    const isDropOver = dropTargetKey === key;
    const isSelected =
      selectedSource?.type === 'slot' &&
      selectedSource.matchId === match.id &&
      selectedSource.slot === slot;
    const hasPlayer = Boolean(slotData.participantId);
    const isBye = Boolean(slotData.isBye);

    return (
      <div
        key={key}
        draggable={!locked}
        onDragStart={(e) => {
          if (locked) {
            e.preventDefault();
            return;
          }
          handleDragStart(e, { type: 'slot', matchId: match.id, slot });
        }}
        onDragOver={(e) => {
          if (locked) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetKey !== key) setDropTargetKey(key);
        }}
        onDragLeave={() => {
          if (dropTargetKey === key) setDropTargetKey(null);
        }}
        onDrop={async (e) => {
          e.preventDefault();
          setDropTargetKey(null);
          if (locked) return;
          const payload = parseDragPayload(e);
          if (!payload) return;
          await applyPlacementOrSwap(payload, match, slot);
        }}
        className={`group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
          locked
            ? 'cursor-not-allowed border-[#DDD9CE]/70 bg-[#EFECE4]/60 opacity-75'
            : isDropOver || isSelected
              ? 'border-[#15803D] bg-[#ECFDF3]'
              : 'cursor-grab border-[#DDD9CE] bg-[#F7F6F1] hover:border-[#0F1115]'
        }`}
      >
        <button
          type="button"
          disabled={locked || busyAction}
          onClick={async () => {
            if (locked || busyAction) return;
            if (selectedSource) {
              await applyPlacementOrSwap(selectedSource, match, slot);
            } else {
              setSelectedSource({ type: 'slot', matchId: match.id, slot });
            }
          }}
          aria-label={`${getMatchCode(match)} Slot ${slot}: ${slotData.displayName}`}
          className={`flex min-w-0 flex-1 items-center gap-2 text-left ${
            locked ? 'cursor-not-allowed' : 'cursor-pointer'
          }`}
        >
          {!locked ? (
            <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#525866]/60 group-hover:text-[#15803D]" />
          ) : (
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#525866]" />
          )}
          <span className="font-mono-tabular shrink-0 text-[11px] font-bold text-[#525866]">
            {slot}
          </span>
          <div className="min-w-0">
            <p
              className={`truncate text-xs font-semibold ${
                isBye
                  ? 'text-[#B45309] italic'
                  : !hasPlayer
                    ? 'text-[#525866] italic'
                    : 'text-[#0F1115]'
              }`}
            >
              {slotData.seed ? `#${slotData.seed} ` : ''}
              {slotData.displayName}
            </p>
            <p className="truncate text-[11px] text-[#525866]">
              {slotData.efootballUsername}
            </p>
          </div>
        </button>

        {!locked && (
          <div className="flex shrink-0 items-center gap-1">
            {!isBye && (
              <button
                type="button"
                disabled={busyAction}
                title="Atur slot menjadi BYE"
                aria-label={`Set ${getMatchCode(match)} Slot ${slot} menjadi BYE`}
                onClick={() => handleClearSlot(match, slot, 'bye')}
                className="rounded border border-[#DDD9CE] bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115] disabled:opacity-50"
              >
                BYE
              </button>
            )}
            {(hasPlayer || isBye) && (
              <button
                type="button"
                disabled={busyAction}
                title="Kosongkan slot"
                aria-label={`Kosongkan ${getMatchCode(match)} Slot ${slot}`}
                onClick={() => handleClearSlot(match, slot, 'open')}
                className="rounded border border-[#DDD9CE] bg-white p-1 text-[#525866] hover:border-[#DC2626] hover:text-[#DC2626] disabled:opacity-50"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const selectedLabel = useMemo(() => {
    if (!selectedSource) return null;
    if (selectedSource.type === 'pool') {
      const p = confirmedParticipants.find(
        (item) => item.id === selectedSource.participantId
      );
      return p ? `${p.fullName} (dari Daftar Peserta)` : null;
    }
    const m = matches.find((item) => item.id === selectedSource.matchId);
    if (!m) return null;
    const slotVal = selectedSource.slot === 'A' ? m.playerA : m.playerB;
    return `${slotVal.displayName} (${getMatchCode(m)} · Slot ${selectedSource.slot})`;
  }, [confirmedParticipants, matches, selectedSource]);

  return (
    <div className="space-y-6">
      {/* Header & Primary Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-bold tracking-widest text-[#DC2626]">
            EDITOR BAGAN INTERAKTIF
          </p>
          <h2 className="font-display mt-1 text-3xl font-bold text-[#0F1115] uppercase">
            Editor & Manajemen Bracket
          </h2>
          <p className="mt-1 text-sm text-[#525866]">
            Seret dan lepas peserta, tukar posisi pemain, ubah pairing pertandingan,
            atau atur ulang bagan dengan pencatatan audit otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenAddParticipant}
            disabled={busyAction}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1115] transition-colors hover:border-[#0F1115] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5 text-[#15803D]" />
            <span>Tambah Peserta</span>
          </button>

          {onRegenerateBracket && (
            <button
              type="button"
              onClick={() => handleSyncBracketAuto(false)}
              disabled={busyAction}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busyAction ? 'animate-spin' : ''}`}
              />
              <span>Sinkronkan Otomatis</span>
            </button>
          )}

          {matches.length > 0 && (
            <button
              type="button"
              onClick={() => setResetDialogOpen(true)}
              disabled={busyAction}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] px-3.5 py-2 text-xs font-semibold text-[#991B1B] transition-colors hover:border-[#DC2626] hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Bracket</span>
            </button>
          )}
        </div>
      </div>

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
            aria-label="Tutup notifikasi editor bracket"
            className="text-[#525866] hover:text-[#0F1115]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 3-Mode Bracket Capacity Switcher (8 / 16 / 32 Peserta) */}
      {onChangeBracketSize && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#DDD9CE] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-wider text-[#0F1115]">
              PILIH CABANG KAPASITAS BAGAN (8 · 16 · 32 PESERTA)
            </p>
            <p className="mt-0.5 text-xs text-[#525866]">
              Seluruh cabang babak dibuat sejak awal. Peserta baru yang terkonfirmasi
              otomatis mengisi slot babak pertama tanpa langsung melompat ke Grand Final.
            </p>
          </div>
          <div
            role="group"
            aria-label="Pilih kapasitas bagan admin"
            className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-1"
          >
            {BRACKET_SIZE_PRESETS.map((preset) => {
              const active = activePreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleSelectBracketSize(preset)}
                  aria-pressed={active}
                  className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${
                    active
                      ? 'bg-[#0F1115] text-white'
                      : 'text-[#525866] hover:bg-white hover:text-[#0F1115]'
                  }`}
                >
                  {preset} Peserta ({preset - 1} Laga)
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4 Summary Metrics */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
          <p className="text-xs font-medium text-[#525866]">Peserta Terkonfirmasi</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#0F1115]">
            {confirmedParticipants.length} Pemain
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
          <p className="text-xs font-medium text-[#525866]">Kapasitas Bagan</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#15803D]">
            {bracketPlan.capacity} Slot ({bracketPlan.totalRounds} Babak)
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
          <p className="text-xs font-medium text-[#525866]">Slot Terbuka Awal</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#0F1115]">
            {Math.max(0, bracketPlan.capacity - confirmedParticipants.length)} Slot
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
          <p className="text-xs font-medium text-[#525866]">Pertandingan Terbuat</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#DC2626]">
            {matches.length} Laga
          </p>
        </div>
      </div>

      {/* Interactive Selection / Drag Guidance Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDD9CE] bg-white px-4 py-3 text-xs">
        {selectedLabel ? (
          <>
            <p className="text-[#0F1115]">
              <span className="font-bold text-[#15803D]">Sumber terpilih:</span>{' '}
              {selectedLabel} — klik slot pertandingan tujuan untuk memindahkan atau
              menukar posisi.
            </p>
            <button
              type="button"
              onClick={() => setSelectedSource(null)}
              className="rounded-md border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-1 font-semibold text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
            >
              Batalkan Pilihan
            </button>
          </>
        ) : (
          <p className="text-[#525866]">
            <strong className="text-[#0F1115]">Mode Edit Aktif:</strong> Seret peserta
            dari panel kiri atau antar slot laga untuk menukar posisi, atau klik slot
            lalu klik slot tujuan.
          </p>
        )}
      </div>

      {/* Main Workspace: Confirmed Pool + Interactive Bracket Canvas */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Draggable Confirmed Participant Pool */}
        <div className="flex flex-col rounded-xl border border-[#DDD9CE] bg-white p-4 lg:col-span-4">
          <div className="flex items-center justify-between border-b border-[#DDD9CE] pb-3">
            <div>
              <h3 className="text-base font-bold text-[#0F1115]">
                Peserta Terkonfirmasi
              </h3>
              <p className="text-xs text-[#525866]">
                Seret ke slot bracket atau kelola peserta
              </p>
            </div>
            <span className="font-mono-tabular text-xs font-bold text-[#15803D]">
              {confirmedParticipants.length}
            </span>
          </div>

          <div className="relative mt-3">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#525866]"
            />
            <input
              type="search"
              value={poolSearch}
              onChange={(e) => setPoolSearch(e.target.value)}
              aria-label="Cari peserta terkonfirmasi untuk bracket"
              placeholder="Cari nama / username..."
              className="w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] py-2 pr-3 pl-9 text-xs text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-1">
            {filteredPool.length === 0 ? (
              <div className="rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-6 text-center">
                <p className="text-xs font-semibold text-[#0F1115]">
                  {confirmedParticipants.length === 0
                    ? 'Belum Ada Peserta Confirmed'
                    : 'Peserta Tidak Ditemukan'}
                </p>
                <p className="mt-1 text-[11px] text-[#525866]">
                  {confirmedParticipants.length === 0
                    ? 'Tambahkan atau konfirmasi peserta terlebih dahulu untuk menyusun bracket.'
                    : 'Ubah kata kunci pencarian Anda.'}
                </p>
              </div>
            ) : (
              filteredPool.map((p) => {
                const slots = assignmentMap.get(p.id) || [];
                const isSelected =
                  selectedSource?.type === 'pool' &&
                  selectedSource.participantId === p.id;

                return (
                  <div
                    key={p.id}
                    draggable={!busyAction}
                    onDragStart={(e) =>
                      handleDragStart(e, { type: 'pool', participantId: p.id })
                    }
                    className={`group flex cursor-grab items-center justify-between gap-2 rounded-lg border p-2.5 transition-colors ${
                      isSelected
                        ? 'border-[#15803D] bg-[#ECFDF3]'
                        : 'border-[#DDD9CE] bg-[#F7F6F1] hover:border-[#0F1115]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        setSelectedSource(
                          isSelected ? null : { type: 'pool', participantId: p.id }
                        )
                      }
                      aria-label={`Pilih ${p.fullName} untuk ditempatkan di bracket`}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                    >
                      <GripVertical className="h-4 w-4 shrink-0 text-[#525866]/60 group-hover:text-[#15803D]" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#0F1115]">
                          {p.seed ? `#${p.seed} ` : ''}
                          {p.fullName}
                        </p>
                        <p className="truncate text-[11px] text-[#525866]">
                          {p.efootballUsername} ·{' '}
                          <span
                            className={
                              slots.length > 0
                                ? 'font-semibold text-[#15803D]'
                                : 'font-semibold text-[#B45309]'
                            }
                          >
                            {slots.length > 0 ? slots.join(', ') : 'Belum ditempatkan'}
                          </span>
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Edit peserta ${p.fullName}`}
                        onClick={() => onOpenEditParticipant(p)}
                        className="rounded border border-[#DDD9CE] bg-white p-1.5 text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus peserta ${p.fullName}`}
                        onClick={() => onRequestDeleteParticipant(p)}
                        className="rounded border border-[#DDD9CE] bg-white p-1.5 text-[#525866] hover:border-[#DC2626] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Interactive Round-by-Round Bracket Canvas */}
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-4 lg:col-span-8">
          <div className="flex items-center justify-between border-b border-[#DDD9CE] pb-3">
            <div>
              <h3 className="text-base font-bold text-[#0F1115]">
                Kanvas Bagan Pertandingan
              </h3>
              <p className="text-xs text-[#525866]">
                {rounds.length === 0
                  ? 'Belum ada babak pertandingan'
                  : rounds.map((r) => r.roundName).join(' → ')}
              </p>
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-[#525866]">
              {matches.length} Laga
            </span>
          </div>

          {matches.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm font-semibold text-[#0F1115]">
                Bracket Belum Terbentuk
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-[#525866]">
                Tambahkan peserta berstatus Confirmed atau konfirmasi pendaftar di menu
                Pendaftaran, maka bagan pertandingan akan dibuat otomatis.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="bracket-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
                  {rounds.map((round, rIdx) => (
                    <button
                      key={`jump-${round.roundIndex}`}
                      type="button"
                      onClick={() => scrollAdminCanvasToRound(rIdx)}
                      className="shrink-0 whitespace-nowrap rounded-full border border-[#DDD9CE] bg-[#F7F6F1] px-2.5 py-1 text-[11px] font-semibold text-[#0F1115] transition-colors hover:border-[#0F1115] hover:bg-[#0F1115] hover:text-white"
                    >
                      {round.roundName}
                    </button>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => scrollAdminCanvasBy('left')}
                    aria-label="Geser kanvas bracket ke kiri"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#DDD9CE] bg-[#F7F6F1] text-[#0F1115] hover:border-[#0F1115]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollAdminCanvasBy('right')}
                    aria-label="Geser kanvas bracket ke kanan"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#DDD9CE] bg-[#F7F6F1] text-[#0F1115] hover:border-[#0F1115]"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div
                ref={canvasScrollRef}
                className="bracket-scroll mt-3 snap-x snap-proximity overflow-x-auto overscroll-x-contain rounded-lg bg-[#EFECE4]/60 p-4"
              >
                <div
                  style={{
                    minWidth: `${Math.max(1, rounds.length) * 280}px`,
                  }}
                >
                  <div
                    className="mb-4 grid gap-8"
                    style={{
                      gridTemplateColumns: `repeat(${rounds.length}, minmax(250px, 1fr))`,
                    }}
                  >
                    {rounds.map((round, rIdx) => (
                      <div
                        key={`header-${round.roundIndex}`}
                        ref={(el) => {
                          roundColHeaderRefs.current[rIdx] = el;
                        }}
                        className="snap-start border-b-2 border-[#0F1115] pb-2"
                      >
                        <p className="font-display text-lg font-bold text-[#0F1115] uppercase">
                          {round.roundName}
                        </p>
                        <p className="text-[11px] text-[#525866]">
                          {round.matches.length} Pertandingan
                        </p>
                      </div>
                    ))}
                  </div>

                <div
                  className="grid gap-8"
                  style={{
                    gridTemplateColumns: `repeat(${rounds.length}, minmax(250px, 1fr))`,
                  }}
                >
                  {rounds.map((round, rIdx) => {
                    const isLastRound = rIdx === rounds.length - 1;
                    return (
                      <div
                        key={round.roundIndex}
                        className="grid"
                        style={{
                          gridTemplateRows: `repeat(${round.matches.length}, minmax(0, 1fr))`,
                        }}
                      >
                        {round.matches.map((match, mIdx) => {
                          const locked = isMatchLockedForStructureEdit(match);
                          const code = getMatchCode(match);
                          return (
                            <div
                              key={match.id}
                              className="relative flex items-center py-2"
                            >
                              {rIdx > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute top-1/2 -left-[17px] h-[1.5px] w-[17px] -translate-y-1/2 bg-[#949D8F]"
                                />
                              )}

                              <div className="w-full rounded-xl border border-[#DDD9CE] bg-white p-3 shadow-xs">
                                <div className="mb-2.5 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono-tabular text-xs font-bold text-[#DC2626]">
                                      {code}
                                    </span>
                                    <span className="text-[10px] font-bold text-[#525866]">
                                      {match.status === 'Bye'
                                        ? 'BYE'
                                        : match.status === 'Live'
                                          ? 'BERLANGSUNG'
                                          : match.status === 'Completed'
                                            ? 'SELESAI'
                                            : 'TERJADWAL'}
                                    </span>
                                  </div>

                                  {!locked && (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={busyAction}
                                        title="Tukar posisi Pemain A dan Pemain B"
                                        aria-label={`Tukar A dan B di ${code}`}
                                        onClick={() => handleQuickSwapInsideMatch(match)}
                                        className="inline-flex items-center gap-1 rounded border border-[#15803D]/30 bg-[#ECFDF3] px-2 py-1 text-[11px] font-semibold text-[#15803D] hover:border-[#15803D] hover:bg-[#15803D] hover:text-white disabled:opacity-50"
                                      >
                                        <ArrowLeftRight className="h-3 w-3" />
                                        <span>Tukar</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyAction}
                                        aria-label={`Edit pairing ${code}`}
                                        onClick={() => setEditingMatch(match)}
                                        className="inline-flex items-center gap-1 rounded border border-[#DDD9CE] bg-[#F7F6F1] px-2 py-1 text-[11px] font-semibold text-[#0F1115] hover:border-[#0F1115] disabled:opacity-50"
                                      >
                                        <SlidersHorizontal className="h-3 w-3" />
                                        <span>Pairing</span>
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div className="space-y-1.5">
                                  {renderSlotRow(match, 'A', match.playerA)}
                                  {renderSlotRow(match, 'B', match.playerB)}
                                </div>
                              </div>

                              {!isLastRound && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute top-1/2 -right-[17px] h-[1.5px] w-[17px] -translate-y-1/2 bg-[#949D8F]"
                                  />
                                  {mIdx % 2 === 0 && round.matches[mIdx + 1] && (
                                    <span
                                      aria-hidden="true"
                                      className="pointer-events-none absolute top-[calc(50%-0.75px)] -right-[16.75px] h-[calc(100%+1.5px)] w-[1.5px] bg-[#949D8F]"
                                    />
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            </>
          )}
        </div>
      </div>

      {/* Bracket Audit Trail */}
      <div className="rounded-xl border border-[#DDD9CE] bg-white p-5">
        <div className="flex items-center justify-between border-b border-[#DDD9CE] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#0F1115]">
              Audit Log Perubahan Bracket
            </h3>
            <p className="text-xs text-[#525866]">
              Catatan seluruh aktivitas drag-and-drop, swap, edit pairing, dan reset
              bracket.
            </p>
          </div>
          <span className="font-mono-tabular text-xs font-semibold text-[#525866]">
            {bracketLogs.length} Catatan
          </span>
        </div>

        {bracketLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#525866]">
            Belum ada riwayat perubahan bracket.
          </p>
        ) : (
          <div className="divide-y divide-[#DDD9CE]">
            {bracketLogs.map((log) => (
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

      {/* Edit Pairing Modal */}
      {editingMatch && (
        <EditPairingModal
          match={editingMatch}
          confirmedParticipants={confirmedParticipants}
          saving={busyAction}
          onClose={() => setEditingMatch(null)}
          onSave={handleSavePairing}
        />
      )}

      {/* Reset Bracket Confirmation Dialog */}
      {resetDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Opsi Reset Bracket"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1115]/60 p-4 backdrop-blur-xs sm:items-center"
        >
          <div className="w-full max-w-md rounded-xl border border-[#DDD9CE] bg-white p-6 text-[#0F1115] shadow-xl">
            <div className="flex items-start justify-between border-b border-[#DDD9CE] pb-3">
              <div>
                <p className="text-xs font-bold tracking-widest text-[#DC2626]">
                  RESET BRACKET
                </p>
                <h3 className="font-display mt-1 text-2xl font-bold text-[#0F1115] uppercase">
                  Pilih Metode Reset Bagan
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResetDialogOpen(false)}
                aria-label="Tutup dialog reset bracket"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-[#525866]">
              <p>
                Anda dapat menyusun ulang bagan secara otomatis berdasarkan seed
                peserta terkonfirmasi, atau mengosongkan seluruh slot untuk menyusun
                manual lewat drag-and-drop.
              </p>

              <div className="space-y-2.5 pt-2">
                {onRegenerateBracket && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleSyncBracketAuto(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Reset & Susun Ulang Otomatis (Seed)</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleClearAllSlots}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] px-4 py-2.5 text-xs font-semibold text-[#991B1B] hover:border-[#DC2626] hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Kosongkan Semua Slot (Susun Manual)</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setResetDialogOpen(false)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-4 py-2 text-xs font-semibold text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
                >
                  Batal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
