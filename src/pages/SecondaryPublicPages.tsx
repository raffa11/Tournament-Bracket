import { Calendar, MapPin, Search, ShieldCheck, Trophy, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { TOURNAMENT_VENUE, TROPHY_CREST_IMAGE } from '../data/mockTournament';
import type {
  BracketMatch,
  Participant,
  PublicPage,
  TournamentConfig,
} from '../types/tournament';
import {
  computeMatchHistoryStats,
  deriveChampionSummary,
  filterMatchHistory,
} from '../utils/realtime';
import { formatIdr, formatIndonesianFullDate } from '../utils/tournament';

export function ResultsPage({
  matches,
  onNavigate,
}: {
  matches: BracketMatch[];
  onNavigate: (page: PublicPage) => void;
}) {
  const [roundFilter, setRoundFilter] = useState<string>('Semua');
  const [query, setQuery] = useState('');

  const stats = useMemo(() => computeMatchHistoryStats(matches), [matches]);

  const roundOptions = useMemo(() => {
    const seen = new Set<string>();
    const rounds: string[] = [];
    const sorted = matches
      .filter((m) => m.status === 'Completed')
      .slice()
      .sort((a, b) => a.roundIndex - b.roundIndex);
    for (const m of sorted) {
      if (!seen.has(m.roundName)) {
        seen.add(m.roundName);
        rounds.push(m.roundName);
      }
    }
    return ['Semua', ...rounds];
  }, [matches]);

  const completedMatches = useMemo(
    () => filterMatchHistory(matches, { roundName: roundFilter, query }),
    [matches, query, roundFilter]
  );

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-[#E2E6DF] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-widest text-[#15803D] sm:text-xs">
            RIWAYAT & SKOR PERTANDINGAN RESMI
          </p>
          <h1 className="font-display mt-1 text-[1.75rem] font-extrabold tracking-tight text-[#0B0D0F] sm:text-4xl">
            Hasil & Riwayat Laga
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-[#525A65]">
            Rekam jejak skor resmi yang telah disahkan panitia, adu penalti, keputusan
            Walkover, dan peserta yang melaju.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('bracket')}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[#0B0D0F] bg-white px-5 py-2 text-sm font-semibold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white sm:w-auto sm:self-auto"
        >
          Lihat Bagan Lengkap
        </button>
      </div>

      {/* Ringkasan Statistik Pertandingan */}
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E6DF] bg-white p-4">
          <p className="text-xs font-medium text-[#525A65]">Laga Selesai</p>
          <p className="font-mono-tabular mt-1 text-2xl font-extrabold text-[#15803D]">
            {stats.completedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6DF] bg-white p-4">
          <p className="text-xs font-medium text-[#525A65]">Total Gol Tercipta</p>
          <p className="font-mono-tabular mt-1 text-2xl font-extrabold text-[#0B0D0F]">
            {stats.totalGoals}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6DF] bg-white p-4">
          <p className="text-xs font-medium text-[#525A65]">Adu Penalti</p>
          <p className="font-mono-tabular mt-1 text-2xl font-extrabold text-[#0B0D0F]">
            {stats.penaltyCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6DF] bg-white p-4">
          <p className="text-xs font-medium text-[#525A65]">Walkover (WO)</p>
          <p className="font-mono-tabular mt-1 text-2xl font-extrabold text-[#B45309]">
            {stats.walkoverCount}
          </p>
        </div>
      </div>

      {/* Filter Babak & Pencarian Riwayat */}
      {stats.completedCount > 0 && (
        <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#525A65]"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Cari riwayat pertandingan"
              placeholder="Cari pemain, username, atau kode laga..."
              className="w-full rounded-full border border-[#E2E6DF] bg-white py-2.5 pr-9 pl-10 text-sm text-[#0B0D0F] placeholder-[#525A65]/60 focus:border-[#0B0D0F] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Hapus pencarian riwayat"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#525A65] hover:text-[#0B0D0F]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter babak riwayat pertandingan"
            className="flex w-full flex-wrap items-center gap-1 overflow-x-auto rounded-full border border-[#E2E6DF] bg-white p-1 sm:w-auto"
          >
            {roundOptions.map((round) => (
              <button
                key={round}
                type="button"
                onClick={() => setRoundFilter(round)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  roundFilter === round
                    ? 'bg-[#0B0D0F] text-[#C4F135]'
                    : 'text-[#525A65] hover:text-[#0B0D0F]'
                }`}
              >
                {round}
              </button>
            ))}
          </div>
        </div>
      )}

      {completedMatches.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-[#E2E6DF] bg-white p-12 text-center">
          <p className="text-base font-semibold text-[#0B0D0F]">
            {stats.completedCount === 0
              ? 'Belum Ada Hasil Pertandingan'
              : 'Tidak Ada Riwayat Laga yang Cocok'}
          </p>
          <p className="mt-1.5 text-sm text-[#525A65]">
            {stats.completedCount === 0
              ? 'Hasil pertandingan yang telah dikonfirmasi admin akan dicatat secara otomatis di halaman ini.'
              : 'Ubah filter babak atau kata kunci pencarian Anda.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Match History Cards */}
          <div className="mt-6 space-y-3 md:hidden">
            {completedMatches.map((m) => {
              const winA = m.winnerId === m.playerA.participantId;
              const winB = m.winnerId === m.playerB.participantId;
              const winnerName = winA ? m.playerA.displayName : m.playerB.displayName;
              return (
                <article
                  key={`mobile-${m.id}`}
                  className="rounded-2xl border border-[#E2E6DF] bg-white p-4"
                >
                  <div className="flex items-center justify-between border-b border-[#E2E6DF] pb-2.5 text-xs text-[#525A65]">
                    <span>
                      <strong className="font-mono-tabular text-[#0B0D0F]">
                        {m.matchCode || m.id}
                      </strong>{' '}
                      · {m.roundName}
                    </span>
                    <span className="font-bold text-[#15803D]">
                      {m.isWalkover ? 'SELESAI · WO' : 'SELESAI'}
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-sm font-semibold ${
                          winB ? 'text-[#525A65] line-through' : 'text-[#0B0D0F]'
                        }`}
                      >
                        {m.playerA.displayName}
                      </span>
                      <span
                        className={`font-mono-tabular text-base font-bold ${
                          winA ? 'text-[#15803D]' : 'text-[#0B0D0F]'
                        }`}
                      >
                        {m.scoreA}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-sm font-semibold ${
                          winA ? 'text-[#525A65] line-through' : 'text-[#0B0D0F]'
                        }`}
                      >
                        {m.playerB.displayName}
                      </span>
                      <span
                        className={`font-mono-tabular text-base font-bold ${
                          winB ? 'text-[#15803D]' : 'text-[#0B0D0F]'
                        }`}
                      >
                        {m.scoreB}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6DF] pt-2.5 text-xs">
                    <span className="font-semibold text-[#15803D]">
                      Pemenang: {winnerName}
                    </span>
                    {m.penaltyA !== undefined && m.penaltyA !== null && (
                      <span className="font-mono-tabular font-semibold text-[#525A65]">
                        PEN {m.penaltyA} - {m.penaltyB}
                      </span>
                    )}
                  </div>
                  {m.resultNotes && (
                    <p className="mt-1.5 text-xs text-[#525A65]">
                      Catatan: {m.resultNotes}
                    </p>
                  )}
                </article>
              );
            })}
          </div>

          {/* Desktop Match History Table */}
          <div className="mt-6 hidden overflow-x-auto rounded-3xl border border-[#E2E6DF] bg-white md:block">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E6DF] bg-[#F4F5F2]/80 text-xs font-bold text-[#525A65]">
                  <th className="px-5 py-3.5">Laga</th>
                  <th className="px-5 py-3.5">Babak</th>
                  <th className="px-5 py-3.5">Pemain A</th>
                  <th className="px-5 py-3.5 text-center">Skor</th>
                  <th className="px-5 py-3.5">Pemain B</th>
                  <th className="px-5 py-3.5 text-right">Pemenang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6DF]">
                {completedMatches.map((m) => {
                  const winA = m.winnerId === m.playerA.participantId;
                  const winB = m.winnerId === m.playerB.participantId;
                  const winnerName = winA ? m.playerA.displayName : m.playerB.displayName;
                  return (
                    <tr key={m.id} className="hover:bg-[#F4F5F2]/60">
                      <td className="font-mono-tabular px-5 py-4 text-xs font-bold text-[#0B0D0F]">
                        {m.matchCode || m.id}
                      </td>
                      <td className="px-5 py-4 text-[#525A65]">
                        <p>{m.roundName}</p>
                        {m.resultNotes && (
                          <p className="mt-0.5 max-w-xs truncate text-xs text-[#525A65]">
                            {m.resultNotes}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <p
                          className={`font-medium ${
                            winB ? 'text-[#525A65] line-through' : 'text-[#0B0D0F]'
                          }`}
                        >
                          {m.playerA.displayName}
                        </p>
                        <p className="text-xs text-[#525A65]">
                          {m.playerA.efootballUsername}
                        </p>
                      </td>
                      <td className="font-mono-tabular px-5 py-4 text-center font-bold text-[#0B0D0F]">
                        {m.scoreA} - {m.scoreB}
                        {m.isWalkover && (
                          <span className="block text-[11px] font-bold text-[#E11D48]">
                            WALKOVER (WO)
                          </span>
                        )}
                        {m.penaltyA !== undefined && m.penaltyA !== null && (
                          <span className="block text-[11px] font-semibold text-[#525A65]">
                            PEN ({m.penaltyA} - {m.penaltyB})
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <p
                          className={`font-medium ${
                            winA ? 'text-[#525A65] line-through' : 'text-[#0B0D0F]'
                          }`}
                        >
                          {m.playerB.displayName}
                        </p>
                        <p className="text-xs text-[#525A65]">
                          {m.playerB.efootballUsername}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-right font-bold text-[#15803D]">
                        {winnerName}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export function RulesPage({
  config,
  onNavigate,
}: {
  config: TournamentConfig;
  onNavigate: (page: PublicPage) => void;
}) {
  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <p className="text-[11px] font-bold tracking-widest text-[#15803D] sm:text-xs">
        REGULASI & PROTOKOL PERTANDINGAN
      </p>
      <h1 className="font-display mt-1 text-[1.75rem] font-extrabold tracking-tight text-[#0B0D0F] sm:text-4xl">
        Peraturan Turnamen
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-[#525A65]">
        Regulasi resmi dan standar durasi timer pertandingan untuk {config.name}.
      </p>

      <div className="mt-6 grid gap-4 rounded-3xl border border-[#E2E6DF] bg-white p-4 sm:grid-cols-3 sm:p-5">
        <div className="rounded-2xl bg-[#F4F5F2]/70 p-3 sm:bg-transparent sm:p-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#525A65]">
            <Calendar className="h-3.5 w-3.5 text-[#15803D]" />
            <span>Jadwal Pelaksanaan</span>
          </div>
          <p className="mt-1 text-sm font-bold text-[#0B0D0F]">
            {formatIndonesianFullDate(config.tournamentStartAt, config.timezone)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#F4F5F2]/70 p-3 sm:bg-transparent sm:p-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#525A65]">
            <MapPin className="h-3.5 w-3.5 text-[#15803D]" />
            <span>Lokasi Venue</span>
          </div>
          <p className="mt-1 text-sm font-bold text-[#0B0D0F]">
            {TOURNAMENT_VENUE.name}
          </p>
          <p className="text-xs text-[#525A65]">{TOURNAMENT_VENUE.placeName}</p>
        </div>
        <div className="rounded-2xl bg-[#F4F5F2]/70 p-3 sm:bg-transparent sm:p-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#525A65]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" />
            <span>Biaya Pendaftaran</span>
          </div>
          <p className="font-mono-tabular mt-1 text-sm font-extrabold text-[#15803D]">
            {formatIdr(config.entryFeeIdr)}
          </p>
        </div>
      </div>

      <div className="mt-6 divide-y divide-[#E2E6DF] rounded-3xl border border-[#E2E6DF] bg-white px-6">
        {config.rules.map((rule) => (
          <div key={rule.id} className="py-5">
            <h2 className="text-base font-bold text-[#0B0D0F]">{rule.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#525A65]">
              {rule.detail}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-3xl border border-[#E2E6DF] bg-white p-6">
        <h2 className="font-display text-2xl font-extrabold text-[#0B0D0F]">
          Standar Timer Tahapan Pertandingan
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          <div className="border-t border-[#E2E6DF] pt-3">
            <dt className="text-xs text-[#525A65]">Kedatangan Pemain</dt>
            <dd className="font-mono-tabular mt-1 text-lg font-bold text-[#0B0D0F]">
              {config.timers.arrivalMinutes} menit
            </dd>
          </div>
          <div className="border-t border-[#E2E6DF] pt-3">
            <dt className="text-xs text-[#525A65]">Persiapan Laga</dt>
            <dd className="font-mono-tabular mt-1 text-lg font-bold text-[#0B0D0F]">
              {config.timers.preparationMinutes} menit
            </dd>
          </div>
          <div className="border-t border-[#E2E6DF] pt-3">
            <dt className="text-xs text-[#525A65]">Pertandingan Utama</dt>
            <dd className="font-mono-tabular mt-1 text-lg font-bold text-[#15803D]">
              {config.timers.mainMatchMinutes} menit
            </dd>
          </div>
          <div className="border-t border-[#E2E6DF] pt-3">
            <dt className="text-xs text-[#525A65]">Perpanjangan Waktu</dt>
            <dd className="font-mono-tabular mt-1 text-lg font-bold text-[#0B0D0F]">
              {config.timers.firstExtraTimeMinutes} +{' '}
              {config.timers.secondExtraTimeMinutes} menit
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-8">
        <button
          type="button"
          onClick={() => onNavigate('register')}
          className="inline-flex min-h-11 items-center rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
        >
          Lanjut ke Pendaftaran
        </button>
      </div>
    </section>
  );
}

export function ChampionPage({
  config,
  participants,
  matches,
  onNavigate,
}: {
  config: TournamentConfig;
  participants: Participant[];
  matches: BracketMatch[];
  onNavigate: (page: PublicPage) => void;
}) {
  const { champion, grandFinal, finalScoreLabel, winningMatches } =
    deriveChampionSummary(config, participants, matches);

  return (
    <section className="mx-auto max-w-5xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid gap-8 rounded-3xl bg-[#0B0D0F] p-6 text-white sm:p-8 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#15191F]">
            <img
              src={TROPHY_CREST_IMAGE}
              alt="Trofi Juara Efootball Tournament By Ruang Gaming"
              referrerPolicy="no-referrer"
              className="aspect-square w-full object-cover"
            />
          </div>
        </div>

        <div className="flex flex-col gap-5 lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-bold tracking-widest text-[#C4F135]">
            <Trophy className="h-4 w-4 text-[#C4F135]" />
            <span>JUARA TURNAMEN RESMI</span>
          </div>

          {champion ? (
            <>
              <h1 className="font-display text-3xl font-extrabold text-white sm:text-5xl">
                {champion.fullName}
              </h1>
              <p className="text-base font-medium text-white/75">
                {champion.efootballUsername} · {champion.clubName || 'Independen'}
                {champion.seed ? ` · Seed #${champion.seed}` : ''}
              </p>
              {finalScoreLabel && (
                <div className="rounded-2xl border border-[#C4F135]/40 bg-[#15191F] px-4 py-3">
                  <p className="text-xs font-semibold text-[#C4F135]">
                    Skor Pengesahan Grand Final
                  </p>
                  <p className="font-mono-tabular mt-0.5 text-2xl font-extrabold text-white">
                    {finalScoreLabel}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              <h1 className="font-display text-3xl font-extrabold text-white sm:text-5xl">
                Juara Belum Ditentukan
              </h1>
              <p className="text-sm leading-relaxed text-white/70 sm:text-base">
                {config.name} belum memasuki fase final. Setelah pertandingan Grand
                Final selesai dan pemenang disahkan oleh admin, profil juara resmi akan
                ditampilkan di sini secara otomatis.
              </p>
            </>
          )}

          <div className="border-t border-white/15 pt-5">
            <p className="text-xs text-white/65">Status Grand Final</p>
            <p className="mt-1 text-lg font-bold text-white">
              {grandFinal
                ? `${grandFinal.playerA.displayName} vs ${grandFinal.playerB.displayName}`
                : 'Menunggu Bagan Grand Final'}{' '}
              · Sistem Gugur
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('bracket')}
              className="inline-flex min-h-11 items-center rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
            >
              Lihat Bracket Turnamen
            </button>
            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:border-[#C4F135] hover:text-[#C4F135]"
            >
              Lihat Hasil Laga
            </button>
          </div>
        </div>
      </div>

      {/* Perjalanan Juara di Fase Gugur */}
      {champion && winningMatches.length > 0 && (
        <div className="rounded-3xl border border-[#E2E6DF] bg-white p-6">
          <p className="text-xs font-bold tracking-widest text-[#15803D]">
            REKAM JEJAK KEMENANGAN
          </p>
          <h2 className="font-display mt-1 text-2xl font-extrabold text-[#0B0D0F]">
            Perjalanan Menuju Juara
          </h2>
          <div className="mt-4 divide-y divide-[#E2E6DF]">
            {winningMatches.map((m) => (
              <div
                key={m.id}
                className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-xs font-semibold text-[#525A65]">
                    <span className="font-mono-tabular text-[#0B0D0F]">
                      {m.matchCode || m.id}
                    </span>{' '}
                    · {m.roundName}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0B0D0F]">
                    {m.playerA.displayName} vs {m.playerB.displayName}
                  </p>
                </div>
                <div className="font-mono-tabular text-sm font-bold text-[#15803D]">
                  {m.scoreA} - {m.scoreB}
                  {m.penaltyA !== undefined && m.penaltyA !== null
                    ? ` (PEN ${m.penaltyA}-${m.penaltyB})`
                    : m.isWalkover
                      ? ' (WO)'
                      : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
