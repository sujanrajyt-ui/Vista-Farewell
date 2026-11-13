-- Two games for registered guests in the days before the farewell.
--
-- Farewell Wordle: one 5-letter word a day (India time) from 14 to 28 November, ending on WALTZ.
--   The answers stay in private.wordle_words, so the website never holds them. A guess is any five
--   letters; the server marks it and remembers each guest's day. Leaderboard: days solved, then fewest
--   guesses on those days, then who got there first.
--
-- Hidden in Paris: ten small things hidden around the street and the vestibule. Finding one is recorded
--   per guest (so it carries across phones). Leaderboard: most found, then whoever found their last first.

-- ── Wordle ──────────────────────────────────────────────────────────────────
create table if not exists private.wordle_words (
  day date primary key,
  word text not null check (word ~ '^[A-Z]{5}$')
);
create table if not exists private.wordle_plays (
  guest_id uuid not null references public.guests (id) on delete cascade,
  day date not null,
  guesses text[] not null default '{}',
  solved boolean not null default false,
  finished_at timestamptz,
  primary key (guest_id, day)
);
revoke all on table private.wordle_words, private.wordle_plays from public, anon, authenticated;

insert into private.wordle_words (day, word) values
  ('2026-11-14', 'CLASS'), ('2026-11-15', 'NOTES'), ('2026-11-16', 'BENCH'), ('2026-11-17', 'CHALK'),
  ('2026-11-18', 'EXAMS'), ('2026-11-19', 'LUNCH'), ('2026-11-20', 'DEBUG'), ('2026-11-21', 'TRIPS'),
  ('2026-11-22', 'MEMES'), ('2026-11-23', 'VISTA'), ('2026-11-24', 'PARIS'), ('2026-11-25', 'TOWER'),
  ('2026-11-26', 'DANCE'), ('2026-11-27', 'CROWN'), ('2026-11-28', 'WALTZ')
on conflict (day) do update set word = excluded.word;

create or replace function private.wordle_day()
returns date language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- 'G' right letter, right place; 'Y' in the word elsewhere; 'B' not in the word (repeats counted properly)
create or replace function private.wordle_marks(p_guess text, p_answer text)
returns text language plpgsql immutable as $$
declare
  marks text[] := array['B','B','B','B','B'];
  left_over text := '';
  i int;
  ch text;
  pos int;
begin
  for i in 1..5 loop
    if substr(p_guess, i, 1) = substr(p_answer, i, 1) then marks[i] := 'G';
    else left_over := left_over || substr(p_answer, i, 1);
    end if;
  end loop;
  for i in 1..5 loop
    if marks[i] = 'G' then continue; end if;
    ch := substr(p_guess, i, 1);
    pos := strpos(left_over, ch);
    if pos > 0 then
      marks[i] := 'Y';
      left_over := overlay(left_over placing '_' from pos for 1);
    end if;
  end loop;
  return array_to_string(marks, '');
end $$;

