-- 29: private notes addressed by name, and Farewell Bingo.

-- ── Private notes: find the recipient by name instead of their guest code ──────────────────────
-- Searching needs the searcher's own guest token (so the guest list can't be scraped) and never
-- returns the searcher. Sending stays exactly as anonymous as before: it carries no identity and
-- stores only the recipient and the note.
create or replace function public.note_recipients(p_token text, p_query text)
returns table (id uuid, name text, department text)
language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  q text := btrim(regexp_replace(coalesce(p_query, ''), '[%_\\]', '', 'g'));
begin
  perform private.bump_bucket('nsearch:' || g.id::text, 200, interval '10 minutes');
  if char_length(q) < 2 then return; end if;
  return query
    select x.id, x.full_name, x.department
      from public.guests x
     where x.id <> g.id and x.full_name ilike '%' || q || '%'
     order by (lower(x.full_name) like lower(q) || '%') desc, x.full_name
     limit 8;
end $$;

create or replace function public.send_appreciation_to(p_recipient uuid, p_body text)
returns json language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.rate_limit('appreciation', private.caller_fingerprint(), 10, interval '10 minutes');
  if not exists (select 1 from public.guests where id = p_recipient) then
    raise exception 'GUEST_NOT_FOUND' using errcode = 'P0001';
  end if;
  p_body := btrim(coalesce(p_body, ''));
  if char_length(p_body) not between 1 and 600 then raise exception 'BODY_INVALID' using errcode = 'P0001'; end if;
  insert into public.appreciations (recipient_id, body) values (p_recipient, p_body);
  return json_build_object('sent', true);
end $$;

-- ── Short-lived links to any private storage object (sign_portrait, for any bucket) ───────────
create or replace function private.sign_object(p_bucket text, p_path text, p_seconds int default 3600)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_secret text := (select value from private.secrets where name = 'jwt_secret');
  v_base text := 'https://waltz-api.baddieai.cloud';
  v_data text;
  v_now int := extract(epoch from now())::int;
begin
  if p_path is null or v_secret is null then return null; end if;
  v_data := private.b64url(convert_to('{"alg":"HS256","typ":"JWT"}', 'utf8')) || '.' ||
            private.b64url(convert_to(json_build_object('url', p_bucket || '/' || p_path, 'iat', v_now, 'exp', v_now + p_seconds)::text, 'utf8'));
  return v_base || '/storage/v1/object/sign/' || p_bucket || '/' || p_path || '?token=' || v_data || '.' ||
         private.b64url(extensions.hmac(convert_to(v_data, 'utf8'), convert_to(v_secret, 'utf8'), 'sha256'));
end $$;

-- ── Farewell Bingo ───────────────────────────────────────────────────────────────────────────
-- A 5x5 card of things to do before leaving college; each square is ticked with a photo. Square
-- 12 (the centre) is free. Five in a row (row, column or diagonal) is a bingo; all 25 a full card.
-- Photos are private: only the guest (and organisers) see them, through short-lived links.
create table if not exists private.bingo_tasks (
  pos int primary key check (pos between 0 and 24),
  label text not null
);
create table if not exists private.bingo_marks (
  guest_id uuid not null references public.guests(id) on delete cascade,
  pos int not null check (pos between 0 and 24 and pos <> 12),
  photo_path text not null,
  created_at timestamptz not null default now(),
  primary key (guest_id, pos)
);
create index if not exists bingo_marks_recent on private.bingo_marks (created_at desc);
create table if not exists private.bingo_wins (
  guest_id uuid primary key references public.guests(id) on delete cascade,
  first_bingo_at timestamptz,
  full_card_at timestamptz
);
revoke all on table private.bingo_tasks, private.bingo_marks, private.bingo_wins from public, anon, authenticated;

