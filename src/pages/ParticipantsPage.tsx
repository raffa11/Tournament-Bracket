import { RefreshCw, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Participant, PublicPage } from '../types/tournament';
import { filterParticipants, toPublicParticipantView } from '../utils/tournament';

interface ParticipantsPageProps {
  participants: Participant[];
  maxParticipants: number;
  onNavigate: (page: PublicPage) => void;
  onRefresh?: () => Promise<void> | void;
}

type RosterFilter = 'Semua' | 'Terkonfirmasi' | 'Menunggu' | 'Gugur';

export function ParticipantsPage({
  participants,
  maxParticipants,
  onNavigate,
  onRefresh,
}: ParticipantsPageProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('Semua');
  const [refreshing, setRefreshing] = useState(false);

  const publicList = useMemo(
    () =>
      participants
        .filter((p) => p.status !== 'Rejected' && p.status !== 'Cancelled')
        .map(toPublicParticipantView),
    [participants]
  );

  const counts = useMemo(
    () => ({
      Semua: publicList.length,
      Terkonfirmasi: publicList.filter((p) => p.status === 'Confirmed').length,
      Menunggu: publicList.filter((p) => p.status === 'Pending').length,
      Gugur: publicList.filter((p) => p.eliminated).length,
    }),
    [publicList]
  );

  const filtered = useMemo(() => {
    return filterParticipants(publicList, {
      query,
      statusFilter:
        filter === 'Terkonfirmasi'
          ? 'Confirmed'
          : filter === 'Menunggu'
            ? 'Pending'
            : 'Semua',
      eliminatedOnly: filter === 'Gugur',
      includePrivateFieldsInSearch: false,
    });
  }, [publicList, filter, query]);

  const handleRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-[#E2E6DF] pb-6 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-widest text-[#15803D] sm:text-xs">
            DAFTAR PESERTA TURNAMEN
          </p>
          <h1 className="font-display mt-1 text-[1.75rem] font-extrabold tracking-tight text-[#0B0D0F] sm:text-4xl">
            Peserta Terdaftar
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-[#525A65]">
            Menampilkan data publik peserta ({counts.Terkonfirmasi} / {maxParticipants}{' '}
            terkonfirmasi masuk bracket · {counts.Menunggu} menunggu verifikasi).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E2E6DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0D0F] transition-colors hover:border-[#0B0D0F] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>{refreshing ? 'Memuat...' : 'Muat Ulang'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
          >
            Daftar Sekarang
          </button>
        </div>
      </div>

      {/* Pencarian & Filter Status */}
      <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#525A65]"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Cari peserta"
            placeholder="Cari nama, username, klub, atau ID..."
            className="w-full rounded-full border border-[#E2E6DF] bg-white py-2.5 pr-9 pl-10 text-sm text-[#0B0D0F] placeholder-[#525A65]/60 focus:border-[#0B0D0F] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Hapus kata kunci pencarian"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#525A65] hover:text-[#0B0D0F]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter status peserta"
          className="flex w-full flex-wrap items-center gap-1 overflow-x-auto rounded-full border border-[#E2E6DF] bg-white p-1 sm:w-auto"
        >
          {(['Semua', 'Terkonfirmasi', 'Menunggu', 'Gugur'] as RosterFilter[]).map(
            (tab) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[#0B0D0F] text-[#C4F135]'
                      : 'text-[#525A65] hover:text-[#0B0D0F]'
                  }`}
                >
                  {tab} ({counts[tab]})
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* Tabel Peserta */}
      <div className="mt-6 overflow-x-auto rounded-3xl border border-[#E2E6DF] bg-white">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-semibold text-[#0B0D0F]">
              {publicList.length === 0
                ? 'Belum Ada Peserta Terdaftar'
                : 'Tidak Ada Peserta yang Cocok'}
            </p>
            <p className="mt-1.5 text-sm text-[#525A65]">
              {publicList.length === 0
                ? 'Jadilah peserta pertama yang mendaftar pada turnamen Efootball Tournament By Ruang Gaming.'
                : 'Ubah kata kunci pencarian atau pilih filter status lainnya.'}
            </p>
            {publicList.length === 0 ? (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  className="inline-flex min-h-11 items-center rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
                >
                  Isi Formulir Pendaftaran
                </button>
              </div>
            ) : (
              (query || filter !== 'Semua') && (
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setFilter('Semua');
                    }}
                    className="inline-flex min-h-10 items-center rounded-full border border-[#0B0D0F] bg-[#F4F5F2] px-4 py-2 text-xs font-semibold text-[#0B0D0F] hover:bg-[#0B0D0F] hover:text-white"
                  >
                    Reset Filter Pencarian
                  </button>
                </div>
              )
            )}
          </div>
        ) : (
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E6DF] bg-[#F4F5F2]/80 text-xs font-bold text-[#525A65]">
                <th className="px-5 py-3.5">ID Pendaftaran</th>
                <th className="px-5 py-3.5">Nama Pemain</th>
                <th className="px-5 py-3.5">Username eFootball</th>
                <th className="px-5 py-3.5">Klub / Tim</th>
                <th className="px-5 py-3.5 text-right">Seed</th>
                <th className="px-5 py-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6DF]">
              {filtered.map((p) => (
                <tr key={p.id} className="transition-colors hover:bg-[#F4F5F2]/60">
                  <td className="font-mono-tabular px-5 py-3.5 text-xs font-medium text-[#525A65]">
                    {p.registrationId}
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-[#0B0D0F]">
                    {p.fullName}
                  </td>
                  <td className="px-5 py-3.5 text-[#0B0D0F]">{p.efootballUsername}</td>
                  <td className="px-5 py-3.5 text-[#525A65]">{p.clubName}</td>
                  <td className="font-mono-tabular px-5 py-3.5 text-right font-semibold text-[#0B0D0F]">
                    {p.seed ? `#${p.seed}` : '—'}
                  </td>
                  <td className="px-5 py-3.5 text-right text-xs font-bold">
                    {p.eliminated ? (
                      <span className="text-[#E11D48]">Gugur</span>
                    ) : p.status === 'Confirmed' ? (
                      <span className="text-[#15803D]">Terkonfirmasi</span>
                    ) : (
                      <span className="text-[#B45309]">Menunggu</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
