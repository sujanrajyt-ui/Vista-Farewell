-- 43: the photobooth email carries the strips as pictures in the message (with a download link
-- under each) instead of attachments: the mail service silently dropped every email with an
-- attachment. The strips are the ones already kept in the album for this visit; the links are
-- private, signed for a year.
drop function if exists public.admin_booth_send(uuid, text, text[]);

create or replace function public.admin_booth_send(p_session uuid, p_email text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_n int;
  v_cells text;
  v_list text;
begin
  perform private.require_organizer();
  perform private.bump_bucket('booth-send:' || auth.uid()::text, 40, interval '10 minutes');
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  select count(*) into v_n from private.booth_reels where session = p_session;
  if v_n < 1 then raise exception 'BOOTH_REELS' using errcode = 'P0001'; end if;

  with r as (
    select row_number() over (order by created_at) as n, private.sign_object('photobooth', path, 31536000) as url
      from private.booth_reels where session = p_session
  )
  select string_agg(
           '<td style="padding:8px;vertical-align:top;text-align:center">'
           || '<a href="' || url || '"><img src="' || url || '" width="240" alt="Reel ' || n || '" style="display:block;width:240px;max-width:100%;height:auto;border:1px solid #c9a66b"></a>'
           || '<a href="' || url || '" style="display:inline-block;margin-top:10px;padding:9px 18px;background:#7a1c2c;border:1px solid #d9b878;color:#f3ebdd;text-decoration:none;font-family:Georgia,serif;font-size:13px;letter-spacing:2px">DOWNLOAD REEL ' || n || '</a></td>'
           || case when n % 2 = 0 then '</tr><tr>' else '' end, '' order by n),
         string_agg('Reel ' || n || ': ' || url, E'\n' order by n)
    into v_cells, v_list from r;

  perform private.send_mail(
    v_email,
    'Your Last Waltz photobooth reels',
    '<div style="font-family:Georgia,serif;background:#3b1029;color:#f3ebdd;padding:30px 16px;text-align:center;border:1px solid #c9a66b">'
      || '<img src="https://vistanmamit.in/farewell/email/last-waltz.png" width="220" alt="The Last Waltz" style="width:220px;max-width:70%;height:auto">'
      || '<p style="font-style:italic;font-size:20px;color:#c9707e;margin:6px 0 0">Prom in Paris</p>'
      || '<p style="font-size:20px;margin:20px 0 6px;color:#f0d9a8">Your photobooth ' || case when v_n = 1 then 'reel is' else 'reels are' end || ' here.</p>'
      || '<p style="font-size:15px;color:#e5d8c6;margin:0 0 14px">Tap a reel to open it full size, or use Download to save it.</p>'
      || '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto"><tr>' || v_cells || '</tr></table>'
      || '<p style="font-size:12px;color:#b39aa3;margin:18px 0 0">The download links work for a year.</p>'
      || '<p style="font-size:12px;letter-spacing:4px;color:#d9b878;margin:18px 0 0">WITH LOVE · VISTA · NMAMIT · 28 NOVEMBER 2026</p></div>',
    E'Your Last Waltz photobooth reels:\n\n' || v_list || E'\n\nThe links work for a year.\nWith love, VISTA · NMAMIT · 28 November 2026');
  update private.booth_reels set sent_to = v_email, sent_at = now() where session = p_session;
  return json_build_object('sent', true, 'reels', v_n);
end $$;

revoke execute on function public.admin_booth_send(uuid, text) from public, anon;
grant execute on function public.admin_booth_send(uuid, text) to authenticated;