insert into private.bingo_tasks (pos, label) values
  (0,  'Selfie with your first college friend'),
  (1,  'One last plate at the canteen'),
  (2,  'Thank a teacher in person'),
  (3,  'At the college main gate'),
  (4,  'A whole-class photo'),
  (5,  'Back in your first-year classroom'),
  (6,  'With the security staff'),
  (7,  'The library, one last time'),
  (8,  'With your project partner'),
  (9,  'A campus sunset'),
  (10, 'Out on the college ground'),
  (11, 'With someone you''ve never talked to'),
  (12, 'Registered for the Last Waltz'),
  (13, 'Recreate a first-year photo'),
  (14, 'Chai with your best friend'),
  (15, 'At your department''s name board'),
  (16, 'With your HOD'),
  (17, 'With a junior who''ll miss you'),
  (18, 'Your favourite bunk spot'),
  (19, 'Your ride at the parking stand'),
  (20, 'With the canteen staff'),
  (21, 'Your seat in the last lecture'),
  (22, 'Squad photo in matching colours'),
  (23, 'The lab you spent most hours in'),
  (24, 'With your hostel or bus gang')
on conflict (pos) do update set label = excluded.label;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bingo', 'bingo', false, 6291456, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "upload bingo" on storage.objects;
create policy "upload bingo" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'bingo' and name ~ '^cards/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$');
drop policy if exists "organizers delete bingo" on storage.objects;
create policy "organizers delete bingo" on storage.objects for delete to authenticated
  using (bucket_id = 'bingo' and public.is_organizer());

-- how many complete lines a guest has (the free centre counts as done)
create or replace function private.bingo_lines(p_guest uuid)
returns int language sql stable security definer set search_path = public as $$
  with done as (select array_agg(pos) || 12 as d from private.bingo_marks where guest_id = p_guest),
  lines(l) as (values
    (array[0,1,2,3,4]), (array[5,6,7,8,9]), (array[10,11,12,13,14]), (array[15,16,17,18,19]), (array[20,21,22,23,24]),
    (array[0,5,10,15,20]), (array[1,6,11,16,21]), (array[2,7,12,17,22]), (array[3,8,13,18,23]), (array[4,9,14,19,24]),
    (array[0,6,12,18,24]), (array[4,8,12,16,20]))
  select count(*)::int from lines, done where lines.l <@ coalesce(done.d, array[12]);
$$;

