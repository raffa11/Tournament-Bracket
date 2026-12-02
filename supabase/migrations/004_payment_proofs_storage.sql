-- ============================================================================
-- EFOOTBALL TOURNAMENT BY RUANG GAMING
-- Phase 9: GoPay / QRIS Payment Methods, Proof Upload Storage Bucket & Admin Review
-- ============================================================================

-- 1. Extend public.payments with payment method & proof file metadata
alter table if exists public.payments
  add column if not exists payment_method text not null default 'gopay',
  add column if not exists payer_account_name text,
  add column if not exists proof_storage_path text,
  add column if not exists proof_file_name text,
  add column if not exists proof_mime_type text,
  add column if not exists proof_file_size integer,
  add column if not exists notes text;

alter table if exists public.payments
  drop constraint if exists payments_payment_method_check;
alter table if exists public.payments
  add constraint payments_payment_method_check
  check (payment_method in ('gopay', 'qris', 'manual'));

alter table if exists public.payments
  drop constraint if exists payments_proof_file_size_check;
alter table if exists public.payments
  add constraint payments_proof_file_size_check
  check (proof_file_size is null or (proof_file_size > 0 and proof_file_size <= 5242880));

create index if not exists idx_payments_method_status
  on public.payments(tournament_id, payment_method, status);

-- 2. Allow public Pending payment proof submission tied to a valid Pending participant
--    Uses a SECURITY DEFINER helper because `public.participants` SELECT is admin-only via RLS.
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

-- 3. Private Storage bucket for uploaded payment proofs (max 5 MB, JPG/PNG/WEBP only)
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

-- 4. Storage RLS: public can upload into registrations/, only admins can view/delete proofs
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
