-- Venue-safe rate limits.
-- At the event, hundreds of guests share one Wi-Fi address, so per-IP limits would
-- block the whole room. Limits now apply per device (a random id the browser keeps),
-- with a much higher ceiling per network address to stop scripted abuse.
-- The device id travels inside the standard `x-client-info` header that supabase-js
-- already sends (so no CORS changes are needed), e.g. "supabase-js-web/2.45.4 lw-device=<uuid>".
-- Nothing here is stored next to whispers: buckets hold only salted, daily-rotating hashes.

create or replace function private.caller_ip()
returns text language plpgsql stable security definer set search_path = public as $$
declare headers json := nullif(current_setting('request.headers', true), '')::json;
begin
  return trim(coalesce(
    headers ->> 'cf-connecting-ip',
    split_part(headers ->> 'x-forwarded-for', ',', 1),
    headers ->> 'x-real-ip',
    'unknown'
  ));
end $$;

create or replace function private.caller_ip_fp()
returns text language plpgsql stable security definer set search_path = public as $$
declare salt text;
begin
  select value into salt from private.secrets where name = 'rate_salt';
  return encode(extensions.digest(salt || ':' || current_date::text || ':' || private.caller_ip(), 'sha256'), 'hex');
end $$;

-- Device-level fingerprint (falls back to the network address if no device id is sent).
create or replace function private.caller_fingerprint()
returns text language plpgsql stable security definer set search_path = public as $$
declare
  headers json := nullif(current_setting('request.headers', true), '')::json;
  device text := substring(coalesce(headers ->> 'x-client-info', '') from 'lw-device=([0-9a-f-]{36})');
  salt text;
begin
  if device is null then return private.caller_ip_fp(); end if;
  select value into salt from private.secrets where name = 'rate_salt';
  return encode(extensions.digest(salt || ':' || current_date::text || ':' || private.caller_ip() || ':' || device, 'sha256'), 'hex');
end $$;

create or replace function private.bump_bucket(p_bucket text, p_max int, p_window interval)
returns void language plpgsql security definer set search_path = public as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / extract(epoch from p_window)) * extract(epoch from p_window));
  n int;
begin
  insert into private.rate_buckets (bucket, window_start, hits)
  values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set hits = private.rate_buckets.hits + 1
  returning hits into n;
  if n > p_max then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  if random() < 0.02 then
    delete from private.rate_buckets where window_start < now() - interval '1 day';
  end if;
end $$;

-- Same signature as before, so every RPC keeps working unchanged.
create or replace function private.rate_limit(p_scope text, p_key text, p_max int, p_window interval)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform private.bump_bucket(p_scope || ':' || p_key, p_max, p_window);
  -- Anonymous, device-keyed scopes also get a generous per-network ceiling.
  if p_scope in ('register', 'whisper', 'appreciation', 'react', 'photo-react') then
    perform private.bump_bucket(p_scope || '-net:' || private.caller_ip_fp(), p_max * 60, p_window);
  end if;
end $$;

revoke all on function private.caller_ip(), private.caller_ip_fp(), private.caller_fingerprint(),
  private.bump_bucket(text, int, interval), private.rate_limit(text, text, int, interval)
  from public, anon, authenticated;
