import {
  Check,
  CheckCircle2,
  Eye,
  FileImage,
  QrCode,
  RefreshCw,
  Search,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  AdminMutationResult,
  PaymentProofStatus,
  PaymentRecord,
} from '../types/tournament';
import {
  formatFileSizeLabel,
  formatIdr,
  sanitizeSafeMediaUrl,
} from '../utils/tournament';

interface AdminPaymentProofsPanelProps {
  paymentRecords: PaymentRecord[];
  entryFeeIdr: number;
  onUpdatePaymentStatus: (params: {
    payment: PaymentRecord;
    nextStatus: 'Verified' | 'Failed' | 'Pending';
    confirmParticipant?: boolean;
    notes?: string;
  }) => Promise<AdminMutationResult> | AdminMutationResult;
  onRefresh?: () => Promise<void> | void;
}

type PaymentFilter = 'Semua' | 'Pending' | 'Verified' | 'Failed';

function getMethodBadge(method: PaymentRecord['paymentMethod']) {
  if (method === 'qris') {
    return {
      label: 'QRIS',
      icon: QrCode,
      className: 'border-[#0F1115]/20 bg-[#F7F6F1] text-[#0F1115]',
    };
  }
  if (method === 'gopay') {
    return {
      label: 'GoPay',
      icon: Smartphone,
      className: 'border-[#15803D]/30 bg-[#DCFCE7] text-[#15803D]',
    };
  }
  return {
    label: 'Manual',
    icon: FileImage,
    className: 'border-[#DDD9CE] bg-[#F7F6F1] text-[#525866]',
  };
}

function getStatusBadge(status: PaymentProofStatus) {
  if (status === 'Verified') {
    return {
      label: 'Terverifikasi',
      className: 'bg-[#DCFCE7] text-[#15803D]',
    };
  }
  if (status === 'Failed') {
    return {
      label: 'Ditolak',
      className: 'bg-[#FEE2E2] text-[#DC2626]',
    };
  }
  if (status === 'Manual') {
    return {
      label: 'Manual',
      className: 'bg-[#FEF3C7] text-[#B45309]',
    };
  }
  return {
    label: 'Menunggu Verifikasi',
    className: 'bg-[#FEF3C7] text-[#B45309]',
  };
}

function formatUploadTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  })
    .format(d)
    .replace('.', ':');
}

