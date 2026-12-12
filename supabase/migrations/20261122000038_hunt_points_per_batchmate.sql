-- 38: overall games leaderboard: Batchmate Hunt scores its best round as 1 point per batchmate found,
-- +30 when that round found all 10 (40 at most), instead of the raw game score. Other games unchanged.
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
        select r.guest_id, max(coalesce(r.found, 0) + case when coalesce(r.found, 0) >= 10 then 30 else 0 end)::int as pts
          from private.word_hunt_rounds r group by r.guest_id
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
