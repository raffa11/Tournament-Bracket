-- ============================================================================
-- EFOOTBALL TOURNAMENT BY RUANG GAMING
-- Phase 2: Initial PostgreSQL Schema, Indexes, Views & Row Level Security (RLS)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES (Admin & User Roles linked to Supabase auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'viewer'
    check (role in ('super_admin', 'admin', 'moderator', 'viewer')),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_profiles_role on public.profiles(role);

-- Helper function for RLS: verifies authenticated active admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active = true
      and p.role in ('admin', 'super_admin')
  );
$$;

-- Trigger: auto-create viewer profile on new Supabase Auth user signup
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role, is_active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'viewer',
    true
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 2. TOURNAMENTS & SETTINGS
-- ----------------------------------------------------------------------------
create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  subtitle text not null default '',
  description text not null default '',
  format text not null default 'Single Elimination'
    check (format in ('Single Elimination')),
  logo_url text,
  banner_url text,
  max_participants integer not null default 16
    check (max_participants between 2 and 128),
  entry_fee_idr integer not null default 30000
    check (entry_fee_idr >= 0),
  registration_open_at timestamptz not null default timezone('utc', now()),
  registration_close_at timestamptz not null default '2026-12-19T23:59:00+07:00'::timestamptz,
  tournament_start_at timestamptz not null default '2026-12-20T09:00:00+07:00'::timestamptz,
  timezone text not null default 'Asia/Jakarta',
  is_public boolean not null default true,
  status text not null default 'registration_open'
    check (status in ('draft', 'registration_open', 'registration_closed', 'in_progress', 'completed')),
  champion_participant_id uuid,
  rules jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_tournaments_slug on public.tournaments(slug);

