-- Background music for the whole site, managed by organizers.
-- The organizer uploads a file they have the rights to (or links a licensed track).
alter table public.event_state
  add column if not exists background_music_url text,
  add column if not exists background_music_title text,
  add column if not exists background_music_enabled boolean not null default false;

-- Public bucket: anyone visiting the site can stream the track. Only organizers may write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('background-music', 'background-music', true, 15728640,
        array['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/webm', 'audio/wav'])
on conflict (id) do nothing;

create policy "organizers upload background music" on storage.objects for insert to authenticated
  with check (bucket_id = 'background-music' and public.is_organizer());
create policy "organizers replace background music" on storage.objects for update to authenticated
  using (bucket_id = 'background-music' and public.is_organizer());
create policy "organizers delete background music" on storage.objects for delete to authenticated
  using (bucket_id = 'background-music' and public.is_organizer());
