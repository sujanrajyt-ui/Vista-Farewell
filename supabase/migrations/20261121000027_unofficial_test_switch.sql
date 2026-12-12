-- An on/off switch for the organisers' test award ("Best VISTA Member", is_test).
-- Off (default): hidden from the guest page and nominations for it are refused.
-- On: every guest sees it (still marked TEST) and can nominate. It never joins the show order.
-- The switch replaces the old ?test address trick, so p_include_test is now ignored.

alter table public.event_state add column if not exists unofficial_test_on boolean not null default false;

create or replace function public.unofficial_awards(p_token text default null, p_include_test boolean default false)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_guest uuid;
  v_test boolean := coalesce((select unofficial_test_on from public.event_state where id = 1), false);
begin
  if p_token is not null then
    begin
      v_guest := (private.guest_from_token(p_token)).id;
    exception when others then v_guest := null;
    end;
  end if;
  return json_build_object(
    'open', (select unofficial_open from public.event_state where id = 1),
    'awards', coalesce((
      select json_agg(json_build_object('id', a.id, 'emoji', a.emoji, 'title', a.title, 'blurb', a.blurb, 'test', a.is_test, 'mine', e.nominee_name) order by a.id)
        from private.ua_awards a
        left join private.ua_entries e on e.award_id = a.id and e.guest_id = v_guest
       where v_test or not a.is_test
    ), '[]'::json)
  );
end $$;

-- nominating: same as before, plus the test award only while its switch is on
create or replace function public.unofficial_nominate(p_token text, p_award int, p_usn text default null, p_name text default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_name text;
  v_usn text;
  v_key text;
begin
  perform private.bump_bucket('ua:' || g.id::text, 60, interval '1 hour');
  if not (select unofficial_open from public.event_state where id = 1) then
    raise exception 'UA_CLOSED' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from private.ua_awards a
     where a.id = p_award
       and (not a.is_test or coalesce((select unofficial_test_on from public.event_state where id = 1), false))
  ) then
    raise exception 'UA_UNKNOWN' using errcode = 'P0001';
  end if;
  if p_usn is not null then
    select b.usn, b.name into v_usn, v_name from private.batchmates b where b.usn = upper(btrim(p_usn));
    if v_usn is null then raise exception 'UA_UNKNOWN_PERSON' using errcode = 'P0001'; end if;
    v_key := 'usn:' || v_usn;
  else
    v_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
    if char_length(v_name) < 2 or char_length(v_name) > 60 then raise exception 'UA_NAME' using errcode = 'P0001'; end if;
    -- a typed name that is exactly a batchmate's counts for that batchmate
    select b.usn, b.name into v_usn, v_name
      from private.batchmates b where private.ua_norm(b.name) = private.ua_norm(v_name) limit 1;
    if v_usn is not null then v_key := 'usn:' || v_usn;
    else
      v_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
      v_key := 'name:' || private.ua_norm(v_name);
    end if;
  end if;
  -- no nominating yourself
  if (v_usn is not null and v_usn = upper(g.student_id)) or private.ua_norm(v_name) = private.ua_norm(g.full_name) then
    raise exception 'UA_SELF' using errcode = 'P0001';
  end if;
  insert into private.ua_entries (award_id, guest_id, nominee_key, nominee_name, nominee_usn)
  values (p_award, g.id, v_key, v_name, v_usn)
  on conflict (award_id, guest_id) do update
    set nominee_key = excluded.nominee_key, nominee_name = excluded.nominee_name, nominee_usn = excluded.nominee_usn, updated_at = now();
  return json_build_object('award', p_award, 'mine', v_name);
end $$;

-- admin view: add the switch's state
create or replace function public.admin_unofficial()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return json_build_object(
    'open', (select unofficial_open from public.event_state where id = 1),
    'test_on', (select unofficial_test_on from public.event_state where id = 1),
    'award', (select unofficial_award from public.event_state where id = 1),
    'step', (select unofficial_step from public.event_state where id = 1),
    'awards', coalesce((
      select json_agg(json_build_object(
        'id', a.id, 'emoji', a.emoji, 'title', a.title, 'blurb', a.blurb, 'winner_key', a.winner_key, 'test', a.is_test,
        'total', (select count(*) from private.ua_entries e where e.award_id = a.id),
        'tally', coalesce((select json_agg(json_build_object('key', t.nominee_key, 'name', t.name, 'usn', t.usn, 'votes', t.votes)) from private.ua_tally(a.id) t), '[]'::json),
        'nominees', coalesce((select json_agg(json_build_object('key', n.nominee_key, 'name', n.name, 'votes', n.votes, 'winner', n.is_winner)) from private.ua_nominees(a.id) n), '[]'::json)
      ) order by a.id) from private.ua_awards a
    ), '[]'::json)
  );
end $$;

create or replace function public.admin_unofficial_test(p_on boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.require_organizer();
  update public.event_state set unofficial_test_on = p_on, updated_at = now() where id = 1;
end $$;

revoke execute on function public.admin_unofficial_test(boolean) from public, anon;
grant execute on function public.admin_unofficial_test(boolean) to authenticated;
