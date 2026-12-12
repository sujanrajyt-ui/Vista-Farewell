-- 40: (a) the overall games leaderboard weighs all four games equally: each game is worth 0-100 points,
--         100 meaning everything in that game done (so a game can never outweigh another);
--     (b) the Paris Passport: stamps earned from things guests do, shown to the guest and counted for organisers;
--     (c) the little secrets hidden in the street and the hall (tapped, counted per guest, a stamp for all four).
-- Whispers, notes and award nominations never earn a stamp: they are anonymous and stay unrecorded.

-- ── (c) secrets ──────────────────────────────────────────────────────────────────────────────
create table if not exists private.egg_finds (
  guest_id uuid not null references public.guests (id) on delete cascade,
  egg text not null check (egg in ('tower', 'lamp', 'cat', 'chandelier')),
  found_at timestamptz not null default now(),
  primary key (guest_id, egg)
);
revoke all on table private.egg_finds from public, anon, authenticated;

create or replace function public.found_egg(p_token text, p_egg text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_new boolean;
begin
  perform private.bump_bucket('egg:' || g.id::text, 30, interval '1 hour');
  if p_egg not in ('tower', 'lamp', 'cat', 'chandelier') then raise exception 'EGG_UNKNOWN' using errcode = 'P0001'; end if;
  insert into private.egg_finds (guest_id, egg) values (g.id, p_egg) on conflict do nothing;
  get diagnostics v_new = row_count;
  return json_build_object('new', v_new, 'found', (select count(*) from private.egg_finds where guest_id = g.id), 'total', 4);
end $$;

-- ── (b) the passport ─────────────────────────────────────────────────────────────────────────
create or replace function private.passport_for(p_guest uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with s(ord, key, earned, at, progress) as (
    select 1, 'bonjour', true, (select created_at from public.guests where id = p_guest), null::text
    union all select 2, 'portrait', exists (select 1 from public.yearbook_entries where guest_id = p_guest),
      (select updated_at from public.yearbook_entries where guest_id = p_guest), null
    union all select 3, 'mot',
      exists (select 1 from private.wordle_plays where guest_id = p_guest and solved),
      (select min(finished_at) from private.wordle_plays where guest_id = p_guest and solved),
      (select count(*) || ' of ' || (select count(*) from private.wordle_words) || ' words' from private.wordle_plays where guest_id = p_guest and solved)
    union all select 4, 'cachette',
      exists (select 1 from private.hidden_found where guest_id = p_guest),
      (select min(found_at) from private.hidden_found where guest_id = p_guest),
      (select count(*) || ' of ' || (select count(*) from private.hidden_items) || ' found' from private.hidden_found where guest_id = p_guest)
    union all select 5, 'chasse',
      exists (select 1 from private.word_hunt_found where guest_id = p_guest),
      (select min(found_at) from private.word_hunt_found where guest_id = p_guest),
      (select count(*) || ' batchmates found' from private.word_hunt_found where guest_id = p_guest)
    union all select 6, 'cliche',
      exists (select 1 from private.bingo_marks where guest_id = p_guest),
      (select min(created_at) from private.bingo_marks where guest_id = p_guest),
      (select count(*) || ' of ' || (select count(*) from private.bingo_tasks) || ' squares' from private.bingo_marks where guest_id = p_guest)
    union all select 7, 'poste',
      exists (select 1 from private.time_capsules where guest_id = p_guest),
      (select created_at from private.time_capsules where guest_id = p_guest), null
    union all select 8, 'secrets',
      (select count(*) from private.egg_finds where guest_id = p_guest) >= 4,
      (select max(found_at) from private.egg_finds where guest_id = p_guest),
      (select count(*) || ' of 4 found' from private.egg_finds where guest_id = p_guest)
    union all select 9, 'arrivee',
      (select checked_in_at is not null from public.guests where id = p_guest),
      (select checked_in_at from public.guests where id = p_guest), null
  )
  select jsonb_build_object(
    'stamps', (select jsonb_agg(jsonb_build_object('key', key, 'earned', earned, 'at', case when earned then at end, 'progress', progress) order by ord) from s),
    'count', (select count(*) from s where earned),
    'total', (select count(*) from s),
    'complete', not exists (select 1 from s where not earned)
  )
$$;

create or replace function public.my_passport(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return (private.passport_for(g.id) || jsonb_build_object('name', g.full_name, 'guest_code', g.guest_code))::json;
end $$;

-- organisers: how many stamps each guest holds (totals only: never which ones, so nothing private shows)
create or replace function public.admin_passports()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return (
    with p as (select g.id, g.full_name, private.passport_for(g.id) as j from public.guests g),
    c as (select full_name, (j->>'count')::int as stamps, (j->>'complete')::boolean as complete from p)
    select json_build_object(
      'guests', (select count(*) from c),
      'complete', (select count(*) from c where complete),
      'avg', (select round(avg(stamps), 1) from c),
      'total', 9,
      'top', coalesce((select json_agg(json_build_object('name', t.full_name, 'stamps', t.stamps, 'complete', t.complete) order by t.stamps desc, t.full_name)
                         from (select * from c order by stamps desc, full_name limit 25) t), '[]'::json)
    )
  );
end $$;

revoke all on function private.passport_for(uuid) from public, anon, authenticated;
revoke execute on function public.found_egg(text, text), public.my_passport(text), public.admin_passports() from public;
grant execute on function public.found_egg(text, text), public.my_passport(text) to anon, authenticated;
grant execute on function public.admin_passports() to authenticated;

-- ── (a) equal weight ─────────────────────────────────────────────────────────────────────────
-- Wordle: share of all the words solved. Hidden in Paris: share of the ten found. Batchmate Hunt: share of the
-- batch found (each name once, however many rounds). Bingo: share of the card ticked. Each out of 100.
create or replace function public.admin_games_live()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_items int := (select count(*) from private.hidden_items);
  v_days int := (select count(*) from private.wordle_words);
  v_batch int := (select count(*) from private.batchmates);
  v_tasks int := (select count(*) from private.bingo_tasks);
begin
  perform private.require_organizer();
  return json_build_object(
    'now', coalesce((
      with a as (
        select guest_id, 'Wordle' as game, finished_at as at from private.wordle_plays where finished_at > now() - interval '10 minutes'
        union all select guest_id, 'Hidden in Paris', found_at from private.hidden_found where found_at > now() - interval '10 minutes'
        union all select guest_id, 'Batchmate Hunt', coalesce(finished_at, started_at) from private.word_hunt_rounds
                   where coalesce(finished_at, started_at) > now() - interval '10 minutes'
        union all select guest_id, 'Bingo', created_at from private.bingo_marks where created_at > now() - interval '10 minutes'
      ), p as (
        select a.guest_id, max(a.at) as at, string_agg(distinct a.game, ', ') as games from a group by a.guest_id
      )
      select json_agg(json_build_object('name', g.full_name, 'games', p.games, 'at', p.at) order by p.at desc)
        from p join public.guests g on g.id = p.guest_id), '[]'::json),

    'overall', coalesce((
      with w as (
        select guest_id, round(100.0 * count(*) filter (where solved) / greatest(v_days, 1))::int as pts
          from private.wordle_plays group by guest_id
      ), h as (
        select guest_id, round(100.0 * count(*) / greatest(v_items, 1))::int as pts
          from private.hidden_found group by guest_id
      ), u as (
        select guest_id, round(100.0 * count(*) / greatest(v_batch, 1))::int as pts
          from private.word_hunt_found group by guest_id
      ), b as (
        select guest_id, round(100.0 * count(*) / greatest(v_tasks, 1))::int as pts
          from private.bingo_marks group by guest_id
      ), t as (
        select x.guest_id, coalesce(w.pts, 0) as wordle, coalesce(h.pts, 0) as hidden, coalesce(u.pts, 0) as hunt, coalesce(b.pts, 0) as bingo,
               coalesce(w.pts, 0) + coalesce(h.pts, 0) + coalesce(u.pts, 0) + coalesce(b.pts, 0) as total,
               (w.pts is not null)::int + (h.pts is not null)::int + (u.pts is not null)::int + (b.pts is not null)::int as games
          from (select guest_id from w union select guest_id from h union select guest_id from u union select guest_id from b) x
          left join w on w.guest_id = x.guest_id left join h on h.guest_id = x.guest_id
          left join u on u.guest_id = x.guest_id left join b on b.guest_id = x.guest_id
      )
      select json_agg(json_build_object('name', g.full_name, 'total', t.total, 'wordle', t.wordle, 'hidden', t.hidden,
                                        'hunt', t.hunt, 'bingo', t.bingo, 'games', t.games) order by t.total desc, g.full_name)
        from (select * from t order by total desc limit 25) t join public.guests g on g.id = t.guest_id), '[]'::json)
  );
end $$;

revoke execute on function public.admin_games_live() from public, anon;
grant execute on function public.admin_games_live() to authenticated;
