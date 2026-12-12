-- 44: back to attaching the reels to the booth email (what the organisers want). Attachments do
-- arrive: the mail log only showed them a few minutes late, which looked like a drop. The kept copy
-- in the album is separate, so deleting a reel there never breaks an email.
drop function if exists public.admin_booth_send(uuid, text);

-- the guest typed their email: every reel of this visit goes to them now
create or replace function public.admin_booth_send(p_session uuid, p_email text, p_images text[])
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_n int := coalesce(array_length(p_images, 1), 0);
  v_files jsonb;
begin
  perform private.require_organizer();
  perform private.bump_bucket('booth-send:' || auth.uid()::text, 40, interval '10 minutes');
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if v_n < 1 or v_n > 12 then raise exception 'BOOTH_REELS' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_images) i where char_length(i) > 4000000 or i !~ '^[A-Za-z0-9+/=]+$') then
    raise exception 'BOOTH_IMAGE' using errcode = 'P0001';
  end if;
  select jsonb_agg(jsonb_build_object('name', 'last-waltz-reel-' || n || '.jpg', 'content', img) order by n)
    into v_files from unnest(p_images) with ordinality as t(img, n);
  perform private.send_mail_files(
    v_email,
    'Your Last Waltz photobooth reels',
    '<div style="font-family:Georgia,serif;background:#3b1029;color:#f3ebdd;padding:32px 24px;text-align:center;border:1px solid #c9a66b">'
      || '<img src="https://vistanmamit.in/farewell/email/last-waltz.png" width="220" alt="The Last Waltz" style="width:220px;max-width:70%;height:auto">'
      || '<p style="font-style:italic;font-size:20px;color:#c9707e;margin:6px 0 0">Prom in Paris</p>'
      || '<p style="font-size:20px;margin:22px 0 8px;color:#f0d9a8">Your photobooth reels are here.</p>'
      || '<p style="font-size:16px;color:#e5d8c6;margin:0">' || v_n || case when v_n = 1 then ' reel is' else ' reels are' end
      || ' attached to this email. Save them, share them, keep them.</p>'
      || '<p style="font-size:12px;letter-spacing:4px;color:#d9b878;margin:26px 0 0">WITH LOVE · VISTA · NMAMIT · 28 NOVEMBER 2026</p></div>',
    E'Your Last Waltz photobooth reels are attached to this email.\nWith love, VISTA · NMAMIT · 28 November 2026',
    v_files);
  update private.booth_reels set sent_to = v_email, sent_at = now() where session = p_session;
  return json_build_object('sent', true, 'reels', v_n);
end $$;

revoke execute on function public.admin_booth_send(uuid, text, text[]) from public, anon;
grant execute on function public.admin_booth_send(uuid, text, text[]) to authenticated;
