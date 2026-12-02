import type {
  ActivityLogEntry,
  BracketMatch,
  Participant,
  TournamentConfig,
} from '../types/tournament';

export const HERO_STADIUM_IMAGE =
  '/src/assets/images/hero_esports_stadium_1796109620505.jpg';
export const DAYLIGHT_STADIUM_IMAGE =
  '/src/assets/images/hero_daylight_stadium_1796125654545.jpg';
export const TROPHY_CREST_IMAGE =
  '/src/assets/images/championship_trophy_crest_1796109622286.jpg';
export const DAYLIGHT_TROPHY_IMAGE =
  '/src/assets/images/trophy_daylight_editorial_1796125654089.jpg';

export const INITIAL_TOURNAMENT_CONFIG: TournamentConfig = {
  id: 'efootball-ruang-gaming',
  name: 'Efootball Tournament By Ruang Gaming',
  subtitle: 'Kompetisi eFootball Sistem Gugur Resmi',
  description:
    'Turnamen 1v1 eFootball resmi yang diselenggarakan oleh Ruang Gaming. Menggunakan format sistem gugur (Single Elimination) dengan timer manajemen pertandingan terpantau, verifikasi peserta resmi, dan pembaruan bagan pertandingan langsung.',
  format: 'Single Elimination',
  maxParticipants: 16,
  entryFeeIdr: 50000,
  registrationOpenAt: '2026-12-01T09:00:00+07:00',
  registrationCloseAt: '2026-12-10T23:59:00+07:00',
  tournamentStartAt: '2026-12-12T19:00:00+07:00',
  timezone: 'Asia/Jakarta',
  isPublic: true,
  championId: null,
  timers: {
    arrivalMinutes: 5,
    preparationMinutes: 5,
    mainMatchMinutes: 10,
    firstExtraTimeMinutes: 3,
    secondExtraTimeMinutes: 3,
    penaltyPrepMinutes: 1,
    transitionBufferMinutes: 2,
  },
  rules: [
    {
      id: 'rule-1',
      title: '01. Format Sistem Gugur (Single Elimination)',
      detail:
        'Seluruh pertandingan menggunakan sistem gugur satu leg (Knockout). Satu kali kekalahan berarti langsung tereliminasi dari turnamen, dan peserta yang mendapat slot BYE otomatis melaju ke babak berikutnya.',
    },
    {
      id: 'rule-2',
      title: '02. Keabsahan Akun & Identitas Peserta',
      detail:
        'Peserta wajib bertanding menggunakan username eFootball yang terdaftar dan telah diverifikasi admin. Dilarang keras menggunakan jasa joki, akun milik orang lain, atau mengganti akun di tengah turnamen.',
    },
    {
      id: 'rule-3',
      title: '03. Batas Waktu Kehadiran & Check-In (5 Menit)',
      detail:
        'Kedua pemain wajib melakukan konfirmasi kehadiran dalam batas waktu 5 menit setelah jadwal pertandingan dimulai. Pemain yang tidak hadir melewati batas waktu dapat dinyatakan kalah Walkover (WO) oleh admin.',
    },
    {
      id: 'rule-4',
      title: '04. Pengaturan Pertandingan Dalam Game',
      detail:
        'Durasi pertandingan: 10 menit. Kecepatan permainan: Normal. Cedera (Injuries): Off. Pergantian pemain maksimal 5 pemain dalam 3 kesempatan jeda. Pengaturan wajib disepakati sesuai ketentuan room match panitia.',
    },
    {
      id: 'rule-5',
      title: '05. Perpanjangan Waktu & Adu Penalti',
      detail:
        'Apabila pertandingan berakhir imbang pada waktu normal, laga dilanjutkan ke babak perpanjangan waktu (Extra Time) dan adu penalti (Penalty Shootout) jika masih imbang hingga pemenang ditentukan.',
    },
    {
      id: 'rule-6',
      title: '06. Koneksi, Gangguan Jaringan & Disconnect',
      detail:
        'Setiap peserta bertanggung jawab atas kestabilan koneksi internet masing-masing. Jika terjadi disconnect sebelum gol tercipta atau gangguan teknis berat, rematch hanya dapat dilakukan atas instruksi resmi admin.',
    },
    {
      id: 'rule-7',
      title: '07. Pelaporan Skor & Bukti Screenshot',
      detail:
        'Timer di website merupakan pengatur jadwal eksternal dan tidak terhubung ke mesin game eFootball. Pemain wajib menyimpan bukti screenshot hasil akhir pertandingan untuk diverifikasi dan disahkan admin.',
    },
    {
      id: 'rule-8',
      title: '08. Sportivitas & Keputusan Panitia',
      detail:
        'Dilarang keras melakukan jeda permainan (pause) secara sengaja saat situasi berbahaya, membuang waktu secara tidak sportif, atau melontarkan kata-kata kasar/SARA. Keputusan panitia Ruang Gaming bersifat mutlak.',
    },
  ],
};

// Kosongkan data awal peserta, bracket, dan log aktivitas sesuai permintaan Phase 1
export const INITIAL_PARTICIPANTS: Participant[] = [];

export const INITIAL_BRACKET_MATCHES: BracketMatch[] = [];

export const INITIAL_ACTIVITY_LOGS: ActivityLogEntry[] = [];
