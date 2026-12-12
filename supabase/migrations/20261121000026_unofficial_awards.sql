-- Unofficial Awards: write-in nominations (no fixed nominees, no voting list) and a live award show.
--
-- Guests (registered only) type a name for each award; picking a name from the batch list ties the
-- entry to that batchmate (by USN) so spellings never split the count, free text is allowed too.
-- One nomination per guest per award, changeable while nominations are open. No self-nominations.
-- Who nominated whom is kept only to enforce "one per guest" and is never shown to anyone.
--
-- On the night the admin steps the show forward from the admin page; the projector reads
-- unofficial_show_state(), which reveals only what the current step allows (nominees one by one,
-- then all of them, then the winner), so nobody can fetch a winner early.
-- Nominees per award: 4 when the award has at least 20 nominations over 4+ people, otherwise 3.

alter type public.projector_mode add value if not exists 'unofficial';

alter table public.event_state add column if not exists unofficial_open boolean not null default true;
alter table public.event_state add column if not exists unofficial_award int;
alter table public.event_state add column if not exists unofficial_step int not null default 0;

create table if not exists private.ua_awards (
  id int primary key,
  emoji text not null,
  title text not null,
  blurb text not null,
  winner_key text,  -- an organizer's pick when the top count is tied
  is_test boolean not null default false  -- organisers' practice award: hidden from guests, never in the show order
);
alter table private.ua_awards add column if not exists is_test boolean not null default false;
create table if not exists private.ua_entries (
  award_id int not null references private.ua_awards (id) on delete cascade,
  guest_id uuid not null references public.guests (id) on delete cascade,
  nominee_key text not null,      -- 'usn:NNM23IS001' or 'name:<lowercase name>'
  nominee_name text not null,
  nominee_usn text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (award_id, guest_id)
);
create index if not exists ua_entries_award_key on private.ua_entries (award_id, nominee_key);
revoke all on table private.ua_awards, private.ua_entries from public, anon, authenticated;

insert into private.ua_awards (id, emoji, title, blurb) values
  (1, '👻', 'The Phantom of the Lecture Hall', 'On the class list, in the photos, but in a lecture? Still a campus mystery.'),
  (2, '💅', 'The Parisian Passenger Princess', 'Group projects as luxury travel: no driving, just their name on the final PDF.'),
  (3, '📚', 'The Royal Scribe of Paris', 'Notes worthy of UNESCO status. The batch''s lifeline the night before every exam.'),
  (4, '🍎', 'The Professor''s Favourite Waltz', 'A permanent VIP pass to the faculty''s good books. Mistakes somehow forgiven.'),
  (5, '😴', 'The Sleeping Beauty of the Seine', 'Every lecture is a luxury sleep suite. One long power nap of a degree.'),
  (6, '💋', 'The Casanova of Campus', 'Can turn borrowing a pen into a love story, and a rumour across three departments.'),
  (7, '🦋', 'The Social Butterfly of Saint-Germain', 'Knows everyone''s business, even people they''ve never met.'),
  (8, '👑', 'The Belle of the Ball', 'Every college day is Paris Fashion Week: perfect outfit, perfect lighting.'),
  (9, '🥐', 'The Croissant Connoisseur', 'Knows the canteen menu by heart. Chief inspector of the campus Michelin Guide.'),
  (10, '💌', 'The Unsent Love Letter', 'The crush the whole batch knows about, except the person concerned.'),
  (11, '🗼', 'The Ambassador of the Campus', 'Friends with every department and every security guard. A 5-minute walk takes 40.')
on conflict (id) do update set emoji = excluded.emoji, title = excluded.title, blurb = excluded.blurb;

-- organisers' test award: not in the final list (guests only see it with ?test), skipped by the show order
insert into private.ua_awards (id, emoji, title, blurb, is_test) values
  (12, '🧪', 'Best VISTA Member', 'A test award for organisers to try nominating. Not part of the final list or the show.', true)
on conflict (id) do update set emoji = excluded.emoji, title = excluded.title, blurb = excluded.blurb, is_test = true;

create or replace function private.ua_norm(p text)
returns text language sql immutable as $$ select lower(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))) $$;

-- ── guests ──────────────────────────────────────────────────────────────────
create or replace function public.unofficial_awards(p_token text default null, p_include_test boolean default false)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_guest uuid;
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
       where p_include_test or not a.is_test
    ), '[]'::json)
  );
end $$;

-- the batch list for name suggestions (the same names the Batchmate Hunt already shows)
create or replace function public.unofficial_roster()
returns table (usn text, name text) language sql stable security definer set search_path = public as $$
  select b.usn, b.name from private.batchmates b order by b.name;
$$;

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
  if not exists (select 1 from private.ua_awards where id = p_award) then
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

create or replace function public.unofficial_withdraw(p_token text, p_award int)
returns void language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  if not (select unofficial_open from public.event_state where id = 1) then raise exception 'UA_CLOSED' using errcode = 'P0001'; end if;
  delete from private.ua_entries where award_id = p_award and guest_id = g.id;
end $$;

-- ── tally (shared by the admin page and the show) ───────────────────────────
create or replace function private.ua_tally(p_award int)
returns table (nominee_key text, name text, usn text, votes int, reached timestamptz)
language sql stable security definer set search_path = public as $$
  select e.nominee_key, (array_agg(e.nominee_name order by e.updated_at desc))[1], max(e.nominee_usn), count(*)::int, max(e.updated_at)
    from private.ua_entries e where e.award_id = p_award
   group by e.nominee_key
   order by count(*) desc, max(e.updated_at) asc;
