import { ArrowUpDown, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { BracketMatch, Participant } from '../types/tournament';
import type { PairingSlotChoice } from '../utils/bracket';

interface EditPairingModalProps {
  match: BracketMatch;
  confirmedParticipants: Participant[];
  saving: boolean;
  onClose: () => void;
  onSave: (
    matchId: string,
    slotA: PairingSlotChoice,
    slotB: PairingSlotChoice
  ) => Promise<void> | void;
}

type SlotMode = 'participant' | 'bye' | 'open';

interface DraftSlot {
  mode: SlotMode;
  participantId: string;
}

function initDraftSlot(slot: BracketMatch['playerA']): DraftSlot {
  if (slot.isBye) {
    return { mode: 'bye', participantId: '' };
  }
  if (slot.participantId) {
    return { mode: 'participant', participantId: slot.participantId };
  }
  return { mode: 'open', participantId: '' };
}

export function EditPairingModal({
  match,
  confirmedParticipants,
  saving,
  onClose,
  onSave,
}: EditPairingModalProps) {
  const [slotA, setSlotA] = useState<DraftSlot>(() => initDraftSlot(match.playerA));
  const [slotB, setSlotB] = useState<DraftSlot>(() => initDraftSlot(match.playerB));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const matchLabel =
    match.matchCode || `M-${String(match.matchNumber).padStart(2, '0')}`;

  const handleSwapDraft = () => {
    setSlotA(slotB);
    setSlotB(slotA);
    setError(null);
  };

  const toChoice = (draft: DraftSlot): PairingSlotChoice | null => {
    if (draft.mode === 'bye') return { mode: 'bye' };
    if (draft.mode === 'open') return { mode: 'open' };
    const found = confirmedParticipants.find((p) => p.id === draft.participantId);
    if (!found) return null;
    return { mode: 'participant', participant: found };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (
      slotA.mode === 'participant' &&
      slotB.mode === 'participant' &&
      slotA.participantId &&
      slotA.participantId === slotB.participantId
    ) {
      setError('Pemain A dan Pemain B tidak boleh peserta yang sama.');
      return;
    }

    const choiceA = toChoice(slotA);
    const choiceB = toChoice(slotB);

    if (!choiceA || !choiceB) {
      setError('Pilih peserta terkonfirmasi untuk slot bertipe Peserta.');
      return;
    }

    setError(null);
    await onSave(match.id, choiceA, choiceB);
  };

  const renderSlotEditor = (
    label: string,
    idPrefix: string,
    draft: DraftSlot,
    onChange: (next: DraftSlot) => void
  ) => (
    <div className="rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold tracking-wider text-[#0F1115]">
          {label}
        </span>
        <div className="flex items-center gap-1 rounded-md border border-[#DDD9CE] bg-white p-0.5">
          {(
            [
              { id: 'participant', text: 'Peserta' },
              { id: 'bye', text: 'BYE' },
              { id: 'open', text: 'Kosong' },
            ] as { id: SlotMode; text: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setError(null);
                onChange({
                  mode: tab.id,
                  participantId:
                    tab.id === 'participant'
                      ? draft.participantId || confirmedParticipants[0]?.id || ''
                      : '',
                });
              }}
              className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                draft.mode === tab.id
                  ? 'bg-[#DC2626] text-white'
                  : 'text-[#525866] hover:text-[#0F1115]'
              }`}
            >
              {tab.text}
            </button>
          ))}
        </div>
      </div>

      {draft.mode === 'participant' ? (
        <div className="mt-3">
          <label
            htmlFor={`${idPrefix}-select`}
            className="block text-xs font-medium text-[#525866]"
          >
            Pilih Peserta Terkonfirmasi
          </label>
          <select
            id={`${idPrefix}-select`}
            value={draft.participantId}
            onChange={(e) => {
              setError(null);
              onChange({ ...draft, participantId: e.target.value });
            }}
            className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-white px-3 py-2 text-sm text-[#0F1115] focus:border-[#0F1115] focus:outline-none"
          >
            <option value="">-- Pilih peserta --</option>
            {confirmedParticipants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.seed ? `#${p.seed} · ` : ''}
                {p.fullName} ({p.efootballUsername})
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[#525866]">
          {draft.mode === 'bye'
            ? 'Slot ini diatur sebagai BYE sehingga lawan pada laga ini otomatis lolos ke babak berikutnya.'
            : 'Slot ini dibiarkan terbuka (menunggu penempatan manual atau pemenang babak sebelumnya).'}
        </p>
      )}
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Edit Pairing ${matchLabel}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1115]/60 p-4 backdrop-blur-xs sm:items-center"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-xl border border-[#DDD9CE] bg-white p-6 text-[#0F1115] shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-[#DDD9CE] pb-4">
          <div>
            <p className="text-xs font-bold tracking-widest text-[#DC2626]">
              {match.roundName.toUpperCase()} · {matchLabel}
            </p>
            <h3 className="font-display mt-1 text-2xl font-bold text-[#0F1115] uppercase">
              Edit Pairing Pertandingan
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal edit pairing"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          {renderSlotEditor('SLOT A (PEMAIN ATAS)', 'pairing-a', slotA, setSlotA)}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleSwapDraft}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#15803D]/40 bg-[#ECFDF3] px-3 py-1.5 text-xs font-semibold text-[#15803D] transition-colors hover:border-[#15803D] hover:bg-[#15803D] hover:text-white"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>Tukar Posisi A ↔ B</span>
            </button>
          </div>

          {renderSlotEditor('SLOT B (PEMAIN BAWAH)', 'pairing-b', slotB, setSlotB)}

          <p className="text-xs text-[#525866]">
            Jika peserta yang dipilih sudah menempati laga lain di babak yang sama,
            slot lamanya akan dikosongkan otomatis agar tidak terjadi duplikasi.
          </p>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5 border-t border-[#DDD9CE] pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-10 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-4 py-2 text-xs font-semibold text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115] disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-10 rounded-lg bg-[#DC2626] px-5 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {saving ? 'Menyimpan...' : 'Simpan Pairing'}
          </button>
        </div>
      </form>
    </div>
  );
}
