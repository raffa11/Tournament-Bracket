import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPaymentProofStoragePath,
  computeBracketStructure,
  filterParticipants,
  formatCountdown,
  formatIdr,
  formatIndonesianDate,
  formatIndonesianFullDate,
  generateRegistrationId,
  mapSupabaseRegistrationError,
  MAX_PAYMENT_PROOF_BYTES,
  normalizeLegacyTournamentFields,
  normalizeWhatsappNumber,
  resolvePaymentProofMimeType,
  sanitizeSafeMediaUrl,
  toPublicParticipantView,
  validatePaymentStepInput,
  validateRegistrationInput,
} from './tournament';
import type { Participant } from '../types/tournament';

const sampleParticipants: Participant[] = [
  {
    id: 'p-1',
    registrationId: 'REG-RG26-0001',
    fullName: 'Rizky Pratama',
    efootballUsername: 'RizkyPro_ID',
    whatsappNumber: '081234567890',
    email: 'rizky@example.com',
    clubName: 'Garuda Esports',
    status: 'Confirmed',
    seed: 1,
    eliminated: false,
    registeredAt: '2026-11-20T10:00:00Z',
    paymentStatus: 'Verified',
  },
  {
    id: 'p-2',
    registrationId: 'REG-RG26-0004',
    fullName: 'Fajar Ramadhan',
    efootballUsername: 'FajarFC',
    whatsappNumber: '081398765432',
    email: 'fajar@example.com',
    clubName: 'Nusantara United',
    status: 'Pending',
    eliminated: false,
    registeredAt: '2026-11-21T10:00:00Z',
    paymentStatus: 'Pending',
  },
];

test('computeBracketStructure handles power-of-two and uneven counts cleanly', () => {
  assert.deepEqual(computeBracketStructure(8), {
    capacity: 8,
    totalRounds: 3,
    byeCount: 0,
    roundNames: ['Perempat Final', 'Semi Final', 'Grand Final'],
  });

  assert.deepEqual(computeBracketStructure(13), {
    capacity: 16,
    totalRounds: 4,
    byeCount: 3,
    roundNames: ['Babak 16 Besar', 'Perempat Final', 'Semi Final', 'Grand Final'],
  });

  assert.deepEqual(computeBracketStructure(24), {
    capacity: 32,
    totalRounds: 5,
    byeCount: 8,
    roundNames: [
      'Babak 32 Besar',
      'Babak 16 Besar',
      'Perempat Final',
      'Semi Final',
      'Grand Final',
    ],
  });
});

test('formatCountdown formats seconds with leading zeros', () => {
  assert.equal(formatCountdown(600), '10:00');
  assert.equal(formatCountdown(65), '01:05');
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCountdown(-5), '00:00');
});

test('normalizeWhatsappNumber strips spaces and dashes while keeping leading plus', () => {
  assert.equal(normalizeWhatsappNumber(' 0812-3456-7890 '), '081234567890');
  assert.equal(normalizeWhatsappNumber('+62 812 3456 7890'), '+6281234567890');
});

test('validateRegistrationInput rejects duplicates, invalid chars, and allows self-exclusion on edit', () => {
  const duplicateResult = validateRegistrationInput(
    {
      fullName: 'Budi Santoso',
      efootballUsername: 'rizkypro_id',
      whatsappNumber: '081299998888',
      email: 'rizky@example.com',
      clubName: 'Nusantara FC',
      agreedToRules: false,
    },
    sampleParticipants
  );

  assert.equal(duplicateResult.valid, false);
  assert.ok(duplicateResult.errors.efootballUsername);
  assert.ok(duplicateResult.errors.email);
  assert.ok(duplicateResult.errors.agreedToRules);

  // Editing existing participant should not flag its own username/email as duplicate
  const editSelfResult = validateRegistrationInput(
    {
      fullName: 'Rizky Pratama Updated',
      efootballUsername: 'RizkyPro_ID',
      whatsappNumber: '0812-3456-7890',
      email: 'rizky@example.com',
      clubName: 'Garuda Esports',
      agreedToRules: true,
    },
    sampleParticipants,
    { excludeParticipantId: 'p-1', requireRulesAgreement: false }
  );

  assert.equal(editSelfResult.valid, true);
  assert.deepEqual(editSelfResult.errors, {});

  const validResult = validateRegistrationInput(
    {
      fullName: 'Dimas Wijaya',
      efootballUsername: 'DimasW_99',
      whatsappNumber: '+6281234567891',
      email: 'dimas@example.com',
      clubName: 'Bandung United',
      agreedToRules: true,
    },
    sampleParticipants
  );

  assert.equal(validResult.valid, true);
  assert.deepEqual(validResult.errors, {});
});

test('generateRegistrationId increments past highest existing ID', () => {
  assert.equal(generateRegistrationId(sampleParticipants), 'REG-RG26-0005');
  assert.equal(generateRegistrationId(sampleParticipants, 2), 'REG-RG26-0007');
});

test('toPublicParticipantView strips private email and WhatsApp number', () => {
  const publicView = toPublicParticipantView(sampleParticipants[0]);
  assert.equal('email' in publicView, false);
  assert.equal('whatsappNumber' in publicView, false);
  assert.equal(publicView.efootballUsername, 'RizkyPro_ID');
});