create table if not exists public.tournament_settings (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null unique references public.tournaments(id) on delete cascade,
  arrival_minutes integer not null default 5 check (arrival_minutes between 1 and 60),
  preparation_minutes integer not null default 5 check (preparation_minutes between 1 and 60),
  main_match_minutes integer not null default 10 check (main_match_minutes between 1 and 60),
  first_extra_time_minutes integer not null default 3 check (first_extra_time_minutes between 1 and 30),
  second_extra_time_minutes integer not null default 3 check (second_extra_time_minutes between 1 and 30),
  penalty_prep_minutes integer not null default 1 check (penalty_prep_minutes between 1 and 15),
  transition_buffer_minutes integer not null default 2 check (transition_buffer_minutes between 0 and 30),
  registration_open boolean not null default true,
  payment_mode text not null default 'manual' check (payment_mode in ('manual', 'midtrans', 'xendit')),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 3. PARTICIPANTS, REGISTRATIONS & PAYMENTS
-- ----------------------------------------------------------------------------
create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  registration_id text not null unique,
  full_name text not null,
  efootball_username text not null,
  whatsapp_number text not null,
  email text not null,
  club_name text,
  seed integer,
  status text not null default 'Pending'
    check (status in ('Pending', 'Confirmed', 'Rejected', 'Cancelled')),
  eliminated boolean not null default false,
  agreed_to_rules boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_participants_tournament on public.participants(tournament_id);
create index if not exists idx_participants_status on public.participants(tournament_id, status);
create unique index if not exists idx_participants_unique_username
  on public.participants(tournament_id, lower(efootball_username))
  where status in ('Pending', 'Confirmed');
create unique index if not exists idx_participants_unique_email
  on public.participants(tournament_id, lower(email))
  where status in ('Pending', 'Confirmed');

alter table public.tournaments
  drop constraint if exists fk_tournaments_champion_participant;
alter table public.tournaments
  add constraint fk_tournaments_champion_participant
  foreign key (champion_participant_id) references public.participants(id) on delete set null;

-- Public-safe view stripping private contact PII (email, whatsapp_number)
create or replace view public.public_participants_view as
select
  p.id,
  p.tournament_id,
  p.registration_id,
  p.full_name,
  p.efootball_username,
  coalesce(p.club_name, 'Independen') as club_name,
  p.seed,
  p.status,
  p.eliminated,
  p.created_at
from public.participants p
where p.status in ('Pending', 'Confirmed');

grant select on public.public_participants_view to anon, authenticated;

create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  participant_id uuid not null unique references public.participants(id) on delete cascade,
  registration_code text not null unique,
  status text not null default 'Pending'
    check (status in ('Pending', 'Confirmed', 'Rejected', 'Cancelled')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  notes text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_registrations_tournament on public.registrations(tournament_id, status);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  registration_id text not null,
  provider text not null default 'manual' check (provider in ('manual', 'midtrans', 'xendit')),
  external_reference text,
  amount_idr integer not null default 0 check (amount_idr >= 0),
  status text not null default 'Pending'
    check (status in ('Pending', 'Verified', 'Manual', 'Failed', 'Expired', 'Refunded')),
  paid_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_payments_tournament on public.payments(tournament_id, status);

-- ----------------------------------------------------------------------------
-- 4. ROUNDS, MATCHES, MATCH PARTICIPANTS, RESULTS & TIMERS
-- ----------------------------------------------------------------------------
create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round_index integer not null check (round_index >= 0),
  round_name text not null,
  match_count integer not null check (match_count >= 1),
  created_at timestamptz not null default timezone('utc', now()),
  unique (tournament_id, round_index)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  match_code text not null,
  match_number integer not null,
  slot_index integer not null,
  status text not null default 'Upcoming'
    check (status in ('Upcoming', 'Waiting', 'Preparation', 'Live', 'AwaitingResult', 'Completed', 'Bye')),
  is_bye boolean not null default false,
  scheduled_at timestamptz,
  next_match_id uuid references public.matches(id) on delete set null,
  next_match_slot text check (next_match_slot in ('A', 'B')),
  winner_participant_id uuid references public.participants(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (tournament_id, match_number)
);

create index if not exists idx_matches_tournament_round on public.matches(tournament_id, round_id);
create index if not exists idx_matches_status on public.matches(tournament_id, status);

create table if not exists public.match_participants (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  participant_id uuid references public.participants(id) on delete set null,
  slot text not null check (slot in ('A', 'B')),
  is_bye boolean not null default false,
  arrival_state text not null default 'Not Arrived'
    check (arrival_state in ('Not Arrived', 'Arrived', 'Ready')),
  checked_in_at timestamptz,
  unique (match_id, slot)
);

create index if not exists idx_match_participants_participant on public.match_participants(participant_id);

create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null unique references public.matches(id) on delete cascade,
  score_a integer not null default 0 check (score_a >= 0),
  score_b integer not null default 0 check (score_b >= 0),
  extra_time_a integer check (extra_time_a >= 0),
  extra_time_b integer check (extra_time_b >= 0),
  penalty_a integer check (penalty_a >= 0),
  penalty_b integer check (penalty_b >= 0),
  winner_participant_id uuid not null references public.participants(id) on delete restrict,
  is_walkover boolean not null default false,
  notes text,
  confirmed_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.match_timers (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null unique references public.matches(id) on delete cascade,
  stage text not null default 'Player Arrival'
    check (stage in (
      'Player Arrival',
      'Match Preparation',
      'Main Match',
      'First Extra Time',
      'Second Extra Time',
      'Penalty Preparation',
      'Match Transition'
    )),
  duration_seconds integer not null check (duration_seconds >= 0),
  remaining_seconds integer not null check (remaining_seconds >= 0),
  status text not null default 'idle'
    check (status in ('idle', 'running', 'paused', 'expired')),
  started_at timestamptz,
  paused_at timestamptz,
  ends_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 5. ACTIVITY AUDIT LOGS
-- ----------------------------------------------------------------------------
create table if not exists public.tournament_activity_logs (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_label text not null default 'System',
  category text not null
    check (category in ('Registration', 'Bracket', 'Match', 'Timer', 'Payment', 'Settings', 'Auth')),
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_activity_logs_tournament_created
  on public.tournament_activity_logs(tournament_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 6. UPDATED_AT TIMESTAMP TRIGGERS
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_tournaments_updated_at on public.tournaments;
create trigger trg_tournaments_updated_at before update on public.tournaments
  for each row execute function public.set_updated_at();

drop trigger if exists trg_tournament_settings_updated_at on public.tournament_settings;
create trigger trg_tournament_settings_updated_at before update on public.tournament_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_participants_updated_at on public.participants;
create trigger trg_participants_updated_at before update on public.participants
  for each row execute function public.set_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

drop trigger if exists trg_matches_updated_at on public.matches;
create trigger trg_matches_updated_at before update on public.matches
  for each row execute function public.set_updated_at();

drop trigger if exists trg_match_timers_updated_at on public.match_timers;
create trigger trg_match_timers_updated_at before update on public.match_timers
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_settings enable row level security;
alter table public.participants enable row level security;
alter table public.registrations enable row level security;
alter table public.payments enable row level security;
alter table public.rounds enable row level security;
alter table public.matches enable row level security;
alter table public.match_participants enable row level security;
alter table public.match_results enable row level security;
alter table public.match_timers enable row level security;
alter table public.tournament_activity_logs enable row level security;

-- PROFILES: users can read own profile; admins can read/update all
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all" on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- TOURNAMENTS & SETTINGS: public read when is_public = true; admin full write
drop policy if exists "tournaments_public_read" on public.tournaments;
create policy "tournaments_public_read" on public.tournaments
  for select using (is_public = true or public.is_admin());

drop policy if exists "tournaments_admin_all" on public.tournaments;
create policy "tournaments_admin_all" on public.tournaments
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "tournament_settings_public_read" on public.tournament_settings;
create policy "tournament_settings_public_read" on public.tournament_settings
  for select using (
    exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and (t.is_public = true or public.is_admin())
    )
  );

drop policy if exists "tournament_settings_admin_all" on public.tournament_settings;
create policy "tournament_settings_admin_all" on public.tournament_settings
  for all using (public.is_admin()) with check (public.is_admin());

-- PARTICIPANTS: contains PII (email, whatsapp_number), so SELECT is admin-only!
-- Public users read public_participants_view instead. Public can INSERT pending registration.
drop policy if exists "participants_admin_select" on public.participants;
create policy "participants_admin_select" on public.participants
  for select using (public.is_admin());

drop policy if exists "participants_public_insert_pending" on public.participants;
create policy "participants_public_insert_pending" on public.participants
  for insert with check (
    status = 'Pending'
    and eliminated = false
    and seed is null
    and agreed_to_rules = true
  );

drop policy if exists "participants_admin_update_delete" on public.participants;
create policy "participants_admin_update_delete" on public.participants
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "participants_admin_delete" on public.participants;
create policy "participants_admin_delete" on public.participants
  for delete using (public.is_admin());

-- REGISTRATIONS & PAYMENTS: admin-only read/write (registration records inserted via admin or Edge/API)
drop policy if exists "registrations_admin_all" on public.registrations;
create policy "registrations_admin_all" on public.registrations
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "payments_admin_all" on public.payments;
create policy "payments_admin_all" on public.payments
  for all using (public.is_admin()) with check (public.is_admin());

-- BRACKET, ROUNDS, MATCHES, MATCH_PARTICIPANTS, RESULTS, TIMERS: public read-only, admin write
drop policy if exists "rounds_public_read" on public.rounds;
create policy "rounds_public_read" on public.rounds for select using (true);
drop policy if exists "rounds_admin_all" on public.rounds;
create policy "rounds_admin_all" on public.rounds
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "matches_public_read" on public.matches;
create policy "matches_public_read" on public.matches for select using (true);
drop policy if exists "matches_admin_all" on public.matches;
create policy "matches_admin_all" on public.matches
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "match_participants_public_read" on public.match_participants;
create policy "match_participants_public_read" on public.match_participants for select using (true);
drop policy if exists "match_participants_admin_all" on public.match_participants;
create policy "match_participants_admin_all" on public.match_participants
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "match_results_public_read" on public.match_results;
create policy "match_results_public_read" on public.match_results for select using (true);
drop policy if exists "match_results_admin_all" on public.match_results;
create policy "match_results_admin_all" on public.match_results
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "match_timers_public_read" on public.match_timers;
create policy "match_timers_public_read" on public.match_timers for select using (true);
drop policy if exists "match_timers_admin_all" on public.match_timers;
create policy "match_timers_admin_all" on public.match_timers
  for all using (public.is_admin()) with check (public.is_admin());

-- ACTIVITY LOGS: admin-only read and insert
drop policy if exists "activity_logs_admin_all" on public.tournament_activity_logs;
create policy "activity_logs_admin_all" on public.tournament_activity_logs
  for all using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 8. SEED INITIAL TOURNAMENT CONFIG (NO DUMMY PARTICIPANTS / NO DUMMY MATCHES)
-- ----------------------------------------------------------------------------
insert into public.tournaments (
  slug,
  name,
  subtitle,
  description,
  format,
  max_participants,
  entry_fee_idr,
  tournament_start_at,
  timezone,
  is_public,
  status,
  rules
)
values (
  'efootball-ruang-gaming',
  'Efootball Tournament By Ruang Gaming',
  'Kompetisi eFootball Sistem Gugur Resmi',
  'Turnamen 1v1 eFootball resmi yang diselenggarakan secara offline di Venue Ruang Gaming pada Minggu, 20 Desember 2026. Menggunakan format sistem gugur (Single Elimination) dengan timer manajemen pertandingan terpantau dan pembaruan bagan langsung.',
  'Single Elimination',
  16,
  30000,
  '2026-12-20T09:00:00+07:00'::timestamptz,
  'Asia/Jakarta',
  true,
  'registration_open',
  '[
    {"id":"rule-1","title":"01. Format Sistem Gugur (Single Elimination)","detail":"Seluruh pertandingan menggunakan sistem gugur satu leg (Knockout). Satu kali kekalahan berarti langsung tereliminasi dari turnamen, dan peserta yang mendapat slot BYE otomatis melaju ke babak berikutnya."},
    {"id":"rule-2","title":"02. Keabsahan Akun & Identitas Peserta","detail":"Peserta wajib bertanding menggunakan username eFootball yang terdaftar dan telah diverifikasi admin. Dilarang keras menggunakan jasa joki, akun milik orang lain, atau mengganti akun di tengah turnamen."},
    {"id":"rule-3","title":"03. Batas Waktu Kehadiran & Check-In (5 Menit)","detail":"Kedua pemain wajib melakukan konfirmasi kehadiran dalam batas waktu 5 menit setelah jadwal pertandingan dimulai. Pemain yang tidak hadir melewati batas waktu dapat dinyatakan kalah Walkover (WO) oleh admin."},
    {"id":"rule-4","title":"04. Pengaturan Pertandingan Dalam Game","detail":"Durasi pertandingan: 10 menit. Kecepatan permainan: Normal. Cedera (Injuries): Off. Pergantian pemain maksimal 5 pemain dalam 3 kesempatan jeda. Pengaturan wajib disepakati sesuai ketentuan room match panitia."},
    {"id":"rule-5","title":"05. Perpanjangan Waktu & Adu Penalti","detail":"Apabila pertandingan berakhir imbang pada waktu normal, laga dilanjutkan ke babak perpanjangan waktu (Extra Time) dan adu penalti (Penalty Shootout) jika masih imbang hingga pemenang ditentukan."},
    {"id":"rule-6","title":"06. Koneksi, Gangguan Jaringan & Disconnect","detail":"Setiap peserta bertanggung jawab atas kestabilan koneksi internet masing-masing. Jika terjadi disconnect sebelum gol tercipta atau gangguan teknis berat, rematch hanya dapat dilakukan atas instruksi resmi admin."},
    {"id":"rule-7","title":"07. Pelaporan Skor & Bukti Screenshot","detail":"Timer di website merupakan pengatur jadwal eksternal dan tidak terhubung ke mesin game eFootball. Pemain wajib menyimpan bukti screenshot hasil akhir pertandingan untuk diverifikasi dan disahkan admin."},
    {"id":"rule-8","title":"08. Sportivitas & Keputusan Panitia","detail":"Dilarang keras melakukan jeda permainan (pause) secara sengaja saat situasi berbahaya, membuang waktu secara tidak sportif, atau melontarkan kata-kata kasar/SARA. Keputusan panitia Ruang Gaming bersifat mutlak."}
  ]'::jsonb
)
on conflict (slug) do nothing;

insert into public.tournament_settings (tournament_id)
select id from public.tournaments where slug = 'efootball-ruang-gaming'
on conflict (tournament_id) do nothing;
