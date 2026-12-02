import type {
  Participant,
  RegistrationFormInput,
  RegistrationStatus,
  ValidationResult,
} from '../types/tournament';

export const BRACKET_SIZE_PRESETS = [8, 16, 32] as const;
export type BracketCapacityPreset = (typeof BRACKET_SIZE_PRESETS)[number];

/**
 * Normalizes tournament capacity into one of the 3 standard knockout bracket sizes:
 * 8, 16, or 32 participants.
 */
export function normalizeBracketPreset(
  maxParticipants?: number
): BracketCapacityPreset {
  if (!maxParticipants || maxParticipants <= 8) return 8;
  if (maxParticipants <= 16) return 16;
  return 32;
}

/**
 * Computes single-elimination bracket capacity, round structure, and BYE count
 * for any participant count (supports 8, 16, 32 presets and any power-of-2 size).
 */
export function computeBracketStructure(participantCount: number): {
  capacity: number;
  totalRounds: number;
  byeCount: number;
  roundNames: string[];
} {
  if (participantCount < 2) {
    return {
      capacity: 2,
      totalRounds: 1,
      byeCount: Math.max(0, 2 - participantCount),
      roundNames: ['Final'],
    };
  }

  let capacity = 2;
  let totalRounds = 1;
  while (capacity < participantCount) {
    capacity *= 2;
    totalRounds += 1;
  }

  const byeCount = capacity - participantCount;
  const roundNames: string[] = [];

  for (let i = 0; i < totalRounds; i++) {
    const slotsInRound = capacity / Math.pow(2, i);
    if (slotsInRound === 2) {
      roundNames.push('Grand Final');
    } else if (slotsInRound === 4) {
      roundNames.push('Semi Final');
    } else if (slotsInRound === 8) {
      roundNames.push('Perempat Final');
    } else {
      roundNames.push(`Babak ${slotsInRound} Besar`);
    }
  }

  return { capacity, totalRounds, byeCount, roundNames };
}

/**
 * Formats seconds into MM:SS with zero-padding for tabular clock display.
 */
export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Formats Indonesian Rupiah cleanly without decimals.
 */
export function formatIdr(amount: number): string {
  if (amount <= 0) return 'Gratis';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

/**
 * Official tournament schedule and fee defaults.
 */
export const TOURNAMENT_OFFICIAL_START_AT = '2026-12-20T09:00:00+07:00';
export const TOURNAMENT_ENTRY_FEE_IDR = 30000;

/**
 * Normalizes legacy initial seed values (Rp 50.000 and auto-generated pre-Dec-20
 * start dates) into the current official fee (Rp 30.000) and schedule
 * (Minggu, 20 Desember 2026).
 */
export function normalizeLegacyTournamentFields(fields: {
  entryFeeIdr?: number | null;
  tournamentStartAt?: string | null;
}): {
  entryFeeIdr: number;
  tournamentStartAt: string;
} {
  const rawFee = fields.entryFeeIdr;
  const entryFeeIdr =
    rawFee === null || rawFee === undefined || rawFee === 50000
      ? TOURNAMENT_ENTRY_FEE_IDR
      : Math.max(0, rawFee);

  const rawStart = fields.tournamentStartAt;
  const parsedStart = rawStart ? new Date(rawStart) : null;
  const isOfficialDay =
    parsedStart &&
    !Number.isNaN(parsedStart.getTime()) &&
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(
      parsedStart
    ) === '2026-12-20';

  const tournamentStartAt = isOfficialDay && rawStart
    ? rawStart
    : TOURNAMENT_OFFICIAL_START_AT;

  return { entryFeeIdr, tournamentStartAt };
}

/**
 * Formats ISO date string into clean Indonesian short date (e.g., "10 Des 2026").
 */
export function formatIndonesianDate(
  isoString: string,
  timeZone = 'Asia/Jakarta'
): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return 'Segera diumumkan';
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(parsed);
}

/**
 * Formats ISO date string into full Indonesian weekday date (e.g., "Minggu, 20 Desember 2026").
 */
