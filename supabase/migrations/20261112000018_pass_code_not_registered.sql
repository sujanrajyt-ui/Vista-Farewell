-- request_pass_code now says when an email is not on the guest list (the organizers asked for a clear
-- "not on the list" message instead of a silent "a code is on its way").
-- It answers {"sent": false, "reason": "not_registered"} rather than raising, so the per-device and
-- per-email rate limits counted above still stick: nobody can test emails in bulk.
create or replace function public.request_pass_code(p_email text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_guest public.guests;
  v_code text;
begin
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if not exists (select 1 from private.secrets where name = 'mail_api_key')
     or not exists (select 1 from private.secrets where name = 'mail_from') then
    raise exception 'EMAIL_NOT_READY' using errcode = 'P0001';
  end if;
  perform private.rate_limit('pass-code', private.caller_fingerprint(), 6, interval '15 minutes');
  perform private.bump_bucket('pass-code-email:' || private.hash_token(v_email), 3, interval '15 minutes');

  select * into v_guest from public.guests where email = v_email;
  if not found then
    return json_build_object('sent', false, 'reason', 'not_registered');
  end if;

  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into private.pass_codes (email, guest_id, code_hash, expires_at, attempts, created_at)
  values (v_email, v_guest.id, private.code_hash(v_email, v_code), now() + interval '10 minutes', 0, now())
  on conflict (email) do update
    set guest_id = excluded.guest_id, code_hash = excluded.code_hash, expires_at = excluded.expires_at,
        attempts = 0, created_at = excluded.created_at;
  perform private.send_mail(
    v_email,
    'Your Last Waltz code: ' || v_code,
    '<div style="font-family:Georgia,serif;background:#1d1118;color:#f3ebdd;padding:32px;text-align:center">'
      || '<p style="letter-spacing:4px;font-size:13px;color:#c9a66b;margin:0">THE LAST WALTZ</p>'
      || '<p style="font-size:18px;margin:18px 0 6px">Your code to open your invitation on this phone</p>'
      || '<p style="font-size:40px;letter-spacing:10px;font-family:Arial,sans-serif;margin:8px 0;color:#ffffff"><b>' || v_code || '</b></p>'
      || '<p style="font-size:14px;color:#c8b8a6">It works for 10 minutes. If you didn''t ask for it, you can ignore this email.</p></div>',
    'Your Last Waltz code is ' || v_code || E'.\nIt works for 10 minutes. If you didn''t ask for it, you can ignore this email.');
  return json_build_object('sent', true);
end $$;
