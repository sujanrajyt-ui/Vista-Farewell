-- 30: Farewell Bingo becomes a 3x3 card: nine real squares, no free square (a free centre would
-- make a bingo just two photos). Three in a row, across, down or diagonal, is a bingo; all nine a
-- full card. Square positions change meaning, so this refuses to run once anyone has ticked one.
do $$
begin
  if exists (select 1 from private.bingo_marks) then
    raise exception 'bingo already has ticks: map them to the new squares before switching to 3x3';
  end if;
end $$;

delete from private.bingo_wins;
alter table private.bingo_marks drop constraint if exists bingo_marks_pos_check;
alter table private.bingo_marks add constraint bingo_marks_pos_check check (pos between 0 and 8);
delete from private.bingo_tasks;
alter table private.bingo_tasks drop constraint if exists bingo_tasks_pos_check;
alter table private.bingo_tasks add constraint bingo_tasks_pos_check check (pos between 0 and 8);

insert into private.bingo_tasks (pos, label) values
  (0, 'Selfie with your first college friend'),
  (1, 'One last plate at the canteen'),
  (2, 'Thank a teacher in person'),
  (3, 'Your favourite bunk spot'),
  (4, 'Recreate a first-year photo'),
  (5, 'With someone you''ve never talked to'),
  (6, 'Back in your first-year classroom'),
  (7, 'At the college main gate'),
  (8, 'Chai with your best friend');

create or replace function private.bingo_lines(p_guest uuid)
returns int language sql stable security definer set search_path = public as $$
  with done as (select coalesce(array_agg(pos), '{}'::int[]) as d from private.bingo_marks where guest_id = p_guest),
  lines(l) as (values
    (array[0,1,2]), (array[3,4,5]), (array[6,7,8]),
    (array[0,3,6]), (array[1,4,7]), (array[2,5,8]),
    (array[0,4,8]), (array[2,4,6]))
  select count(*)::int from lines, done where lines.l <@ done.d;
$$;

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
     set full_card_at = case when c >= 9 then coalesce(full_card_at, now()) else null end
   where guest_id = p_guest;
end $$;

create or replace function private.bingo_card_json(p_guest uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'tasks', (
      select json_agg(json_build_object(
               'pos', t.pos, 'label', t.label, 'free', false, 'done', m.guest_id is not null,
               'photo', case when m.photo_path is not null then private.sign_object('bingo', m.photo_path, 7200) end
             ) order by t.pos)
        from private.bingo_tasks t
        left join private.bingo_marks m on m.guest_id = p_guest and m.pos = t.pos),
    'lines', private.bingo_lines(p_guest),
    'done', (select count(*) from private.bingo_marks where guest_id = p_guest),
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

create or replace function public.bingo_mark(p_token text, p_pos int, p_photo_path text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  perform private.bump_bucket('bingo:' || g.id::text, 80, interval '1 hour');
  if p_pos is null or not exists (select 1 from private.bingo_tasks where pos = p_pos) then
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

create or replace function public.admin_bingo()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return json_build_object(
    'players', coalesce((
      select json_agg(p order by p.bingo_at nulls last, p.done desc, p.last_at desc)
        from (
          select g.id as guest_id, g.full_name as name, g.department,
                 count(m.pos)::int as done, private.bingo_lines(g.id) as lines,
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

revoke all on function private.bingo_lines(uuid), private.bingo_refresh(uuid), private.bingo_card_json(uuid) from public, anon, authenticated;
