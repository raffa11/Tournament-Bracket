import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Calendar,
  MapPin,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { LiveMatchCard } from '../components/LiveMatchCard';
import {
  DAYLIGHT_STADIUM_IMAGE,
  DAYLIGHT_TROPHY_IMAGE,
  HERO_STADIUM_IMAGE,
  TOURNAMENT_VENUE,
  TROPHY_CREST_IMAGE,
} from '../data/mockTournament';
import type {
  BracketMatch,
  Participant,
  PublicPage,
  TournamentConfig,
} from '../types/tournament';
import {
  computeMatchHistoryStats,
  deriveChampionSummary,
  getMatchStatusLabel,
  getTimerStageLabel,
  selectSpotlightMatch,
} from '../utils/realtime';
import {
  formatCountdown,
  formatIdr,
  formatIndonesianFullDate,
} from '../utils/tournament';

interface HomePageProps {
  config: TournamentConfig;
  participants: Participant[];
  matches: BracketMatch[];
  onNavigate: (page: PublicPage) => void;
}

export function HomePage({
  config,
  participants,
  matches,
  onNavigate,
}: HomePageProps) {
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const [activeFeaturedIndex, setActiveFeaturedIndex] = useState(0);
  const confirmedCount = participants.filter((p) => p.status === 'Confirmed').length;
  const pendingCount = participants.filter((p) => p.status === 'Pending').length;
  const liveMatch = selectSpotlightMatch(matches);
  const championSummary = deriveChampionSummary(config, participants, matches);
  const historyStats = computeMatchHistoryStats(matches);
  const activeCount = matches.filter(
    (m) =>
      m.status === 'Live' ||
      m.status === 'Preparation' ||
      m.status === 'Waiting' ||
      m.status === 'AwaitingResult'
  ).length;

  const spotlightFixtures = matches
    .filter(
      (m) =>
        m.status !== 'Bye' &&
        (Boolean(m.playerA.participantId) ||
          Boolean(m.playerB.participantId) ||
          m.status === 'Live' ||
          m.status === 'Completed')
    )
    .slice()
    .sort((a, b) => {
      const rank = (s: BracketMatch['status']) => {
        if (s === 'Live') return 0;
        if (s === 'AwaitingResult') return 1;
        if (s === 'Preparation') return 2;
        if (s === 'Waiting') return 3;
        if (s === 'Upcoming') return 4;
        return 5;
      };
      return (
        rank(a.status) - rank(b.status) ||
        a.roundIndex - b.roundIndex ||
        a.matchNumber - b.matchNumber
      );
    })
    .slice(0, 3);

  const isSpotlightActive =
    liveMatch?.status === 'Live' ||
    liveMatch?.status === 'Preparation' ||
    liveMatch?.status === 'Waiting' ||
    liveMatch?.status === 'AwaitingResult';

  const scrollFeaturedCards = (direction: 'prev' | 'next') => {
    setActiveFeaturedIndex((prev) =>
      direction === 'next' ? (prev + 1) % 4 : (prev + 3) % 4
    );
    if (!carouselRef.current) return;
    const step = Math.max(280, Math.round(carouselRef.current.clientWidth * 0.7));
    carouselRef.current.scrollBy({
      left: direction === 'next' ? step : -step,
      behavior: 'smooth',
    });
  };

  const featuredCards: {
    id: string;
    title: string;
    subtitle: string;
    meta: string;
    image: string;
    alt: string;
    target: PublicPage;
  }[] = [
    {
      id: 'card-matches',
      title: 'Laga & Timer Langsung',
      subtitle: 'Pantau duel & hitung mundur',
      meta:
        activeCount > 0
          ? `${activeCount} laga aktif berlangsung`
          : `${matches.length} jadwal pertandingan`,
      image: HERO_STADIUM_IMAGE,
      alt: 'Arena stadion pertandingan langsung Ruang Gaming',
      target: 'matches',
    },
    {
      id: 'card-bracket',
      title: 'Bagan Sistem Gugur',
      subtitle: 'Jalur menuju Grand Final',
      meta: `${confirmedCount} / ${config.maxParticipants} peserta terkonfirmasi`,
      image: DAYLIGHT_STADIUM_IMAGE,
      alt: 'Lapangan stadion bagan turnamen sistem gugur',
      target: 'bracket',
    },
    {
      id: 'card-results',
      title: 'Riwayat & Skor Resmi',
      subtitle: 'Catatan gol, penalti & WO',
      meta: `${historyStats.completedCount} laga selesai · ${historyStats.totalGoals} gol`,
      image: DAYLIGHT_TROPHY_IMAGE,
      alt: 'Arsip skor dan trofi turnamen eFootball',
      target: 'results',
    },
    {
      id: 'card-champion',
      title: 'Podium & Juara',
      subtitle: championSummary.champion
        ? championSummary.champion.fullName
        : 'Menunggu pengesahan final',
      meta: championSummary.finalScoreLabel
        ? `Grand Final ${championSummary.finalScoreLabel}`
        : 'Gelar Juara Utama 1v1',
      image: TROPHY_CREST_IMAGE,
      alt: 'Trofi kejuaraan utama Ruang Gaming',
      target: 'champion',
    },
  ];

  const officialScheduleLabel = formatIndonesianFullDate(
    config.tournamentStartAt,
    config.timezone
  );

  const scrollToVenueMaps = () => {
    const mapsEl = document.getElementById('venue-maps');
    if (mapsEl) {
      mapsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="pb-14">
      {/* Section 1: Notice Jadwal & Lokasi Venue + Dark Carbon Stadium Hero Frame */}
      <section className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8">
        {/* Notice Awal Jadwal, Venue & Biaya Masuk dengan Tombol Langsung ke Maps */}
        <div
          aria-label="Informasi jadwal dan lokasi venue turnamen"
          className="mb-4 flex flex-col gap-3 rounded-2xl border border-[#C4F135]/70 bg-[#0B0D0F] px-4 py-3.5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-6"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#C4F135]">
              <Calendar className="h-4 w-4 shrink-0" />
              <span>{officialScheduleLabel}</span>
            </span>
            <span className="hidden text-white/25 sm:inline" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-white">
              <MapPin className="h-4 w-4 shrink-0 text-[#C4F135]" />
              <span>
                {TOURNAMENT_VENUE.name} ({TOURNAMENT_VENUE.placeName})
              </span>
            </span>
            <span className="hidden text-white/25 sm:inline" aria-hidden="true">
              |
            </span>
            <span className="font-mono-tabular font-bold text-[#C4F135]">
              HTM {formatIdr(config.entryFeeIdr)}
            </span>
          </div>

          <button
            type="button"
            onClick={scrollToVenueMaps}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-[#C4F135] px-4 py-2 text-xs font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:text-sm"
          >
            <MapPin className="h-4 w-4 shrink-0" />
            <span>Lihat Lokasi & Google Maps</span>
            <ArrowDown className="h-3.5 w-3.5 shrink-0" />
          </button>
        </div>

        <div className="relative overflow-hidden rounded-3xl bg-[#0B0D0F] text-white">
          <img
            src={HERO_STADIUM_IMAGE}
            alt="Stadion utama Efootball Tournament By Ruang Gaming"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-50"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0B0D0F] via-[#0B0D0F]/85 to-[#0B0D0F]/55"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0B0D0F] via-transparent to-[#0B0D0F]/40"
          />

          <div className="relative z-10 grid items-center gap-8 px-5 py-8 sm:px-10 sm:py-14 lg:grid-cols-12 lg:gap-10 lg:px-12 lg:py-16">
            {/* Kolom Kiri: Headline Editorial, CTA Lime & Statistik Ringkas */}
            <div className="flex flex-col gap-6 sm:gap-7 lg:col-span-7">
              <div>
                <p className="text-[11px] font-bold tracking-widest text-[#C4F135] sm:text-xs">
                  TURNAMEN RESMI SISTEM GUGUR · RUANG GAMING
                </p>
                <h1 className="font-display mt-3 max-w-2xl text-balance text-[2rem] font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
                  {config.name}
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/75 sm:text-lg">
                  {config.description}
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#C4F135] px-6 py-3 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto"
                >
                  <span>Daftar Sebagai Peserta</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('bracket')}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:border-[#C4F135] hover:text-[#C4F135] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4F135] sm:w-auto"
                >
                  <span>Lihat Bracket Turnamen</span>
                </button>
              </div>

              {/* Inline Divider Stats inside Dark Arena */}
              <div className="grid grid-cols-3 gap-3 border-t border-white/15 pt-5 sm:flex sm:flex-wrap sm:items-center sm:gap-x-8 sm:gap-y-4 sm:pt-6">
                <div className="min-w-0">
                  <p className="font-mono-tabular text-lg font-extrabold text-[#C4F135] sm:whitespace-nowrap sm:text-2xl">
                    {confirmedCount}/{config.maxParticipants}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium leading-snug text-white/70 sm:text-xs">
                    Peserta Masuk
                    {pendingCount > 0 ? ` (+${pendingCount})` : ''}
                  </p>
                </div>
                <div className="min-w-0 border-l border-white/15 pl-3 sm:pl-8">
                  <p className="font-mono-tabular text-lg font-extrabold text-white sm:whitespace-nowrap sm:text-2xl">
                    {matches.length}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium leading-snug text-white/70 sm:text-xs">
                    Total Laga
                  </p>
                </div>
                <div className="min-w-0 border-l border-white/15 pl-3 sm:pl-8">
                  <p className="font-mono-tabular text-lg font-extrabold text-white sm:whitespace-nowrap sm:text-2xl">
                    {formatIdr(config.entryFeeIdr)}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium leading-snug text-white/70 sm:text-xs">
                    Biaya Masuk
                  </p>
                </div>
              </div>
            </div>

            {/* Kolom Kanan: Kartu Siaran Sorotan Transparan */}
            <div className="lg:col-span-5">
              <div
                className={`rounded-2xl border bg-[#14191F]/85 p-5 backdrop-blur-md sm:p-6 ${
                  liveMatch?.status === 'Live'
                    ? 'border-[#E11D48]'
                    : 'border-white/15'
                }`}
              >
                {liveMatch ? (
                  <>
                    <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-4">
                      <div>
                        <p
                          className={`text-xs font-bold tracking-wider ${
                            liveMatch.status === 'Live'
                              ? 'text-[#FB7185]'
                              : 'text-[#C4F135]'
                          }`}
                        >
                          {liveMatch.status === 'Live'
                            ? 'SIARAN PERTANDINGAN LANGSUNG'
                            : isSpotlightActive
                              ? 'PERSIAPAN PERTANDINGAN'
                              : 'PERTANDINGAN SOROTAN'}
                        </p>
                        <p className="mt-0.5 text-sm font-medium text-white/75">
                          {liveMatch.roundName} · Laga {liveMatch.matchCode || liveMatch.id}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-white/65">
                          {liveMatch.currentStage
                            ? `${getTimerStageLabel(liveMatch.currentStage)}${
                                liveMatch.timerStatus === 'paused' ? ' (Dijeda)' : ''
                              }`
                            : getMatchStatusLabel(liveMatch)}
                        </p>
                        <p
                          className={`font-mono-tabular text-base font-bold ${
                            liveMatch.status === 'Live'
                              ? 'text-[#FB7185]'
                              : liveMatch.status === 'Completed'
                                ? 'text-[#C4F135]'
                                : 'text-white'
                          }`}
                        >
                          {liveMatch.remainingSeconds !== undefined
                            ? formatCountdown(liveMatch.remainingSeconds)
                            : liveMatch.status === 'Live'
                              ? 'LIVE'
                              : liveMatch.status === 'Completed'
                                ? liveMatch.isWalkover
                                  ? 'SELESAI · WO'
                                  : 'SELESAI'
                                : 'TERJADWAL'}
                        </p>
                      </div>
                    </div>

                    <div className="my-5 flex flex-col gap-3 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-4">
                      <div className="flex items-center justify-between gap-2 sm:block sm:min-w-0">
                        <div className="min-w-0">
                          <p className="truncate text-base font-bold text-white sm:text-lg">
                            {liveMatch.playerA.displayName}
                          </p>
                          <p className="truncate text-xs text-white/65">
                            {liveMatch.playerA.efootballUsername}
                          </p>
                        </div>
                        <span className="font-mono-tabular text-xl font-bold text-white sm:hidden">
                          {liveMatch.scoreA ?? 0}
                        </span>
                      </div>

                      <div className="font-mono-tabular hidden items-center gap-2 rounded-xl bg-[#C4F135] px-4 py-2 text-2xl font-extrabold text-[#0B0D0F] sm:flex">
                        <span>{liveMatch.scoreA ?? 0}</span>
                        <span className="text-[#0B0D0F]/50">:</span>
                        <span>{liveMatch.scoreB ?? 0}</span>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 sm:block sm:min-w-0 sm:border-t-0 sm:pt-0 sm:text-right">
                        <div className="min-w-0">
                          <p className="truncate text-base font-bold text-white sm:text-lg">
                            {liveMatch.playerB.displayName}
                          </p>
                          <p className="truncate text-xs text-white/65">
                            {liveMatch.playerB.efootballUsername}
                          </p>
                        </div>
                        <span className="font-mono-tabular text-xl font-bold text-white sm:hidden">
                          {liveMatch.scoreB ?? 0}
                        </span>
                      </div>
                    </div>

                    {liveMatch.penaltyA !== undefined && liveMatch.penaltyA !== null && (
                      <p className="font-mono-tabular mb-3 text-center text-xs font-bold text-[#C4F135]">
                        Adu Penalti: {liveMatch.penaltyA} - {liveMatch.penaltyB}
                      </p>
                    )}

                    <div className="flex items-center justify-between border-t border-white/15 pt-4">
                      <span className="text-xs text-white/65">
                        Pembaruan skor & bagan langsung
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('matches')}
                        className="text-xs font-bold text-[#C4F135] transition-colors hover:text-white"
                      >
                        Lihat Jadwal Lengkap →
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between border-b border-white/15 pb-4">
                      <div>
                        <p className="text-xs font-bold tracking-wider text-[#C4F135]">
                          PERTANDINGAN SOROTAN
                        </p>
                        <p className="mt-0.5 text-sm font-medium text-white/75">
                          Status Siaran Turnamen
                        </p>
                      </div>
                      <span className="text-xs font-bold text-[#C4F135]">MENUNGGU</span>
                    </div>

                    <div className="my-6 space-y-2">
                      <h2 className="font-display text-2xl font-bold text-white">
                        Belum Ada Pertandingan Berlangsung
                      </h2>
                      <p className="text-sm leading-relaxed text-white/70">
                        Pendaftaran peserta masih dibuka. Pertandingan sorotan akan
                        tampil otomatis setelah panitia menyusun bagan pertandingan.
                      </p>
                    </div>

                    <div className="flex items-center justify-between border-t border-white/15 pt-4">
                      <span className="text-xs text-white/65">
                        Waktu laga diumumkan oleh panitia
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('matches')}
                        className="text-xs font-bold text-[#C4F135] transition-colors hover:text-white"
                      >
                        Halaman Pertandingan →
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pengumuman Juara Resmi Real-Time (Tampil otomatis setelah Grand Final disahkan) */}
      {championSummary.champion && (
        <section className="mx-auto mt-6 max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 rounded-3xl border border-[#C4F135]/50 bg-[#0B0D0F] p-6 text-white sm:p-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4 sm:items-center">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#C4F135] text-[#0B0D0F]">
                <Trophy className="h-7 w-7" />
              </div>
              <div>
                <p className="text-xs font-bold tracking-widest text-[#C4F135]">
                  PENGUMUMAN JUARA RESMI · {config.name.toUpperCase()}
                </p>
                <h2 className="font-display mt-1 text-3xl font-extrabold text-white sm:text-4xl">
                  {championSummary.champion.fullName}
                </h2>
                <p className="mt-0.5 text-sm font-medium text-white/75">
                  {championSummary.champion.efootballUsername} ·{' '}
                  {championSummary.champion.clubName || 'Independen'}
                  {championSummary.finalScoreLabel
                    ? ` · Skor Grand Final ${championSummary.finalScoreLabel}`
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('champion')}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#C4F135] px-5 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
              >
                <span>Lihat Profil Juara</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="inline-flex min-h-11 items-center rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:border-[#C4F135] hover:text-[#C4F135]"
              >
                Riwayat Hasil
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Section 2: Featured Matchday Visual Cards (4 Kartu Sorotan) */}
      <section className="mx-auto mt-12 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center text-center">
          <p className="text-[11px] font-bold tracking-widest text-[#15803D] sm:text-xs">
            SOROTAN ARENA TURNAMEN
          </p>
          <h2 className="font-display mt-2 max-w-xl text-balance text-2xl font-extrabold tracking-tight text-[#0B0D0F] sm:text-4xl">
            Laga & momen yang paling dinantikan.
          </h2>
          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => scrollFeaturedCards('prev')}
              aria-label="Geser sorotan ke kiri"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E2E6DF] bg-white text-[#0B0D0F] transition-colors hover:border-[#0B0D0F]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollFeaturedCards('next')}
              aria-label="Geser sorotan ke kanan"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#C4F135] text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          ref={carouselRef}
          className="mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 lg:grid lg:grid-cols-4 lg:overflow-visible lg:pb-0"
        >
          {featuredCards.map((card, idx) => {
            const isHighlighted = idx === activeFeaturedIndex;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.target)}
                className={`group relative flex aspect-[4/5] w-64 shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl bg-[#0B0D0F] p-5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B0D0F] sm:w-72 lg:w-auto ${
                  isHighlighted ? 'ring-2 ring-[#C4F135] ring-offset-2 ring-offset-[#F4F5F2]' : ''
                }`}
              >
                <img
                  src={card.image}
                  alt={card.alt}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-[#0B0D0F]/85 via-[#0B0D0F]/20 to-[#0B0D0F]/90"
                />

                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-white">
                      {card.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-white/75">{card.subtitle}</p>
                  </div>
                  <span
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                      isHighlighted
                        ? 'bg-[#C4F135] text-[#0B0D0F]'
                        : 'bg-white text-[#0B0D0F] group-hover:bg-[#C4F135]'
                    }`}
                  >
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </div>

                <div className="relative z-10 border-t border-white/15 pt-3">
                  <p className="font-mono-tabular text-xs font-semibold text-[#C4F135]">
                    {card.meta}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: Match Intelligence & Progres Pertandingan (Pitch-Glow Canvas) */}
      <section className="mx-auto mt-12 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="pitch-glow-canvas rounded-3xl border border-[#E2E6DF] bg-white p-6 sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E6DF] pb-5">
            <div>
              <p className="text-[11px] font-bold tracking-widest text-[#15803D] sm:text-xs">
                PAPAN PERTANDINGAN HARI INI
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-extrabold tracking-tight text-[#0B0D0F] sm:text-4xl">
                Progres & Jadwal Pertandingan
              </h2>
              <p className="mt-1 text-sm text-[#525A65]">
                Timer check-in pemain, laga berlangsung langsung, dan skor resmi akan
                tampil di sini.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="inline-flex min-h-10 items-center rounded-full border border-[#E2E6DF] bg-[#F4F5F2] px-4 py-2 text-xs font-bold text-[#0B0D0F] transition-colors hover:border-[#0B0D0F]"
              >
                Riwayat Hasil
              </button>
              <button
                type="button"
                onClick={() => onNavigate('matches')}
                className="inline-flex min-h-10 items-center rounded-full bg-[#0B0D0F] px-4 py-2 text-xs font-bold text-[#C4F135] transition-colors hover:bg-[#1C2229]"
              >
                Semua Pertandingan →
              </button>
            </div>
          </div>

          {spotlightFixtures.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-[#E2E6DF] bg-[#F4F5F2]/70 p-8 text-center">
              <h3 className="text-base font-semibold text-[#0B0D0F]">
                Belum Ada Pertandingan Terjadwal
              </h3>
              <p className="mx-auto mt-1.5 max-w-lg text-sm text-[#525A65]">
                Saat ini belum ada aktivitas pertandingan karena pendaftaran peserta baru
                dibuka. Daftar sekarang untuk mengamankan slot Anda di bagan utama.
              </p>
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  className="inline-flex min-h-11 items-center rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
                >
                  Daftar Peserta Sekarang
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {spotlightFixtures.map((match) => (
                <LiveMatchCard
                  key={match.id}
                  match={match}
                  onSelect={() => onNavigate('bracket')}
                />
              ))}
            </div>
          )}

          {/* Ringkasan Informasi Turnamen 4 Kolom */}
          <div className="mt-8 grid grid-cols-2 gap-4 border-t border-[#E2E6DF] pt-6 sm:grid-cols-4">
            <div className="rounded-2xl bg-[#F4F5F2]/80 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#525A65]">
                <Users className="h-4 w-4 text-[#15803D]" />
                <span>Slot Terkonfirmasi</span>
              </div>
              <p className="font-mono-tabular mt-1.5 text-2xl font-extrabold text-[#0B0D0F]">
                {confirmedCount} / {config.maxParticipants}
              </p>
              <p className="mt-0.5 text-xs text-[#525A65]">
                {pendingCount} menunggu verifikasi
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4F5F2]/80 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#525A65]">
                <Trophy className="h-4 w-4 text-[#0B0D0F]" />
                <span>Format Kompetisi</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#0B0D0F]">Sistem Gugur</p>
              <p className="mt-0.5 text-xs text-[#525A65]">
                Single Elimination · Auto BYE
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4F5F2]/80 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#525A65]">
                <ShieldCheck className="h-4 w-4 text-[#15803D]" />
                <span>Biaya Pendaftaran</span>
              </div>
              <p className="font-mono-tabular mt-1.5 text-2xl font-extrabold text-[#0B0D0F]">
                {formatIdr(config.entryFeeIdr)}
              </p>
              <p className="mt-0.5 text-xs text-[#525A65]">
                Per peserta · Verifikasi resmi
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4F5F2]/80 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#525A65]">
                <Calendar className="h-4 w-4 text-[#0B0D0F]" />
                <span>Jadwal & Lokasi</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#0B0D0F]">
                {TOURNAMENT_VENUE.shortDateLabel}
              </p>
              <p className="mt-0.5 text-xs text-[#525A65]">
                Offline · {TOURNAMENT_VENUE.name}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3B: Venue Ruang Gaming & Embed Google Maps */}
      <section
        id="venue-maps"
        className="mx-auto mt-12 max-w-7xl scroll-mt-24 px-4 sm:px-6 lg:px-8"
      >
        <div className="grid gap-8 rounded-3xl border border-[#E2E6DF] bg-white p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
          <div className="flex flex-col gap-5 lg:col-span-5">
            <div>
              <p className="text-xs font-bold tracking-widest text-[#15803D]">
                LOKASI VENUE OFFLINE · GOOGLE MAPS
              </p>
              <h2 className="font-display mt-2 text-3xl font-extrabold tracking-tight text-[#0B0D0F] sm:text-4xl">
                {TOURNAMENT_VENUE.name}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#525A65]">
                Seluruh pertandingan diselenggarakan secara langsung di{' '}
                <strong className="text-[#0B0D0F]">
                  {TOURNAMENT_VENUE.placeName}
                </strong>
                . Pastikan Anda hadir tepat waktu sesuai jadwal check-in panitia.
              </p>
            </div>

            <dl className="divide-y divide-[#E2E6DF] border-y border-[#E2E6DF] text-sm">
              <div className="flex items-start justify-between gap-4 py-3.5">
                <dt className="flex items-center gap-2 text-[#525A65]">
                  <Calendar className="h-4 w-4 shrink-0 text-[#15803D]" />
                  <span>Hari & Tanggal</span>
                </dt>
                <dd className="text-right font-bold text-[#0B0D0F]">
                  {officialScheduleLabel}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-3.5">
                <dt className="flex items-center gap-2 text-[#525A65]">
                  <MapPin className="h-4 w-4 shrink-0 text-[#15803D]" />
                  <span>Lokasi Venue</span>
                </dt>
                <dd className="text-right font-semibold text-[#0B0D0F]">
                  {TOURNAMENT_VENUE.placeName}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-3.5">
                <dt className="flex items-center gap-2 text-[#525A65]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#15803D]" />
                  <span>Biaya Masuk</span>
                </dt>
                <dd className="font-mono-tabular text-right font-extrabold text-[#15803D]">
                  {formatIdr(config.entryFeeIdr)}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#C4F135] px-6 py-2.5 text-sm font-bold text-[#0B0D0F] transition-colors hover:bg-[#B5E322]"
              >
                <span>Daftar Sekarang · {formatIdr(config.entryFeeIdr)}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rules')}
                className="inline-flex min-h-11 items-center rounded-full border border-[#0B0D0F] bg-white px-5 py-2.5 text-sm font-semibold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white"
              >
                Peraturan Venue
              </button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-[#E2E6DF] bg-[#F4F5F2]">
              <iframe
                src={TOURNAMENT_VENUE.mapsEmbedUrl}
                title="Peta Lokasi Venue Ruang Gaming - Rental PS 5 Ruang Gaming n Co"
                className="block h-[340px] w-full border-0 sm:h-[450px]"
                allowFullScreen
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Seksi Trofi & Ringkasan Peraturan */}
      <section className="mx-auto mt-12 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 rounded-3xl border border-[#E2E6DF] bg-white p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl bg-[#0B0D0F]">
              <img
                src={TROPHY_CREST_IMAGE}
                alt="Trofi Juara Efootball Tournament By Ruang Gaming"
                referrerPolicy="no-referrer"
                className="aspect-square w-full object-cover"
              />
            </div>
          </div>

          <div className="flex flex-col gap-6 lg:col-span-7">
            <div>
              <p className="text-xs font-bold tracking-widest text-[#15803D]">
                MENUJU GRAND FINAL
              </p>
              <h2 className="font-display mt-2 text-3xl font-extrabold tracking-tight text-[#0B0D0F] sm:text-4xl">
                Satu Bagan. Satu Juara Sejati.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#525A65] sm:text-base">
                Setiap peserta yang telah dikonfirmasi akan masuk ke bagan sistem gugur
                secara transparan. Waktu check-in, persiapan laga, babak tambahan, dan
                adu penalti dipantau langsung oleh panitia Ruang Gaming.
              </p>
            </div>

            <div className="divide-y divide-[#E2E6DF] border-y border-[#E2E6DF]">
              {config.rules.slice(0, 3).map((rule) => (
                <div key={rule.id} className="py-4">
                  <h3 className="text-sm font-bold text-[#0B0D0F]">{rule.title}</h3>
                  <p className="mt-1 text-sm text-[#525A65]">{rule.detail}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3.5">
              <button
                type="button"
                onClick={() => onNavigate('rules')}
                className="inline-flex min-h-11 items-center rounded-full border border-[#0B0D0F] bg-white px-5 py-2.5 text-sm font-semibold text-[#0B0D0F] transition-colors hover:bg-[#0B0D0F] hover:text-white"
              >
                Baca Semua Peraturan Turnamen
              </button>
              <button
                type="button"
                onClick={() => onNavigate('champion')}
                className="inline-flex min-h-11 items-center rounded-full bg-[#0B0D0F] px-5 py-2.5 text-sm font-bold text-[#C4F135] transition-colors hover:bg-[#1C2229]"
              >
                Lihat Halaman Juara
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