create or replace function private.wordle_state_for(p_guest uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_day date := private.wordle_day();
  v_word text;
  v_first date := (select min(day) from private.wordle_words);
  v_last date := (select max(day) from private.wordle_words);
  v_play private.wordle_plays;
  v_done boolean;
begin
  select word into v_word from private.wordle_words where day = v_day;
  select * into v_play from private.wordle_plays where guest_id = p_guest and day = v_day;
  v_done := coalesce(v_play.solved, false) or coalesce(array_length(v_play.guesses, 1), 0) >= 6;
  return json_build_object(
    'available', v_word is not null,
    'phase', case when v_day < v_first then 'before' when v_day > v_last then 'after' else 'on' end,
    'number', (v_day - v_first) + 1,
    'total', (v_last - v_first) + 1,
    'guesses', coalesce((select json_agg(json_build_object('word', g, 'marks', private.wordle_marks(g, v_word)) order by n)
                           from unnest(v_play.guesses) with ordinality as t(g, n)), '[]'::json),
    'solved', coalesce(v_play.solved, false),
    'finished', v_done,
    'answer', case when v_done then v_word end,
    'played', (select count(*) from private.wordle_plays p where p.guest_id = p_guest and (p.solved or array_length(p.guesses, 1) >= 6)),
    'won', (select count(*) from private.wordle_plays p where p.guest_id = p_guest and p.solved)
  );
end $$;

create or replace function public.wordle_state(p_token text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return private.wordle_state_for(g.id);
end $$;

create or replace function public.wordle_guess(p_token text, p_guess text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_day date := private.wordle_day();
  v_word text;
  v_guess text := upper(btrim(coalesce(p_guess, '')));
  v_play private.wordle_plays;
begin
  perform private.bump_bucket('wordle:' || g.id::text, 40, interval '1 hour');
  select word into v_word from private.wordle_words where day = v_day;
  if v_word is null then raise exception 'WORDLE_CLOSED' using errcode = 'P0001'; end if;
  if v_guess !~ '^[A-Z]{5}$' then raise exception 'WORDLE_FIVE_LETTERS' using errcode = 'P0001'; end if;

  insert into private.wordle_plays (guest_id, day) values (g.id, v_day) on conflict do nothing;
  select * into v_play from private.wordle_plays where guest_id = g.id and day = v_day for update;
  if v_play.solved or coalesce(array_length(v_play.guesses, 1), 0) >= 6 then
    raise exception 'WORDLE_DONE' using errcode = 'P0001';
  end if;
  update private.wordle_plays
     set guesses = guesses || v_guess,
         solved = (v_guess = v_word),
         finished_at = case when v_guess = v_word or coalesce(array_length(guesses, 1), 0) + 1 >= 6 then now() end
   where guest_id = g.id and day = v_day;
  return private.wordle_state_for(g.id);
end $$;

create or replace function public.wordle_leaderboard()
returns table (rank int, name text, solved int, guesses int)
language sql stable security definer set search_path = public as $$
  with s as (
    select p.guest_id, count(*)::int as solved, sum(array_length(p.guesses, 1))::int as guesses, max(p.finished_at) as reached
      from private.wordle_plays p where p.solved group by p.guest_id
  )
  select (row_number() over (order by s.solved desc, s.guesses asc, s.reached asc))::int, left(g.full_name, 40), s.solved, s.guesses
    from s join public.guests g on g.id = s.guest_id
   order by s.solved desc, s.guesses asc, s.reached asc
   limit 20;
$$;

-- ── Hidden in Paris ────────────────────────────────────────────────────────
create table if not exists private.hidden_items (key text primary key);
insert into private.hidden_items (key) values
  ('beret'), ('croissant'), ('rose'), ('chai'), ('cap'), ('plane'), ('idcard'), ('cassette'), ('mask'), ('camera')
on conflict do nothing;
create table if not exists private.hidden_found (
  guest_id uuid not null references public.guests (id) on delete cascade,
  item text not null references private.hidden_items (key),
  found_at timestamptz not null default now(),
  primary key (guest_id, item)
);
revoke all on table private.hidden_items, private.hidden_found from public, anon, authenticated;

create or replace function private.hidden_state_for(p_guest uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'found', coalesce((select json_agg(item order by found_at) from private.hidden_found where guest_id = p_guest), '[]'::json),
    'total', (select count(*) from private.hidden_items)
  );
$$;

create or replace function public.hidden_mine(p_token text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return private.hidden_state_for(g.id);
end $$;

create or replace function public.hidden_find(p_token text, p_item text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  perform private.bump_bucket('hidden:' || g.id::text, 40, interval '1 hour');
  if not exists (select 1 from private.hidden_items where key = p_item) then
    raise exception 'HIDDEN_UNKNOWN' using errcode = 'P0001';
  end if;
  -- a real search takes a moment: one find per 3 seconds
  if exists (select 1 from private.hidden_found where guest_id = g.id and found_at > now() - interval '3 seconds') then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  insert into private.hidden_found (guest_id, item) values (g.id, p_item) on conflict do nothing;
  return private.hidden_state_for(g.id);
end $$;

create or replace function public.hidden_leaderboard()
returns table (rank int, name text, found int, finished_at timestamptz)
language sql stable security definer set search_path = public as $$
  with c as (select guest_id, count(*)::int as found, max(found_at) as reached from private.hidden_found group by guest_id)
  select (row_number() over (order by c.found desc, c.reached asc))::int, left(g.full_name, 40), c.found,
         case when c.found >= (select count(*) from private.hidden_items) then c.reached end
    from c join public.guests g on g.id = c.guest_id
   order by c.found desc, c.reached asc
   limit 20;
$$;

revoke all on function private.wordle_day(), private.wordle_marks(text, text), private.wordle_state_for(uuid), private.hidden_state_for(uuid)
  from public, anon, authenticated;
revoke execute on function public.wordle_state(text), public.wordle_guess(text, text), public.wordle_leaderboard(),
  public.hidden_mine(text), public.hidden_find(text, text), public.hidden_leaderboard() from public;
grant execute on function public.wordle_state(text), public.wordle_guess(text, text), public.wordle_leaderboard(),
  public.hidden_mine(text), public.hidden_find(text, text), public.hidden_leaderboard() to anon, authenticated;
