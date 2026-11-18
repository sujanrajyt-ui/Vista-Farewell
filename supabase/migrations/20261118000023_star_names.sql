-- Names in the stars: every registered guest's name is a star in the sky above the Paris street.
-- Only a gentle short form is public (first name and last initial: "Avani R."), never the USN or
-- email; names with digits (keyboard mash) are left out. With a guest's pass, their own star comes
-- back marked "me" so it can glow for them alone. k is a stable short key for each star.
create or replace function public.star_names(p_token text default null)
returns table (k text, name text, me boolean, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid;
begin
  if p_token is not null then
    begin
      v_me := (private.guest_from_token(p_token)).id;
    exception when others then
      v_me := null;
    end;
  end if;
  return query
    with n as (
      select g.id, g.created_at,
             regexp_split_to_array(btrim(regexp_replace(g.full_name, '\s+', ' ', 'g')), ' ') as parts
        from public.guests g
       where g.full_name !~ '[0-9]' and char_length(btrim(g.full_name)) >= 2
    )
    select left(md5(n.id::text), 10),
           initcap(n.parts[1]) || case when array_length(n.parts, 1) > 1
                                       then ' ' || upper(left(n.parts[array_length(n.parts, 1)], 1)) || '.'
                                       else '' end,
           n.id = v_me,
           n.created_at
      from n
     order by n.created_at;
end $$;
revoke execute on function public.star_names(text) from public;
grant execute on function public.star_names(text) to anon, authenticated;
