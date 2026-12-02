import type {
  ActivityLogEntry,
  BracketMatch,
  Participant,
  TournamentConfig,
} from '../types/tournament';
import { sanitizeSafeMediaUrl } from '../utils/tournament';

export const HERO_STADIUM_IMAGE =
  '/src/assets/images/hero_esports_stadium_1796109620505.jpg';
export const DAYLIGHT_STADIUM_IMAGE =
  '/src/assets/images/hero_daylight_stadium_1796125654545.jpg';
export const TROPHY_CREST_IMAGE =
  '/src/assets/images/championship_trophy_crest_1796109622286.jpg';
export const DAYLIGHT_TROPHY_IMAGE =
  '/src/assets/images/trophy_daylight_editorial_1796125654089.jpg';

export const DEFAULT_QRIS_IMAGE_PATH =
  '/assets/aistudio/WhatsApp_Image_2026-12-02_at_18.53.11_0106f256.jpeg';

export const TOURNAMENT_PAYMENT_CHANNELS = {
  gopay: {
    id: 'gopay' as const,
    label: 'GoPay',
    phoneNumber: '083139524955',
    accountName: 'Muhammad Raffa Al Farizzi',
  },
  qris: {
    id: 'qris' as const,
    label: 'QRIS',
    merchantName: 'foerzz cuy',
    nmid: 'ID1026481050999',
    imageUrl:
      sanitizeSafeMediaUrl(import.meta.env.VITE_QRIS_IMAGE_URL || '') ||
      DEFAULT_QRIS_IMAGE_PATH,
  },
} as const;

export const TOURNAMENT_VENUE = {
  name: 'Venue Ruang Gaming',
  placeName: 'Rental PS 5 Ruang Gaming n Co',
  scheduleLabel: 'Minggu, 20 Desember 2026',
  shortDateLabel: 'Minggu, 20 Des 2026',
  mapsEmbedUrl:
    'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3965.8548565416445!2d106.83573437455733!3d-6.282803493706199!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x2e69f34b28c9a8dd%3A0x5d88b944aef9d4a8!2sRental%20PS%205%20Ruang%20Gaming%20n%20Co!5e0!3m2!1sen!2sid!4v1796209411019!5m2!1sen!2sid',
} as const;

export const INITIAL_TOURNAMENT_CONFIG: TournamentConfig = {
  id: 'efootball-ruang-gaming',
  name: 'Efootball Tournament By Ruang Gaming',
  subtitle: 'Kompetisi eFootball Sistem Gugur Resmi',
  description:
    'Turnamen 1v1 eFootball resmi yang diselenggarakan secara offline di Venue Ruang Gaming pada Minggu, 20 Desember 2026. Menggunakan format sistem gugur (Single Elimination) dengan timer manajemen pertandingan terpantau dan pembaruan bagan langsung.',
  format: 'Single Elimination',
  maxParticipants: 16,
  entryFeeIdr: 30000,
  registrationOpenAt: '2026-12-01T09:00:00+07:00',
  registrationCloseAt: '2026-12-19T23:59:00+07:00',
  tournamentStartAt: '2026-12-20T09:00:00+07:00',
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
