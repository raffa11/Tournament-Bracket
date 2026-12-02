-- ============================================================================
-- EFOOTBALL TOURNAMENT BY RUANG GAMING
-- Phase 10: Fix Anonymous/Cross-Device Registration Upload, Public Roster Visibility & Realtime
-- ============================================================================

-- 1. Ensure anonymous & authenticated roles have basic table privileges (RLS still enforces row rules)
grant select, insert on public.participants to anon, authenticated;
grant select, insert on public.payments to anon, authenticated;
grant select on public.public_participants_view to anon, authenticated;

-- Ensure public_participants_view runs with view-owner privileges on Postgres 15+
-- so public devices can read non-PII roster rows even though participants SELECT is admin-only.
do $$
begin
  execute 'alter view if exists public.public_participants_view set (security_invoker = false)';
exception
  when others then
    null;
end
$$;

-- 2. Fix payments_public_insert_pending RLS policy:
--    Previously failed for anon/external devices because the EXISTS check queried
--    public.participants directly under anon RLS (which denies SELECT).
create or replace function public.is_pending_participant_registration(
  p_participant_id uuid,
  p_tournament_id uuid,
  p_registration_id text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.participants p
    where p.id = p_participant_id
      and p.tournament_id = p_tournament_id
      and p.registration_id = p_registration_id
      and p.status = 'Pending'
  );
$$;

revoke all on function public.is_pending_participant_registration(uuid, uuid, text) from public;
grant execute on function public.is_pending_participant_registration(uuid, uuid, text) to anon, authenticated;

drop policy if exists "payments_public_insert_pending" on public.payments;
create policy "payments_public_insert_pending" on public.payments
  for insert
  to anon, authenticated
  with check (
    status = 'Pending'
    and provider = 'manual'
    and payment_method in ('gopay', 'qris')
    and proof_storage_path is not null
    and length(trim(proof_storage_path)) > 0
    and public.is_pending_participant_registration(participant_id, tournament_id, registration_id)
  );

