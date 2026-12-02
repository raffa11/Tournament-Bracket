import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBracketStructure,
  filterParticipants,
  formatCountdown,
  formatIndonesianDate,
  generateRegistrationId,
  mapSupabaseRegistrationError,
  normalizeWhatsappNumber,
  toPublicParticipantView,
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
