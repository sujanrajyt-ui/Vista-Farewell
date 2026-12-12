-- 32: one admin view of all the games: how many play, today's activity, leaderboards, and stats.
create or replace function public.admin_games()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := private.wordle_day();
  v_items int := (select count(*) from private.hidden_items);
  v_batch int := (select count(*) from private.batchmates);
begin
  perform private.require_organizer();
  return json_build_object(
    'registered', (select count(*) from public.guests),
    'players', (select count(*) from (
        select guest_id from private.wordle_plays union select guest_id from private.hidden_found
        union select guest_id from private.word_hunt_rounds union select guest_id from private.bingo_marks) x),
    'playing_today', (select count(*) from (
        select guest_id from private.wordle_plays where day = v_today
        union select guest_id from private.hidden_found where (found_at at time zone 'Asia/Kolkata')::date = v_today
        union select guest_id from private.word_hunt_rounds where (started_at at time zone 'Asia/Kolkata')::date = v_today
        union select guest_id from private.bingo_marks where (created_at at time zone 'Asia/Kolkata')::date = v_today) x),
    -- players per day, last 7 days, any game
    'week', (select json_agg(json_build_object('day', d::date, 'players', (
        select count(*) from (
          select guest_id from private.wordle_plays where day = d::date
          union select guest_id from private.hidden_found where (found_at at time zone 'Asia/Kolkata')::date = d::date
          union select guest_id from private.word_hunt_rounds where (started_at at time zone 'Asia/Kolkata')::date = d::date
          union select guest_id from private.bingo_marks where (created_at at time zone 'Asia/Kolkata')::date = d::date) x)) order by d)
      from generate_series(v_today - 6, v_today, interval '1 day') d),

    'wordle', json_build_object(
      'players', (select count(distinct guest_id) from private.wordle_plays),
      'plays', (select count(*) from private.wordle_plays),
      'solved', (select count(*) from private.wordle_plays where solved),
      'today_word', (select word from private.wordle_words where day = v_today),
      'today_players', (select count(*) from private.wordle_plays where day = v_today),
      'today_solved', (select count(*) from private.wordle_plays where day = v_today and solved),
      'avg_guesses', (select round(avg(array_length(guesses, 1))::numeric, 2) from private.wordle_plays where solved),
      'spread', (select json_agg(json_build_object('guesses', n, 'count',
          (select count(*) from private.wordle_plays where solved and array_length(guesses, 1) = n)) order by n)
        from generate_series(1, 6) n),
      'leaders', coalesce((
        with s as (select p.guest_id, count(*)::int as solved, sum(array_length(p.guesses, 1))::int as guesses, max(p.finished_at) as reached
                     from private.wordle_plays p where p.solved group by p.guest_id)
        select json_agg(json_build_object('name', g.full_name, 'solved', s.solved, 'guesses', s.guesses) order by s.solved desc, s.guesses, s.reached)
          from (select * from s order by solved desc, guesses, reached limit 20) s join public.guests g on g.id = s.guest_id), '[]'::json)
    ),

    'hidden', json_build_object(
      'players', (select count(distinct guest_id) from private.hidden_found),
      'items', v_items,
      'finished', (select count(*) from (select guest_id from private.hidden_found group by guest_id having count(*) >= v_items) x),
      'avg_found', (select round(avg(c)::numeric, 1) from (select count(*) c from private.hidden_found group by guest_id) x),
      'per_item', (select json_agg(json_build_object('item', i.key, 'found', (select count(*) from private.hidden_found f where f.item = i.key)) order by i.key)
        from private.hidden_items i),
      'leaders', coalesce((
        with c as (select guest_id, count(*)::int as found, max(found_at) as reached from private.hidden_found group by guest_id)
        select json_agg(json_build_object('name', g.full_name, 'found', c.found, 'done_at', case when c.found >= v_items then c.reached end) order by c.found desc, c.reached)
          from (select * from c order by found desc, reached limit 20) c join public.guests g on g.id = c.guest_id), '[]'::json)
    ),

    'hunt', json_build_object(
      'players', (select count(distinct guest_id) from private.word_hunt_rounds),
      'rounds', (select count(*) from private.word_hunt_rounds where finished_at is not null),
      'batch', v_batch,
      'leaders', coalesce((
        select json_agg(json_build_object('name', g.full_name, 'score', b.score, 'found', b.found, 'seconds', b.seconds, 'rounds', b.rounds)
                        order by b.score desc, b.seconds, b.achieved_at)
          from (select * from private.word_hunt_best order by score desc, seconds, achieved_at limit 20) b join public.guests g on g.id = b.guest_id), '[]'::json),
      'collectors', coalesce((
        with c as (select guest_id, count(*)::int as collected, max(found_at) as reached from private.word_hunt_found group by guest_id)
        select json_agg(json_build_object('name', g.full_name, 'collected', c.collected) order by c.collected desc, c.reached)
          from (select * from c order by collected desc, reached limit 10) c join public.guests g on g.id = c.guest_id), '[]'::json)
    ),

    'bingo', json_build_object(
      'players', (select count(distinct guest_id) from private.bingo_marks),
      'ticks', (select count(*) from private.bingo_marks),
      'bingos', (select count(*) from private.bingo_wins where first_bingo_at is not null),
      'full', (select count(*) from private.bingo_wins where full_card_at is not null),
      'per_square', (select json_agg(json_build_object('label', t.label, 'ticked', (select count(*) from private.bingo_marks m where m.pos = t.pos)) order by t.pos)
        from private.bingo_tasks t),
      'leaders', coalesce((
        select json_agg(json_build_object('name', g.full_name, 'at', w.first_bingo_at, 'full', w.full_card_at is not null) order by w.first_bingo_at)
          from (select * from private.bingo_wins where first_bingo_at is not null order by first_bingo_at limit 20) w
          join public.guests g on g.id = w.guest_id), '[]'::json)
    )
  );
end $$;

revoke execute on function public.admin_games() from public, anon;
grant execute on function public.admin_games() to authenticated;