test('filterParticipants filters by status, query, and optional private contact fields', () => {
  const onlyPending = filterParticipants(sampleParticipants, {
    statusFilter: 'Pending',
  });
  assert.equal(onlyPending.length, 1);
  assert.equal(onlyPending[0].id, 'p-2');

  const publicSearchEmailHidden = filterParticipants(sampleParticipants, {
    query: 'rizky@example.com',
    includePrivateFieldsInSearch: false,
  });
  assert.equal(publicSearchEmailHidden.length, 0);

  const adminSearchEmailVisible = filterParticipants(sampleParticipants, {
    query: 'rizky@example.com',
    includePrivateFieldsInSearch: true,
  });
  assert.equal(adminSearchEmailVisible.length, 1);
  assert.equal(adminSearchEmailVisible[0].id, 'p-1');
});

test('mapSupabaseRegistrationError maps Postgres duplicate key errors cleanly', () => {
  const emailDup = mapSupabaseRegistrationError({
    code: '23505',
    message: 'duplicate key value violates unique constraint "idx_participants_unique_email"',
  });
  assert.equal(emailDup.field, 'email');

  const regIdDup = mapSupabaseRegistrationError({
    code: '23505',
    message: 'duplicate key value violates unique constraint "participants_registration_id_key"',
  });
  assert.equal(regIdDup.isRegistrationIdCollision, true);
});

test('formatIndonesianDate formats valid dates cleanly', () => {
  const formatted = formatIndonesianDate('2026-12-10T23:59:00+07:00', 'Asia/Jakarta');
  assert.ok(formatted.includes('2026'));
  assert.ok(formatted.includes('10'));
});

test('formatIndonesianFullDate and normalizeLegacyTournamentFields enforce Rp 30.000 and Sunday 20 Dec 2026', () => {
  const full = formatIndonesianFullDate('2026-12-20T09:00:00+07:00', 'Asia/Jakarta');
  assert.equal(full, 'Minggu, 20 Desember 2026');
  assert.equal(formatIdr(30000), 'Rp 30.000');

  const normalized = normalizeLegacyTournamentFields({
    entryFeeIdr: 50000,
    tournamentStartAt: '2026-12-17T08:00:00Z',
  });
  assert.equal(normalized.entryFeeIdr, 30000);
  assert.equal(normalized.tournamentStartAt, '2026-12-20T09:00:00+07:00');

  const preservedCustom = normalizeLegacyTournamentFields({
    entryFeeIdr: 25000,
    tournamentStartAt: '2026-12-20T13:00:00+07:00',
  });
  assert.equal(preservedCustom.entryFeeIdr, 25000);
  assert.equal(preservedCustom.tournamentStartAt, '2026-12-20T13:00:00+07:00');
});

test('validatePaymentStepInput accepts GoPay/QRIS with valid image proof and rejects invalid files', () => {
  const missingAll = validatePaymentStepInput({});
  assert.equal(missingAll.valid, false);
  assert.ok(missingAll.errors.paymentMethod);
  assert.ok(missingAll.errors.paymentProofFile);

  const badType = validatePaymentStepInput({
    paymentMethod: 'gopay',
    paymentProofFile: { name: 'receipt.pdf', type: 'application/pdf', size: 1024 },
  });
  assert.equal(badType.valid, false);
  assert.ok(badType.errors.paymentProofFile);

  const tooLarge = validatePaymentStepInput({
    paymentMethod: 'qris',
    paymentProofFile: {
      name: 'huge.png',
      type: 'image/png',
      size: MAX_PAYMENT_PROOF_BYTES + 1,
    },
  });
  assert.equal(tooLarge.valid, false);
  assert.ok(tooLarge.errors.paymentProofFile);

  const valid = validatePaymentStepInput({
    paymentMethod: 'gopay',
    payerAccountName: 'Dimas Wijaya',
    paymentProofFile: { name: 'bukti.jpg', type: 'image/jpeg', size: 245000 },
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('buildPaymentProofStoragePath and sanitizeSafeMediaUrl block traversal and unsafe URL schemes', () => {
  const path = buildPaymentProofStoragePath({
    tournamentId: '../abc-123',
    registrationId: 'REG-RG26-0009',
    mimeType: 'image/png',
    uniqueId: '170000',
  });
  assert.equal(path, 'registrations/abc-123/REG-RG26-0009-170000.png');
  assert.equal(path.includes('..'), false);

  assert.equal(sanitizeSafeMediaUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeMediaUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeSafeMediaUrl('/assets/qris.png'), '/assets/qris.png');
  assert.equal(
    sanitizeSafeMediaUrl('https://example.supabase.co/storage/v1/object/sign/proof.png'),
    'https://example.supabase.co/storage/v1/object/sign/proof.png'
  );
  assert.equal(sanitizeSafeMediaUrl('blob:http://localhost:3000/123'), null);
  assert.equal(
    sanitizeSafeMediaUrl('blob:http://localhost:3000/123', { allowBlob: true }),
    'blob:http://localhost:3000/123'
  );
});

test('resolvePaymentProofMimeType normalizes mobile image/jpg and extension fallbacks', () => {
  assert.equal(
    resolvePaymentProofMimeType({ name: 'transfer.jpg', type: 'image/jpg' }),
    'image/jpeg'
  );
  assert.equal(
    resolvePaymentProofMimeType({ name: 'screenshot.png', type: '' }),
    'image/png'
  );
  assert.equal(
    resolvePaymentProofMimeType({ name: 'bukti.WEBP', type: 'application/octet-stream' }),
    'image/webp'
  );

  const mobileValid = validatePaymentStepInput({
    paymentMethod: 'qris',
    paymentProofFile: { name: 'bukti-wa.jpg', type: '', size: 120000 },
  });
  assert.equal(mobileValid.valid, true);

  const customSqlError = mapSupabaseRegistrationError({
    code: 'P0001',
    message: 'Kapasitas peserta terkonfirmasi sudah penuh.',
  });
  assert.equal(customSqlError.message, 'Kapasitas peserta terkonfirmasi sudah penuh.');
});
