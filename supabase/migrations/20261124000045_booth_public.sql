-- 45: the photobooth moves to its own page (/farewell/photobooth): anyone with the link can use it,
-- no login. Every reel still goes into the organisers' album. Because the page is open, it is fenced:
-- uploads may only add new files with random names (nobody can read, list or replace them), each
-- device is rate-limited, emails may only carry reels this visit actually kept, and the whole booth
-- sends at most 250 emails a day (the mail service's daily allowance is 300).

drop policy if exists "booth reels from the booth page" on storage.objects;
create policy "booth reels from the booth page" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'photobooth' and name ~ '^reels/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');

-- a reel was made and uploaded: note it for the album (only if the file really is there)
create or replace function public.booth_save(p_session uuid, p_path text, p_look text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  perform private.rate_limit('booth-save', private.caller_fingerprint(), 60, interval '1 hour');
  if p_path !~ '^reels/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' or p_path not like 'reels/' || p_session::text || '/%' then
    raise exception 'BOOTH_PATH' using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'photobooth' and name = p_path) then
    raise exception 'BOOTH_PATH' using errcode = 'P0001';
  end if;
  insert into private.booth_reels (session, path, look) values (p_session, p_path, left(coalesce(p_look, ''), 20))
  on conflict (path) do update set look = excluded.look
  returning id into v_id;
  return v_id;
end $$;

-- the guest typed their email: this visit's reels go to them, attached
create or replace function public.booth_send(p_session uuid, p_email text, p_images text[])
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_n int := coalesce(array_length(p_images, 1), 0);
  v_kept int := (select count(*) from private.booth_reels where session = p_session);
  v_files jsonb;
begin
  perform private.rate_limit('booth-send', private.caller_fingerprint(), 12, interval '1 hour');
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  -- only reels this visit really took and kept may be sent
  if v_n < 1 or v_n > 12 or v_n > v_kept then raise exception 'BOOTH_REELS' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_images) i where char_length(i) > 4000000 or i !~ '^[A-Za-z0-9+/=]+$') then
    raise exception 'BOOTH_IMAGE' using errcode = 'P0001';
  end if;
  -- the day's allowance for the whole booth
  perform private.bump_bucket('booth-send-day', 250, interval '1 day');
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

revoke execute on function public.booth_save(uuid, text, text), public.booth_send(uuid, text, text[]) from public;
grant execute on function public.booth_save(uuid, text, text), public.booth_send(uuid, text, text[]) to anon, authenticated;
