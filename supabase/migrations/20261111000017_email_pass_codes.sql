-- Get your pass back on a new phone with a 6-digit code sent to the email you registered with.
--
--   request_pass_code(email)        emails a code (valid 10 minutes) if that email is on the guest list.
--                                   The reply is the same either way, so nobody can test which emails registered.
--   redeem_pass_code(email, code)   checks the code and returns a pass key for this device. Earlier devices
--                                   keep working (each device gets its own key in private.guest_devices).
--
-- Email goes out through pg_net (an HTTPS call made by the database after the transaction commits) to
-- Brevo or Resend. The provider key lives only in private.secrets, never in the website:
--   mail_provider   'brevo' or 'resend'
--   mail_api_key    the provider's API key
--   mail_from       sender address the provider has verified, e.g. waltz@vistafarwell.in
-- Until those are set, request_pass_code answers EMAIL_NOT_READY.

create extension if not exists pg_net;

-- ── extra devices per guest ─────────────────────────────────────────────────
create table if not exists private.guest_devices (
  token_hash text primary key,
  guest_id uuid not null references public.guests (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists guest_devices_guest_idx on private.guest_devices (guest_id, created_at desc);

create or replace function private.guest_from_token(p_token text)
returns public.guests language plpgsql stable security definer set search_path = public as $$
declare
  g public.guests;
  h text;
begin
  if p_token is null or char_length(p_token) < 32 then
    raise exception 'INVALID_TOKEN' using errcode = 'P0001';
  end if;
  h := private.hash_token(p_token);
  select * into g from public.guests where token_hash = h;
  if not found then
    select gg.* into g from private.guest_devices d join public.guests gg on gg.id = d.guest_id where d.token_hash = h;
  end if;
  if not found then
    raise exception 'INVALID_TOKEN' using errcode = 'P0001';
  end if;
  return g;
end $$;

-- an organizer re-issue still means "only the new pass works": it also signs out the extra devices
create or replace function public.reissue_pass(p_guest_id uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  perform private.require_organizer();
  update public.guests
     set token_hash = private.hash_token(v_token),
         qr_secret = encode(extensions.gen_random_bytes(12), 'hex')
   where id = p_guest_id;
  if not found then raise exception 'GUEST_NOT_FOUND' using errcode = 'P0001'; end if;
  delete from private.guest_devices where guest_id = p_guest_id;
  return json_build_object('token', v_token);
end $$;

-- ── codes ───────────────────────────────────────────────────────────────────
create table if not exists private.pass_codes (
  email text primary key,
  guest_id uuid not null references public.guests (id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);

create or replace function private.code_hash(p_email text, p_code text)
returns text language sql stable security definer set search_path = public as $$
  select private.hash_token((select value from private.secrets where name = 'rate_salt') || ':code:' || p_email || ':' || p_code);
$$;

create or replace function private.send_mail(p_to text, p_subject text, p_html text, p_text text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_provider text := (select value from private.secrets where name = 'mail_provider');
  v_key text := (select value from private.secrets where name = 'mail_api_key');
  v_from text := (select value from private.secrets where name = 'mail_from');
begin
  if v_key is null or v_from is null then
    raise exception 'EMAIL_NOT_READY' using errcode = 'P0001';
  end if;
  if v_provider = 'resend' then
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      body := jsonb_build_object('from', 'The Last Waltz <' || v_from || '>', 'to', jsonb_build_array(p_to),
                                 'subject', p_subject, 'html', p_html, 'text', p_text),
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      timeout_milliseconds := 10000);
  elsif v_provider = 'brevo' then
    perform net.http_post(
      url := 'https://api.brevo.com/v3/smtp/email',
      body := jsonb_build_object('sender', jsonb_build_object('name', 'The Last Waltz', 'email', v_from),
                                 'to', jsonb_build_array(jsonb_build_object('email', p_to)),
                                 'subject', p_subject, 'htmlContent', p_html, 'textContent', p_text),
      headers := jsonb_build_object('api-key', v_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
      timeout_milliseconds := 10000);
  else
    raise exception 'EMAIL_NOT_READY' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.request_pass_code(p_email text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_guest public.guests;
  v_code text;
begin
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if not exists (select 1 from private.secrets where name = 'mail_api_key')
     or not exists (select 1 from private.secrets where name = 'mail_from') then
    raise exception 'EMAIL_NOT_READY' using errcode = 'P0001';
  end if;
  -- per device, and per email address so nobody can flood one inbox
  perform private.rate_limit('pass-code', private.caller_fingerprint(), 6, interval '15 minutes');
  perform private.bump_bucket('pass-code-email:' || private.hash_token(v_email), 3, interval '15 minutes');

  select * into v_guest from public.guests where email = v_email;
  if found then
    v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
    insert into private.pass_codes (email, guest_id, code_hash, expires_at, attempts, created_at)
    values (v_email, v_guest.id, private.code_hash(v_email, v_code), now() + interval '10 minutes', 0, now())
    on conflict (email) do update
      set guest_id = excluded.guest_id, code_hash = excluded.code_hash, expires_at = excluded.expires_at,
          attempts = 0, created_at = excluded.created_at;
    perform private.send_mail(
      v_email,
      'Your Last Waltz code: ' || v_code,
      '<div style="font-family:Georgia,serif;background:#1d1118;color:#f3ebdd;padding:32px;text-align:center">'
        || '<p style="letter-spacing:4px;font-size:13px;color:#c9a66b;margin:0">THE LAST WALTZ</p>'
        || '<p style="font-size:18px;margin:18px 0 6px">Your code to open your invitation on this phone</p>'
        || '<p style="font-size:40px;letter-spacing:10px;font-family:Arial,sans-serif;margin:8px 0;color:#ffffff"><b>' || v_code || '</b></p>'
        || '<p style="font-size:14px;color:#c8b8a6">It works for 10 minutes. If you didn''t ask for it, you can ignore this email.</p></div>',
      'Your Last Waltz code is ' || v_code || E'.\nIt works for 10 minutes. If you didn''t ask for it, you can ignore this email.');
  end if;
  return json_build_object('sent', true);
end $$;

create or replace function public.redeem_pass_code(p_email text, p_code text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_code text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
  v_row private.pass_codes;
  v_guest public.guests;
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  perform private.rate_limit('pass-redeem', private.caller_fingerprint(), 15, interval '15 minutes');
  select * into v_row from private.pass_codes where email = v_email for update;
  if not found or v_row.expires_at < now() then
    raise exception 'CODE_EXPIRED' using errcode = 'P0001';
  end if;
  if v_row.attempts >= 5 then
    delete from private.pass_codes where email = v_email;
    raise exception 'CODE_EXPIRED' using errcode = 'P0001';
  end if;
  if private.code_hash(v_email, v_code) <> v_row.code_hash then
    update private.pass_codes set attempts = attempts + 1 where email = v_email;
    -- the failed attempt must be saved, so this returns instead of raising (a raise would undo it)
    return json_build_object('error', 'CODE_WRONG', 'tries_left', greatest(0, 4 - v_row.attempts));
  end if;

  delete from private.pass_codes where email = v_email;
  select * into v_guest from public.guests where id = v_row.guest_id;
  if not found then raise exception 'CODE_EXPIRED' using errcode = 'P0001'; end if;
  insert into private.guest_devices (token_hash, guest_id) values (private.hash_token(v_token), v_guest.id);
  -- keep the five newest extra devices
  delete from private.guest_devices
   where guest_id = v_guest.id
     and token_hash not in (select token_hash from private.guest_devices where guest_id = v_guest.id order by created_at desc limit 5);

  return json_build_object(
    'token', v_token,
    'guest_code', v_guest.guest_code,
    'full_name', v_guest.full_name,
    'department', v_guest.department,
    'batch', v_guest.batch,
    'qr_payload', 'LW1:' || v_guest.guest_code || ':' || v_guest.qr_secret,
    'checked_in_at', v_guest.checked_in_at,
    'photo_path', v_guest.photo_path
  );
end $$;

revoke all on table private.guest_devices, private.pass_codes from public, anon, authenticated;
revoke all on function private.code_hash(text, text), private.send_mail(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.request_pass_code(text), public.redeem_pass_code(text, text) from public;
grant execute on function public.request_pass_code(text), public.redeem_pass_code(text, text) to anon, authenticated;
