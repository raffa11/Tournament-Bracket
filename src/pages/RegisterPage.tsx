import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  QrCode,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  TOURNAMENT_PAYMENT_CHANNELS,
  TOURNAMENT_VENUE,
} from '../data/mockTournament';
import type {
  Participant,
  PaymentRecord,
  PublicPage,
  RegistrationFormInput,
  RegistrationSubmitResult,
  TournamentConfig,
  ValidationResult,
} from '../types/tournament';
import {
  formatFileSizeLabel,
  formatIdr,
  formatIndonesianFullDate,
  sanitizeSafeMediaUrl,
  validatePaymentStepInput,
  validateRegistrationInput,
} from '../utils/tournament';

interface RegisterPageProps {
  config: TournamentConfig;
  participants: Participant[];
  onRegisterParticipant: (
    input: RegistrationFormInput
  ) => Promise<RegistrationSubmitResult> | RegistrationSubmitResult;
  onNavigate: (page: PublicPage) => void;
}

type RegisterStep = 'details' | 'payment';

export function RegisterPage({
  config,
  participants,
  onRegisterParticipant,
  onNavigate,
}: RegisterPageProps) {
  const [step, setStep] = useState<RegisterStep>('details');
  const [form, setForm] = useState<RegistrationFormInput>({
    fullName: '',
    efootballUsername: '',
    whatsappNumber: '',
    email: '',
    clubName: '',
    agreedToRules: false,
    paymentMethod: 'gopay',
    payerAccountName: '',
    paymentProofFile: null,
  });

  const [errors, setErrors] = useState<ValidationResult['errors']>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedGopay, setCopiedGopay] = useState(false);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] = useState<{
    participant: Participant;
    payment?: PaymentRecord;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (proofPreviewUrl) {
        URL.revokeObjectURL(proofPreviewUrl);
      }
    };
  }, [proofPreviewUrl]);

  const activeRegistrations = participants.filter(
    (p) => p.status === 'Confirmed' || p.status === 'Pending'
  ).length;
  const confirmedCount = participants.filter((p) => p.status === 'Confirmed').length;
  const isFull = confirmedCount >= config.maxParticipants;
  const isClosed = config.registrationOpen === false;
  const registrationDisabled = isFull || isClosed;

  const qrisImageUrl = TOURNAMENT_PAYMENT_CHANNELS.qris.imageUrl;

  const handleCopyGopayNumber = async () => {
    try {
      await navigator.clipboard.writeText(TOURNAMENT_PAYMENT_CHANNELS.gopay.phoneNumber);
      setCopiedGopay(true);
      setTimeout(() => setCopiedGopay(false), 2000);
    } catch {
      setCopiedGopay(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0] ?? null;
    if (!selectedFile) return;

    const check = validatePaymentStepInput({
      paymentMethod: form.paymentMethod || 'gopay',
      payerAccountName: form.payerAccountName,
      paymentProofFile: selectedFile,
    });

    if (check.errors.paymentProofFile) {
      setErrors((prev) => ({
        ...prev,
        paymentProofFile: check.errors.paymentProofFile,
      }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (proofPreviewUrl) {
      URL.revokeObjectURL(proofPreviewUrl);
    }
    const nextBlobUrl = sanitizeSafeMediaUrl(URL.createObjectURL(selectedFile), {
      allowBlob: true,
    });
    setProofPreviewUrl(nextBlobUrl);
    setForm((prev) => ({ ...prev, paymentProofFile: selectedFile }));
    setErrors((prev) => ({ ...prev, paymentProofFile: undefined }));
    setSubmitError(null);
  };

  const handleClearProofFile = () => {
    if (proofPreviewUrl) {
      URL.revokeObjectURL(proofPreviewUrl);
    }
    setProofPreviewUrl(null);
    setForm((prev) => ({ ...prev, paymentProofFile: null }));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleContinueToPayment = () => {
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
    setStep('payment');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (registrationDisabled || submitting) return;

    if (step === 'details') {
      handleContinueToPayment();
      return;
    }

    const detailsValidation = validateRegistrationInput(form, participants, {
      requireRulesAgreement: true,
    });
    if (!detailsValidation.valid) {
      setErrors(detailsValidation.errors);
      setStep('details');
      setSubmitError('Periksa kembali data diri Anda pada langkah 1.');
      return;
    }

    const paymentValidation = validatePaymentStepInput({
      paymentMethod: form.paymentMethod,
      payerAccountName: form.payerAccountName,
      paymentProofFile: form.paymentProofFile ?? null,
    });

    if (!paymentValidation.valid) {
      setErrors(paymentValidation.errors);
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
          if (
            result.fieldErrors.fullName ||
            result.fieldErrors.efootballUsername ||
            result.fieldErrors.whatsappNumber ||
            result.fieldErrors.email ||
            result.fieldErrors.clubName ||
            result.fieldErrors.agreedToRules
          ) {
            setStep('details');
          }
        }
        if (result.error) {
          setSubmitError(result.error);
        }
        return;
      }

      setSubmittedRecord({
        participant: result.participant,
        payment: result.payment,
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRecord) {
    const { participant: savedParticipant, payment: savedPayment } = submittedRecord;
    const methodLabel =
      savedPayment?.paymentMethod === 'qris'
        ? 'QRIS (Ruang Gaming)'
        : 'GoPay (083139524955)';

    return (
      <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-[#15803D] bg-white p-8">
          <div className="flex items-start gap-4">
            <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-[#15803D]" />
            <div>
              <p className="text-xs font-bold tracking-widest text-[#15803D]">
                PENDAFTARAN & BUKTI PEMBAYARAN DITERIMA
              </p>
              <h1 className="font-display mt-1 text-3xl font-extrabold text-[#0B0D0F]">
                Formulir & Bukti Bayar Terkirim
              </h1>
              <p className="mt-2 text-sm text-[#525A65]">
                Data pendaftaran dan bukti pembayaran Anda telah tersimpan ke sistem.
                Status saat ini adalah{' '}
                <strong className="text-[#0B0D0F]">Menunggu Verifikasi Admin</strong>.
                Setelah bukti pembayaran diverifikasi, slot Anda akan dikonfirmasi ke
                bagan pertandingan utama.
              </p>
            </div>
          </div>

          <dl className="mt-8 grid gap-4 border-y border-[#E2E6DF] py-6 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[#525A65]">ID Pendaftaran</dt>
              <dd className="font-mono-tabular mt-1 text-lg font-bold text-[#15803D]">
                {savedParticipant.registrationId}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525A65]">Status Verifikasi</dt>
              <dd className="mt-1 text-sm font-semibold text-[#0B0D0F]">
                Menunggu Verifikasi Pembayaran Admin
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525A65]">Nama Lengkap</dt>
              <dd className="mt-1 text-sm font-medium text-[#0B0D0F]">
                {savedParticipant.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525A65]">Username eFootball</dt>
              <dd className="mt-1 text-sm font-medium text-[#0B0D0F]">
                {savedParticipant.efootballUsername}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525A65]">Metode Pembayaran</dt>
              <dd className="mt-1 text-sm font-semibold text-[#0B0D0F]">
                {methodLabel}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525A65]">Nominal Pembayaran</dt>
              <dd className="font-mono-tabular mt-1 text-sm font-bold text-[#15803D]">
                {formatIdr(config.entryFeeIdr)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525A65]">File Bukti Pembayaran</dt>
              <dd className="mt-1 truncate text-sm font-medium text-[#0B0D0F]">
                {savedPayment?.proofFileName || 'Terunggah'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#525A65]">Jadwal Turnamen</dt>
              <dd className="mt-1 text-sm font-semibold text-[#0B0D0F]">
                {formatIndonesianFullDate(config.tournamentStartAt, config.timezone)}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-[#525A65]">Lokasi Venue</dt>
              <dd className="mt-1 text-sm font-semibold text-[#0B0D0F]">
                {TOURNAMENT_VENUE.name} ({TOURNAMENT_VENUE.placeName})
              </dd>
            </div>
          </dl>

          <div className="mt-8 flex flex-wrap gap-4">
            <button
              type="button"
              onClick={() => onNavigate('participants')}
              className="inline-flex min-h-11 items-center rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
            >
              Lihat Daftar Peserta
            </button>
            <button
              type="button"
              onClick={() => {
                handleClearProofFile();
                setSubmittedRecord(null);
                setSubmitError(null);
                setErrors({});
                setStep('details');
                setForm({
                  fullName: '',
                  efootballUsername: '',
                  whatsappNumber: '',
                  email: '',
                  clubName: '',
                  agreedToRules: false,
                  paymentMethod: 'gopay',
                  payerAccountName: '',
                  paymentProofFile: null,
                });
              }}
              className="inline-flex min-h-11 items-center rounded-full border border-[#0B0D0F] bg-[#F4F5F2] px-6 py-2.5 text-sm font-semibold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white"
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
        <h1 className="font-display mt-2 text-4xl font-extrabold tracking-tight text-[#0B0D0F]">
          Daftar {config.name}
        </h1>
        <p className="mt-2 text-sm text-[#525A65]">
          Lengkapi data diri Anda, lalu lanjutkan ke pembayaran via GoPay atau QRIS dan
          unggah bukti transfer untuk verifikasi panitia.
        </p>
      </div>

      {/* Stepper 2 Tahap */}
      <div
        aria-label="Tahapan pendaftaran"
        className="mt-6 flex flex-wrap items-center gap-3"
      >
        <button
          type="button"
          onClick={() => setStep('details')}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-colors ${
            step === 'details'
              ? 'border-[#0B0D0F] bg-[#0B0D0F] text-[#C4F135]'
              : 'border-[#15803D] bg-white text-[#15803D]'
          }`}
        >
          <span className="font-mono-tabular">01</span>
          <span>Data Diri Peserta</span>
        </button>
        <span className="text-xs text-[#525A65]" aria-hidden="true">
          →
        </span>
        <button
          type="button"
          onClick={() => {
            if (step === 'payment') return;
            handleContinueToPayment();
          }}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-colors ${
            step === 'payment'
              ? 'border-[#0B0D0F] bg-[#0B0D0F] text-[#C4F135]'
              : 'border-[#E2E6DF] bg-white text-[#525A65] hover:border-[#0B0D0F] hover:text-[#0B0D0F]'
          }`}
        >
          <span className="font-mono-tabular">02</span>
          <span>Pembayaran & Upload Bukti</span>
        </button>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-3xl border border-[#E2E6DF] bg-white p-6 sm:p-8 lg:col-span-8"
        >
          {isClosed && (
            <div
              role="alert"
              className="mb-6 rounded-2xl border border-[#B45309]/40 bg-[#FEF3C7] p-4 text-sm font-medium text-[#92400E]"
            >
              Pendaftaran peserta saat ini sedang ditutup oleh panitia turnamen.
            </div>
          )}

          {!isClosed && isFull && (
            <div
              role="alert"
              className="mb-6 rounded-2xl border border-[#B45309]/40 bg-[#FEF3C7] p-4 text-sm font-medium text-[#92400E]"
            >
              Kapasitas peserta terkonfirmasi ({config.maxParticipants} slot) telah penuh.
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-2.5 rounded-2xl border border-[#E11D48]/40 bg-[#FFF1F2] p-4 text-sm font-medium text-[#9F1239]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E11D48]" />
              <span>{submitError}</span>
            </div>
          )}

          {step === 'details' ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-fullname"
                    className="block text-sm font-semibold text-[#0B0D0F]"
                  >
                    Nama Lengkap <span className="text-[#E11D48]">*</span>
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    required
                    disabled={registrationDisabled || submitting}
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Contoh: Dimas Wijaya"
                    className="mt-2 w-full rounded-xl border border-[#E2E6DF] bg-[#F4F5F2] px-3.5 py-2.5 text-sm text-[#0B0D0F] placeholder-[#525A65]/60 focus:border-[#0B0D0F] focus:bg-white focus:outline-none disabled:opacity-60"
                  />
                  {errors.fullName && (
                    <p className="mt-1.5 text-xs font-medium text-[#E11D48]">
                      {errors.fullName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-username"
                    className="block text-sm font-semibold text-[#0B0D0F]"
                  >
                    Username eFootball <span className="text-[#E11D48]">*</span>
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
                    className="mt-2 w-full rounded-xl border border-[#E2E6DF] bg-[#F4F5F2] px-3.5 py-2.5 text-sm text-[#0B0D0F] placeholder-[#525A65]/60 focus:border-[#0B0D0F] focus:bg-white focus:outline-none disabled:opacity-60"
                  />
                  {errors.efootballUsername && (
                    <p className="mt-1.5 text-xs font-medium text-[#E11D48]">
                      {errors.efootballUsername}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-whatsapp"
                    className="block text-sm font-semibold text-[#0B0D0F]"
                  >
                    Nomor WhatsApp <span className="text-[#E11D48]">*</span>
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
                    className="mt-2 w-full rounded-xl border border-[#E2E6DF] bg-[#F4F5F2] px-3.5 py-2.5 text-sm text-[#0B0D0F] placeholder-[#525A65]/60 focus:border-[#0B0D0F] focus:bg-white focus:outline-none disabled:opacity-60"
                  />
                  {errors.whatsappNumber && (
                    <p className="mt-1.5 text-xs font-medium text-[#E11D48]">
                      {errors.whatsappNumber}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-sm font-semibold text-[#0B0D0F]"
                  >
                    Alamat Email <span className="text-[#E11D48]">*</span>
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    disabled={registrationDisabled || submitting}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="nama@email.com"
                    className="mt-2 w-full rounded-xl border border-[#E2E6DF] bg-[#F4F5F2] px-3.5 py-2.5 text-sm text-[#0B0D0F] placeholder-[#525A65]/60 focus:border-[#0B0D0F] focus:bg-white focus:outline-none disabled:opacity-60"
                  />
                  {errors.email && (
                    <p className="mt-1.5 text-xs font-medium text-[#E11D48]">
                      {errors.email}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-5">
                <label
                  htmlFor="reg-club"
                  className="block text-sm font-semibold text-[#0B0D0F]"
                >
                  Nama Tim / Klub{' '}
                  <span className="text-xs font-normal text-[#525A65]">(Opsional)</span>
                </label>
                <input
                  id="reg-club"
                  type="text"
                  disabled={registrationDisabled || submitting}
                  value={form.clubName || ''}
                  onChange={(e) => setForm({ ...form, clubName: e.target.value })}
                  placeholder="Contoh: Ruang Gaming FC"
                  className="mt-2 w-full rounded-xl border border-[#E2E6DF] bg-[#F4F5F2] px-3.5 py-2.5 text-sm text-[#0B0D0F] placeholder-[#525A65]/60 focus:border-[#0B0D0F] focus:bg-white focus:outline-none disabled:opacity-60"
                />
                {errors.clubName && (
                  <p className="mt-1.5 text-xs font-medium text-[#E11D48]">
                    {errors.clubName}
                  </p>
                )}
              </div>

              <div className="mt-6 border-t border-[#E2E6DF] pt-5">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    disabled={registrationDisabled || submitting}
                    checked={form.agreedToRules}
                    onChange={(e) =>
                      setForm({ ...form, agreedToRules: e.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-[#E2E6DF] bg-white accent-[#15803D]"
                  />
                  <span className="text-sm text-[#525A65]">
                    Saya menyetujui{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('rules')}
                      className="font-semibold text-[#0B0D0F] underline underline-offset-4 hover:text-[#15803D]"
                    >
                      peraturan resmi turnamen
                    </button>
                    , kebijakan batas waktu check-in, dan keputusan verifikasi skor oleh
                    panitia.
                  </span>
                </label>
                {errors.agreedToRules && (
                  <p className="mt-2 text-xs font-medium text-[#E11D48]">
                    {errors.agreedToRules}
                  </p>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs text-[#525A65]">
                  Email & nomor WhatsApp Anda dirahasiakan dan tidak ditampilkan di
                  daftar peserta publik.
                </p>
                <button
                  type="button"
                  onClick={handleContinueToPayment}
                  disabled={registrationDisabled || submitting}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Lanjut ke Pembayaran</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-6">
              {/* Ringkasan Data Peserta & Nominal */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E6DF] bg-[#F4F5F2]/80 px-4 py-3.5">
                <div className="text-sm">
                  <p className="font-bold text-[#0B0D0F]">
                    {form.fullName} ·{' '}
                    <span className="text-[#15803D]">{form.efootballUsername}</span>
                  </p>
                  <p className="text-xs text-[#525A65]">
                    {form.whatsappNumber} · {form.email}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-semibold text-[#525A65]">
                    Total Pembayaran
                  </p>
                  <p className="font-mono-tabular text-xl font-extrabold text-[#0B0D0F]">
                    {formatIdr(config.entryFeeIdr)}
                  </p>
                </div>
              </div>

              {/* Pilihan Metode Pembayaran: Hanya GoPay & QRIS */}
              <div>
                <p className="text-sm font-bold text-[#0B0D0F]">
                  Pilih Metode Pembayaran <span className="text-[#E11D48]">*</span>
                </p>
                <p className="mt-0.5 text-xs text-[#525A65]">
                  Pembayaran hanya diterima melalui GoPay atau QRIS resmi turnamen.
                </p>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, paymentMethod: 'gopay' }));
                      setErrors((prev) => ({ ...prev, paymentMethod: undefined }));
                    }}
                    aria-pressed={form.paymentMethod === 'gopay'}
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all ${
                      form.paymentMethod === 'gopay'
                        ? 'border-[#0B0D0F] bg-[#0B0D0F] text-white'
                        : 'border-[#E2E6DF] bg-[#F4F5F2]/70 text-[#0B0D0F] hover:border-[#0B0D0F]'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        form.paymentMethod === 'gopay'
                          ? 'bg-[#C4F135] text-[#0B0D0F]'
                          : 'bg-white text-[#0B0D0F]'
                      }`}
                    >
                      <Smartphone className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold">GoPay</p>
                      <p
                        className={`mt-0.5 text-xs ${
                          form.paymentMethod === 'gopay'
                            ? 'text-white/75'
                            : 'text-[#525A65]'
                        }`}
                      >
                        Transfer ke 083139524955
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, paymentMethod: 'qris' }));
                      setErrors((prev) => ({ ...prev, paymentMethod: undefined }));
                    }}
                    aria-pressed={form.paymentMethod === 'qris'}
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all ${
                      form.paymentMethod === 'qris'
                        ? 'border-[#0B0D0F] bg-[#0B0D0F] text-white'
                        : 'border-[#E2E6DF] bg-[#F4F5F2]/70 text-[#0B0D0F] hover:border-[#0B0D0F]'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        form.paymentMethod === 'qris'
                          ? 'bg-[#C4F135] text-[#0B0D0F]'
                          : 'bg-white text-[#0B0D0F]'
                      }`}
                    >
                      <QrCode className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold">QRIS</p>
                      <p
                        className={`mt-0.5 text-xs ${
                          form.paymentMethod === 'qris'
                            ? 'text-white/75'
                            : 'text-[#525A65]'
                        }`}
                      >
                        Scan kode QRIS Ruang Gaming
                      </p>
                    </div>
                  </button>
                </div>
                {errors.paymentMethod && (
                  <p className="mt-1.5 text-xs font-medium text-[#E11D48]">
                    {errors.paymentMethod}
                  </p>
                )}
              </div>

              {/* Instruksi Pembayaran Aktif */}
              {form.paymentMethod === 'gopay' ? (
                <div className="rounded-2xl border border-[#15803D]/35 bg-[#F4F5F2] p-5">
                  <p className="text-xs font-bold tracking-wider text-[#15803D]">
                    INSTRUKSI TRANSFER GOPAY
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#525A65]">Nomor Telepon / GoPay</p>
                      <p className="font-mono-tabular mt-0.5 text-2xl font-extrabold text-[#0B0D0F]">
                        {TOURNAMENT_PAYMENT_CHANNELS.gopay.phoneNumber}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-[#0B0D0F]">
                        a.n. {TOURNAMENT_PAYMENT_CHANNELS.gopay.accountName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyGopayNumber}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#0B0D0F] bg-white px-4 py-2 text-xs font-bold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white"
                    >
                      {copiedGopay ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#15803D]" />
                          <span>Nomor Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Salin Nomor GoPay</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-3 border-t border-[#E2E6DF] pt-3 text-xs text-[#525A65]">
                    Transfer tepat sebesar{' '}
                    <strong className="font-mono-tabular text-[#0B0D0F]">
                      {formatIdr(config.entryFeeIdr)}
                    </strong>
                    , lalu simpan screenshot bukti transfer dan unggah di bawah ini.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#E2E6DF] bg-[#F4F5F2] p-5">
                  <p className="text-xs font-bold tracking-wider text-[#15803D]">
                    PEMBAYARAN VIA QRIS · {TOURNAMENT_PAYMENT_CHANNELS.qris.merchantName.toUpperCase()}
                  </p>
                  <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                    {qrisImageUrl ? (
                      <div className="shrink-0 overflow-hidden rounded-2xl border border-[#E2E6DF] bg-white p-2.5">
                        <img
                          src={qrisImageUrl}
                          alt={`Kode QRIS ${TOURNAMENT_PAYMENT_CHANNELS.qris.merchantName}`}
                          className="h-auto w-56 rounded-xl object-contain sm:w-64"
                        />
                      </div>
                    ) : (
                      <div className="flex h-52 w-52 shrink-0 flex-col items-center justify-center rounded-2xl border border-dashed border-[#525A65]/40 bg-white p-4 text-center">
                        <QrCode className="h-10 w-10 text-[#0B0D0F]" />
                        <p className="mt-2 text-xs font-bold text-[#0B0D0F]">
                          Slot QRIS Siap
                        </p>
                        <p className="mt-1 text-[11px] leading-snug text-[#525A65]">
                          Menunggu gambar QRIS diunggah pada environment{' '}
                          <code className="font-mono-tabular">VITE_QRIS_IMAGE_URL</code>
                        </p>
                      </div>
                    )}
                    <div className="space-y-3 text-xs text-[#525A65]">
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-[#0B0D0F]">
                          Nominal Scan: {formatIdr(config.entryFeeIdr)}
                        </p>
                        <p className="font-medium text-[#0B0D0F]">
                          Merchant: {TOURNAMENT_PAYMENT_CHANNELS.qris.merchantName}
                        </p>
                        <p className="font-mono-tabular text-[11px] text-[#525A65]">
                          NMID: {TOURNAMENT_PAYMENT_CHANNELS.qris.nmid}
                        </p>
                      </div>
                      <p className="leading-relaxed">
                        {qrisImageUrl
                          ? 'Scan kode QRIS di samping menggunakan aplikasi GoPay, OVO, DANA, ShopeePay, atau Mobile Banking Anda, lalu unggah screenshot bukti pembayaran berhasil di bawah.'
                          : 'Gambar QRIS akan tampil otomatis setelah administrator mengatur URL/gambar QRIS di environment variabel.'}
                      </p>
                      {qrisImageUrl && (
                        <a
                          href={qrisImageUrl}
                          download="qris-ruang-gaming.jpeg"
                          className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#0B0D0F] bg-white px-4 py-2 text-xs font-bold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Unduh Gambar QRIS</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Nama Pengirim Opsional */}
              <div>
                <label
                  htmlFor="reg-payer-name"
                  className="block text-sm font-semibold text-[#0B0D0F]"
                >
                  Nama Akun Pengirim / Catatan{' '}
                  <span className="text-xs font-normal text-[#525A65]">(Opsional)</span>
                </label>
                <input
                  id="reg-payer-name"
                  type="text"
                  disabled={registrationDisabled || submitting}
                  value={form.payerAccountName || ''}
                  onChange={(e) =>
                    setForm({ ...form, payerAccountName: e.target.value })
                  }
                  placeholder="Contoh: GoPay a.n. Dimas W."
                  className="mt-2 w-full rounded-xl border border-[#E2E6DF] bg-[#F4F5F2] px-3.5 py-2.5 text-sm text-[#0B0D0F] placeholder-[#525A65]/60 focus:border-[#0B0D0F] focus:bg-white focus:outline-none disabled:opacity-60"
                />
                {errors.payerAccountName && (
                  <p className="mt-1.5 text-xs font-medium text-[#E11D48]">
                    {errors.payerAccountName}
                  </p>
                )}
              </div>

              {/* File Upload Bukti Pembayaran */}
              <div>
                <label
                  htmlFor="reg-payment-proof"
                  className="block text-sm font-semibold text-[#0B0D0F]"
                >
                  Upload Bukti Pembayaran <span className="text-[#E11D48]">*</span>
                </label>
                <p className="mt-0.5 text-xs text-[#525A65]">
                  Unggah screenshot / foto bukti transfer GoPay atau QRIS (JPG, PNG, WEBP ·
                  maks. 5 MB).
                </p>

                <input
                  ref={fileInputRef}
                  id="reg-payment-proof"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={registrationDisabled || submitting}
                  onChange={handleFileChange}
                  className="sr-only"
                />

                {!form.paymentProofFile ? (
                  <label
                    htmlFor="reg-payment-proof"
                    className="mt-2 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#E2E6DF] bg-[#F4F5F2]/60 px-6 py-8 text-center transition-colors hover:border-[#0B0D0F] hover:bg-[#F4F5F2]"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#0B0D0F]">
                      <Upload className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-sm font-bold text-[#0B0D0F]">
                      Pilih File Bukti Pembayaran
                    </p>
                    <p className="mt-1 text-xs text-[#525A65]">
                      Klik di sini untuk memilih screenshot transfer (JPG, PNG, WEBP)
                    </p>
                  </label>
                ) : (
                  <div className="mt-2 flex flex-col gap-4 rounded-2xl border border-[#15803D]/40 bg-[#F4F5F2]/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3.5">
                      {proofPreviewUrl ? (
                        <img
                          src={proofPreviewUrl}
                          alt="Pratinjau bukti pembayaran"
                          className="h-16 w-16 shrink-0 rounded-xl border border-[#E2E6DF] bg-white object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#E2E6DF] bg-white text-[#525A65]">
                          <ImageIcon className="h-6 w-6" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#0B0D0F]">
                          {form.paymentProofFile.name}
                        </p>
                        <p className="font-mono-tabular mt-0.5 text-xs text-[#525A65]">
                          {formatFileSizeLabel(form.paymentProofFile.size)} · Siap dikirim
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="reg-payment-proof"
                        className="inline-flex min-h-9 cursor-pointer items-center rounded-full border border-[#0B0D0F] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white"
                      >
                        Ganti File
                      </label>
                      <button
                        type="button"
                        onClick={handleClearProofFile}
                        aria-label="Hapus file bukti pembayaran"
                        className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#E2E6DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#E11D48] transition-colors hover:border-[#E11D48]"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                )}

                {errors.paymentProofFile && (
                  <p className="mt-1.5 text-xs font-medium text-[#E11D48]">
                    {errors.paymentProofFile}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E6DF] pt-5">
                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null);
                    setStep('details');
                  }}
                  disabled={submitting}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#0B0D0F] bg-white px-5 py-2.5 text-sm font-semibold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white disabled:opacity-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Kembali ke Data Diri</span>
                </button>

                <button
                  type="submit"
                  disabled={registrationDisabled || submitting}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>
                    {submitting
                      ? 'Mengunggah & Mengirim Data...'
                      : 'Kirim Pendaftaran & Bukti Pembayaran'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </form>

        <aside className="flex flex-col gap-6 rounded-3xl border border-[#E2E6DF] bg-[#0B0D0F] p-6 text-white lg:col-span-4">
          <div>
            <p className="text-xs font-bold tracking-widest text-[#C4F135]">
              PANDUAN SLOT & BAYAR
            </p>
            <h2 className="font-display mt-1 text-2xl font-extrabold text-white">
              Informasi Pendaftaran
            </h2>
            <p className="mt-1 text-xs text-white/65">
              Pembayaran resmi GoPay & QRIS diverifikasi langsung oleh panitia
            </p>
          </div>

          <dl className="divide-y divide-white/15 border-y border-white/15 text-sm">
            <div className="flex items-center justify-between py-3">
              <dt className="text-white/70">Peserta Terkonfirmasi</dt>
              <dd className="font-mono-tabular font-bold text-white">
                {confirmedCount} / {config.maxParticipants}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-white/70">Total Pendaftar</dt>
              <dd className="font-mono-tabular font-semibold text-white">
                {activeRegistrations}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-white/70">Biaya Pendaftaran</dt>
              <dd className="font-mono-tabular font-bold text-[#C4F135]">
                {formatIdr(config.entryFeeIdr)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-white/70">Metode Pembayaran</dt>
              <dd className="font-semibold text-white">GoPay & QRIS</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-white/70">Jadwal Turnamen</dt>
              <dd className="text-right font-semibold text-white">
                {formatIndonesianFullDate(config.tournamentStartAt, config.timezone)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-white/70">Lokasi Venue</dt>
              <dd className="text-right text-xs font-semibold text-white">
                {TOURNAMENT_VENUE.name}
                <span className="block text-white/65">
                  {TOURNAMENT_VENUE.placeName}
                </span>
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-white/70">Status Pendaftaran</dt>
              <dd className="font-semibold text-white">
                {isClosed ? 'Ditutup' : isFull ? 'Slot Penuh' : 'Terbuka'}
              </dd>
            </div>
          </dl>

          <ol className="space-y-3 text-sm text-white/70">
            <li>
              <span className="font-semibold text-white">01. Isi Formulir:</span>{' '}
              Lengkapi identitas & username eFootball Anda.
            </li>
            <li>
              <span className="font-semibold text-white">02. Bayar & Upload Bukti:</span>{' '}
              Transfer ke GoPay <strong className="text-white">083139524955</strong> atau
              QRIS lalu unggah bukti transfer.
            </li>
            <li>
              <span className="font-semibold text-white">03. Verifikasi Admin:</span>{' '}
              Panitia memeriksa bukti pembayaran dan mengonfirmasi slot ke bracket.
            </li>
          </ol>
        </aside>
      </div>
    </section>
  );
}
