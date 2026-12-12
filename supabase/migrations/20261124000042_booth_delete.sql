-- 42: organisers can delete a photobooth reel from the album: the row goes, and its file path is
-- returned so the admin page removes the picture from storage too.
create or replace function public.admin_booth_delete(p_id uuid)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v_path text;
begin
  perform private.require_organizer();
  delete from private.booth_reels where id = p_id returning path into v_path;
  return v_path;
end $$;
revoke execute on function public.admin_booth_delete(uuid) from public, anon;
grant execute on function public.admin_booth_delete(uuid) to authenticated;
