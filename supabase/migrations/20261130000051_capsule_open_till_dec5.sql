-- 51: the Time Capsule stays open for letters until 5 December 2026, 11:59 PM IST (was 30 November).
-- Delivery is unchanged: 28 November 2027.
create or replace function private.capsule_closes_at()
returns timestamptz language sql immutable as $$ select timestamptz '2026-12-05 23:59:59+05:30' $$;

-- the "your letter is saved" email named the old last day
do $$
declare d text := pg_get_functiondef('public.time_capsule_save(text,text,text)'::regprocedure);
begin
  if position('30 November' in d) = 0 then raise exception 'time_capsule_save no longer mentions 30 November'; end if;
  execute replace(d, '30 November', '5 December');
end $$;
