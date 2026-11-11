-- Registration feeds The Last Rewind yearbook (the-last-rewind.embarko.app), by USN.
-- Registering does not prove who someone is, so nothing is published until an organizer approves it:
-- anyone could otherwise type a classmate's USN and put their own photo on that classmate's page.
-- Only USNs on the yearbook's own list are queued. Anyone else can still register for the event.

create table private.yearbook_roster (usn text primary key);
insert into private.yearbook_roster (usn) values
  ('NNM23IS001'), ('NNM23IS002'), ('NNM23IS003'), ('NNM23IS004'), ('NNM23IS005'), ('NNM23IS006'),
  ('NNM23IS007'), ('NNM23IS008'), ('NNM23IS009'), ('NNM23IS010'), ('NNM23IS011'), ('NNM23IS012'),
  ('NNM23IS013'), ('NNM23IS014'), ('NNM23IS015'), ('NNM23IS016'), ('NNM23IS017'), ('NNM23IS018'),
  ('NNM23IS019'), ('NNM23IS020'), ('NNM23IS021'), ('NNM23IS022'), ('NNM23IS023'), ('NNM23IS024'),
  ('NNM23IS025'), ('NNM23IS026'), ('NNM23IS027'), ('NNM23IS029'), ('NNM23IS030'), ('NNM23IS031'),
  ('NNM23IS032'), ('NNM23IS033'), ('NNM23IS034'), ('NNM23IS035'), ('NNM23IS036'), ('NNM23IS037'),
  ('NNM23IS038'), ('NNM23IS039'), ('NNM23IS040'), ('NNM23IS041'), ('NNM23IS042'), ('NNM23IS043'),
  ('NNM23IS044'), ('NNM23IS045'), ('NNM23IS046'), ('NNM23IS047'), ('NNM23IS048'), ('NNM23IS049'),
  ('NNM23IS050'), ('NNM23IS051'), ('NNM23IS052'), ('NNM23IS053'), ('NNM23IS054'), ('NNM23IS055'),
  ('NNM23IS056'), ('NNM23IS058'), ('NNM23IS059'), ('NNM23IS060'), ('NNM23IS061'), ('NNM23IS062'),
  ('NNM23IS063'), ('NNM23IS064'), ('NNM23IS065'), ('NNM23IS066'), ('NNM23IS067'), ('NNM23IS068'),
  ('NNM23IS069'), ('NNM23IS070'), ('NNM23IS071'), ('NNM23IS072'), ('NNM23IS073'), ('NNM23IS074'),
  ('NNM23IS075'), ('NNM23IS076'), ('NNM23IS077'), ('NNM23IS078'), ('NNM23IS079'), ('NNM23IS080'),
  ('NNM23IS081'), ('NNM23IS082'), ('NNM23IS083'), ('NNM23IS084'), ('NNM23IS085'), ('NNM23IS086'),
  ('NNM23IS087'), ('NNM23IS088'), ('NNM23IS089'), ('NNM23IS090'), ('NNM23IS091'), ('NNM23IS092'),
  ('NNM23IS093'), ('NNM23IS094'), ('NNM23IS095'), ('NNM23IS096'), ('NNM23IS097'), ('NNM23IS098'),
  ('NNM23IS099'), ('NNM23IS100'), ('NNM23IS101'), ('NNM23IS102'), ('NNM23IS103'), ('NNM23IS104'),
  ('NNM23IS105'), ('NNM23IS106'), ('NNM23IS107'), ('NNM23IS108'), ('NNM23IS109'), ('NNM23IS110'),
  ('NNM23IS111'), ('NNM23IS112'), ('NNM23IS113'), ('NNM23IS114'), ('NNM23IS115'), ('NNM23IS116'),
  ('NNM23IS117'), ('NNM23IS118'), ('NNM23IS119'), ('NNM23IS120'), ('NNM23IS121'), ('NNM23IS122'),
  ('NNM23IS123'), ('NNM23IS124'), ('NNM23IS125'), ('NNM23IS126'), ('NNM23IS127'), ('NNM23IS128'),
  ('NNM23IS129'), ('NNM23IS130'), ('NNM23IS131'), ('NNM23IS132'), ('NNM23IS133'), ('NNM23IS134'),
  ('NNM23IS135'), ('NNM23IS136'), ('NNM23IS137'), ('NNM23IS138'), ('NNM23IS139'), ('NNM23IS140'),
  ('NNM23IS141'), ('NNM23IS142'), ('NNM23IS143'), ('NNM23IS144'), ('NNM23IS145'), ('NNM23IS146'),
  ('NNM23IS147'), ('NNM23IS148'), ('NNM23IS149'), ('NNM23IS150'), ('NNM23IS151'), ('NNM23IS152'),
  ('NNM23IS153'), ('NNM23IS154'), ('NNM23IS155'), ('NNM23IS156'), ('NNM23IS157'), ('NNM23IS158'),
  ('NNM23IS159'), ('NNM23IS160'), ('NNM23IS161'), ('NNM23IS162'), ('NNM23IS163'), ('NNM23IS164'),
  ('NNM23IS165'), ('NNM23IS166'), ('NNM23IS167'), ('NNM23IS168'), ('NNM23IS169'), ('NNM23IS170'),
  ('NNM23IS171'), ('NNM23IS172'), ('NNM23IS173'), ('NNM23IS174'), ('NNM23IS175'), ('NNM23IS176'),
  ('NNM23IS177'), ('NNM23IS178'), ('NNM23IS179'), ('NNM23IS180'), ('NNM23IS181'), ('NNM23IS182'),
  ('NNM23IS183'), ('NNM23IS184'), ('NNM23IS185'), ('NNM23IS186'), ('NNM23IS187'), ('NNM23IS188'),
  ('NNM23IS189'), ('NNM23IS190'), ('NNM23IS191'), ('NNM23IS192'), ('NNM23IS193'), ('NNM23IS194'),
  ('NNM23IS195'), ('NNM23IS196'), ('NNM23IS197'), ('NNM23IS198'), ('NNM23IS199'), ('NNM23IS200'),
  ('NNM23IS201'), ('NNM23IS202'), ('NNM23IS203'), ('NNM23IS204'), ('NNM23IS205'), ('NNM23IS206'),
  ('NNM23IS207'), ('NNM23IS208'), ('NNM23IS209'), ('NNM23IS210'), ('NNM23IS212'), ('NNM23IS213'),
  ('NNM23IS214'), ('NNM23IS215'), ('NNM23IS216'), ('NNM23IS217'), ('NNM23IS218'), ('NNM23IS219'),
  ('NNM24IS501'), ('NNM24IS502'), ('NNM24IS503'), ('NNM24IS504'), ('NNM24IS505'), ('NNM24IS506'),
  ('NNM24IS507'), ('NNM24IS508'), ('NNM24IS509'), ('NNM24IS510'), ('NNM24IS511'), ('NNM24IS512'),
  ('NNM24IS513'), ('NNM24IS514'), ('NNM24IS515'), ('NNM24IS516'), ('NNM24IS517'), ('NNM24IS518');

