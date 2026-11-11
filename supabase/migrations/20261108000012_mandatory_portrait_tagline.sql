-- Every guest registers with a portrait and a yearbook tagline.
-- Guests who registered before this change keep working; only new registrations are checked.
alter table public.guests add column if not exists tagline text check (char_length(tagline) <= 120);

drop function if exists public.register_guest(text, text, text, text, text, text, text);
create function public.register_guest(
  p_full_name text, p_email text, p_student_id text,
  p_department text default null, p_batch text default null,
  p_dietary text default null, p_photo_path text default null,
  p_tagline text default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_guest public.guests;
begin
  perform private.rate_limit('register', private.caller_fingerprint(), 12, interval '10 minutes');

  p_full_name := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  p_email := lower(btrim(coalesce(p_email, '')));
  p_student_id := upper(regexp_replace(coalesce(p_student_id, ''), '\s+', '', 'g'));  -- USN, spaces removed
  p_tagline := btrim(regexp_replace(coalesce(p_tagline, ''), '\s+', ' ', 'g'));

  if char_length(p_full_name) < 2 then raise exception 'NAME_REQUIRED' using errcode = 'P0001'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if char_length(p_student_id) < 2 then raise exception 'STUDENT_ID_REQUIRED' using errcode = 'P0001'; end if;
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
revoke execute on function public.register_guest(text, text, text, text, text, text, text, text) from public;
grant execute on function public.register_guest(text, text, text, text, text, text, text, text) to anon, authenticated;
