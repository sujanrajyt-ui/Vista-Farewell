-- The Last Rewind yearbook stays locked until the organizers open it (Control room -> Guest
-- submissions -> "Yearbook open"), like the ballroom. Unlike the ballroom it defaults to shut.
-- The yearbook site reads this switch before showing anything, and the feed of approved portraits
-- and taglines returns nothing while it is shut, so the lock also holds on the server.
alter table public.event_state add column if not exists yearbook_open boolean not null default false;

create or replace view public.yearbook_by_usn with (security_invoker = false) as
  select upper(g.student_id) as usn, y.quote as tagline, y.photo_path, y.updated_at
    from public.yearbook_entries y
    join public.guests g on g.id = y.guest_id
    join private.yearbook_roster r on r.usn = upper(g.student_id)
   where y.status = 'approved'
     and (select e.yearbook_open from public.event_state e where e.id = 1);
grant select on public.yearbook_by_usn to anon, authenticated;