-- A registration with a portrait and tagline joins the existing moderation queue as 'pending'.
create function private.queue_yearbook_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.photo_path is not null
     and char_length(btrim(coalesce(new.tagline, ''))) >= 2
     and char_length(new.full_name) >= 2
     and exists (select 1 from private.yearbook_roster r where r.usn = upper(new.student_id)) then
    insert into public.yearbook_entries (guest_id, display_name, photo_path, quote, status)
    values (new.id, left(new.full_name, 80), new.photo_path, new.tagline, 'pending')
    on conflict (guest_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function private.queue_yearbook_entry() from public, anon, authenticated;

create trigger guests_queue_yearbook after insert on public.guests
  for each row execute function private.queue_yearbook_entry();

-- People who registered before this change go into the same queue.
insert into public.yearbook_entries (guest_id, display_name, photo_path, quote, status)
select g.id, left(g.full_name, 80), g.photo_path, g.tagline, 'pending'
  from public.guests g
  join private.yearbook_roster r on r.usn = upper(g.student_id)
 where g.photo_path is not null
   and char_length(btrim(coalesce(g.tagline, ''))) >= 2
   and char_length(g.full_name) >= 2
on conflict (guest_id) do nothing;

-- What the yearbook site reads: approved entries only, and only these three facts.
-- No name, email, guest id or anything else from the registration. The USN is already public there.
create view public.yearbook_by_usn with (security_invoker = false) as
  select upper(g.student_id) as usn, y.quote as tagline, y.photo_path, y.updated_at
    from public.yearbook_entries y
    join public.guests g on g.id = y.guest_id
    join private.yearbook_roster r on r.usn = upper(g.student_id)
   where y.status = 'approved';
grant select on public.yearbook_by_usn to anon, authenticated;

-- Organizers need the USN to judge whether a photo belongs on that student's page.
drop function public.admin_yearbook();
create function public.admin_yearbook()
returns table (guest_id uuid, guest_code text, student_id text, display_name text, department text, photo_path text,
               favourite_memory text, quote text, one_word text, message_to_juniors text,
               status public.moderation_status, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return query select y.guest_id, g.guest_code, g.student_id, y.display_name, y.department, y.photo_path, y.favourite_memory,
                      y.quote, y.one_word, y.message_to_juniors, y.status, y.updated_at
                 from public.yearbook_entries y join public.guests g on g.id = y.guest_id
                order by y.updated_at desc;
end $$;
revoke execute on function public.admin_yearbook() from public, anon;
grant execute on function public.admin_yearbook() to authenticated;

-- The original portrait rule looked inside yearbook_entries, which the public can't read, so an
-- approved portrait stayed locked. Checking the public view keeps it to approved entries only.
drop policy "read portraits of approved yearbook or organizers" on storage.objects;
create policy "read portraits of approved yearbook or organizers" on storage.objects for select to anon, authenticated
  using (bucket_id = 'portraits' and (
    public.is_organizer() or exists (select 1 from public.public_yearbook y where y.photo_path = name)));
