import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type {
  Participant,
  PublicPage,
  RegistrationFormInput,
  RegistrationSubmitResult,
  TournamentConfig,
  ValidationResult,
} from '../types/tournament';
import { formatIdr, validateRegistrationInput } from '../utils/tournament';

interface RegisterPageProps {
  config: TournamentConfig;
  participants: Participant[];
  onRegisterParticipant: (
    input: RegistrationFormInput
  ) => Promise<RegistrationSubmitResult> | RegistrationSubmitResult;
  onNavigate: (page: PublicPage) => void;
}

export function RegisterPage({
  config,
  participants,
  onRegisterParticipant,
  onNavigate,
}: RegisterPageProps) {
  const [form, setForm] = useState<RegistrationFormInput>({
    fullName: '',
    efootballUsername: '',
    whatsappNumber: '',
    email: '',
    clubName: '',
    agreedToRules: false,
  });

  const [errors, setErrors] = useState<ValidationResult['errors']>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<Participant | null>(null);

  const activeRegistrations = participants.filter(
    (p) => p.status === 'Confirmed' || p.status === 'Pending'
  ).length;
  const confirmedCount = participants.filter((p) => p.status === 'Confirmed').length;
  const isFull = confirmedCount >= config.maxParticipants;
  const isClosed = config.registrationOpen === false;
  const registrationDisabled = isFull || isClosed;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (registrationDisabled || submitting) return;

    const validation = validateRegistrationInput(form, participants, {
      requireRulesAgreement: true,
    });
    if (!validation.valid) {
      setErrors(validation.errors);
      setSubmitError(null);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSubmitting(true);

    try {
      const result = await onRegisterParticipant(form);
      if (!result.ok || !result.participant) {
        if (result.fieldErrors) {
          setErrors(result.fieldErrors);
        }
        if (result.error) {
          setSubmitError(result.error);
        }
        return;
      }

      setSubmittedRecord(result.participant);
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRecord) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-[#15803D] bg-white p-8">
          <div className="flex items-start gap-4">
            <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-[#15803D]" />
            <div>
              <p className="text-xs font-bold tracking-widest text-[#15803D]">
                PENDAFTARAN DITERIMA
              </p>
              <h1 className="font-display mt-1 text-3xl font-bold text-[#0F1115]">
                Formulir Pendaftaran Terkirim
              </h1>
              <p className="mt-2 text-sm text-[#525866]">
                Data Anda telah tersimpan. Status pendaftaran saat ini adalah{' '}
                <strong className="text-[#0F1115]">Menunggu Verifikasi (Pending)</strong>.
                Hanya peserta yang telah dikonfirmasi admin yang berhak masuk ke bagan
                pertandingan utama.
              </p>
            </div>
          </div>

          <dl className="mt-8 grid gap-4 border-y border-[#DDD9CE] py-6 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[#525866]">ID Pendaftaran</dt>
              <dd className="font-mono-tabular mt-1 text-lg font-bold text-[#15803D]">
                {submittedRecord.registrationId}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525866]">Status Verifikasi</dt>
              <dd className="mt-1 text-sm font-semibold text-[#0F1115]">
                Menunggu Konfirmasi Admin
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525866]">Nama Lengkap</dt>
              <dd className="mt-1 text-sm font-medium text-[#0F1115]">
                {submittedRecord.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525866]">Username eFootball</dt>
              <dd className="mt-1 text-sm font-medium text-[#0F1115]">
                {submittedRecord.efootballUsername}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525866]">Klub / Tim</dt>
              <dd className="mt-1 text-sm font-medium text-[#0F1115]">
                {submittedRecord.clubName || 'Independen'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525866]">Biaya Pendaftaran</dt>
              <dd className="font-mono-tabular mt-1 text-sm font-bold text-[#DC2626]">
                {formatIdr(config.entryFeeIdr)}
              </dd>
            </div>
          </dl>

          <div className="mt-8 flex flex-wrap gap-4">
            <button
              type="button"
              onClick={() => onNavigate('participants')}
              className="inline-flex min-h-11 items-center rounded-lg bg-[#DC2626] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
            >
              Lihat Daftar Peserta
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmittedRecord(null);
                setSubmitError(null);
                setErrors({});
                setForm({
                  fullName: '',
                  efootballUsername: '',
                  whatsappNumber: '',
                  email: '',
                  clubName: '',
                  agreedToRules: false,
                });
              }}
              className="inline-flex min-h-11 items-center rounded-lg border border-[#0F1115] bg-[#F7F6F1] px-5 py-2.5 text-sm font-semibold text-[#0F1115] transition-colors hover:bg-[#0F1115] hover:text-white"
            >
              Daftarkan Peserta Lain
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <p className="text-xs font-bold tracking-widest text-[#15803D]">
          FORMULIR PENDAFTARAN PESERTA
        </p>
        <h1 className="font-display mt-2 text-4xl font-bold tracking-tight text-[#0F1115] uppercase">
          Daftar {config.name}
        </h1>
        <p className="mt-2 text-sm text-[#525866]">
          Pendaftaran terbuka untuk kompetisi eFootball 1v1. Pastikan username eFootball
          Anda sama dengan akun dalam game untuk keperluan verifikasi check-in.
        </p>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-xl border border-[#DDD9CE] bg-white p-6 sm:p-8 lg:col-span-8"
        >
          {isClosed && (
            <div
              role="alert"
              className="mb-6 rounded-lg border border-[#B45309]/40 bg-[#FEF3C7] p-4 text-sm font-medium text-[#92400E]"
            >
              Pendaftaran peserta saat ini sedang ditutup oleh panitia turnamen.
            </div>
          )}

          {!isClosed && isFull && (
            <div
              role="alert"
              className="mb-6 rounded-lg border border-[#B45309]/40 bg-[#FEF3C7] p-4 text-sm font-medium text-[#92400E]"
            >
              Kapasitas peserta terkonfirmasi ({config.maxParticipants} slot) telah penuh.
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-2.5 rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] p-4 text-sm font-medium text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="reg-fullname"
                className="block text-sm font-semibold text-[#0F1115]"
              >
                Nama Lengkap <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="reg-fullname"
                type="text"
                required
                disabled={registrationDisabled || submitting}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Contoh: Dimas Wijaya"
                className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none disabled:opacity-60"
              />
              {errors.fullName && (
                <p className="mt-1.5 text-xs font-medium text-[#DC2626]">{errors.fullName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="reg-username"
                className="block text-sm font-semibold text-[#0F1115]"
              >
                Username eFootball <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="reg-username"
                type="text"
                required
                disabled={registrationDisabled || submitting}
                value={form.efootballUsername}
                onChange={(e) =>
                  setForm({ ...form, efootballUsername: e.target.value })
                }
                placeholder="Contoh: DimasW_99"
                className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none disabled:opacity-60"
              />
              {errors.efootballUsername && (
                <p className="mt-1.5 text-xs font-medium text-[#DC2626]">
                  {errors.efootballUsername}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="reg-whatsapp"
                className="block text-sm font-semibold text-[#0F1115]"
              >
                Nomor WhatsApp <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="reg-whatsapp"
                type="tel"
                required
                disabled={registrationDisabled || submitting}
                value={form.whatsappNumber}
                onChange={(e) =>
                  setForm({ ...form, whatsappNumber: e.target.value })
                }
                placeholder="Contoh: 081234567890"
                className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none disabled:opacity-60"
              />
              {errors.whatsappNumber && (
                <p className="mt-1.5 text-xs font-medium text-[#DC2626]">
                  {errors.whatsappNumber}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-semibold text-[#0F1115]">
                Alamat Email <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="reg-email"
                type="email"
                required
                disabled={registrationDisabled || submitting}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="nama@email.com"
                className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none disabled:opacity-60"
              />
              {errors.email && (
                <p className="mt-1.5 text-xs font-medium text-[#DC2626]">{errors.email}</p>
              )}
            </div>
          </div>

          <div className="mt-5">
            <label htmlFor="reg-club" className="block text-sm font-semibold text-[#0F1115]">
              Nama Tim / Klub <span className="text-xs font-normal text-[#525866]">(Opsional)</span>
            </label>
            <input
              id="reg-club"
              type="text"
              disabled={registrationDisabled || submitting}
              value={form.clubName || ''}
              onChange={(e) => setForm({ ...form, clubName: e.target.value })}
              placeholder="Contoh: Ruang Gaming FC"
              className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3.5 py-2.5 text-sm text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none disabled:opacity-60"
            />
            {errors.clubName && (
              <p className="mt-1.5 text-xs font-medium text-[#DC2626]">{errors.clubName}</p>
            )}
          </div>

          <div className="mt-6 border-t border-[#DDD9CE] pt-5">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                disabled={registrationDisabled || submitting}
                checked={form.agreedToRules}
                onChange={(e) =>
                  setForm({ ...form, agreedToRules: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-[#DDD9CE] bg-white accent-[#15803D]"
              />
              <span className="text-sm text-[#525866]">
                Saya menyetujui{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('rules')}
                  className="font-semibold text-[#0F1115] underline underline-offset-4 hover:text-[#DC2626]"
                >
                  peraturan resmi turnamen
                </button>
                , kebijakan batas waktu check-in, dan keputusan verifikasi skor oleh
                panitia.
              </span>
            </label>
            {errors.agreedToRules && (
              <p className="mt-2 text-xs font-medium text-[#DC2626]">{errors.agreedToRules}</p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-[#525866]">
              Email & nomor WhatsApp Anda dirahasiakan dan tidak ditampilkan di daftar
              peserta publik.
            </p>
            <button
              type="submit"
              disabled={registrationDisabled || submitting}
              className="inline-flex min-h-11 items-center rounded-lg bg-[#DC2626] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Mengirim Pendaftaran...' : 'Kirim Pendaftaran'}
            </button>
          </div>
        </form>

        <aside className="flex flex-col gap-6 rounded-xl border border-[#DDD9CE] bg-white p-6 lg:col-span-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0F1115]">
              Informasi Pendaftaran
            </h2>
            <p className="mt-1 text-xs text-[#525866]">
              Alur verifikasi slot peserta turnamen
            </p>
          </div>

          <dl className="divide-y divide-[#DDD9CE] border-y border-[#DDD9CE] text-sm">
            <div className="flex items-center justify-between py-3">
              <dt className="text-[#525866]">Peserta Terkonfirmasi</dt>
              <dd className="font-mono-tabular font-bold text-[#0F1115]">
                {confirmedCount} / {config.maxParticipants}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-[#525866]">Total Pendaftar</dt>
              <dd className="font-mono-tabular font-semibold text-[#0F1115]">
                {activeRegistrations}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-[#525866]">Biaya Pendaftaran</dt>
              <dd className="font-mono-tabular font-bold text-[#15803D]">
                {formatIdr(config.entryFeeIdr)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-[#525866]">Status Pendaftaran</dt>
              <dd className="font-semibold text-[#0F1115]">
                {isClosed ? 'Ditutup' : isFull ? 'Slot Penuh' : 'Terbuka'}
              </dd>
            </div>
          </dl>

          <ol className="space-y-3 text-sm text-[#525866]">
            <li>
              <span className="font-semibold text-[#0F1115]">01. Isi Formulir:</span>{' '}
              Dapatkan ID pendaftaran unik secara langsung.
            </li>
            <li>
              <span className="font-semibold text-[#0F1115]">02. Verifikasi Admin:</span>{' '}
              Panitia memeriksa kelengkapan data & pembayaran peserta.
            </li>
            <li>
              <span className="font-semibold text-[#0F1115]">03. Masuk Bagan:</span> Peserta
              berstatus Terkonfirmasi akan dimasukkan ke bracket utama.
            </li>
          </ol>
        </aside>
      </div>
    </section>
  );
}
