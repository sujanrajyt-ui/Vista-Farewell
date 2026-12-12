-- 41: The Last Waltz photobooth (organisers only). Each reel is a strip of three photos made in the
-- browser. Every finished reel is kept privately for the organisers' album (bucket `photobooth`),
-- and at the end the guest types an email and all their reels go out at once as attachments.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photobooth', 'photobooth', false, 8388608, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "organizers upload booth reels" on storage.objects;
drop policy if exists "organizers read booth reels" on storage.objects;
drop policy if exists "organizers delete booth reels" on storage.objects;
create policy "organizers upload booth reels" on storage.objects for insert to authenticated
  with check (bucket_id = 'photobooth' and public.is_organizer());
create policy "organizers read booth reels" on storage.objects for select to authenticated
  using (bucket_id = 'photobooth' and public.is_organizer());
create policy "organizers delete booth reels" on storage.objects for delete to authenticated
  using (bucket_id = 'photobooth' and public.is_organizer());

create table if not exists private.booth_reels (
  id uuid primary key default gen_random_uuid(),
  session uuid not null,
  path text not null unique,
  look text not null,
  sent_to text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists booth_reels_recent on private.booth_reels (created_at desc);
revoke all on table private.booth_reels from public, anon, authenticated;

-- mail with files attached (base64 JPEGs), through the same provider as every other email
create or replace function private.send_mail_files(p_to text, p_subject text, p_html text, p_text text, p_files jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_provider text := (select value from private.secrets where name = 'mail_provider');
  v_key text := (select value from private.secrets where name = 'mail_api_key');
  v_from text := (select value from private.secrets where name = 'mail_from');
begin
  if v_key is null or v_from is null then raise exception 'EMAIL_NOT_READY' using errcode = 'P0001'; end if;
  if v_provider = 'brevo' then
    perform net.http_post(
      url := 'https://api.brevo.com/v3/smtp/email',
      body := jsonb_build_object('sender', jsonb_build_object('name', 'The Last Waltz', 'email', v_from),
                                 'to', jsonb_build_array(jsonb_build_object('email', p_to)),
                                 'subject', p_subject, 'htmlContent', p_html, 'textContent', p_text,
                                 'attachment', (select jsonb_agg(jsonb_build_object('name', f->>'name', 'content', f->>'content')) from jsonb_array_elements(p_files) f)),
      headers := jsonb_build_object('api-key', v_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
      timeout_milliseconds := 30000);
  elsif v_provider = 'resend' then
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      body := jsonb_build_object('from', 'The Last Waltz <' || v_from || '>', 'to', jsonb_build_array(p_to),
                                 'subject', p_subject, 'html', p_html, 'text', p_text,
                                 'attachments', (select jsonb_agg(jsonb_build_object('filename', f->>'name', 'content', f->>'content')) from jsonb_array_elements(p_files) f)),
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      timeout_milliseconds := 30000);
  else
    raise exception 'EMAIL_NOT_READY' using errcode = 'P0001';
  end if;
end $$;

-- a reel was made and uploaded: note it for the album
create or replace function public.admin_booth_save(p_session uuid, p_path text, p_look text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  perform private.require_organizer();
  if p_path !~ '^reels/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' then raise exception 'BOOTH_PATH' using errcode = 'P0001'; end if;
  insert into private.booth_reels (session, path, look) values (p_session, p_path, left(coalesce(p_look, ''), 20))
  on conflict (path) do update set look = excluded.look
  returning id into v_id;
  return v_id;
end $$;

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

-- organisers' album: every kept reel, newest first, with a link that works for an hour
create or replace function public.admin_booth_album(p_limit int default 200)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return json_build_object(
    'count', (select count(*) from private.booth_reels),
    'emailed', (select count(*) from private.booth_reels where sent_at is not null),
    'reels', coalesce((
      select json_agg(r order by r.created_at desc)
        from (select id, session, look, created_at, sent_to, sent_at, private.sign_object('photobooth', path, 3600) as url
                from private.booth_reels order by created_at desc limit greatest(1, least(p_limit, 500))) r), '[]'::json)
  );
end $$;

revoke all on function private.send_mail_files(text, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.admin_booth_save(uuid, text, text), public.admin_booth_send(uuid, text, text[]), public.admin_booth_album(int) from public, anon;
grant execute on function public.admin_booth_save(uuid, text, text), public.admin_booth_send(uuid, text, text[]), public.admin_booth_album(int) to authenticated;