$$;

-- how many nominees the show reveals, and who they are (winner first in this list)
create or replace function private.ua_nominees(p_award int)
returns table (nominee_key text, name text, usn text, votes int, is_winner boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_total int := (select count(*) from private.ua_entries e where e.award_id = p_award);
  v_people int := (select count(distinct e.nominee_key) from private.ua_entries e where e.award_id = p_award);
  v_n int := case when v_total >= 20 and v_people >= 4 then 4 else 3 end;
  v_pick text := (select a.winner_key from private.ua_awards a where a.id = p_award);
begin
  return query
    with t as (select x.nominee_key, x.name, x.usn, x.votes from private.ua_tally(p_award) x limit v_n),
         w as (select coalesce((select t.nominee_key from t where t.nominee_key = v_pick), (select t.nominee_key from t limit 1)) as k)
    select t.nominee_key, t.name, t.usn, t.votes, t.nominee_key = (select k from w) from t;
end $$;

-- ── admin ───────────────────────────────────────────────────────────────────
create or replace function public.admin_unofficial()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return json_build_object(
    'open', (select unofficial_open from public.event_state where id = 1),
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

create or replace function public.admin_unofficial_set(p_open boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.require_organizer();
  update public.event_state set unofficial_open = p_open, updated_at = now() where id = 1;
end $$;

-- fold one spelling into another (e.g. a nickname into the batchmate it means)
create or replace function public.admin_unofficial_merge(p_award int, p_from text, p_into text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_name text; v_usn text;
begin
  perform private.require_organizer();
  select nominee_name, nominee_usn into v_name, v_usn from private.ua_entries where award_id = p_award and nominee_key = p_into limit 1;
  if v_name is null then raise exception 'UA_UNKNOWN_PERSON' using errcode = 'P0001'; end if;
  update private.ua_entries set nominee_key = p_into, nominee_name = v_name, nominee_usn = v_usn where award_id = p_award and nominee_key = p_from;
end $$;

create or replace function public.admin_unofficial_remove(p_award int, p_key text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.require_organizer();
  delete from private.ua_entries where award_id = p_award and nominee_key = p_key;
end $$;

create or replace function public.admin_unofficial_winner(p_award int, p_key text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.require_organizer();
  update private.ua_awards set winner_key = p_key where id = p_award;
end $$;

-- move the show: award and step (0 title, 1..n nominees, n+1 all, n+2 winner); null award ends it
create or replace function public.admin_unofficial_show(p_award int, p_step int)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.require_organizer();
  update public.event_state
     set unofficial_award = p_award, unofficial_step = greatest(0, coalesce(p_step, 0)),
         projector_mode = case when p_award is null then 'ambient'::public.projector_mode else 'unofficial'::public.projector_mode end,
         updated_at = now()
   where id = 1;
end $$;

-- ── the projector ───────────────────────────────────────────────────────────
-- only what the current step allows: the award, the nominees revealed so far, the winner at the end
create or replace function public.unofficial_show_state()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_award int := (select unofficial_award from public.event_state where id = 1);
  v_step int := (select unofficial_step from public.event_state where id = 1);
  v_n int;
  a private.ua_awards;
begin
  if v_award is null then return json_build_object('award', null); end if;
  select * into a from private.ua_awards where id = v_award;
  select count(*) into v_n from private.ua_nominees(v_award);
  return json_build_object(
    'award', json_build_object('id', a.id, 'emoji', a.emoji, 'title', a.title, 'blurb', a.blurb, 'test', a.is_test,
      'number', case when a.is_test then null else (select count(*) from private.ua_awards x where not x.is_test and x.id <= a.id) end,
      'of', (select count(*) from private.ua_awards x where not x.is_test)),
    'step', v_step,
    'count', v_n,
    'nominees', coalesce((
      select json_agg(json_build_object(
               'name', s.name,
               'photo', private.sign_portrait((select y.photo_path from public.yearbook_entries y join public.guests gg on gg.id = y.guest_id
                                                where upper(gg.student_id) = s.usn and y.status = 'approved' limit 1), 7200),
               'winner', case when v_step >= v_n + 2 then s.is_winner else false end,
               'votes', case when v_step >= v_n + 2 and s.is_winner then s.votes end
             ) order by s.ord)
        from (select n.*, row_number() over (order by md5(n.nominee_key || v_award::text)) as ord from private.ua_nominees(v_award) n) s
       where s.ord <= least(v_step, v_n + 2)
    ), '[]'::json)
  );
end $$;

revoke all on function private.ua_norm(text), private.ua_tally(int), private.ua_nominees(int) from public, anon, authenticated;
revoke execute on function public.unofficial_awards(text, boolean), public.unofficial_roster(), public.unofficial_nominate(text, int, text, text),
  public.unofficial_withdraw(text, int), public.unofficial_show_state(), public.admin_unofficial(), public.admin_unofficial_set(boolean),
  public.admin_unofficial_merge(int, text, text), public.admin_unofficial_remove(int, text), public.admin_unofficial_winner(int, text),
  public.admin_unofficial_show(int, int) from public;
grant execute on function public.unofficial_awards(text, boolean), public.unofficial_roster(), public.unofficial_nominate(text, int, text, text),
  public.unofficial_withdraw(text, int), public.unofficial_show_state() to anon, authenticated;
grant execute on function public.admin_unofficial(), public.admin_unofficial_set(boolean), public.admin_unofficial_merge(int, text, text),
  public.admin_unofficial_remove(int, text), public.admin_unofficial_winner(int, text), public.admin_unofficial_show(int, int) to authenticated;
