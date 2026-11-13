-- Organizers can change a guest's profile photo and yearbook tagline (Admin -> Guests / Yearbook).
-- One call updates both places they live, so the pass, the name board and The Last Rewind agree:
--   public.guests (photo_path, tagline) and public.yearbook_entries (photo_path, quote).
-- An organizer's edit keeps the entry's approval status as it is. Pass null to leave a field alone.
-- Returns the replaced photo path, so the admin page can delete the old file once the change is saved.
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
  if p_tagline is not null and (v_tagline is null or char_length(v_tagline) < 2) then raise exception 'TAGLINE_REQUIRED' using errcode = 'P0001'; end if;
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
revoke execute on function public.admin_update_profile(uuid, text, text) from public, anon;
grant execute on function public.admin_update_profile(uuid, text, text) to authenticated;
