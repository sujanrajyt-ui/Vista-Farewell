-- 1) Simpler registration: name, email and USN only. Department, batch and food
--    preference are no longer asked for, so they become optional.
-- 2) Confessions can be addressed to a name ("To: ..."), and anyone can search a name
--    to read what was written to it — still anonymous, still visible only after an
--    organizer approves it (whispers stay 'pending' until moderated).

-- ── registration ─────────────────────────────────────────────────────────────
alter table public.guests alter column department drop not null;
alter table public.guests alter column batch drop not null;
alter table public.yearbook_entries alter column department drop not null;

drop function if exists public.register_guest(text, text, text, text, text, text, text);
create function public.register_guest(
  p_full_name text, p_email text, p_student_id text,
  p_department text default null, p_batch text default null,
  p_dietary text default null, p_photo_path text default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_guest public.guests;
begin
  perform private.rate_limit('register', private.caller_fingerprint(), 12, interval '10 minutes');

  p_full_name := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  p_email := lower(btrim(coalesce(p_email, '')));
  p_student_id := upper(regexp_replace(coalesce(p_student_id, ''), '\s+', '', 'g'));  -- USN, spaces removed

  if char_length(p_full_name) < 2 then raise exception 'NAME_REQUIRED' using errcode = 'P0001'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if char_length(p_student_id) < 2 then raise exception 'STUDENT_ID_REQUIRED' using errcode = 'P0001'; end if;
  if p_photo_path is not null and p_photo_path !~ '^portraits/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.guests where email = p_email) then
    raise exception 'ALREADY_REGISTERED_EMAIL' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.guests where lower(student_id) = lower(p_student_id)) then
    raise exception 'ALREADY_REGISTERED_ID' using errcode = 'P0001';
  end if;

  insert into public.guests (guest_code, full_name, email, student_id, department, batch, dietary, photo_path, token_hash)
  values (private.new_guest_code(), p_full_name, p_email, p_student_id,
          nullif(btrim(coalesce(p_department, '')), ''), nullif(btrim(coalesce(p_batch, '')), ''),
          nullif(btrim(coalesce(p_dietary, '')), ''), p_photo_path, private.hash_token(v_token))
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

-- ── confessions addressed to a name ──────────────────────────────────────────
alter table public.whispers
  add column if not exists to_name text check (to_name is null or char_length(to_name) between 1 and 60);
create index if not exists whispers_to_name_idx on public.whispers (lower(to_name));

drop function if exists public.submit_whisper(public.whisper_category, text, text, int);
create function public.submit_whisper(
  p_category public.whisper_category, p_body text,
  p_voice_path text default null, p_voice_seconds int default null,
  p_to_name text default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_open boolean;
  v_to text := nullif(btrim(regexp_replace(coalesce(p_to_name, ''), '\s+', ' ', 'g')), '');
begin
  select whispers_open into v_open from public.event_state where id = 1;
  if not coalesce(v_open, true) then raise exception 'WHISPERS_CLOSED' using errcode = 'P0001'; end if;

  perform private.rate_limit('whisper', private.caller_fingerprint(), 6, interval '10 minutes');
  perform private.rate_limit('whisper-global', 'all', 600, interval '1 minute');

  p_body := btrim(coalesce(p_body, ''));
  if char_length(p_body) < 1 and p_voice_path is null then raise exception 'EMPTY_WHISPER' using errcode = 'P0001'; end if;
  if char_length(p_body) > 1200 then raise exception 'WHISPER_TOO_LONG' using errcode = 'P0001'; end if;
  if v_to is not null and char_length(v_to) > 60 then raise exception 'NAME_TOO_LONG' using errcode = 'P0001'; end if;
  if p_voice_path is not null and p_voice_path !~ '^pending/[0-9a-f\-]{36}\.(webm|ogg|mp4|m4a)$' then
    raise exception 'VOICE_PATH_INVALID' using errcode = 'P0001';
  end if;
  if char_length(p_body) = 0 then p_body := '· a whisper in voice ·'; end if;

  -- Still anonymous: the recipient's name is part of the letter; the sender is never recorded.
  insert into public.whispers (category, body, voice_path, voice_seconds, auto_flags, to_name)
  values (coalesce(p_category, 'last_postcard'), p_body, p_voice_path,
          case when p_voice_path is null then null else least(greatest(coalesce(p_voice_seconds, 1), 1), 35) end,
          private.whisper_flags(p_body), v_to);

  return json_build_object('sealed', true);
end $$;

revoke execute on function public.register_guest(text, text, text, text, text, text, text) from public;
revoke execute on function public.submit_whisper(public.whisper_category, text, text, int, text) from public;
grant execute on function public.register_guest(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.submit_whisper(public.whisper_category, text, text, int, text) to anon, authenticated;