-- 3. Public non-PII roster RPC (works reliably for all devices without exposing email/WhatsApp)
create or replace function public.get_public_participants(
  p_tournament_id uuid
)
returns table (
  id uuid,
  tournament_id uuid,
  registration_id text,
  full_name text,
  efootball_username text,
  club_name text,
  seed integer,
  status text,
  eliminated boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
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
  where p.tournament_id = p_tournament_id
    and (
      p.status in ('Pending', 'Confirmed')
      or exists (
        select 1
        from public.match_participants mp
        join public.matches m on m.id = mp.match_id
        where m.tournament_id = p_tournament_id
          and mp.participant_id = p.id
      )
    )
  order by p.created_at desc;
$$;

revoke all on function public.get_public_participants(uuid) from public;
grant execute on function public.get_public_participants(uuid) to anon, authenticated;

-- 4. Atomic public registration RPC:
--    Inserts participant + registration + payment proof metadata in a single transaction
--    so external devices never leave half-saved participants without payment proofs.
create or replace function public.submit_public_registration(
  p_tournament_id uuid,
  p_full_name text,
  p_efootball_username text,
  p_whatsapp_number text,
  p_email text,
  p_club_name text default null,
  p_agreed_to_rules boolean default true,
  p_payment_method text default 'gopay',
  p_payer_account_name text default null,
  p_proof_storage_path text default null,
  p_proof_file_name text default null,
  p_proof_mime_type text default null,
  p_proof_file_size integer default null
)
returns table (
  out_participant_id uuid,
  out_payment_id uuid,
  out_registration_id text,
  out_full_name text,
  out_efootball_username text,
  out_club_name text,
  out_seed integer,
  out_status text,
  out_eliminated boolean,
  out_created_at timestamptz,
  out_amount_idr integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_participants integer;
  v_entry_fee integer;
  v_registration_open boolean;
  v_confirmed_count integer;
  v_next_seq integer;
  v_reg_id text;
  v_attempt integer := 0;
  v_participant public.participants%rowtype;
  v_payment_id uuid;
  v_clean_name text := trim(coalesce(p_full_name, ''));
  v_clean_user text := trim(coalesce(p_efootball_username, ''));
  v_clean_wa text := trim(coalesce(p_whatsapp_number, ''));
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_clean_club text := nullif(trim(coalesce(p_club_name, '')), '');
  v_clean_payer text := nullif(trim(coalesce(p_payer_account_name, '')), '');
  v_clean_path text := trim(coalesce(p_proof_storage_path, ''));
begin
  if p_agreed_to_rules is distinct from true then
    raise exception 'Anda wajib menyetujui peraturan turnamen.' using errcode = '42501';
  end if;

  if length(v_clean_name) < 3 or length(v_clean_user) < 3 or length(v_clean_wa) < 9 or length(v_clean_email) < 5 then
    raise exception 'Data diri peserta belum lengkap atau tidak valid.' using errcode = '22023';
  end if;

  if p_payment_method not in ('gopay', 'qris') then
    raise exception 'Metode pembayaran tidak valid.' using errcode = '22023';
  end if;

  if v_clean_path not like 'registrations/%' then
    raise exception 'Path file bukti pembayaran tidak valid.' using errcode = '22023';
  end if;

  if p_proof_file_size is null or p_proof_file_size <= 0 or p_proof_file_size > 5242880 then
    raise exception 'Ukuran file bukti pembayaran harus antara 1 byte hingga 5 MB.' using errcode = '22023';
  end if;

  select
    t.max_participants,
    case
      when t.entry_fee_idr is null or t.entry_fee_idr = 50000 then 30000
      else greatest(0, t.entry_fee_idr)
    end,
    coalesce(ts.registration_open, true)
  into v_max_participants, v_entry_fee, v_registration_open
  from public.tournaments t
  left join public.tournament_settings ts on ts.tournament_id = t.id
  where t.id = p_tournament_id
    and t.is_public = true;

  if not found then
    raise exception 'Data turnamen tidak ditemukan.' using errcode = 'P0002';
  end if;

  if v_registration_open is false then
    raise exception 'Pendaftaran peserta saat ini sedang ditutup oleh panitia.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_tournament_id::text));

  select count(*)
  into v_confirmed_count
  from public.participants p
  where p.tournament_id = p_tournament_id
    and p.status = 'Confirmed';

  if v_confirmed_count >= coalesce(v_max_participants, 16) then
    raise exception 'Kapasitas peserta terkonfirmasi sudah penuh.' using errcode = 'P0001';
  end if;

  select coalesce(max(
    case
      when p.registration_id ~ '^REG-RG26-[0-9]+$'
      then substring(p.registration_id from 'REG-RG26-([0-9]+)$')::integer
      else 0
    end
  ), 0)
  into v_next_seq
  from public.participants p
  where p.tournament_id = p_tournament_id;

  v_next_seq := greatest(
    v_next_seq,
    (select count(*)::integer from public.participants p where p.tournament_id = p_tournament_id)
  );

  loop
    v_attempt := v_attempt + 1;
    v_reg_id := 'REG-RG26-' || lpad((v_next_seq + v_attempt)::text, 4, '0');
    exit when not exists (
      select 1 from public.participants p where p.registration_id = v_reg_id
    ) or v_attempt >= 25;
  end loop;

  if exists (select 1 from public.participants p where p.registration_id = v_reg_id) then
    v_reg_id := 'REG-RG26-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  end if;

  insert into public.participants (
    tournament_id,
    registration_id,
    full_name,
    efootball_username,
    whatsapp_number,
    email,
    club_name,
    status,
    seed,
    eliminated,
    agreed_to_rules
  )
  values (
    p_tournament_id,
    v_reg_id,
    v_clean_name,
    v_clean_user,
    v_clean_wa,
    v_clean_email,
    v_clean_club,
    'Pending',
    null,
    false,
    true
  )
  returning * into v_participant;

  insert into public.registrations (
    tournament_id,
    participant_id,
    registration_code,
    status
  )
  values (
    p_tournament_id,
    v_participant.id,
    v_participant.registration_id,
    'Pending'
  )
  on conflict (participant_id) do nothing;

  insert into public.payments (
    tournament_id,
    participant_id,
    registration_id,
    provider,
    payment_method,
    amount_idr,
    status,
    payer_account_name,
    proof_storage_path,
    proof_file_name,
    proof_mime_type,
    proof_file_size
  )
  values (
    p_tournament_id,
    v_participant.id,
    v_participant.registration_id,
    'manual',
    p_payment_method,
    v_entry_fee,
    'Pending',
    v_clean_payer,
    v_clean_path,
    left(coalesce(p_proof_file_name, 'bukti-pembayaran'), 140),
    p_proof_mime_type,
    p_proof_file_size
  )
  returning id into v_payment_id;

  return query
  select
    v_participant.id,
    v_payment_id,
    v_participant.registration_id,
    v_participant.full_name,
    v_participant.efootball_username,
    coalesce(v_participant.club_name, 'Independen'),
    v_participant.seed,
    v_participant.status,
    v_participant.eliminated,
    v_participant.created_at,
    v_entry_fee;
end;
$$;

revoke all on function public.submit_public_registration(
  uuid, text, text, text, text, text, boolean, text, text, text, text, text, integer
) from public;
grant execute on function public.submit_public_registration(
  uuid, text, text, text, text, text, boolean, text, text, text, text, text, integer
) to anon, authenticated;

-- 5. Ensure Storage bucket and RLS policies for payment-proofs are intact
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "payment_proofs_public_upload" on storage.objects;
create policy "payment_proofs_public_upload" on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'payment-proofs'
    and name like 'registrations/%'
  );

drop policy if exists "payment_proofs_admin_select" on storage.objects;
create policy "payment_proofs_admin_select" on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'payment-proofs'
    and public.is_admin()
  );

drop policy if exists "payment_proofs_admin_delete" on storage.objects;
create policy "payment_proofs_admin_delete" on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'payment-proofs'
    and public.is_admin()
  );

-- 6. Add participants & payments to supabase_realtime (protected by existing admin-only SELECT RLS)
alter table if exists public.participants replica identity full;
alter table if exists public.payments replica identity full;

do $$
declare
  tbl text;
  target_tables text[] := array['participants', 'payments'];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array target_tables loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      end if;
    end loop;
  end if;
end
$$;
