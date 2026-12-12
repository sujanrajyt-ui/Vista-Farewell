-- 35: Farewell Wordle archive. Players can open and solve any earlier day's word, not only today's
-- (one game per day each, as before; future days stay locked). The state now says which day is
-- shown and lists every day so far with this player's result: solved, missed, playing or new.
drop function if exists public.wordle_state(text);
drop function if exists public.wordle_guess(text, text);
drop function if exists private.wordle_state_for(uuid);

create or replace function private.wordle_state_for(p_guest uuid, p_day date default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := private.wordle_day();
  v_day date := coalesce(p_day, v_today);
  v_word text;
  v_first date := (select min(day) from private.wordle_words);
  v_last date := (select max(day) from private.wordle_words);
  v_play private.wordle_plays;
  v_done boolean;
begin
  if v_day > v_today then raise exception 'WORDLE_FUTURE' using errcode = 'P0001'; end if;
  select word into v_word from private.wordle_words where day = v_day;
  select * into v_play from private.wordle_plays where guest_id = p_guest and day = v_day;
  v_done := coalesce(v_play.solved, false) or coalesce(array_length(v_play.guesses, 1), 0) >= 6;
  return json_build_object(
    'available', v_word is not null,
    'phase', case when v_today < v_first then 'before' when v_today > v_last then 'after' else 'on' end,
    'day', v_day,
    'today', v_day = v_today,
    'number', (v_day - v_first) + 1,
    'total', (v_last - v_first) + 1,
    'guesses', coalesce((select json_agg(json_build_object('word', g, 'marks', private.wordle_marks(g, v_word)) order by n)
                           from unnest(v_play.guesses) with ordinality as t(g, n)), '[]'::json),
    'solved', coalesce(v_play.solved, false),
    'finished', v_done,
    'answer', case when v_done then v_word end,
    'played', (select count(*) from private.wordle_plays p where p.guest_id = p_guest and (p.solved or array_length(p.guesses, 1) >= 6)),
    'won', (select count(*) from private.wordle_plays p where p.guest_id = p_guest and p.solved),
    -- every day so far, with this player's result
    'days', coalesce((
      select json_agg(json_build_object(
               'day', w.day, 'number', (w.day - v_first) + 1,
               'status', case when p.solved then 'solved'
                              when coalesce(array_length(p.guesses, 1), 0) >= 6 then 'missed'
                              when coalesce(array_length(p.guesses, 1), 0) > 0 then 'playing'
                              else 'new' end) order by w.day)
        from private.wordle_words w
        left join private.wordle_plays p on p.guest_id = p_guest and p.day = w.day
       where w.day <= v_today), '[]'::json)
  );
end $$;

create or replace function public.wordle_state(p_token text, p_day date default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return private.wordle_state_for(g.id, p_day);
end $$;

create or replace function public.wordle_guess(p_token text, p_guess text, p_day date default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_today date := private.wordle_day();
  v_day date := coalesce(p_day, v_today);
  v_word text;
  v_guess text := upper(btrim(coalesce(p_guess, '')));
  v_play private.wordle_plays;
begin
  perform private.bump_bucket('wordle:' || g.id::text, 60, interval '1 hour');
  if v_day > v_today then raise exception 'WORDLE_FUTURE' using errcode = 'P0001'; end if;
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
  return private.wordle_state_for(g.id, v_day);
end $$;

revoke all on function private.wordle_state_for(uuid, date) from public, anon, authenticated;
revoke execute on function public.wordle_state(text, date), public.wordle_guess(text, text, date) from public;
grant execute on function public.wordle_state(text, date), public.wordle_guess(text, text, date) to anon, authenticated;