-- keep the guest's bingo times right after any tick or removal
create or replace function private.bingo_refresh(p_guest uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  n int := private.bingo_lines(p_guest);
  c int := (select count(*) from private.bingo_marks where guest_id = p_guest);
begin
  if n >= 1 then
    insert into private.bingo_wins (guest_id, first_bingo_at) values (p_guest, now())
    on conflict (guest_id) do update set first_bingo_at = coalesce(private.bingo_wins.first_bingo_at, now());
  else
    update private.bingo_wins set first_bingo_at = null where guest_id = p_guest;
  end if;
  update private.bingo_wins
     set full_card_at = case when c >= 24 then coalesce(full_card_at, now()) else null end
   where guest_id = p_guest;
end $$;

create or replace function private.bingo_card_json(p_guest uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'tasks', (
      select json_agg(json_build_object(
               'pos', t.pos, 'label', t.label, 'free', t.pos = 12, 'done', t.pos = 12 or m.guest_id is not null,
               'photo', case when m.photo_path is not null then private.sign_object('bingo', m.photo_path, 7200) end
             ) order by t.pos)
        from private.bingo_tasks t
        left join private.bingo_marks m on m.guest_id = p_guest and m.pos = t.pos),
    'lines', private.bingo_lines(p_guest),
    'done', (select count(*) from private.bingo_marks where guest_id = p_guest) + 1,
    'bingo_at', (select first_bingo_at from private.bingo_wins where guest_id = p_guest),
    'full_at', (select full_card_at from private.bingo_wins where guest_id = p_guest),
    'rank', (select x.r from (select w.guest_id, rank() over (order by w.first_bingo_at) as r
                                from private.bingo_wins w where w.first_bingo_at is not null) x
              where x.guest_id = p_guest),
    'leaders', coalesce((
      select json_agg(json_build_object('name', g.full_name, 'at', w.first_bingo_at, 'full', w.full_card_at is not null)
                      order by w.first_bingo_at)
        from (select * from private.bingo_wins where first_bingo_at is not null order by first_bingo_at limit 10) w
        join public.guests g on g.id = w.guest_id), '[]'::json)
  );
$$;

create or replace function public.bingo_card(p_token text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return private.bingo_card_json(g.id);
end $$;

create or replace function public.bingo_mark(p_token text, p_pos int, p_photo_path text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  perform private.bump_bucket('bingo:' || g.id::text, 80, interval '1 hour');
  if p_pos is null or p_pos = 12 or not exists (select 1 from private.bingo_tasks where pos = p_pos) then
    raise exception 'BINGO_SQUARE' using errcode = 'P0001';
  end if;
  if p_photo_path is null or p_photo_path !~ '^cards/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  insert into private.bingo_marks (guest_id, pos, photo_path) values (g.id, p_pos, p_photo_path)
  on conflict (guest_id, pos) do update set photo_path = excluded.photo_path, created_at = now();
  perform private.bingo_refresh(g.id);
  return private.bingo_card_json(g.id);
end $$;

create or replace function public.bingo_unmark(p_token text, p_pos int)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  delete from private.bingo_marks where guest_id = g.id and pos = p_pos;
  perform private.bingo_refresh(g.id);
  return private.bingo_card_json(g.id);
end $$;

-- organisers: everyone's progress, the latest photos, and removing a tick that doesn't count
create or replace function public.admin_bingo()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return json_build_object(
    'players', coalesce((
      select json_agg(p order by p.bingo_at nulls last, p.done desc, p.last_at desc)
        from (
          select g.id as guest_id, g.full_name as name, g.department,
                 count(m.pos)::int + 1 as done, private.bingo_lines(g.id) as lines,
                 w.first_bingo_at as bingo_at, w.full_card_at as full_at, max(m.created_at) as last_at
            from public.guests g
            join private.bingo_marks m on m.guest_id = g.id
            left join private.bingo_wins w on w.guest_id = g.id
           group by g.id, g.full_name, g.department, w.first_bingo_at, w.full_card_at
        ) p), '[]'::json),
    'recent', coalesce((
      select json_agg(r order by r.at desc)
        from (
          select m.guest_id, g.full_name as name, m.pos, t.label, m.created_at as at,
                 private.sign_object('bingo', m.photo_path, 3600) as photo
            from private.bingo_marks m
            join public.guests g on g.id = m.guest_id
            join private.bingo_tasks t on t.pos = m.pos
           order by m.created_at desc
           limit 60
        ) r), '[]'::json)
  );
end $$;

create or replace function public.admin_bingo_remove(p_guest uuid, p_pos int)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.require_organizer();
  delete from private.bingo_marks where guest_id = p_guest and pos = p_pos;
  perform private.bingo_refresh(p_guest);
end $$;

revoke all on function private.sign_object(text, text, int), private.bingo_lines(uuid), private.bingo_refresh(uuid),
  private.bingo_card_json(uuid) from public, anon, authenticated;
revoke execute on function public.note_recipients(text, text), public.send_appreciation_to(uuid, text),
  public.bingo_card(text), public.bingo_mark(text, int, text), public.bingo_unmark(text, int),
  public.admin_bingo(), public.admin_bingo_remove(uuid, int) from public;
grant execute on function public.note_recipients(text, text), public.send_appreciation_to(uuid, text),
  public.bingo_card(text), public.bingo_mark(text, int, text), public.bingo_unmark(text, int) to anon, authenticated;
grant execute on function public.admin_bingo(), public.admin_bingo_remove(uuid, int) to authenticated;
