-- 47: a food coupon QR on every pass, scanned by the same door scanner, and a voting round for
-- the write-in awards (the top 4 named in each award become the finalists guests vote on).

-- ─── Food coupon ────────────────────────────────────────────────────────────────
-- Payload LWF1:<guest_code>:<food_secret>. One meal per guest: the first scan marks it served.
alter table public.guests
  add column if not exists food_secret text not null default encode(extensions.gen_random_bytes(9), 'hex'),
  add column if not exists food_served_at timestamptz,
  add column if not exists food_served_by uuid;

create or replace function public.get_my_pass(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return json_build_object(
    'guest_code', g.guest_code,
    'full_name', g.full_name,
    'department', g.department,
    'batch', g.batch,
    'qr_payload', 'LW1:' || g.guest_code || ':' || g.qr_secret,
    'food_qr_payload', 'LWF1:' || g.guest_code || ':' || g.food_secret,
    'checked_in_at', g.checked_in_at,
    'food_served_at', g.food_served_at,
    'photo_path', g.photo_path,
    'voted_poll_ids', coalesce((select json_agg(v.poll_id) from public.votes v where v.guest_id = g.id), '[]'::json),
    'voted_song_ids', coalesce((select json_agg(s.song_id) from public.song_votes s where s.guest_id = g.id), '[]'::json),
    'yearbook', (select row_to_json(y) from (
      select display_name, department, photo_path, favourite_memory, quote, one_word, message_to_juniors, status
      from public.yearbook_entries where guest_id = g.id) y)
  );
end $$;

-- The one scanner: entry passes (LW1) check the guest in, food coupons (LWF1) mark the meal served.
create or replace function public.check_in_qr(p_payload text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare parts text[]; g public.guests;
begin
  perform private.require_organizer();
  parts := string_to_array(btrim(coalesce(p_payload, '')), ':');
  if array_length(parts, 1) = 3 and parts[1] = 'LWF1' then
    select * into g from public.guests where guest_code = parts[2] for update;
    if not found or g.food_secret <> parts[3] then
      return json_build_object('status', 'invalid', 'kind', 'food', 'reason', 'Food coupon not recognised');
    end if;
    if g.food_served_at is not null then
      return json_build_object('status', 'food_duplicate', 'kind', 'food', 'guest_code', g.guest_code, 'full_name', g.full_name,
        'department', g.department, 'batch', g.batch, 'checked_in_at', g.checked_in_at, 'food_served_at', g.food_served_at,
        'photo_path', g.photo_path);
    end if;
    update public.guests set food_served_at = now(), food_served_by = auth.uid() where id = g.id returning * into g;
    return json_build_object('status', 'food_ok', 'kind', 'food', 'guest_code', g.guest_code, 'full_name', g.full_name,
      'department', g.department, 'batch', g.batch, 'checked_in_at', g.checked_in_at, 'food_served_at', g.food_served_at,
      'photo_path', g.photo_path);
  end if;

  if array_length(parts, 1) <> 3 or parts[1] <> 'LW1' then
    return json_build_object('status', 'invalid', 'kind', 'entry', 'reason', 'Not a Last Waltz pass or food coupon');
  end if;
  select * into g from public.guests where guest_code = parts[2] for update;
  if not found or g.qr_secret <> parts[3] then
    return json_build_object('status', 'invalid', 'kind', 'entry', 'reason', 'Pass not recognised or revoked');
  end if;
  if g.checked_in_at is not null then
    return json_build_object('status', 'duplicate', 'kind', 'entry', 'guest_code', g.guest_code, 'full_name', g.full_name,
      'department', g.department, 'batch', g.batch, 'checked_in_at', g.checked_in_at, 'photo_path', g.photo_path);
  end if;
  update public.guests set checked_in_at = now(), checked_in_by = auth.uid(), checkin_method = 'qr'
   where id = g.id returning * into g;
  return json_build_object('status', 'ok', 'kind', 'entry', 'guest_code', g.guest_code, 'full_name', g.full_name,
    'department', g.department, 'batch', g.batch, 'checked_in_at', g.checked_in_at, 'photo_path', g.photo_path);
end $$;

-- ─── Awards: nominations, then voting on the top 4 ──────────────────────────────────
alter table public.event_state
  add column if not exists unofficial_phase text not null default 'nominate';
do $$ begin
  alter table public.event_state add constraint event_state_unofficial_phase_check check (unofficial_phase in ('nominate', 'vote'));
exception when duplicate_object then null; end $$;

-- the finalists, fixed when voting starts (later merges of nominations don't move them)
create table if not exists private.ua_finalists (
  award_id int not null references private.ua_awards(id) on delete cascade,
  nominee_key text not null,
  name text not null,
  usn text,
  ord int not null,
  primary key (award_id, nominee_key)
);
-- one vote per guest per award; who voted for whom is never shown to anyone
create table if not exists private.ua_votes (
  award_id int not null,
  guest_id uuid not null references public.guests(id) on delete cascade,
  nominee_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (award_id, guest_id),
  foreign key (award_id, nominee_key) references private.ua_finalists(award_id, nominee_key) on delete cascade
);
create index if not exists ua_votes_award_key on private.ua_votes (award_id, nominee_key);
revoke all on table private.ua_finalists, private.ua_votes from public, anon, authenticated;

create or replace function private.ua_phase()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select unofficial_phase from public.event_state where id = 1), 'nominate');
$$;

-- On stage: nominations phase as before (top 3, or 4 once there are enough entries); voting phase
-- the finalists, most votes first; the winner is the organisers' pick or the most votes
create or replace function private.ua_nominees(p_award int)
returns table (nominee_key text, name text, usn text, votes int, is_winner boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_total int;
  v_people int;
  v_n int;
  v_pick text := (select a.winner_key from private.ua_awards a where a.id = p_award);
begin
  if private.ua_phase() = 'vote' then
    return query
      with t as (
        select f.nominee_key, f.name, f.usn, f.ord,
               (select count(*)::int from private.ua_votes v where v.award_id = p_award and v.nominee_key = f.nominee_key) as votes
          from private.ua_finalists f where f.award_id = p_award),
           w as (select coalesce((select t.nominee_key from t where t.nominee_key = v_pick),
                                 (select t.nominee_key from t order by t.votes desc, t.ord asc limit 1)) as k)
      select t.nominee_key, t.name, t.usn, t.votes, t.nominee_key = (select k from w)
        from t order by t.votes desc, t.ord asc;
    return;
  end if;
  v_total := (select count(*) from private.ua_entries e where e.award_id = p_award);
  v_people := (select count(distinct e.nominee_key) from private.ua_entries e where e.award_id = p_award);
  v_n := case when v_total >= 20 and v_people >= 4 then 4 else 3 end;
  return query
    with t as (select x.nominee_key, x.name, x.usn, x.votes from private.ua_tally(p_award) x limit v_n),
         w as (select coalesce((select t.nominee_key from t where t.nominee_key = v_pick), (select t.nominee_key from t limit 1)) as k)
    select t.nominee_key, t.name, t.usn, t.votes, t.nominee_key = (select k from w) from t;
end $$;

-- Switch phase. Going to voting takes the top 4 named in each award as its finalists (keeping
-- votes already cast for anyone still in), clears tie picks, and opens voting.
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
  update private.ua_awards set winner_key = null;
end $$;

create or replace function public.unofficial_awards(p_token text default null, p_include_test boolean default false)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_guest uuid;
  v_test boolean := coalesce((select unofficial_test_on from public.event_state where id = 1), false);
  v_phase text := private.ua_phase();
begin
  if p_token is not null then
    begin
      v_guest := (private.guest_from_token(p_token)).id;
    exception when others then v_guest := null;
    end;
  end if;
  return json_build_object(
    'open', (select unofficial_open from public.event_state where id = 1),
    'phase', v_phase,
    'awards', coalesce((
      select json_agg(json_build_object(
        'id', a.id, 'emoji', a.emoji, 'title', a.title, 'blurb', a.blurb, 'test', a.is_test, 'mine', e.nominee_name,
        'my_vote', case when v_phase = 'vote' then (select v.nominee_key from private.ua_votes v where v.award_id = a.id and v.guest_id = v_guest) end,
        'finalists', case when v_phase = 'vote' then coalesce((
          select json_agg(json_build_object(
                   'key', f.nominee_key, 'name', f.name,
                   'photo', private.sign_portrait((select y.photo_path from public.yearbook_entries y join public.guests gg on gg.id = y.guest_id
                                                    where f.usn is not null and upper(gg.student_id) = f.usn and y.status = 'approved' limit 1), 7200)
                 ) order by f.ord)
            from private.ua_finalists f where f.award_id = a.id), '[]'::json) end
      ) order by a.id)
        from private.ua_awards a
        left join private.ua_entries e on e.award_id = a.id and e.guest_id = v_guest
       where v_test or not a.is_test
    ), '[]'::json)
  );
end $$;

create or replace function public.unofficial_nominate(p_token text, p_award int, p_usn text default null, p_name text default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_name text;
  v_usn text;
  v_key text;
begin
  perform private.bump_bucket('ua:' || g.id::text, 60, interval '1 hour');
  if private.ua_phase() = 'vote' then raise exception 'UA_VOTING' using errcode = 'P0001'; end if;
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

create or replace function public.unofficial_vote(p_token text, p_award int, p_key text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  f private.ua_finalists;
begin
  perform private.bump_bucket('uav:' || g.id::text, 80, interval '1 hour');
  if private.ua_phase() <> 'vote' then raise exception 'UA_NOT_VOTING' using errcode = 'P0001'; end if;
  if not (select unofficial_open from public.event_state where id = 1) then
    raise exception 'UA_VOTE_CLOSED' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from private.ua_awards a
     where a.id = p_award
       and (not a.is_test or coalesce((select unofficial_test_on from public.event_state where id = 1), false))
  ) then
    raise exception 'UA_UNKNOWN' using errcode = 'P0001';
  end if;
  select * into f from private.ua_finalists x where x.award_id = p_award and x.nominee_key = p_key;
  if not found then raise exception 'UA_NOT_FINALIST' using errcode = 'P0001'; end if;
  if (f.usn is not null and f.usn = upper(g.student_id)) or private.ua_norm(f.name) = private.ua_norm(g.full_name) then
    raise exception 'UA_SELF_VOTE' using errcode = 'P0001';
  end if;
  insert into private.ua_votes (award_id, guest_id, nominee_key) values (p_award, g.id, p_key)
  on conflict (award_id, guest_id) do update set nominee_key = excluded.nominee_key, updated_at = now();
  return json_build_object('award', p_award, 'my_vote', p_key);
end $$;

-- Remove: takes back the nomination, or in the voting round the vote
create or replace function public.unofficial_withdraw(p_token text, p_award int)
returns void language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  if not (select unofficial_open from public.event_state where id = 1) then raise exception 'UA_CLOSED' using errcode = 'P0001'; end if;
  if private.ua_phase() = 'vote' then
    delete from private.ua_votes where award_id = p_award and guest_id = g.id;
  else
    delete from private.ua_entries where award_id = p_award and guest_id = g.id;
  end if;
end $$;

-- Organisers: totals only (never who named or voted for whom)
create or replace function public.admin_unofficial()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return json_build_object(
    'open', (select unofficial_open from public.event_state where id = 1),
    'phase', private.ua_phase(),
    'test_on', (select unofficial_test_on from public.event_state where id = 1),
    'award', (select unofficial_award from public.event_state where id = 1),
    'step', (select unofficial_step from public.event_state where id = 1),
    'awards', coalesce((
      select json_agg(json_build_object(
        'id', a.id, 'emoji', a.emoji, 'title', a.title, 'blurb', a.blurb, 'winner_key', a.winner_key, 'test', a.is_test,
        'total', (select count(*) from private.ua_entries e where e.award_id = a.id),
        'vote_total', (select count(*) from private.ua_votes v where v.award_id = a.id),
        'tally', coalesce((select json_agg(json_build_object('key', t.nominee_key, 'name', t.name, 'usn', t.usn, 'votes', t.votes)) from private.ua_tally(a.id) t), '[]'::json),
        'nominees', coalesce((select json_agg(json_build_object('key', n.nominee_key, 'name', n.name, 'votes', n.votes, 'winner', n.is_winner)) from private.ua_nominees(a.id) n), '[]'::json)
      ) order by a.id) from private.ua_awards a
    ), '[]'::json)
  );
end $$;

revoke all on function private.ua_phase() from public, anon, authenticated;
revoke execute on function public.unofficial_vote(text, int, text), public.admin_unofficial_phase(text) from public;
grant execute on function public.unofficial_vote(text, int, text) to anon, authenticated;
grant execute on function public.admin_unofficial_phase(text) to authenticated;
