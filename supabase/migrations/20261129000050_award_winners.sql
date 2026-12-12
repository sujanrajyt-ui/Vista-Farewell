-- 50: after the night, the Awards page shows every award's winner (revealed at the show). Names and
-- yearbook photos only: never vote counts, never who voted for whom. Nothing before the evening ended.
create or replace function public.unofficial_winners()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if now() < timestamptz '2026-11-28 18:30+05:30' then
    return '[]'::json;
  end if;
  return coalesce((
    select json_agg(json_build_object(
             'id', a.id, 'emoji', a.emoji, 'title', a.title, 'blurb', a.blurb,
             'winner', w.name,
             'photo', private.sign_portrait((select y.photo_path from public.yearbook_entries y join public.guests gg on gg.id = y.guest_id
                                              where w.usn is not null and upper(gg.student_id) = w.usn and y.status = 'approved' limit 1), 7200)
           ) order by a.id)
      from private.ua_awards a
      cross join lateral (select n.name, n.usn from private.ua_nominees(a.id) n where n.is_winner limit 1) w
     where not a.is_test
  ), '[]'::json);
end $$;
revoke execute on function public.unofficial_winners() from public;
grant execute on function public.unofficial_winners() to anon, authenticated;
