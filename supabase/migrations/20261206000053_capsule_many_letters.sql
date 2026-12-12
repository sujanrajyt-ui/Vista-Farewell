-- 53: the Time Capsule takes more than one letter per guest (up to 20), each to the writer or to
-- someone else (their name and email). All of them arrive on 28 November 2027. A letter to someone
-- else stays a surprise: nothing is sent to them now; the writer gets the "saved" note instead.
-- Pages opened before this change still call save/delete without the new arguments: they keep
-- editing the guest's own (first) letter, so nothing is duplicated.

alter table private.time_capsules add column if not exists id uuid not null default gen_random_uuid();
alter table private.time_capsules add column if not exists to_name text; -- null: a letter to yourself
alter table private.time_capsules drop constraint if exists time_capsules_pkey;
alter table private.time_capsules add primary key (id);
create index if not exists time_capsules_guest on private.time_capsules (guest_id, created_at);

create or replace function private.capsule_state(p_guest uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_open boolean := now() < private.capsule_closes_at();
  c private.time_capsules;
begin
  -- the first letter to yourself, for pages from before this change
  select * into c from private.time_capsules where guest_id = p_guest and to_name is null order by created_at limit 1;
  return json_build_object(
    'open', v_open,
    'closes_at', private.capsule_closes_at(),
    'delivers_at', private.capsule_delivers_at(),
    'default_email', (select email from public.guests where id = p_guest),
    'max_letters', 20,
    'letter', case when c.id is null then null else json_build_object(
      'body', case when v_open then c.body end, 'deliver_to', c.deliver_to, 'updated_at', c.updated_at, 'sent_at', c.sent_at) end,
    'letters', coalesce((
      select json_agg(json_build_object(
               'id', l.id, 'to_name', l.to_name, 'deliver_to', l.deliver_to,
               -- once the capsule closes, letters are kept from the guest too, until they arrive
               'body', case when v_open then l.body end,
               'updated_at', l.updated_at, 'sent_at', l.sent_at) order by l.created_at)
        from private.time_capsules l where l.guest_id = p_guest), '[]'::json)
  );
end $$;

drop function if exists public.time_capsule_save(text, text, text);
create or replace function public.time_capsule_save(
  p_token text, p_body text, p_email text default null,
  p_id uuid default null, p_to_name text default null, p_new boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_body text := btrim(coalesce(p_body, ''));
  v_to text := nullif(btrim(regexp_replace(coalesce(p_to_name, ''), '\s+', ' ', 'g')), '');
  v_email text;
  v_id uuid;
  v_first boolean := false;
begin
  perform private.bump_bucket('capsule:' || g.id::text, 60, interval '1 hour');
  if now() >= private.capsule_closes_at() then raise exception 'CAPSULE_CLOSED' using errcode = 'P0001'; end if;
  if char_length(v_body) < 1 then raise exception 'CAPSULE_EMPTY' using errcode = 'P0001'; end if;
  if char_length(v_body) > 100000 then raise exception 'CAPSULE_TOO_LONG' using errcode = 'P0001'; end if;
  if v_to is not null and char_length(v_to) > 60 then raise exception 'CAPSULE_NAME' using errcode = 'P0001'; end if;
  -- a letter to yourself may fall back to the email you registered with; to someone else, their email is needed
  v_email := lower(btrim(coalesce(nullif(btrim(p_email), ''), case when v_to is null then g.email end, '')));
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;

  if p_id is not null then
    update private.time_capsules set body = v_body, deliver_to = v_email, to_name = v_to, updated_at = now()
     where id = p_id and guest_id = g.id returning id into v_id;
    if v_id is null then raise exception 'CAPSULE_UNKNOWN' using errcode = 'P0001'; end if;
  elsif not p_new then
    -- a page from before multiple letters: it edits your own first letter
    update private.time_capsules set body = v_body, deliver_to = v_email, updated_at = now()
     where id = (select id from private.time_capsules where guest_id = g.id and to_name is null order by created_at limit 1)
     returning id into v_id;
  end if;
  if v_id is null then
    if (select count(*) from private.time_capsules where guest_id = g.id) >= 20 then
      raise exception 'CAPSULE_TOO_MANY' using errcode = 'P0001';
    end if;
    insert into private.time_capsules (guest_id, body, deliver_to, to_name) values (g.id, v_body, v_email, v_to) returning id into v_id;
    v_first := true;
  end if;

  -- a new letter: a short note to its writer, so a mistyped address is noticed now, not in a year.
  -- The recipient of a letter to someone else hears nothing until 2027.
  if v_first then
    begin
      perform private.send_mail(
        case when v_to is null then v_email else g.email end,
        case when v_to is null then 'Your letter to yourself is saved' else 'Your letter to ' || v_to || ' is saved' end,
        '<div style="font-family:Georgia,serif;background:#1d1118;color:#f3ebdd;padding:32px;text-align:center">'
          || '<p style="letter-spacing:4px;font-size:13px;color:#c9a66b;margin:0">THE LAST WALTZ</p>'
          || '<p style="font-size:20px;margin:18px 0 8px">'
          || case when v_to is null then 'Your letter to yourself is saved.' else 'Your letter to ' || private.html_escape(v_to) || ' is saved.' end || '</p>'
          || '<p style="font-size:16px;color:#e7dccb;margin:0 0 6px">It will arrive at <b>' || private.html_escape(v_email) || '</b> on <b>28 November 2027</b>.</p>'
          || '<p style="font-size:14px;color:#c8b8a6;margin:14px 0 0">You can change it on the site until 6 December.</p></div>',
        case when v_to is null then 'Your letter to yourself is saved.' else 'Your letter to ' || v_to || ' is saved.' end
          || E'\nIt will arrive at ' || v_email || E' on 28 November 2027.\nYou can change it on the site until 6 December.');
    exception when others then
      null; -- the letter is saved either way
    end;
  end if;
  return private.capsule_state(g.id);
end $$;

drop function if exists public.time_capsule_delete(text);
create or replace function public.time_capsule_delete(p_token text, p_id uuid default null)
returns json language plpgsql security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  if now() >= private.capsule_closes_at() then raise exception 'CAPSULE_CLOSED' using errcode = 'P0001'; end if;
  if p_id is not null then
    delete from private.time_capsules where id = p_id and guest_id = g.id;
  else
    -- a page from before multiple letters: it removes your own first letter
    delete from private.time_capsules
     where id = (select id from private.time_capsules where guest_id = g.id and to_name is null order by created_at limit 1);
  end if;
  return private.capsule_state(g.id);
end $$;

revoke execute on function public.time_capsule_save(text, text, text, uuid, text, boolean), public.time_capsule_delete(text, uuid) from public;
grant execute on function public.time_capsule_save(text, text, text, uuid, text, boolean), public.time_capsule_delete(text, uuid) to anon, authenticated;

create or replace function public.admin_time_capsules()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return json_build_object(
    'count', (select count(*) from private.time_capsules),
    'sent', (select count(*) from private.time_capsules where sent_at is not null),
    'failed', (select count(*) from private.time_capsules where sent_at is null and send_error is not null),
    'closes_at', private.capsule_closes_at(),
    'delivers_at', private.capsule_delivers_at(),
    'letters', coalesce((
      select json_agg(l order by l.updated_at desc)
        from (
          select c.id, g.full_name as name, g.department, c.to_name, c.deliver_to, c.body, c.created_at, c.updated_at, c.sent_at, c.send_error
            from private.time_capsules c
            join public.guests g on g.id = c.guest_id
        ) l), '[]'::json)
  );
end $$;

-- the server's own 2027 send (kept in step; the Google script is the main delivery now)
create or replace function private.send_time_capsules()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; v_hi text; v_intro text;
begin
  if now() < private.capsule_delivers_at() then return 0; end if;
  for r in
    select c.id, c.body, c.deliver_to, c.to_name, c.updated_at, g.full_name
      from private.time_capsules c join public.guests g on g.id = c.guest_id
     where c.sent_at is null order by c.created_at limit 250
       for update of c skip locked
  loop
    begin
      v_hi := coalesce(r.to_name, split_part(r.full_name, ' ', 1));
      v_intro := case when r.to_name is null then 'A year ago, at the Last Waltz, you wrote yourself a letter. Here it is.'
                      else 'A year ago, at the Last Waltz, ' || r.full_name || ' wrote you a letter. Here it is.' end;
      perform private.send_mail(
        r.deliver_to,
        case when r.to_name is null then 'A letter from the night of the Last Waltz' else 'A letter from ' || r.full_name || ' · the Last Waltz' end,
        '<div style="font-family:Georgia,serif;background:#1d1118;color:#f3ebdd;padding:32px 20px;text-align:center">'
          || '<p style="letter-spacing:4px;font-size:13px;color:#c9a66b;margin:0">THE LAST WALTZ · PROM IN PARIS</p>'
          || '<p style="font-size:20px;margin:18px 0 6px">Dear ' || private.html_escape(v_hi) || ',</p>'
          || '<p style="font-size:16px;color:#e7dccb;margin:0 0 22px">' || private.html_escape(v_intro) || '</p>'
          || '<div style="background:#f3ebdd;color:#2a1d1a;text-align:left;padding:26px 24px;border-radius:4px;max-width:560px;margin:0 auto;'
          || 'font-size:17px;line-height:1.6;white-space:pre-wrap">' || replace(private.html_escape(r.body), E'\n', '<br>') || '</div>'
          || '<p style="font-size:13px;color:#c8b8a6;margin:16px 0 0">Written ' || to_char(r.updated_at at time zone 'Asia/Kolkata', 'FMDD FMMonth YYYY') || '</p>'
          || '<p style="font-size:14px;color:#c9a66b;margin:26px 0 0">With love, from VISTA · NMAMIT</p></div>',
        'Dear ' || v_hi || E',\n\n' || v_intro || E'\n\n' || r.body
          || E'\n\nWritten ' || to_char(r.updated_at at time zone 'Asia/Kolkata', 'FMDD FMMonth YYYY') || E'\n\nWith love, from VISTA · NMAMIT');
      update private.time_capsules set sent_at = now(), send_error = null where id = r.id;
      n := n + 1;
    exception when others then
      update private.time_capsules set send_error = sqlerrm where id = r.id;
    end;
  end loop;
  return n;
end $$;
