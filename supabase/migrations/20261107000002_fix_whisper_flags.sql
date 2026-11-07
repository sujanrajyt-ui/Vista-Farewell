-- Fix: `text[] || 'literal'` is parsed as array || array-literal. Use array_append.
create or replace function private.whisper_flags(p_body text)
returns text[] language plpgsql immutable as $$
declare flags text[] := '{}';
begin
  if p_body ~ '(\+?\d[\d\s\-]{8,}\d)' then flags := array_append(flags, 'phone_number'); end if;
  if p_body ~* '[^@\s]+@[^@\s]+\.[a-z]{2,}' then flags := array_append(flags, 'email_address'); end if;
  if p_body ~* '(instagram\.com|insta:|snap(chat)?:|@[a-z0-9_.]{3,})' then flags := array_append(flags, 'social_handle'); end if;
  if p_body ~* '\m(kill|hurt|beat up|stab|threat|die)\M' then flags := array_append(flags, 'possible_threat'); end if;
  if p_body ~* '\m(address|lives at|room no|hostel room)\M' then flags := array_append(flags, 'location_detail'); end if;
  return flags;
end $$;
revoke all on function private.whisper_flags(text) from public, anon, authenticated;
