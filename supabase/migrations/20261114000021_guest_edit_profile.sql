-- Guests see and change their own profile photo and yearbook tagline (My Invitation page).
--
--   my_profile(token)                         their photo (a 1-hour signed link), tagline and yearbook status
--   update_my_profile(token, photo, tagline)  changes either or both, on the registration and the yearbook
--                                             entry. A change sends the yearbook entry back to "pending":
--                                             the yearbook only ever shows what an organizer approved.
--
-- Photos live in the private "portraits" bucket. The photo link is signed here exactly as the storage
-- service signs its own (HS256 over {"url": "<bucket>/<object>", iat, exp} with the project's JWT secret),
-- so a guest can see only their own photo, for an hour. The secret sits in private.secrets
-- ('jwt_secret', copied from the server's .env at install time, never in this file), which no API role
-- can read.

create or replace function private.b64url(b bytea)
returns text language sql immutable as $$
  select translate(rtrim(encode(b, 'base64'), '='), E'+/\n', '-_');
$$;

create or replace function private.sign_portrait(p_path text, p_seconds int default 3600)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_secret text := (select value from private.secrets where name = 'jwt_secret');
  v_base text := 'https://waltz-api.baddieai.cloud';
  v_data text;
  v_now int := extract(epoch from now())::int;
begin
  if p_path is null or v_secret is null then return null; end if;
  v_data := private.b64url(convert_to('{"alg":"HS256","typ":"JWT"}', 'utf8')) || '.' ||
            private.b64url(convert_to(json_build_object('url', 'portraits/' || p_path, 'iat', v_now, 'exp', v_now + p_seconds)::text, 'utf8'));
  return v_base || '/storage/v1/object/sign/portraits/' || p_path || '?token=' || v_data || '.' ||
         private.b64url(extensions.hmac(convert_to(v_data, 'utf8'), convert_to(v_secret, 'utf8'), 'sha256'));
end $$;
revoke all on function private.b64url(bytea), private.sign_portrait(text, int) from public, anon, authenticated;

create or replace function public.my_profile(p_token text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_status text;
begin
  select y.status::text into v_status from public.yearbook_entries y where y.guest_id = g.id;
  return json_build_object(
    'photo_url', private.sign_portrait(g.photo_path),
    'tagline', g.tagline,
    'yearbook_status', v_status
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
  if p_tagline is not null and (v_tagline is null or char_length(v_tagline) < 2) then raise exception 'TAGLINE_REQUIRED' using errcode = 'P0001'; end if;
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

revoke execute on function public.my_profile(text), public.update_my_profile(text, text, text) from public;
grant execute on function public.my_profile(text), public.update_my_profile(text, text, text) to anon, authenticated;
