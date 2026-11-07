-- Live updates for nominee changes (stage portraits, voting panel) and yearbook moderation.
-- RLS still applies to realtime: anon only receives rows it is allowed to select.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.nominees, public.yearbook_entries;
  end if;
end $$;
