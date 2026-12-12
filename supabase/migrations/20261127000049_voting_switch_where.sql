-- 49: the "Switch to voting (top 4)" button failed with "UPDATE requires a WHERE clause". Calls
-- from the site run with pg-safeupdate, which refuses an UPDATE with no WHERE, and the switch cleared
-- tie picks with one; the whole switch was rolled back. Same function, with the WHERE.
create or replace function public.admin_unofficial_phase(p_phase text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare a record;
begin
  perform private.require_organizer();
  if p_phase not in ('nominate', 'vote') then raise exception 'UA_PHASE' using errcode = 'P0001'; end if;
  if p_phase = 'vote' then
    for a in select id from private.ua_awards loop
      delete from private.ua_finalists f
       where f.award_id = a.id
         and f.nominee_key not in (select t.nominee_key from private.ua_tally(a.id) t limit 4);
      insert into private.ua_finalists (award_id, nominee_key, name, usn, ord)
      select a.id, t.nominee_key, t.name, t.usn, row_number() over (order by t.votes desc, t.reached asc)
        from (select * from private.ua_tally(a.id) limit 4) t
      on conflict (award_id, nominee_key) do update set name = excluded.name, usn = excluded.usn, ord = excluded.ord;
    end loop;
    update public.event_state set unofficial_phase = 'vote', unofficial_open = true, updated_at = now() where id = 1;
  else
    update public.event_state set unofficial_phase = 'nominate', updated_at = now() where id = 1;
  end if;
  -- tie picks were for the other round
  update private.ua_awards set winner_key = null where winner_key is not null;
end $$;
