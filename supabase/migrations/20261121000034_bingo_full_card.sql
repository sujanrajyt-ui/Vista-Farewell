-- 34: Farewell Bingo is won only by filling the whole card (all nine squares). Lines no longer
-- count. bingo_wins.first_bingo_at now means "filled the card at" (same as full_card_at), so the
-- leaderboard and ranks are by the time each guest filled their card. Existing wins are recomputed.
create or replace function private.bingo_refresh(p_guest uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  c int := (select count(*) from private.bingo_marks where guest_id = p_guest);
  n int := (select count(*) from private.bingo_tasks);
begin
  if c >= n then
    insert into private.bingo_wins (guest_id, first_bingo_at, full_card_at) values (p_guest, now(), now())
    on conflict (guest_id) do update
      set first_bingo_at = coalesce(private.bingo_wins.first_bingo_at, now()),
          full_card_at = coalesce(private.bingo_wins.full_card_at, now());
  else
    update private.bingo_wins set first_bingo_at = null, full_card_at = null where guest_id = p_guest;
  end if;
end $$;
revoke all on function private.bingo_refresh(uuid) from public, anon, authenticated;

-- everyone's card under the new rule
select private.bingo_refresh(x.guest_id)
  from (select guest_id from private.bingo_marks union select guest_id from private.bingo_wins) x;

-- overall points: Bingo is 15 per square, +80 for filling the card
create or replace function public.admin_games_live()
returns json language plpgsql stable security definer set search_path = public as $$
declare v_items int := (select count(*) from private.hidden_items);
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
        select guest_id, (count(*) filter (where solved) * 10 + coalesce(sum(7 - array_length(guesses, 1)) filter (where solved), 0))::int as pts
          from private.wordle_plays group by guest_id
      ), h as (
        select guest_id, (count(*) * 5 + case when count(*) >= v_items then 20 else 0 end)::int as pts
          from private.hidden_found group by guest_id
      ), u as (
        select guest_id, round(score / 20.0)::int as pts from private.word_hunt_best
      ), b as (
        select m.guest_id, (count(*) * 15 + case when bw.full_card_at is not null then 80 else 0 end)::int as pts
          from private.bingo_marks m left join private.bingo_wins bw on bw.guest_id = m.guest_id
         group by m.guest_id, bw.first_bingo_at, bw.full_card_at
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
