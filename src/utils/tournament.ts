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
        'Akses penyimpanan ditolak oleh kebijakan keamanan database. Pastikan Anda menyetujui peraturan dan mengisi semua kolom wajib.',
    };
  }

  return {
    message:
      'Gagal menyimpan data pendaftaran ke server. Silakan periksa koneksi Anda dan coba lagi.',
  };
}