export function formatIndonesianFullDate(
  isoString: string,
  timeZone = 'Asia/Jakarta'
): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return 'Minggu, 20 Desember 2026';
  }
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(parsed);
}

/**
 * Formats ISO date string into Indonesian time with WIB/WITA/WIT label.
 */
export function formatIndonesianTime(
  isoString: string,
  timeZone = 'Asia/Jakarta'
): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return '19:00 WIB';
  }
  const timePart = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(parsed);
  const zoneLabel =
    timeZone === 'Asia/Makassar'
      ? 'WITA'
      : timeZone === 'Asia/Jayapura'
        ? 'WIT'
        : 'WIB';
  return `${timePart.replace('.', ':')} ${zoneLabel}`;
}

/**
 * Normalizes WhatsApp numbers by stripping formatting spaces, dashes, and parentheses.
 */
export function normalizeWhatsappNumber(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Generates a sequential unique registration ID (`REG-RG26-XXXX`).
 */
export function generateRegistrationId(
  existingParticipants: Pick<Participant, 'registrationId'>[],
  attemptOffset = 0
): string {
  let maxNumber = existingParticipants.length;
  for (const p of existingParticipants) {
    const match = p.registrationId.match(/REG-RG26-(\d+)$/i);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }
  const nextNumber = maxNumber + 1 + Math.max(0, attemptOffset);
  return `REG-RG26-${String(nextNumber).padStart(4, '0')}`;
}

/**
 * Validates public or admin tournament registration fields and prevents duplicate
 * active eFootball usernames or email addresses.
 */
export function validateRegistrationInput(
  input: RegistrationFormInput,
  existingParticipants: Participant[],
  options?: {
    excludeParticipantId?: string;
    requireRulesAgreement?: boolean;
  }
): ValidationResult {
  const errors: ValidationResult['errors'] = {};
  const excludeId = options?.excludeParticipantId;
  const requireRules = options?.requireRulesAgreement ?? true;

  const fullName = input.fullName.trim();
  const username = input.efootballUsername.trim();
  const whatsapp = normalizeWhatsappNumber(input.whatsappNumber);
  const email = input.email.trim().toLowerCase();
  const clubName = (input.clubName || '').trim();

  if (fullName.length < 3) {
    errors.fullName = 'Masukkan nama lengkap Anda (minimal 3 karakter).';
  } else if (fullName.length > 80) {
    errors.fullName = 'Nama lengkap maksimal 80 karakter.';
  }

  if (username.length < 3) {
    errors.efootballUsername =
      'Masukkan username eFootball yang valid (minimal 3 karakter).';
  } else if (username.length > 40) {
    errors.efootballUsername = 'Username eFootball maksimal 40 karakter.';
  } else if (!/^[a-zA-Z0-9._\-\s]+$/.test(username)) {
    errors.efootballUsername =
      'Username hanya boleh berisi huruf, angka, spasi, titik, garis bawah, atau tanda hubung.';
  } else if (
    existingParticipants.some(
      (p) =>
        p.id !== excludeId &&
        p.status !== 'Rejected' &&
        p.status !== 'Cancelled' &&
        p.efootballUsername.trim().toLowerCase() === username.toLowerCase()
    )
  ) {
    errors.efootballUsername = 'Username eFootball ini sudah terdaftar.';
  }

  if (!/^(\+?\d{9,15})$/.test(whatsapp)) {
    errors.whatsappNumber =
      'Masukkan nomor WhatsApp yang valid (9–15 digit, contoh: 081234567890).';
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    errors.email = 'Masukkan alamat email yang valid.';
  } else if (
    existingParticipants.some(
      (p) =>
        p.id !== excludeId &&
        p.status !== 'Rejected' &&
        p.status !== 'Cancelled' &&
        Boolean(p.email) &&
        p.email.trim().toLowerCase() === email
    )
  ) {
    errors.email = 'Alamat email ini sudah digunakan untuk pendaftaran.';
  }

  if (clubName.length > 60) {
    errors.clubName = 'Nama tim / klub maksimal 60 karakter.';
  }

  if (requireRules && !input.agreedToRules) {
    errors.agreedToRules =
      'Anda wajib menyetujui peraturan resmi turnamen sebelum mendaftar.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Strips private contact fields (email, WhatsApp) for public participant display.
 */
export function toPublicParticipantView(participant: Participant) {
  return {
    id: participant.id,
    registrationId: participant.registrationId,
    fullName: participant.fullName,
    efootballUsername: participant.efootballUsername,
    clubName: participant.clubName || 'Independen',
    status: participant.status,
    seed: participant.seed,
    eliminated: participant.eliminated,
    registeredAt: participant.registeredAt,
  };
}

/**
 * Filters participants by query text (name, username, club, registration ID, and optional private contact fields)
 * and optional status / elimination filters.
 */
export function filterParticipants<
  T extends Pick<
    Participant,
    'registrationId' | 'fullName' | 'efootballUsername' | 'status' | 'eliminated'
  > & { clubName?: string; email?: string; whatsappNumber?: string },
>(
  items: T[],
  options: {
    query?: string;
    statusFilter?: 'Semua' | RegistrationStatus;
    eliminatedOnly?: boolean;
    includePrivateFieldsInSearch?: boolean;
  }
): T[] {
  const q = (options.query || '').trim().toLowerCase();
  const statusFilter = options.statusFilter || 'Semua';

  return items.filter((p) => {
    if (options.eliminatedOnly && !p.eliminated) return false;
    if (statusFilter !== 'Semua' && p.status !== statusFilter) return false;
    if (!q) return true;

    const club = (p.clubName || 'Independen').toLowerCase();
    const matchesPublic =
      p.fullName.toLowerCase().includes(q) ||
      p.efootballUsername.toLowerCase().includes(q) ||
      club.includes(q) ||
      p.registrationId.toLowerCase().includes(q);

    if (matchesPublic) return true;

    if (options.includePrivateFieldsInSearch) {
      return (
        (p.email || '').toLowerCase().includes(q) ||
        (p.whatsappNumber || '').toLowerCase().includes(q)
      );
    }

    return false;
  });
}

export const ALLOWED_PAYMENT_PROOF_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_PAYMENT_PROOF_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Normalizes browser-reported image MIME types (handling mobile quirks like
 * `image/jpg` or empty `file.type` on valid `.jpg`/`.png`/`.webp` files).
 */
export function resolvePaymentProofMimeType(file: {
  name?: string;
  type?: string;
}): string {
  const rawType = (file.type || '').trim().toLowerCase();
  if (rawType === 'image/jpg' || rawType === 'image/pjpeg') {
    return 'image/jpeg';
  }
  if (
    rawType === 'image/jpeg' ||
    rawType === 'image/png' ||
    rawType === 'image/webp'
  ) {
    return rawType;
  }

  if (!rawType || rawType === 'application/octet-stream') {
    const lowerName = (file.name || '').trim().toLowerCase();
    if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) {
      return 'image/jpeg';
    }
    if (lowerName.endsWith('.png')) {
      return 'image/png';
    }
    if (lowerName.endsWith('.webp')) {
      return 'image/webp';
    }
  }

  return rawType;
}

/**
 * Validates URLs rendered in <img src> or <a href> so only http(s), root-relative paths,
 * or browser-generated blob URLs are accepted (blocks javascript: and data:).
 */
export function sanitizeSafeMediaUrl(
  rawUrl?: string | null,
  options?: { allowBlob?: boolean }
): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (options?.allowBlob && trimmed.startsWith('blob:')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates step-2 payment fields: payment method (GoPay / QRIS) and image proof file.
 */
export function validatePaymentStepInput(input: {
  paymentMethod?: string | null;
  payerAccountName?: string | null;
  paymentProofFile?: { name: string; type: string; size: number } | null;
}): {
  valid: boolean;
  errors: Partial<
    Record<'paymentMethod' | 'payerAccountName' | 'paymentProofFile', string>
  >;
} {
  const errors: Partial<
    Record<'paymentMethod' | 'payerAccountName' | 'paymentProofFile', string>
  > = {};

  if (input.paymentMethod !== 'gopay' && input.paymentMethod !== 'qris') {
    errors.paymentMethod = 'Pilih metode pembayaran GoPay atau QRIS terlebih dahulu.';
  }

  const payerName = (input.payerAccountName || '').trim();
  if (payerName.length > 80) {
    errors.payerAccountName = 'Nama pengirim maksimal 80 karakter.';
  }

  const file = input.paymentProofFile;
  if (!file) {
    errors.paymentProofFile = 'Unggah foto atau screenshot bukti pembayaran terlebih dahulu.';
  } else {
    const resolvedMime = resolvePaymentProofMimeType(file);
    const allowed = ALLOWED_PAYMENT_PROOF_MIME_TYPES as readonly string[];
    if (!allowed.includes(resolvedMime)) {
      errors.paymentProofFile =
        'Format bukti pembayaran harus berupa gambar JPG, PNG, atau WEBP.';
    } else if (file.size <= 0) {
      errors.paymentProofFile = 'File bukti pembayaran kosong atau rusak.';
    } else if (file.size > MAX_PAYMENT_PROOF_BYTES) {
      errors.paymentProofFile = 'Ukuran file bukti pembayaran maksimal 5 MB.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Builds a collision-free, traversal-safe storage path inside `registrations/`.
 */
export function buildPaymentProofStoragePath(params: {
  tournamentId: string;
  registrationId: string;
  mimeType: string;
  uniqueId?: string;
}): string {
  const safeTournament =
    params.tournamentId.replace(/[^a-zA-Z0-9_-]/g, '') || 'tournament';
  const safeRegId =
    params.registrationId.replace(/[^a-zA-Z0-9_-]/g, '') || 'REG';
  const ext =
    params.mimeType === 'image/png'
      ? 'png'
      : params.mimeType === 'image/webp'
        ? 'webp'
        : 'jpg';
  const suffix = (params.uniqueId || String(Date.now())).replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  return `registrations/${safeTournament}/${safeRegId}-${suffix}.${ext}`;
}

export function formatFileSizeLabel(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Maps Supabase / PostgREST errors from participant registration & updates
 * into clear Bahasa Indonesia validation or system messages.
 */
export function mapSupabaseRegistrationError(error: {
  code?: string;
  message?: string;
  details?: string;
}): {
  field?: keyof RegistrationFormInput;
  isRegistrationIdCollision?: boolean;
  message: string;
} {
  const combined = `${error.code || ''} ${error.message || ''} ${error.details || ''}`.toLowerCase();

  if (error.code === '23505' || combined.includes('duplicate key')) {
    if (combined.includes('registration_id')) {
      return {
        isRegistrationIdCollision: true,
        message: 'Terjadi bentrokan ID pendaftaran, mencoba ulang otomatis...',
      };
    }
    if (combined.includes('email')) {
      return {
        field: 'email',
        message: 'Alamat email ini sudah digunakan untuk pendaftaran aktif.',
      };
    }
    if (combined.includes('efootball_username') || combined.includes('username')) {
      return {
        field: 'efootballUsername',
        message: 'Username eFootball ini sudah terdaftar.',
      };
    }
    return {
      message: 'Data pendaftaran sudah tercatat sebelumnya.',
    };
  }

  if (error.code === '42501' || combined.includes('row-level security')) {
    return {
      message:
        'Akses penyimpanan ditolak oleh kebijakan keamanan database. Pastikan Anda menyetujui peraturan dan migrasi SQL terbaru sudah dijalankan.',
    };
  }

  if (
    error.code === 'P0001' ||
    error.code === 'P0002' ||
    error.code === '22023'
  ) {
    if (error.message && error.message.trim().length > 0) {
      return { message: error.message.trim() };
    }
  }

  return {
    message:
      'Gagal menyimpan data pendaftaran ke server. Silakan periksa koneksi Anda dan coba lagi.',
  };
}
