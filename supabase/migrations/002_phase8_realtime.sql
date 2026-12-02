-- ============================================================================
-- EFOOTBALL TOURNAMENT BY RUANG GAMING
-- Phase 8: Supabase Realtime Publication & Server-Anchored Timer Support
-- ============================================================================

-- Enable full replica identity for realtime update/delete payloads on key tables
alter table if exists public.tournaments replica identity full;
alter table if exists public.matches replica identity full;
alter table if exists public.match_participants replica identity full;
alter table if exists public.match_results replica identity full;
alter table if exists public.match_timers replica identity full;
alter table if exists public.rounds replica identity full;
alter table if exists public.tournament_settings replica identity full;

-- Safely add tournament public tables to the supabase_realtime publication
do $$
declare
  tbl text;
  target_tables text[] := array[
    'tournaments',
    'tournament_settings',
    'rounds',
    'matches',
    'match_participants',
    'match_results',
    'match_timers'
  ];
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
