import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type {
  AdminMutationResult,
  AdminParticipantInput,
  Participant,
  RegistrationStatus,
  ValidationResult,
} from '../types/tournament';
import { validateRegistrationInput } from '../utils/tournament';

interface AdminParticipantModalProps {
  mode: 'create' | 'edit';
  participant: Participant | null;
  defaultStatus?: RegistrationStatus;
  existingParticipants: Participant[];
  maxParticipants: number;
  confirmedCount: number;
  onClose: () => void;
  onSubmit: (
    payload: AdminParticipantInput
  ) => Promise<AdminMutationResult> | AdminMutationResult;
}

export function AdminParticipantModal({
  mode,
  participant,
  defaultStatus,
  existingParticipants,
  maxParticipants,
  confirmedCount,
  onClose,
  onSubmit,
}: AdminParticipantModalProps) {
  const [fullName, setFullName] = useState(participant?.fullName ?? '');
  const [efootballUsername, setEfootballUsername] = useState(
    participant?.efootballUsername ?? ''
  );
  const [whatsappNumber, setWhatsappNumber] = useState(
    participant?.whatsappNumber ?? ''
  );
  const [email, setEmail] = useState(participant?.email ?? '');
  const [clubName, setClubName] = useState(participant?.clubName ?? '');
  const [seedInput, setSeedInput] = useState(
    participant?.seed !== undefined ? String(participant.seed) : ''
  );
  const [status, setStatus] = useState<RegistrationStatus>(
    participant?.status ?? defaultStatus ?? 'Pending'
  );
  const [errors, setErrors] = useState<
    ValidationResult['errors'] & { seed?: string; form?: string }
  >({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validation = validateRegistrationInput(
      {
        fullName,
        efootballUsername,
        whatsappNumber,
        email,
        clubName,
        agreedToRules: true,
      },
      existingParticipants,
      {
        excludeParticipantId: mode === 'edit' ? participant?.id : undefined,
        requireRulesAgreement: false,
      }
    );

    const nextErrors: ValidationResult['errors'] & {
      seed?: string;
      form?: string;
    } = { ...validation.errors };

    let parsedSeed: number | null = null;
    const trimmedSeed = seedInput.trim();
    if (trimmedSeed) {
      const num = Number(trimmedSeed);
      if (!Number.isInteger(num) || num < 1 || num > maxParticipants) {
        nextErrors.seed = `Seed harus berupa angka bulat antara 1 hingga ${maxParticipants}.`;
      } else {
        parsedSeed = num;
      }
    }

    const willAddConfirmedSlot =
      status === 'Confirmed' && (mode === 'create' || participant?.status !== 'Confirmed');
    if (willAddConfirmedSlot && confirmedCount >= maxParticipants) {
      nextErrors.form = `Kapasitas peserta terkonfirmasi sudah penuh (${confirmedCount}/${maxParticipants}). Tingkatkan kapasitas di Pengaturan atau simpan sebagai Pending.`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const result = await onSubmit({
        fullName: fullName.trim(),
        efootballUsername: efootballUsername.trim(),
        whatsappNumber: whatsappNumber.trim(),
        email: email.trim().toLowerCase(),
        clubName: clubName.trim() || undefined,
        seed: parsedSeed,
        status,
      });

      if (!result.ok) {
        setErrors({
          form: result.error || 'Gagal menyimpan data peserta.',
        });
        return;
      }

      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1115]/60 p-4 backdrop-blur-xs"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-participant-modal-title"
        className="w-full max-w-lg rounded-xl border border-[#DDD9CE] bg-white p-6 text-[#0F1115] shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DDD9CE] pb-4">
          <div>
            <p className="text-xs font-bold tracking-widest text-[#DC2626]">
              MANAJEMEN PESERTA
            </p>
            <h3
              id="admin-participant-modal-title"
              className="font-display mt-1 text-2xl font-bold text-[#0F1115] uppercase"
            >
              {mode === 'create' ? 'Tambah Peserta Baru' : 'Edit Data Peserta'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup dialog peserta"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          {errors.form && (
            <div
              role="alert"
              className="rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#991B1B]"
            >
              {errors.form}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="adm-p-name" className="block text-xs font-semibold text-[#0F1115]">
                Nama Lengkap <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="adm-p-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
              />
              {errors.fullName && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.fullName}</p>
              )}
            </div>

            <div>
              <label htmlFor="adm-p-user" className="block text-xs font-semibold text-[#0F1115]">
                Username eFootball <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="adm-p-user"
                type="text"
                value={efootballUsername}
                onChange={(e) => setEfootballUsername(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
              />
              {errors.efootballUsername && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {errors.efootballUsername}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="adm-p-wa" className="block text-xs font-semibold text-[#0F1115]">
                Nomor WhatsApp <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="adm-p-wa"
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
              />
              {errors.whatsappNumber && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">
                  {errors.whatsappNumber}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="adm-p-email" className="block text-xs font-semibold text-[#0F1115]">
                Alamat Email <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="adm-p-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
              />
              {errors.email && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.email}</p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label htmlFor="adm-p-club" className="block text-xs font-semibold text-[#0F1115]">
                Klub / Tim
              </label>
              <input
                id="adm-p-club"
                type="text"
                value={clubName}
                onChange={(e) => setClubName(e.target.value)}
                placeholder="Independen"
                className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
              />
              {errors.clubName && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.clubName}</p>
              )}
            </div>

            <div>
              <label htmlFor="adm-p-seed" className="block text-xs font-semibold text-[#0F1115]">
                Seed (Opsional)
              </label>
              <input
                id="adm-p-seed"
                type="number"
                min={1}
                max={maxParticipants}
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder="1–16"
                className="font-mono-tabular mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
              />
              {errors.seed && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.seed}</p>
              )}
            </div>

            <div>
              <label htmlFor="adm-p-status" className="block text-xs font-semibold text-[#0F1115]">
                Status
              </label>
              <select
                id="adm-p-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as RegistrationStatus)}
                className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-sm text-[#0F1115] focus:border-[#0F1115] focus:bg-white focus:outline-none"
              >
                <option value="Pending">Pending</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Rejected">Rejected</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#DDD9CE] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex min-h-10 items-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-4 py-2 text-xs font-semibold text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-10 items-center rounded-lg bg-[#DC2626] px-5 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
            >
              {submitting
                ? 'Menyimpan...'
                : mode === 'create'
                  ? 'Simpan Peserta'
                  : 'Perbarui Data'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteParticipantDialogProps {
  participant: Participant;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteParticipantDialog({
  participant,
  deleting,
  onCancel,
  onConfirm,
}: DeleteParticipantDialogProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleting, onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1115]/60 p-4 backdrop-blur-xs"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-participant-title"
        className="w-full max-w-md rounded-xl border border-[#DDD9CE] bg-white p-6 text-[#0F1115] shadow-xl"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] text-[#DC2626]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h3
              id="delete-participant-title"
              className="font-display text-2xl font-bold text-[#0F1115] uppercase"
            >
              Hapus Peserta Permanen?
            </h3>
            <p className="mt-1.5 text-sm text-[#525866]">
              Anda akan menghapus peserta{' '}
              <strong className="text-[#0F1115]">{participant.fullName}</strong> (
              <span className="font-mono-tabular font-semibold text-[#DC2626]">
                {participant.registrationId}
              </span>
              ) beserta catatan pendaftarannya dari database.
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#DDD9CE] pt-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="inline-flex min-h-10 items-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-4 py-2 text-xs font-semibold text-[#0F1115] hover:border-[#0F1115]"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex min-h-10 items-center rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {deleting ? 'Menghapus...' : 'Hapus Permanen'}
          </button>
        </div>
      </div>
    </div>
  );
}
