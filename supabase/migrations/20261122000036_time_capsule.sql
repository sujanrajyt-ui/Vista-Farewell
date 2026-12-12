-- 36: Time capsule. Each guest writes one letter to themselves (editable until 30 Nov 2026), and it is
-- emailed back to them on 28 Nov 2027 at 9:00 IST. The guest sees their own letter until the capsule
-- closes; organisers can read the letters in the admin (the page says so). A daily pg_cron job sends
-- any letter that is due and not yet sent, so a day the server is down is caught up the next morning.
create extension if not exists pg_cron;

create table if not exists private.time_capsules (
  guest_id uuid primary key references public.guests(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  deliver_to text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  send_error text
);
revoke all on table private.time_capsules from public, anon, authenticated;

create or replace function private.capsule_closes_at() returns timestamptz language sql immutable as
$$ select timestamptz '2026-11-30 23:59:59+05:30' $$;
create or replace function private.capsule_delivers_at() returns timestamptz language sql immutable as
$$ select timestamptz '2027-11-28 09:00:00+05:30' $$;

create or replace function private.html_escape(p text) returns text language sql immutable as $$
  select replace(replace(replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
$$;

create or replace function private.capsule_state(p_guest uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_open boolean := now() < private.capsule_closes_at();
  c private.time_capsules;
begin
  select * into c from private.time_capsules where guest_id = p_guest;
  return json_build_object(
    'open', v_open,
    'closes_at', private.capsule_closes_at(),
    'delivers_at', private.capsule_delivers_at(),
    'default_email', (select email from public.guests where id = p_guest),
    'letter', case when c.guest_id is null then null else json_build_object(
      -- once the capsule closes the letter is kept from the guest too, until it arrives
      'body', case when v_open then c.body end,
      'deliver_to', c.deliver_to,
      'updated_at', c.updated_at,
      'sent_at', c.sent_at) end
  );
end $$;

create or replace function public.time_capsule(p_token text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return private.capsule_state(g.id);
end $$;

create or replace function public.time_capsule_save(p_token text, p_body text, p_email text default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_body text := btrim(coalesce(p_body, ''));
  v_email text := lower(btrim(coalesce(nullif(btrim(p_email), ''), g.email, '')));
  v_first boolean;
begin
  perform private.bump_bucket('capsule:' || g.id::text, 40, interval '1 hour');
  if now() >= private.capsule_closes_at() then raise exception 'CAPSULE_CLOSED' using errcode = 'P0001'; end if;
  if char_length(v_body) < 1 then raise exception 'CAPSULE_EMPTY' using errcode = 'P0001'; end if;
  if char_length(v_body) > 4000 then raise exception 'CAPSULE_TOO_LONG' using errcode = 'P0001'; end if;
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;

  insert into private.time_capsules as c (guest_id, body, deliver_to)
  values (g.id, v_body, v_email)
  on conflict (guest_id) do update set body = excluded.body, deliver_to = excluded.deliver_to, updated_at = now()
  returning (xmax = 0) into v_first;

  -- the first time: a short note to the delivery address, so a mistyped one is noticed now, not in a year
  if v_first then
    begin
      perform private.send_mail(
        v_email,
        'Your letter to yourself is saved',
        '<div style="font-family:Georgia,serif;background:#1d1118;color:#f3ebdd;padding:32px;text-align:center">'
          || '<p style="letter-spacing:4px;font-size:13px;color:#c9a66b;margin:0">THE LAST WALTZ</p>'
          || '<p style="font-size:20px;margin:18px 0 8px">Your letter to yourself is saved.</p>'
          || '<p style="font-size:16px;color:#e7dccb;margin:0 0 6px">It will arrive at this address on <b>28 November 2027</b>.</p>'
          || '<p style="font-size:14px;color:#c8b8a6;margin:14px 0 0">You can change it on the site until 30 November.</p></div>',
        E'Your letter to yourself is saved.\nIt will arrive at this address on 28 November 2027.\nYou can change it on the site until 30 November.');
    exception when others then
      null; -- the letter is saved either way
    end;
  end if;
  return private.capsule_state(g.id);
end $$;

create or replace function public.time_capsule_delete(p_token text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  if now() >= private.capsule_closes_at() then raise exception 'CAPSULE_CLOSED' using errcode = 'P0001'; end if;
  delete from private.time_capsules where guest_id = g.id;
  return private.capsule_state(g.id);
end $$;

-- organisers: every letter, newest first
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
          select g.full_name as name, g.department, c.deliver_to, c.body, c.created_at, c.updated_at, c.sent_at, c.send_error
            from private.time_capsules c
            join public.guests g on g.id = c.guest_id
        ) l), '[]'::json)
  );
end $$;

-- the delivery: every letter that is due and not yet sent
create or replace function private.send_time_capsules()
returns int language plpgsql volatile security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  if now() < private.capsule_delivers_at() then return 0; end if;
  for r in
    select c.guest_id, c.body, c.deliver_to, c.updated_at, g.full_name
      from private.time_capsules c
      join public.guests g on g.id = c.guest_id
     where c.sent_at is null
     order by c.created_at
     limit 250
       for update of c skip locked
  loop
    begin
      perform private.send_mail(
        r.deliver_to,
        'A letter from the night of the Last Waltz',
        '<div style="font-family:Georgia,serif;background:#1d1118;color:#f3ebdd;padding:32px 20px;text-align:center">'
          || '<p style="letter-spacing:4px;font-size:13px;color:#c9a66b;margin:0">THE LAST WALTZ · PROM IN PARIS</p>'
          || '<p style="font-size:20px;margin:18px 0 6px">Dear ' || private.html_escape(split_part(r.full_name, ' ', 1)) || ',</p>'
          || '<p style="font-size:16px;color:#e7dccb;margin:0 0 22px">A year ago, at the Last Waltz, you wrote yourself a letter. Here it is.</p>'
          || '<div style="background:#f3ebdd;color:#2a1d1a;text-align:left;padding:26px 24px;border-radius:4px;max-width:560px;margin:0 auto;'
          || 'font-size:17px;line-height:1.6;white-space:pre-wrap">' || replace(private.html_escape(r.body), E'\n', '<br>') || '</div>'
          || '<p style="font-size:13px;color:#c8b8a6;margin:16px 0 0">Written ' || to_char(r.updated_at at time zone 'Asia/Kolkata', 'FMDD Month YYYY') || '</p>'
          || '<p style="font-size:14px;color:#c9a66b;margin:26px 0 0">With love, from VISTA · NMAMIT</p></div>',
        'Dear ' || split_part(r.full_name, ' ', 1) || E',\n\nA year ago, at the Last Waltz, you wrote yourself a letter. Here it is.\n\n'
          || r.body || E'\n\nWritten ' || to_char(r.updated_at at time zone 'Asia/Kolkata', 'FMDD Month YYYY')
          || E'\n\nWith love, from VISTA · NMAMIT');
      update private.time_capsules set sent_at = now(), send_error = null where guest_id = r.guest_id;
      n := n + 1;
    exception when others then
      update private.time_capsules set send_error = sqlerrm where guest_id = r.guest_id;
    end;
  end loop;
  return n;
end $$;

revoke all on function private.capsule_closes_at(), private.capsule_delivers_at(), private.html_escape(text),
  private.capsule_state(uuid), private.send_time_capsules() from public, anon, authenticated;
revoke execute on function public.time_capsule(text), public.time_capsule_save(text, text, text),
  public.time_capsule_delete(text), public.admin_time_capsules() from public;
grant execute on function public.time_capsule(text), public.time_capsule_save(text, text, text),
  public.time_capsule_delete(text) to anon, authenticated;
grant execute on function public.admin_time_capsules() to authenticated;

-- every morning at 9:00 IST (03:30 UTC); it does nothing until 28 Nov 2027
select cron.schedule('lw-time-capsules', '30 3 * * *', $$select private.send_time_capsules()$$);
