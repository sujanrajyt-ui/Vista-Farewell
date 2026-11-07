-- Gallery thumbnails: every upload is stored as <uuid>.jpg (1400 px) plus <uuid>_t.jpg (420 px).
-- Grids and 3D frames load the small copy; the full image loads only in the lightbox.

drop policy if exists "upload memories" on storage.objects;
create policy "upload memories" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'memories' and name ~ '^pending/[0-9a-f\-]{36}(_t)?\.(jpg|jpeg|png|webp)$');

-- A thumbnail is readable exactly when its full photo is approved.
drop policy if exists "read approved memories" on storage.objects;
create policy "read approved memories" on storage.objects for select to anon, authenticated
  using (bucket_id = 'memories' and (
    public.is_organizer() or exists (
      select 1 from public.photos p
       where p.status = 'approved'
         and (p.storage_path = name
              or regexp_replace(p.storage_path, '\.(jpg|jpeg|png|webp)$', '_t.jpg') = name))));
