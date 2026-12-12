-- 48: sign-up and pass codes get their own Brevo account, so a big mail batch can't use up the daily
-- limit they need. The second account's key goes in private.secrets as otp_api_key (saved with
-- scripts/set-otp-key.sh, never in code); until it is there, codes go through the main account.

insert into private.secrets (name, value) values ('otp_from', 'vista@nmamit.in')
on conflict (name) do nothing;

create or replace function private.send_mail_otp(p_to text, p_subject text, p_html text, p_text text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_key text := (select value from private.secrets where name = 'otp_api_key');
  v_from text := coalesce((select value from private.secrets where name = 'otp_from'),
                          (select value from private.secrets where name = 'mail_from'));
begin
  if v_key is null or v_key = '' or v_from is null then
    perform private.send_mail(p_to, p_subject, p_html, p_text);
    return;
  end if;
  perform net.http_post(
    url := 'https://api.brevo.com/v3/smtp/email',
    body := jsonb_build_object('sender', jsonb_build_object('name', 'VISTA · The Last Waltz', 'email', v_from),
                               'to', jsonb_build_array(jsonb_build_object('email', p_to)),
                               'subject', p_subject, 'htmlContent', p_html, 'textContent', p_text),
    headers := jsonb_build_object('api-key', v_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
    timeout_milliseconds := 30000);
end $$;
revoke all on function private.send_mail_otp(text, text, text, text) from public, anon, authenticated;

-- point the two code emails at it (their bodies are otherwise unchanged)
do $$
declare f text; d text;
begin
  foreach f in array array['public.request_pass_code(text)', 'public.request_signup_code(text,text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position('private.send_mail(' in d) = 0 then raise exception '% does not call private.send_mail', f; end if;
    execute replace(d, 'private.send_mail(', 'private.send_mail_otp(');
  end loop;
end $$;
