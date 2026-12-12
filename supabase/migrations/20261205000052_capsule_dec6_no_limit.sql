-- 52: the Time Capsule stays open until 6 December 2026, 11:59 PM IST, and letters have no length
-- limit any more (was 4,000 characters). A safety cap of 100,000 characters (about 15,000 words)
-- only stops a runaway paste; no real letter comes near it. Delivery is unchanged: 28 November 2027.
create or replace function private.capsule_closes_at()
returns timestamptz language sql immutable as $$ select timestamptz '2026-12-06 23:59:59+05:30' $$;

alter table private.time_capsules drop constraint if exists time_capsules_body_check;
alter table private.time_capsules add constraint time_capsules_body_check check (char_length(body) between 1 and 100000);

do $$
declare d text := pg_get_functiondef('public.time_capsule_save(text,text,text)'::regprocedure);
begin
  if position('char_length(v_body) > 4000' in d) = 0 then raise exception 'time_capsule_save: length check not found'; end if;
  if position('5 December' in d) = 0 then raise exception 'time_capsule_save: 5 December not found'; end if;
  d := replace(d, 'char_length(v_body) > 4000', 'char_length(v_body) > 100000');
  d := replace(d, '5 December', '6 December');
  execute d;
end $$;