export function AdminPaymentProofsPanel({
  paymentRecords,
  entryFeeIdr,
  onUpdatePaymentStatus,
  onRefresh,
}: AdminPaymentProofsPanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentFilter>('Semua');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [selectedProof, setSelectedProof] = useState<PaymentRecord | null>(null);

  const counts = useMemo(() => {
    const pending = paymentRecords.filter((p) => p.status === 'Pending').length;
    const verified = paymentRecords.filter((p) => p.status === 'Verified').length;
    const failed = paymentRecords.filter((p) => p.status === 'Failed').length;
    return {
      total: paymentRecords.length,
      pending,
      verified,
      failed,
    };
  }, [paymentRecords]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return paymentRecords.filter((rec) => {
      if (statusFilter !== 'Semua' && rec.status !== statusFilter) return false;
      if (!q) return true;
      return (
        rec.registrationId.toLowerCase().includes(q) ||
        rec.participantName.toLowerCase().includes(q) ||
        rec.efootballUsername.toLowerCase().includes(q) ||
        (rec.payerAccountName || '').toLowerCase().includes(q) ||
        rec.paymentMethod.toLowerCase().includes(q)
      );
    });
  }, [paymentRecords, search, statusFilter]);

  const handleAction = async (
    payment: PaymentRecord,
    nextStatus: 'Verified' | 'Failed' | 'Pending',
    confirmParticipant = false
  ) => {
    if (busyId) return;
    setBusyId(payment.id);
    setNotice(null);
    try {
      const res = await onUpdatePaymentStatus({
        payment,
        nextStatus,
        confirmParticipant,
      });
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: res.error || 'Gagal memperbarui status bukti pembayaran.',
        });
      } else {
        setNotice({
          type: 'success',
          message:
            nextStatus === 'Verified'
              ? confirmParticipant
                ? `Bukti bayar ${payment.registrationId} diverifikasi dan peserta dikonfirmasi ke bracket.`
                : `Bukti bayar ${payment.registrationId} (${payment.participantName}) diverifikasi lunas.`
              : `Bukti bayar ${payment.registrationId} ditandai ditolak.`,
        });
        if (selectedProof?.id === payment.id) {
          setSelectedProof((prev) =>
            prev
              ? {
                  ...prev,
                  status: nextStatus,
                  participantStatus:
                    confirmParticipant && nextStatus === 'Verified'
                      ? 'Confirmed'
                      : prev.participantStatus,
                }
              : null
          );
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const selectedSafeUrl = selectedProof
    ? sanitizeSafeMediaUrl(selectedProof.proofPreviewUrl, { allowBlob: true })
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-[#0F1115] uppercase">
            Bukti Pembayaran Peserta
          </h2>
          <p className="mt-1 text-sm text-[#525866]">
            Pantau seluruh unggahan bukti transfer GoPay & QRIS ({formatIdr(entryFeeIdr)}{' '}
            per peserta), periksa struk, lalu verifikasi atau konfirmasi peserta ke bagan.
          </p>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#DDD9CE] bg-white px-4 py-2 text-xs font-semibold text-[#0F1115] transition-colors hover:border-[#0F1115] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Memuat...' : 'Muat Ulang Bukti'}</span>
          </button>
        )}
      </div>

      {/* Ringkasan Statistik Bukti Pembayaran */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-4">
          <p className="text-xs font-medium text-[#525866]">Total Bukti Diunggah</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#0F1115]">
            {counts.total}
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-4">
          <p className="text-xs font-medium text-[#525866]">Menunggu Verifikasi</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#B45309]">
            {counts.pending}
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-4">
          <p className="text-xs font-medium text-[#525866]">Terverifikasi Lunas</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#15803D]">
            {counts.verified}
          </p>
        </div>
        <div className="rounded-xl border border-[#DDD9CE] bg-white p-4">
          <p className="text-xs font-medium text-[#525866]">Bukti Ditolak</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[#DC2626]">
            {counts.failed}
          </p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === 'success'
              ? 'border-[#15803D]/40 bg-[#DCFCE7] text-[#15803D]'
              : 'border-[#DC2626]/40 bg-[#FEE2E2] text-[#DC2626]'
          }`}
        >
          {notice.message}
        </div>
      )}

      {/* Filter & Pencarian */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#DDD9CE] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'Semua', label: `Semua (${counts.total})` },
              { id: 'Pending', label: `Menunggu (${counts.pending})` },
              { id: 'Verified', label: `Terverifikasi (${counts.verified})` },
              { id: 'Failed', label: `Ditolak (${counts.failed})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#0F1115] text-white'
                  : 'bg-[#F7F6F1] text-[#525866] hover:text-[#0F1115]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#525866]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, ID, username, pengirim..."
            aria-label="Cari bukti pembayaran peserta"
            className="w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] py-2 pr-3 pl-9 text-xs text-[#0F1115] placeholder-[#525866]/70 focus:border-[#0F1115] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Daftar Seluruh Bukti Pembayaran */}
      <div className="overflow-x-auto rounded-xl border border-[#DDD9CE] bg-white">
        {filteredRecords.length === 0 ? (
          <div className="p-12 text-center">
            <FileImage className="mx-auto h-10 w-10 text-[#525866]/50" />
            <p className="mt-3 text-base font-semibold text-[#0F1115]">
              {paymentRecords.length === 0
                ? 'Belum Ada Bukti Pembayaran Diunggah'
                : 'Tidak Ada Bukti Pembayaran yang Cocok'}
            </p>
            <p className="mt-1 text-sm text-[#525866]">
              {paymentRecords.length === 0
                ? 'Setiap bukti transfer GoPay atau QRIS yang dikirim pendaftar akan otomatis muncul di halaman ini.'
                : 'Ubah kata kunci pencarian atau pilih filter status lainnya.'}
            </p>
          </div>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#DDD9CE] bg-[#EFECE4]/70 text-xs font-semibold text-[#525866]">
                <th className="px-4 py-3.5">Peserta</th>
                <th className="px-4 py-3.5">Metode & Pengirim</th>
                <th className="px-4 py-3.5">Nominal</th>
                <th className="px-4 py-3.5">Bukti Upload</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Aksi Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD9CE]">
              {filteredRecords.map((rec) => {
                const methodMeta = getMethodBadge(rec.paymentMethod);
                const MethodIcon = methodMeta.icon;
                const statusMeta = getStatusBadge(rec.status);
                const thumbUrl = sanitizeSafeMediaUrl(rec.proofPreviewUrl, {
                  allowBlob: true,
                });
                const isBusy = busyId === rec.id;

                return (
                  <tr key={rec.id} className="hover:bg-[#F7F6F1]">
                    <td className="px-4 py-3.5">
                      <p className="font-mono-tabular text-xs font-bold text-[#15803D]">
                        {rec.registrationId}
                      </p>
                      <p className="mt-0.5 font-semibold text-[#0F1115]">
                        {rec.participantName}
                      </p>
                      <p className="text-xs text-[#525866]">
                        {rec.efootballUsername}
                        {rec.whatsappNumber ? ` · ${rec.whatsappNumber}` : ''}
                      </p>
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${methodMeta.className}`}
                      >
                        <MethodIcon className="h-3.5 w-3.5" />
                        <span>{methodMeta.label}</span>
                      </span>
                      <p className="mt-1 text-xs text-[#525866]">
                        {rec.payerAccountName || 'Tanpa catatan pengirim'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#525866]/80">
                        {formatUploadTimestamp(rec.createdAt)}
                      </p>
                    </td>

                    <td className="font-mono-tabular px-4 py-3.5 font-bold text-[#0F1115]">
                      {formatIdr(rec.amountIdr)}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        {thumbUrl ? (
                          <button
                            type="button"
                            onClick={() => setSelectedProof(rec)}
                            className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#DDD9CE] bg-[#F7F6F1]"
                            aria-label={`Perbesar bukti pembayaran ${rec.participantName}`}
                          >
                            <img
                              src={thumbUrl}
                              alt={`Bukti bayar ${rec.participantName}`}
                              className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            />
                          </button>
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#525866]">
                            <FileImage className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedProof(rec)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F1115] underline underline-offset-4 hover:text-[#DC2626]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Lihat Bukti</span>
                          </button>
                          <p className="mt-0.5 max-w-[150px] truncate text-[11px] text-[#525866]">
                            {rec.proofFileName || 'Tanpa lampiran'}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                      <p className="mt-1 text-[11px] text-[#525866]">
                        Slot: {rec.participantStatus}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {rec.status !== 'Verified' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleAction(
                                rec,
                                'Verified',
                                rec.participantStatus !== 'Confirmed'
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>
                              {rec.participantStatus !== 'Confirmed'
                                ? 'Verifikasi & Konfirmasi'
                                : 'Verifikasi Lunas'}
                            </span>
                          </button>
                        )}
                        {rec.status !== 'Failed' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(rec, 'Failed', false)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DC2626]/40 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2] disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Tolak</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal Pratinjau Bukti Pembayaran */}
      {selectedProof && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="proof-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1115]/70 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#DDD9CE] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#DDD9CE] pb-4">
              <div>
                <p className="font-mono-tabular text-xs font-bold text-[#15803D]">
                  {selectedProof.registrationId} ·{' '}
                  {getMethodBadge(selectedProof.paymentMethod).label}
                </p>
                <h3
                  id="proof-modal-title"
                  className="font-display mt-1 text-2xl font-bold text-[#0F1115]"
                >
                  Bukti Pembayaran — {selectedProof.participantName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProof(null)}
                aria-label="Tutup pratinjau bukti pembayaran"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#0F1115] hover:border-[#0F1115]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 overflow-hidden rounded-xl border border-[#DDD9CE] bg-[#F7F6F1]">
              {selectedSafeUrl ? (
                <img
                  src={selectedSafeUrl}
                  alt={`Bukti transfer ${selectedProof.participantName}`}
                  className="mx-auto max-h-[420px] w-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <FileImage className="h-10 w-10 text-[#525866]/50" />
                  <p className="mt-3 text-sm font-semibold text-[#0F1115]">
                    Gambar Bukti Pembayaran Tidak Tersedia
                  </p>
                  <p className="mt-1 max-w-md text-xs text-[#525866]">
                    {selectedProof.proofStoragePath
                      ? 'URL pratinjau sementara tidak dapat dimuat. Klik Muat Ulang Bukti atau pastikan Anda login sebagai admin.'
                      : 'Pendaftar ini belum memiliki file bukti transfer yang tersimpan.'}
                  </p>
                </div>
              )}
            </div>

            <dl className="mt-5 grid gap-3 border-y border-[#DDD9CE] py-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-[#525866]">Username eFootball</dt>
                <dd className="mt-0.5 font-semibold text-[#0F1115]">
                  {selectedProof.efootballUsername}
                </dd>
              </div>
              <div>
                <dt className="text-[#525866]">Nominal</dt>
                <dd className="font-mono-tabular mt-0.5 font-bold text-[#15803D]">
                  {formatIdr(selectedProof.amountIdr)}
                </dd>
              </div>
              <div>
                <dt className="text-[#525866]">Nama Pengirim / Catatan</dt>
                <dd className="mt-0.5 font-semibold text-[#0F1115]">
                  {selectedProof.payerAccountName || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#525866]">File & Ukuran</dt>
                <dd className="mt-0.5 font-medium text-[#0F1115]">
                  {selectedProof.proofFileName || '—'} (
                  {formatFileSizeLabel(selectedProof.proofFileSize)})
                </dd>
              </div>
            </dl>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {selectedProof.status !== 'Verified' && (
                  <button
                    type="button"
                    disabled={busyId === selectedProof.id}
                    onClick={() =>
                      handleAction(
                        selectedProof,
                        'Verified',
                        selectedProof.participantStatus !== 'Confirmed'
                      )
                    }
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#15803D] px-4 py-2 text-xs font-bold text-white hover:bg-[#166534] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {selectedProof.participantStatus !== 'Confirmed'
                        ? 'Verifikasi & Konfirmasi Slot'
                        : 'Verifikasi Lunas'}
                    </span>
                  </button>
                )}
                {selectedProof.status !== 'Failed' && (
                  <button
                    type="button"
                    disabled={busyId === selectedProof.id}
                    onClick={() => handleAction(selectedProof, 'Failed', false)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DC2626] bg-white px-4 py-2 text-xs font-bold text-[#DC2626] hover:bg-[#FEE2E2] disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Tolak Bukti</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedProof(null)}
                className="inline-flex min-h-10 items-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-4 py-2 text-xs font-semibold text-[#0F1115] hover:border-[#0F1115]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
