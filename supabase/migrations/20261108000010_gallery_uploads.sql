-- The Grand Vestibule's gallery walls frame real batch photographs.
-- Guests no longer upload (the Atelier was retired), so organizers add them directly:
-- an organizer upload goes straight to 'approved'. Nothing changes for anonymous visitors.
drop policy if exists "organizers add photos" on public.photos;
create policy "organizers add photos" on public.photos
  for insert to authenticated with check (public.is_organizer());

drop policy if exists "organizers upload gallery" on storage.objects;
create policy "organizers upload gallery" on storage.objects for insert to authenticated
  with check (bucket_id = 'memories' and public.is_organizer() and name ~ '^gallery/[0-9a-f\-]{36}(_t)?\.jpg$');
