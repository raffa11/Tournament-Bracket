export type RegistrationStatus = 'Pending' | 'Confirmed' | 'Rejected' | 'Cancelled';

export type MatchStatus =
  | 'Upcoming'
  | 'Waiting'
  | 'Preparation'
  | 'Live'
  | 'AwaitingResult'
  | 'Completed'
  | 'Bye';

export type TimerStage =
  | 'Player Arrival'
  | 'Match Preparation'
  | 'Main Match'
  | 'First Extra Time'
  | 'Second Extra Time'
  | 'Penalty Preparation'
  | 'Match Transition';

export type PlayerArrivalState = 'Not Arrived' | 'Arrived' | 'Ready';

export interface Participant {
  id: string;
  registrationId: string;
  fullName: string;
  efootballUsername: string;
  whatsappNumber: string;
  email: string;
  clubName?: string;
  status: RegistrationStatus;
  seed?: number;
  eliminated: boolean;
  registeredAt: string;
  paymentStatus: 'Verified' | 'Pending' | 'Manual';
  agreedToRules?: boolean;
}

export interface BracketPlayerSlot {
  participantId: string | null;
  displayName: string;
  efootballUsername: string;
  clubName?: string;
  seed?: number;
  isBye?: boolean;
  arrivalState?: PlayerArrivalState;
}

export interface BracketMatch {
  id: string;
  matchCode?: string;
  matchNumber: number;
  roundIndex: number;
  roundName: string;
  slotIndex: number;
  playerA: BracketPlayerSlot;
  playerB: BracketPlayerSlot;
  scoreA: number | null;
  scoreB: number | null;
  penaltyA?: number | null;
  penaltyB?: number | null;
  isWalkover?: boolean;
  resultNotes?: string | null;
  winnerId: string | null;
  status: MatchStatus;
  currentStage?: TimerStage;
  remainingSeconds?: number;
  timerStatus?: 'idle' | 'running' | 'paused' | 'expired';
  timerEndsAt?: string | null;
  timerDurationSeconds?: number;
  confirmedAt?: string | null;
  scheduledTime: string;
  nextMatchId: string | null;
}

export interface TimerStageConfig {
  arrivalMinutes: number;
  preparationMinutes: number;
  mainMatchMinutes: number;
  firstExtraTimeMinutes: number;
  secondExtraTimeMinutes: number;
  penaltyPrepMinutes: number;
  transitionBufferMinutes: number;
}

export interface TournamentConfig {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  format: 'Single Elimination';
  maxParticipants: number;
  entryFeeIdr: number;
  registrationOpenAt: string;
  registrationCloseAt: string;
  tournamentStartAt: string;
  timezone: string;
  isPublic: boolean;
  registrationOpen?: boolean;
  paymentMode?: 'manual' | 'midtrans' | 'xendit';
  championId: string | null;
  timers: TimerStageConfig;
  rules: {
    id: string;
    title: string;
    detail: string;
  }[];
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  category: 'Registration' | 'Bracket' | 'Match' | 'Timer' | 'Payment' | 'Settings' | 'Auth';
  action: string;
}

export type PublicPage =
  | 'home'
  | 'register'
  | 'participants'
  | 'bracket'
  | 'matches'
  | 'results'
  | 'rules'
  | 'champion';

export type AdminSection =
  | 'overview'
  | 'registrations'
  | 'bracket'
  | 'matches'
  | 'payments'
  | 'settings'
  | 'logs';

export type PaymentMethod = 'gopay' | 'qris' | 'manual';

export type PaymentProofStatus =
  | 'Pending'
  | 'Verified'
  | 'Manual'
  | 'Failed'
  | 'Expired'
  | 'Refunded';

export interface PaymentRecord {
  id: string;
  participantId: string;
  registrationId: string;
  participantName: string;
  efootballUsername: string;
  whatsappNumber?: string;
  participantStatus: RegistrationStatus;
  paymentMethod: PaymentMethod;
  provider: 'manual' | 'midtrans' | 'xendit';
  amountIdr: number;
  status: PaymentProofStatus;
  payerAccountName?: string | null;
  proofStoragePath?: string | null;
  proofFileName?: string | null;
  proofMimeType?: string | null;
  proofFileSize?: number | null;
  proofPreviewUrl?: string | null;
  notes?: string | null;
  paidAt?: string | null;
  createdAt: string;
}

export interface RegistrationFormInput {
  fullName: string;
  efootballUsername: string;
  whatsappNumber: string;
  email: string;
  clubName?: string;
  agreedToRules: boolean;
  paymentMethod?: 'gopay' | 'qris';
  payerAccountName?: string;
  paymentProofFile?: File | null;
}

export interface AdminParticipantInput {
  fullName: string;
  efootballUsername: string;
  whatsappNumber: string;
  email: string;
  clubName?: string;
  seed?: number | null;
  status: RegistrationStatus;
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof RegistrationFormInput, string>>;
}

export interface RegistrationSubmitResult {
  ok: boolean;
  participant?: Participant;
  payment?: PaymentRecord;
  fieldErrors?: ValidationResult['errors'];
  error?: string;
}

export interface AdminMutationResult {
  ok: boolean;
  error?: string;
}

export type AdminRole = 'super_admin' | 'admin' | 'moderator' | 'viewer';

export interface AdminProfile {
  id: string;
  email: string;
  fullName: string | null;
  role: AdminRole;
  isActive: boolean;
}

export type AdminAccessStatus =
  | 'loading'
  | 'unconfigured'
  | 'unauthenticated'
  | 'forbidden'
  | 'authorized';

