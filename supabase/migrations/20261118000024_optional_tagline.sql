-- The yearbook tagline is optional now (organizers' call, 18 Nov). Registration, the guest's own
-- profile edit and the organizer edit accept no tagline (an empty one clears it), and a registrant on
-- the yearbook roster with a photo joins the yearbook queue with or without a tagline.

create or replace function public.register_guest(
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
  p_tagline := nullif(btrim(regexp_replace(coalesce(p_tagline, ''), '\s+', ' ', 'g')), '');  -- optional now

  if char_length(p_full_name) < 2 then raise exception 'NAME_REQUIRED' using errcode = 'P0001'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if char_length(p_student_id) < 2 then raise exception 'STUDENT_ID_REQUIRED' using errcode = 'P0001'; end if;
  if not private.usn_allowed(p_student_id) then raise exception 'USN_NOT_ALLOWED' using errcode = 'P0001'; end if;
  if p_photo_path is null then raise exception 'PHOTO_REQUIRED' using errcode = 'P0001'; end if;
  if p_photo_path !~ '^portraits/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_tagline, '')) > 120 then raise exception 'TAGLINE_TOO_LONG' using errcode = 'P0001'; end if;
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

create or replace function private.queue_yearbook_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.photo_path is not null
     and char_length(new.full_name) >= 2
     and exists (select 1 from private.yearbook_roster r where r.usn = upper(new.student_id)) then
    insert into public.yearbook_entries (guest_id, display_name, photo_path, quote, status)
    values (new.id, left(new.full_name, 80), new.photo_path, nullif(btrim(coalesce(new.tagline, '')), ''), 'pending')
    on conflict (guest_id) do nothing;
  end if;
  return new;
end $$;

create or replace function public.admin_update_profile(p_guest_id uuid, p_photo_path text default null, p_tagline text default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_old text;
  v_tagline text := nullif(btrim(regexp_replace(coalesce(p_tagline, ''), '\s+', ' ', 'g')), '');
begin
  perform private.require_organizer();
  if p_photo_path is null and p_tagline is null then raise exception 'NOTHING_TO_CHANGE' using errcode = 'P0001'; end if;
  if p_photo_path is not null and p_photo_path !~ '^portraits/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  -- an empty tagline clears it (taglines are optional)
  if v_tagline is not null and char_length(v_tagline) < 2 then raise exception 'TAGLINE_REQUIRED' using errcode = 'P0001'; end if;
  if char_length(coalesce(v_tagline, '')) > 120 then raise exception 'TAGLINE_TOO_LONG' using errcode = 'P0001'; end if;

  select photo_path into v_old from public.guests where id = p_guest_id for update;
  if not found then raise exception 'GUEST_NOT_FOUND' using errcode = 'P0001'; end if;

  update public.guests
     set photo_path = coalesce(p_photo_path, photo_path),
         tagline = case when p_tagline is null then tagline else v_tagline end
   where id = p_guest_id;
  update public.yearbook_entries
     set photo_path = coalesce(p_photo_path, photo_path),
         quote = case when p_tagline is null then quote else v_tagline end,
         updated_at = now()
   where guest_id = p_guest_id;

  return json_build_object(
    'replaced_photo', case when p_photo_path is not null and v_old is distinct from p_photo_path then v_old end
  );
end $$;

create or replace function public.update_my_profile(p_token text, p_photo_path text default null, p_tagline text default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_tagline text := nullif(btrim(regexp_replace(coalesce(p_tagline, ''), '\s+', ' ', 'g')), '');
begin
  perform private.bump_bucket('profile-edit:' || g.id::text, 8, interval '1 hour');
  if p_photo_path is null and p_tagline is null then raise exception 'NOTHING_TO_CHANGE' using errcode = 'P0001'; end if;
  if p_photo_path is not null and p_photo_path !~ '^portraits/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  -- an empty tagline clears it (taglines are optional)
  if v_tagline is not null and char_length(v_tagline) < 2 then raise exception 'TAGLINE_REQUIRED' using errcode = 'P0001'; end if;
  if char_length(coalesce(v_tagline, '')) > 120 then raise exception 'TAGLINE_TOO_LONG' using errcode = 'P0001'; end if;

  update public.guests
     set photo_path = coalesce(p_photo_path, photo_path),
         tagline = case when p_tagline is null then tagline else v_tagline end
   where id = g.id;
  update public.yearbook_entries
     set photo_path = coalesce(p_photo_path, photo_path),
         quote = case when p_tagline is null then quote else v_tagline end,
         status = 'pending',
         updated_at = now()
   where guest_id = g.id;

  return public.my_profile(p_token);
end $$;
