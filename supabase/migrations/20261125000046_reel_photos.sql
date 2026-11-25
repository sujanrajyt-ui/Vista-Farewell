-- The Last Rewind's scroll reel (film strip and Polaroids) shows batch photos that organizers
-- upload here (Control room -> Reel photos), up to 70, instead of files baked into that site.
-- Like the portraits and the yearbook_by_usn feed, nothing is readable by guests until the
-- yearbook is opened (event_state.yearbook_open): the feed returns no rows and the photo files
-- can't be signed while it is shut. Organizers can always see, add, reorder and delete them.

create table public.reel_photos (
  id uuid primary key default gen_random_uuid(),
  photo_path text not null unique,       -- object name in the 'reel' bucket, 'full/<uuid>.jpg'
  thumb_path text not null unique,       -- 'thumb/<uuid>.jpg'
  caption text not null default '' check (char_length(caption) <= 80),
  position int not null,
  width int check (width > 0),
  height int check (height > 0),
  created_at timestamptz default now(),
  check (photo_path ~ '^full/[0-9a-f\-]{36}\.jpg$'),
  check (thumb_path ~ '^thumb/[0-9a-f\-]{36}\.jpg$')
);
create index reel_photos_position on public.reel_photos (position);

alter table public.reel_photos enable row level security;
create policy "organizers manage reel photos" on public.reel_photos
  for all to authenticated using (public.is_organizer()) with check (public.is_organizer());
grant select, insert, update, delete on public.reel_photos to authenticated;

-- At most 70 photos, enforced here (not only in the admin page). The lock makes two organizers
-- uploading at the same moment queue up, so they can't both slip in the 70th. A new photo goes
-- to the end of the reel unless a position is given.
create function private.reel_photos_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.reel_photos'));
  if (select count(*) from public.reel_photos) >= 70 then
    raise exception 'REEL_FULL' using errcode = 'check_violation',
      detail = 'The reel holds at most 70 photos.';
  end if;
  if new.position is null then
    select coalesce(max(position), 0) + 1 into new.position from public.reel_photos;
  end if;
  return new;
end $$;
revoke all on function private.reel_photos_limit() from public, anon, authenticated;

create trigger reel_photos_limit before insert on public.reel_photos
  for each row execute function private.reel_photos_limit();

-- Reordering: the admin page sends every id in the new order and they're numbered 1..n in one go.
create function public.reel_reorder(p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  perform private.require_organizer();
  update public.reel_photos r set position = o.n
    from unnest(p_ids) with ordinality as o(id, n)
   where r.id = o.id;
end $$;
revoke execute on function public.reel_reorder(uuid[]) from public, anon;
grant execute on function public.reel_reorder(uuid[]) to authenticated;

-- What The Last Rewind reads (anon key): nothing at all while the yearbook is sealed.
create view public.reel_feed with (security_invoker = false) as
  select r.photo_path, r.thumb_path, r.caption, r.position, r.width, r.height
    from public.reel_photos r
   where (select e.yearbook_open from public.event_state e where e.id = 1)
   order by r.position, r.created_at;
grant select on public.reel_feed to anon, authenticated;

-- ─── Storage ─────────────────────────────────────────────────────────────────
-- Private bucket: files are reached only through signed links (POST /storage/v1/object/sign/reel).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reel', 'reel', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

create policy "organizers upload reel" on storage.objects for insert to authenticated
  with check (bucket_id = 'reel' and public.is_organizer() and name ~ '^(full|thumb)/[0-9a-f\-]{36}\.jpg$');
create policy "organizers delete reel" on storage.objects for delete to authenticated
  using (bucket_id = 'reel' and public.is_organizer());
-- Signing a link needs read access to the object. Guests get it only for files in the feed,
-- which is empty until the yearbook is open.
create policy "read reel when yearbook open or organizers" on storage.objects for select to anon, authenticated
  using (bucket_id = 'reel' and (
    public.is_organizer()
    or exists (select 1 from public.reel_feed f where f.photo_path = name or f.thumb_path = name)));
