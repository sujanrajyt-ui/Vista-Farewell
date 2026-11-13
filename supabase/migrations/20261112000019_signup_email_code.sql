-- Registering now needs a 6-digit code sent to the email, so nobody signs up with a fake or
-- mistyped address (that email is also how a guest gets their pass back on a new phone).
--
--   request_signup_code(email, usn)   checks the USN and email can register, then emails a code
--                                     (valid 10 minutes). Replies {"sent": false, "reason": ...}
--                                     instead of raising for "already registered", so the rate limits stick.
--   check_signup_code(email, code)    tells the form whether the code is right before the photo uploads
--                                     (wrong tries are counted; 5 and the code is spent).
--   register_guest(..., p_code)       the only way in: refuses without the right, unexpired code.
-- The old 8-argument register_guest is dropped so the check cannot be skipped.

create table if not exists private.signup_codes (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);
revoke all on table private.signup_codes from public, anon, authenticated;

create or replace function private.usn_allowed(p_usn text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_usn ~ '^NNM?[0-9]{2}[A-Z]{2,4}[0-9]{2,3}$'
      or exists (select 1 from private.batchmates b where b.usn = p_usn);
$$;
revoke all on function private.usn_allowed(text) from public, anon, authenticated;

create or replace function public.request_signup_code(p_email text, p_student_id text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_usn text := upper(regexp_replace(coalesce(p_student_id, ''), '\s+', '', 'g'));
  v_code text;
begin
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if not private.usn_allowed(v_usn) then raise exception 'USN_NOT_ALLOWED' using errcode = 'P0001'; end if;
  if not exists (select 1 from private.secrets where name = 'mail_api_key')
     or not exists (select 1 from private.secrets where name = 'mail_from') then
    raise exception 'EMAIL_NOT_READY' using errcode = 'P0001';
  end if;
  perform private.rate_limit('signup-code', private.caller_fingerprint(), 6, interval '15 minutes');
  perform private.bump_bucket('signup-code-email:' || private.hash_token(v_email), 3, interval '15 minutes');

  if exists (select 1 from public.guests where email = v_email) then
    return json_build_object('sent', false, 'reason', 'email_registered');
  end if;
  if exists (select 1 from public.guests where lower(student_id) = lower(v_usn)) then
    return json_build_object('sent', false, 'reason', 'usn_registered');
  end if;

  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into private.signup_codes (email, code_hash, expires_at, attempts, created_at)
  values (v_email, private.code_hash('signup:' || v_email, v_code), now() + interval '10 minutes', 0, now())
  on conflict (email) do update
    set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = excluded.created_at;
  perform private.send_mail(
    v_email,
    'Your Last Waltz code: ' || v_code,
    '<div style="font-family:Georgia,serif;background:#1d1118;color:#f3ebdd;padding:32px;text-align:center">'
      || '<p style="letter-spacing:4px;font-size:13px;color:#c9a66b;margin:0">THE LAST WALTZ</p>'
      || '<p style="font-size:18px;margin:18px 0 6px">Your code to finish registering</p>'
      || '<p style="font-size:40px;letter-spacing:10px;font-family:Arial,sans-serif;margin:8px 0;color:#ffffff"><b>' || v_code || '</b></p>'
      || '<p style="font-size:14px;color:#c8b8a6">It works for 10 minutes. If you didn''t ask for it, you can ignore this email.</p></div>',
    'Your Last Waltz registration code is ' || v_code || E'.\nIt works for 10 minutes. If you didn''t ask for it, you can ignore this email.');
  return json_build_object('sent', true);
end $$;

-- shared by check_signup_code and register_guest: returns null when the code is right
create or replace function private.signup_code_problem(p_email text, p_code text, p_consume boolean)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_row private.signup_codes;
  v_code text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
begin
  select * into v_row from private.signup_codes where email = p_email for update;
  if not found or v_row.expires_at < now() or v_row.attempts >= 5 then
    return json_build_object('error', 'CODE_EXPIRED');
  end if;
  if private.code_hash('signup:' || p_email, v_code) <> v_row.code_hash then
    update private.signup_codes set attempts = attempts + 1 where email = p_email;
    return json_build_object('error', 'CODE_WRONG', 'tries_left', greatest(0, 4 - v_row.attempts));
  end if;
  if p_consume then delete from private.signup_codes where email = p_email; end if;
  return null;
end $$;
revoke all on function private.signup_code_problem(text, text, boolean) from public, anon, authenticated;

create or replace function public.check_signup_code(p_email text, p_code text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare v_problem json;
begin
  perform private.rate_limit('signup-check', private.caller_fingerprint(), 20, interval '15 minutes');
  v_problem := private.signup_code_problem(lower(btrim(coalesce(p_email, ''))), p_code, false);
  return coalesce(v_problem, json_build_object('ok', true));
end $$;

drop function if exists public.register_guest(text, text, text, text, text, text, text, text);
create function public.register_guest(
  p_full_name text, p_email text, p_student_id text,
  p_department text default null, p_batch text default null,
  p_dietary text default null, p_photo_path text default null,
  p_tagline text default null, p_code text default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_guest public.guests;
  v_problem json;
begin
  perform private.rate_limit('register', private.caller_fingerprint(), 12, interval '10 minutes');

  p_full_name := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  p_email := lower(btrim(coalesce(p_email, '')));
  p_student_id := upper(regexp_replace(coalesce(p_student_id, ''), '\s+', '', 'g'));
  p_tagline := btrim(regexp_replace(coalesce(p_tagline, ''), '\s+', ' ', 'g'));

  if char_length(p_full_name) < 2 then raise exception 'NAME_REQUIRED' using errcode = 'P0001'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if char_length(p_student_id) < 2 then raise exception 'STUDENT_ID_REQUIRED' using errcode = 'P0001'; end if;
  if not private.usn_allowed(p_student_id) then raise exception 'USN_NOT_ALLOWED' using errcode = 'P0001'; end if;
  if p_photo_path is null then raise exception 'PHOTO_REQUIRED' using errcode = 'P0001'; end if;
  if p_photo_path !~ '^portraits/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  if char_length(p_tagline) < 2 then raise exception 'TAGLINE_REQUIRED' using errcode = 'P0001'; end if;
  if char_length(p_tagline) > 120 then raise exception 'TAGLINE_TOO_LONG' using errcode = 'P0001'; end if;
  if exists (select 1 from public.guests where email = p_email) then
    raise exception 'ALREADY_REGISTERED_EMAIL' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.guests where lower(student_id) = lower(p_student_id)) then
    raise exception 'ALREADY_REGISTERED_ID' using errcode = 'P0001';
  end if;

  -- the email must be proven: the code it received, used once
  v_problem := private.signup_code_problem(p_email, p_code, true);
  if v_problem is not null then
    raise exception '%', v_problem ->> 'error' using errcode = 'P0001';
  end if;

  insert into public.guests (guest_code, full_name, email, student_id, department, batch, dietary, photo_path, tagline, token_hash)
  values (private.new_guest_code(), p_full_name, p_email, p_student_id,
          nullif(btrim(coalesce(p_department, '')), ''), nullif(btrim(coalesce(p_batch, '')), ''),
          nullif(btrim(coalesce(p_dietary, '')), ''), p_photo_path, p_tagline, private.hash_token(v_token))
  returning * into v_guest;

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
exception when unique_violation then
  raise exception 'ALREADY_REGISTERED' using errcode = 'P0001';
end $$;

revoke execute on function public.register_guest(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.register_guest(text, text, text, text, text, text, text, text, text) to anon, authenticated;
revoke execute on function public.request_signup_code(text, text), public.check_signup_code(text, text) from public;
grant execute on function public.request_signup_code(text, text), public.check_signup_code(text, text) to anon, authenticated;
