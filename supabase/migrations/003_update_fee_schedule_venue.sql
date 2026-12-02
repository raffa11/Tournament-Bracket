-- ============================================================================
-- EFOOTBALL TOURNAMENT BY RUANG GAMING
-- Update entry fee to Rp 30.000 and tournament start schedule to Sunday, 20 Dec 2026
-- ============================================================================

alter table if exists public.tournaments
  alter column entry_fee_idr set default 30000;

update public.tournaments
set
  entry_fee_idr = 30000,
  registration_close_at = '2026-12-19T23:59:00+07:00'::timestamptz,
  tournament_start_at = '2026-12-20T09:00:00+07:00'::timestamptz,
  updated_at = timezone('utc', now())
where slug = 'efootball-ruang-gaming';
