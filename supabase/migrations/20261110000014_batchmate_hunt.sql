-- Batchmate Hunt: a one-minute word search of classmates' names, with a leaderboard.
-- The server picks each round's names and starts its clock, then checks what was found when the
-- round ends, so a guest can't choose easy names or stop the timer. Only registered guests play.
-- "Collect them all": every batchmate a guest finds is kept, and each new round deals the ones
-- they haven't found yet, until they have found the whole batch.
-- Leaderboards show registered names only: best single round, and most batchmates found.

create table private.batchmates (
  usn text primary key,
  word text not null check (word ~ '^[A-Z]{3,13}$'),
  name text not null,
  section text not null
);

create table private.word_hunt_rounds (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guests(id) on delete cascade,
  words text[] not null,
  usns text[] not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  found int,
  score int
);
create index word_hunt_rounds_guest on private.word_hunt_rounds (guest_id, started_at desc);

create table private.word_hunt_best (
  guest_id uuid primary key references public.guests(id) on delete cascade,
  score int not null,
  found int not null,
  seconds int not null,
  rounds int not null default 1,
  achieved_at timestamptz not null default now()
);

-- every batchmate each guest has found, ever
create table private.word_hunt_found (
  guest_id uuid not null references public.guests(id) on delete cascade,
  usn text not null references private.batchmates(usn) on delete cascade,
  found_at timestamptz not null default now(),
  primary key (guest_id, usn)
);

-- Start a round: ten classmates (from one section, or the whole batch), the not-yet-found first.
create or replace function public.word_hunt_start(p_token text, p_section text default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_section text := nullif(upper(btrim(coalesce(p_section, ''))), '');
  v_round uuid;
  v_picks json;
  v_words text[];
  v_usns text[];
begin
  if v_section is not null and v_section not in ('A', 'B', 'C', 'D') then v_section := null; end if;
  perform private.rate_limit('wordhunt', g.id::text, 40, interval '1 hour');
  -- one name per distinct word, so two Abhisheks never share a round (and the one not yet found
  -- is the one dealt); then the not-yet-found come first
  with mine as (
    select usn from private.word_hunt_found where guest_id = g.id
  ), pool as (
    select distinct on (b.word) b.word, b.name, b.usn, not exists (select 1 from mine m where m.usn = b.usn) as fresh
    from private.batchmates b
    where v_section is null or b.section = v_section
    order by b.word, exists (select 1 from mine m where m.usn = b.usn), random()
  ), pick as (
    select * from pool order by fresh desc, random() limit 10
  )
  select json_agg(json_build_object('word', word, 'name', name, 'usn', usn, 'fresh', fresh)), array_agg(word), array_agg(usn)
    into v_picks, v_words, v_usns from pick;
  insert into private.word_hunt_rounds (guest_id, words, usns) values (g.id, v_words, v_usns) returning id into v_round;
  return json_build_object('round_id', v_round, 'seconds', 60, 'names', v_picks);
end $$;

-- Finish a round: collect what was found, score it, keep the guest's best round.
-- 100 per name; finding all ten earns 10 per second left on the clock.
create or replace function public.word_hunt_finish(p_token text, p_round uuid, p_found text[])
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  r private.word_hunt_rounds;
  v_elapsed numeric;
  v_found int;
  v_new int;
  v_secs int;
  v_score int;
  v_best private.word_hunt_best;
  v_rank int;
begin
  select * into r from private.word_hunt_rounds where id = p_round and guest_id = g.id for update;
  if not found then raise exception 'ROUND_INVALID' using errcode = 'P0001'; end if;
  if r.finished_at is not null then raise exception 'ROUND_FINISHED' using errcode = 'P0001'; end if;
  v_elapsed := extract(epoch from now() - r.started_at);
  -- a few seconds' grace for the network; a round reported much later doesn't count
  if v_elapsed > 70 then
    update private.word_hunt_rounds set finished_at = now(), found = 0, score = 0 where id = r.id;
    raise exception 'ROUND_EXPIRED' using errcode = 'P0001';
  end if;
  select count(distinct w) into v_found from unnest(coalesce(p_found, '{}')) w where upper(w) = any (r.words);
  -- nobody finds a name in under a second
  if v_found > 0 and v_elapsed < v_found * 1.0 then raise exception 'ROUND_INVALID' using errcode = 'P0001'; end if;
  v_secs := least(60, ceil(v_elapsed)::int);
  v_score := v_found * 100 + case when v_found = array_length(r.words, 1) then greatest(0, 60 - v_secs) * 10 else 0 end;
  update private.word_hunt_rounds set finished_at = now(), found = v_found, score = v_score where id = r.id;

  -- add the found batchmates to the guest's collection
  insert into private.word_hunt_found (guest_id, usn)
  select g.id, r.usns[i] from generate_subscripts(r.words, 1) i
  where r.words[i] in (select upper(w) from unnest(coalesce(p_found, '{}')) w)
  on conflict do nothing;
  get diagnostics v_new = row_count;

  insert into private.word_hunt_best as b (guest_id, score, found, seconds)
  values (g.id, v_score, v_found, v_secs)
  on conflict (guest_id) do update set
    rounds = b.rounds + 1,
    score = case when excluded.score > b.score or (excluded.score = b.score and excluded.seconds < b.seconds) then excluded.score else b.score end,
    found = case when excluded.score > b.score or (excluded.score = b.score and excluded.seconds < b.seconds) then excluded.found else b.found end,
    seconds = case when excluded.score > b.score or (excluded.score = b.score and excluded.seconds < b.seconds) then excluded.seconds else b.seconds end,
    achieved_at = case when excluded.score > b.score or (excluded.score = b.score and excluded.seconds < b.seconds) then now() else b.achieved_at end
  returning * into v_best;

  select 1 + count(*) into v_rank from private.word_hunt_best o
  where o.score > v_best.score or (o.score = v_best.score and (o.seconds < v_best.seconds or (o.seconds = v_best.seconds and o.achieved_at < v_best.achieved_at)));

  return json_build_object('found', v_found, 'total', array_length(r.words, 1), 'seconds', v_secs, 'score', v_score,
    'best', v_best.score, 'rank', v_rank, 'new_best', v_best.achieved_at >= r.started_at,
    'newly', v_new,
    'collected', (select count(*) from private.word_hunt_found where guest_id = g.id),
    'batch', (select count(*) from private.batchmates));
end $$;

-- A guest's own progress: how many found, overall and per section, and their best round.
create or replace function public.word_hunt_me(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
begin
  return json_build_object(
    'collected', (select count(*) from private.word_hunt_found where guest_id = g.id),
    'batch', (select count(*) from private.batchmates),
    'sections', (
      select json_object_agg(s.section, json_build_object('found', s.found, 'total', s.total))
      from (
        select b.section, count(*) as total, count(f.usn) as found
        from private.batchmates b
        left join private.word_hunt_found f on f.usn = b.usn and f.guest_id = g.id
        group by b.section
      ) s
    ),
    'best', (select score from private.word_hunt_best where guest_id = g.id));
end $$;

-- The top 20 by best single round. Names only: no USNs, no contact details.
create or replace function public.word_hunt_leaderboard()
returns table (rank int, name text, score int, found int, seconds int)
language sql stable security definer set search_path = public as $$
  select (row_number() over (order by b.score desc, b.seconds asc, b.achieved_at asc))::int,
         left(g.full_name, 40), b.score, b.found, b.seconds
  from private.word_hunt_best b join public.guests g on g.id = b.guest_id
  order by b.score desc, b.seconds asc, b.achieved_at asc
  limit 20;
$$;

-- The top 20 collectors: most batchmates found; the first to reach a count ranks higher.
create or replace function public.word_hunt_collectors()
returns table (rank int, name text, collected int)
language sql stable security definer set search_path = public as $$
  with c as (
    select f.guest_id, count(*)::int as collected, max(f.found_at) as reached
    from private.word_hunt_found f group by f.guest_id
  )
  select (row_number() over (order by c.collected desc, c.reached asc))::int, left(g.full_name, 40), c.collected
  from c join public.guests g on g.id = c.guest_id
  order by c.collected desc, c.reached asc
  limit 20;
$$;

revoke all on function public.word_hunt_start(text, text), public.word_hunt_finish(text, uuid, text[]), public.word_hunt_me(text),
  public.word_hunt_leaderboard(), public.word_hunt_collectors() from public;
grant execute on function public.word_hunt_start(text, text), public.word_hunt_finish(text, uuid, text[]), public.word_hunt_me(text),
  public.word_hunt_leaderboard(), public.word_hunt_collectors() to anon, authenticated;

insert into private.batchmates (usn, word, name, section) values
  ('NNM23IS001', 'AASHNA', 'Aashna Mathias', 'A'),
  ('NNM23IS002', 'ABHIMANYU', 'Abhimanyu Rai B S', 'A'),
  ('NNM23IS003', 'ABHISHEK', 'Abhishek Acharya', 'A'),
  ('NNM23IS004', 'ABHISHEK', 'Abhishek S Shetty', 'A'),
  ('NNM23IS005', 'ACHAL', 'Achal Hareesh Nayak', 'A'),
  ('NNM23IS006', 'ADITI', 'Aditi Sandikar', 'A'),
  ('NNM23IS007', 'AKASH', 'Akash A Mogaveeera', 'A'),
  ('NNM23IS008', 'AKASH', 'Akash G', 'A'),
  ('NNM23IS009', 'AKSHATHA', 'Akshatha Kini', 'A'),
  ('NNM23IS010', 'AKSHAY', 'Akshay H Bangera', 'A'),
  ('NNM23IS011', 'AKSHAYA', 'Akshaya G', 'A'),
  ('NNM23IS012', 'ANANYA', 'Ananya Shetty', 'A'),
  ('NNM23IS013', 'ANCHAL', 'Anchal Rao N.', 'A'),
  ('NNM23IS014', 'ANISH', 'Anish Ullal Ashok', 'A'),
  ('NNM23IS015', 'ANKITHA', 'Ankitha', 'A'),
  ('NNM23IS016', 'ANSHU', 'Anshu S Poojary', 'A'),
  ('NNM23IS017', 'ANUSH', 'Anush Sadashiva Shetty', 'A'),
  ('NNM23IS018', 'ANVITH', 'Anvith A Poojary', 'A'),
  ('NNM23IS019', 'ANVITH', 'Anvith Rai', 'A'),
  ('NNM23IS020', 'ANVITHA', 'Anvitha V Rao', 'A'),
  ('NNM23IS021', 'APOORVA', 'Apoorva Shetty', 'A'),
  ('NNM23IS022', 'ARHATHRAJ', 'Arhathraj Shetty M', 'A'),
  ('NNM23IS023', 'ARJUN', 'Arjun Vinaykumar Poojari', 'A'),
  ('NNM23IS024', 'ASHMITH', 'Ashmith D Suvarna', 'A'),
  ('NNM23IS025', 'ASHWIN', 'Ashwin Nelson Barboza', 'A'),
  ('NNM23IS026', 'ATISH', 'Atish Kumar', 'A'),
  ('NNM23IS027', 'AVANTHIKA', 'Avanthika U Achar', 'A'),
  ('NNM23IS029', 'AYUSH', 'Ayush B Shetty', 'A'),
  ('NNM23IS030', 'AYUSH', 'Ayush S Shetty', 'A'),
  ('NNM23IS031', 'ABHAY', 'B Abhay Kumar Shetty', 'A'),
  ('NNM23IS032', 'BHAGYA', 'Bhagya P Shetty', 'A'),
  ('NNM23IS033', 'BHARATH', 'Bharath D Nayak', 'A'),
  ('NNM23IS034', 'CADLEE', 'Cadlee Kriston D Souza', 'A'),
  ('NNM23IS035', 'CHAITHANYA', 'Chaithanya N Kamath', 'A'),
  ('NNM23IS036', 'CHINTHAN', 'Chinthan', 'A'),
  ('NNM23IS037', 'CHIRAG', 'Chirag Rai', 'A'),
  ('NNM23IS038', 'VIVEK', 'D Vivek Pai', 'A'),
  ('NNM23IS039', 'DANIEL', 'Daniel Leonard', 'A'),
  ('NNM23IS040', 'DARREN', 'Darren Dsouza', 'A'),
  ('NNM23IS041', 'DEEKSHA', 'Deeksha Yogish Kotian', 'A'),
  ('NNM23IS042', 'DEEPTHI', 'Deepthi N Raikar', 'A'),
  ('NNM23IS043', 'DEION', 'Deion Bryan Mathias', 'A'),
  ('NNM23IS044', 'DELSTON', 'Delston Aaron Pereira', 'A'),
  ('NNM23IS045', 'DEVIKA', 'Devika P Shetty', 'A'),
  ('NNM23IS046', 'DEVIKA', 'Devika Shetty', 'A'),
  ('NNM23IS047', 'DEVIPRASAD', 'Deviprasad', 'A'),
  ('NNM23IS048', 'DHANUSH', 'Dhanush D Shetty', 'A'),
  ('NNM23IS049', 'DHANUSH', 'Dhanush G Shetty', 'A'),
  ('NNM23IS050', 'DHANUSH', 'Dhanush Mogaveera', 'A'),
  ('NNM23IS051', 'DHANUSH', 'Dhanush R', 'A'),
  ('NNM23IS052', 'DHANUSH', 'Dhanush R Kotian', 'A'),
  ('NNM23IS053', 'DHANUSH', 'Dhanush Shetty', 'A'),
  ('NNM23IS054', 'DHANUSH', 'Dhanush V Salian', 'A'),
  ('NNM23IS055', 'DHANVEE', 'Dhanvee', 'A'),
  ('NNM23IS056', 'DHANYA', 'Dhanya Shetty', 'A'),
  ('NNM23IS058', 'DHRITI', 'Dhriti Hegde', 'B'),
  ('NNM23IS059', 'DHRITI', 'Dhriti Shetty', 'B'),
  ('NNM23IS060', 'DHRUVA', 'Dhruva Shedbalkar', 'B'),
  ('NNM23IS061', 'DHYANCHAND', 'Dhyanchand', 'B'),
  ('NNM23IS062', 'DISHA', 'Disha Rani', 'B'),
  ('NNM23IS063', 'DIYADARSHINI', 'Diyadarshini M Amin', 'B'),
  ('NNM23IS064', 'DRUPAD', 'Drupad', 'B'),
  ('NNM23IS065', 'ESHAAN', 'Eshaan V S', 'B'),
  ('NNM23IS066', 'ESHWARI', 'Eshwari S', 'B'),
  ('NNM23IS067', 'GANYA', 'Ganya', 'B'),
  ('NNM23IS068', 'GAUTHAM', 'Gautham Manoj', 'B'),
  ('NNM23IS069', 'GAUTHAMI', 'Gauthami', 'B'),
  ('NNM23IS070', 'GAUTHAMI', 'Gauthami', 'B'),
  ('NNM23IS071', 'GOKUL', 'Gokul Anil Kumar', 'B'),
  ('NNM23IS072', 'GOWRIKA', 'Gowrika V Alva', 'B'),
  ('NNM23IS073', 'BHOOMIKA', 'H Bhoomika Shenoy', 'B'),
  ('NNM23IS074', 'NIHAL', 'H Nihal Shetty', 'B'),
  ('NNM23IS075', 'HARDHIK', 'Hardhik R Shetty', 'B'),
  ('NNM23IS076', 'HARSHITHA', 'Harshitha P Salian', 'B'),
  ('NNM23IS077', 'IBBANI', 'Ibbani H G', 'B'),
  ('NNM23IS078', 'ISHAN', 'Ishan Bhat', 'B'),
  ('NNM23IS079', 'JEETHESH', 'Jeethesh', 'B'),
  ('NNM23IS080', 'JEEVAN', 'Jeevan Krishna', 'B'),
  ('NNM23IS081', 'JUNAID', 'Junaid Ahmed', 'B'),
  ('NNM23IS082', 'ARAVIND', 'K Aravind Kamath', 'B'),
  ('NNM23IS083', 'SUSHANTH', 'K H Sushanth', 'B'),
  ('NNM23IS084', 'SWASTHIK', 'K Swasthik Bhandary', 'B'),
  ('NNM23IS085', 'THEJASWI', 'K Thejaswi Govinda', 'B'),
  ('NNM23IS086', 'KARTHIK', 'Karthik', 'B'),
  ('NNM23IS087', 'KHUSHI', 'Khushi', 'B'),
  ('NNM23IS088', 'KRITHI', 'Krithi U Kotian', 'B'),
  ('NNM23IS089', 'KSHITI', 'Kshiti Shetty', 'B'),
  ('NNM23IS090', 'VARUN', 'M Varun', 'B'),
  ('NNM23IS091', 'MAHESH', 'Mahesh R', 'B'),
  ('NNM23IS092', 'MANISH', 'Manish M P', 'B'),
  ('NNM23IS093', 'MANISHA', 'Manisha G P', 'B'),
  ('NNM23IS094', 'MANVITH', 'Manvith', 'B'),
  ('NNM23IS095', 'MANYA', 'Manya', 'B'),
  ('NNM23IS096', 'MEGHA', 'Megha G', 'B'),
  ('NNM23IS097', 'MEGHA', 'Megha V Bhat', 'B'),
  ('NNM23IS098', 'MISHA', 'Misha Laxman Shetty', 'B'),
  ('NNM23IS099', 'MOHAMMAD', 'Mohammad Danish', 'B'),
  ('NNM23IS100', 'MOHAMMAD', 'Mohammad Shaz', 'B'),
  ('NNM23IS101', 'MOHAMMED', 'Mohammed Adil', 'B'),
  ('NNM23IS102', 'MOHAMMED', 'Mohammed Safwaan', 'B'),
  ('NNM23IS103', 'NAGASHREE', 'Nagashree Pai', 'B'),
  ('NNM23IS104', 'NAVEEN', 'Naveen S Prabhu', 'B'),
  ('NNM23IS105', 'NEHAL', 'Nehal Vishwanath Poojary', 'B'),
  ('NNM23IS106', 'NIDHI', 'Nidhi V Shetty', 'B'),
  ('NNM23IS107', 'NIDHISHRI', 'Nidhishri', 'B'),
  ('NNM23IS108', 'NIHAL', 'Nihal N M', 'B'),
  ('NNM23IS109', 'NIHAR', 'Nihar K T', 'B'),
  ('NNM23IS110', 'NIKHITHA', 'Nikhitha S Kotian', 'B'),
  ('NNM23IS111', 'NIREEKSHA', 'Nireeksha', 'B'),
  ('NNM23IS112', 'NISCHAL', 'Nischal Shetty', 'C'),
  ('NNM23IS113', 'NISHAN', 'Nishan', 'C'),
  ('NNM23IS114', 'NISHANT', 'Nishant Arya', 'C'),
  ('NNM23IS115', 'NISHMA', 'Nishma H Salian', 'C'),
  ('NNM23IS116', 'NITHIN', 'Nithin M', 'C'),
  ('NNM23IS117', 'NIVYASHREE', 'Nivyashree M S', 'C'),
  ('NNM23IS118', 'OMKAR', 'Omkar P Shetty', 'C'),
  ('NNM23IS119', 'PANCHAMI', 'Panchami Kashyap', 'C'),
  ('NNM23IS120', 'PANCHAMI', 'Panchami V Shetty', 'C'),
  ('NNM23IS121', 'PARTHA', 'Partha N Shetty', 'C'),
  ('NNM23IS122', 'PARVATHI', 'Parvathi Santhosh', 'C'),
  ('NNM23IS123', 'PAVAN', 'Pavan Pai', 'C'),
  ('NNM23IS124', 'POOJA', 'Pooja', 'C'),
  ('NNM23IS125', 'POORVI', 'Poorvi Shetty', 'C'),
  ('NNM23IS126', 'PRACHI', 'Prachi Shetty', 'C'),
  ('NNM23IS127', 'PRADVIN', 'Pradvin H Amin', 'C'),
  ('NNM23IS128', 'PRAJWAL', 'Prajwal B T', 'C'),
  ('NNM23IS129', 'PRAKYATH', 'Prakyath P Nayak', 'C'),
  ('NNM23IS130', 'PRAMITH', 'Pramith P Puthran', 'C'),
  ('NNM23IS131', 'PRANAV', 'Pranav Purushotham Nayak', 'C'),
  ('NNM23IS132', 'PRANAVA', 'Pranava Kumara K', 'C'),
  ('NNM23IS133', 'PRANAVRAJ', 'Pranavraj P Achar', 'C'),
  ('NNM23IS134', 'PRANITHA', 'Pranitha C Poojary', 'C'),
  ('NNM23IS135', 'PRANJALI', 'Pranjali N', 'C'),
  ('NNM23IS136', 'PRARTHANA', 'Prarthana M Rao', 'C'),
  ('NNM23IS137', 'PRATHAM', 'Pratham S Salian', 'C'),
  ('NNM23IS138', 'PRATHVI', 'Prathvi V Shetty', 'C'),
  ('NNM23IS139', 'PRATHVIRAJ', 'Prathviraj Bhat', 'C'),
  ('NNM23IS140', 'RAGHAV', 'Raghav Raina', 'C'),
  ('NNM23IS141', 'RAJATH', 'Rajath D Shetty', 'C'),
  ('NNM23IS142', 'RAJATH', 'Rajath Padmashali', 'C'),
  ('NNM23IS143', 'RAKSHA', 'Raksha S Suvarna', 'C'),
  ('NNM23IS144', 'RAKSHIT', 'Rakshit Dileep Nayak', 'C'),
  ('NNM23IS145', 'RAVITEJ', 'Ravitej D Shetty', 'C'),
  ('NNM23IS146', 'REESHAL', 'Reeshal Suvarna', 'C'),
  ('NNM23IS147', 'RISHIKA', 'Rishika Rajesh Kumar', 'C'),
  ('NNM23IS148', 'RIYA', 'Riya Ann', 'C'),
  ('NNM23IS149', 'RIYA', 'Riya Pai', 'C'),
  ('NNM23IS150', 'ROHAN', 'Rohan M Shet', 'C'),
  ('NNM23IS151', 'RONITH', 'Ronith J Salian', 'C'),
  ('NNM23IS152', 'ROSHWIN', 'Roshwin Dsouza', 'C'),
  ('NNM23IS153', 'SINCHANA', 'S N Sinchana', 'C'),
  ('NNM23IS154', 'VIJETH', 'S Vijeth Prabhu', 'C'),
  ('NNM23IS155', 'SGSANJANA', 'S.G.Sanjana', 'C'),
  ('NNM23IS156', 'SAKSHA', 'Saksha Yatheesha Rai', 'C'),
  ('NNM23IS157', 'SAMHITA', 'Samhita Adiga', 'C'),
  ('NNM23IS158', 'SANATH', 'Sanath', 'C'),
  ('NNM23IS159', 'SANATH', 'Sanath Shetty', 'C'),
  ('NNM23IS160', 'SANDEEP', 'Sandeep', 'C'),
  ('NNM23IS161', 'SANJANA', 'Sanjana Kini B', 'C'),
  ('NNM23IS162', 'SANJANA', 'Sanjana M Salian', 'C'),
  ('NNM23IS163', 'SANJANA', 'Sanjana Shrikant Hegde', 'C'),
  ('NNM23IS164', 'SANJANA', 'Sanjana Tej', 'C'),
  ('NNM23IS165', 'SATHWIK', 'Sathwik S Rao', 'C'),
  ('NNM23IS166', 'SAYED', 'Sayed Rukshaan', 'C'),
  ('NNM23IS167', 'SHAKTHA', 'Shaktha K', 'D'),
  ('NNM23IS168', 'SHASHANK', 'Shashank G Suvarna', 'D'),
  ('NNM23IS169', 'SHAUN', 'Shaun Louis Dcosta', 'D'),
  ('NNM23IS170', 'SHETTY', 'Shetty Omkar Prakash', 'D'),
  ('NNM23IS171', 'SHETTY', 'Shetty Prajna', 'D'),
  ('NNM23IS172', 'SHIPRA', 'Shipra S Shetty', 'D'),
  ('NNM23IS173', 'SHREJAL', 'Shrejal B Shetty', 'D'),
  ('NNM23IS174', 'SHREYA', 'Shreya Shetty', 'D'),
  ('NNM23IS175', 'SHREYAS', 'Shreyas S', 'D'),
  ('NNM23IS176', 'SHRIDHAR', 'Shridhar V Kamath', 'D'),
  ('NNM23IS177', 'SHRUTHIK', 'Shruthik', 'D'),
  ('NNM23IS178', 'SIDDHARTHA', 'Siddhartha Chathra B.S', 'D'),
  ('NNM23IS179', 'SIMRAN', 'Simran Kasim Sayed', 'D'),
  ('NNM23IS180', 'SINCHANA', 'Sinchana Raj', 'D'),
  ('NNM23IS181', 'SOWRABH', 'Sowrabh Bhat', 'D'),
  ('NNM23IS182', 'SPARSHA', 'Sparsha P Shetty', 'D'),
  ('NNM23IS183', 'SPOORTHI', 'Spoorthi', 'D'),
  ('NNM23IS184', 'SRAJAN', 'Srajan D Prabhu', 'D'),
  ('NNM23IS185', 'SRINIDHI', 'Srinidhi D S', 'D'),
  ('NNM23IS186', 'SRUJAN', 'Srujan M Padmashali', 'D'),
  ('NNM23IS187', 'STIRAM', 'Stiram Raj', 'D'),
  ('NNM23IS188', 'SUMANTH', 'Sumanth S', 'D'),
  ('NNM23IS189', 'SUMUKHA', 'Sumukha Rao H', 'D'),
  ('NNM23IS190', 'SUVIDHA', 'Suvidha S Shetty', 'D'),
  ('NNM23IS191', 'SWAROOP', 'Swaroop Sathish Y', 'D'),
  ('NNM23IS192', 'SWATI', 'Swati Prabhu', 'D'),
  ('NNM23IS193', 'TEJAS', 'Tejas Nayak', 'D'),
  ('NNM23IS194', 'TEJASWI', 'Tejaswi Shankar P', 'D'),
  ('NNM23IS195', 'THEJAS', 'Thejas Rao', 'D'),
  ('NNM23IS196', 'THREESHA', 'Threesha G Puthran', 'D'),
  ('NNM23IS197', 'THRISHA', 'Thrisha R Shetty', 'D'),
  ('NNM23IS198', 'THUSHARA', 'Thushara Balakrishna', 'D'),
  ('NNM23IS199', 'TRISHA', 'Trisha Shetty', 'D'),
  ('NNM23IS200', 'TRISHA', 'Trisha U Kunder', 'D'),
  ('NNM23IS201', 'UJWAL', 'Ujwal Hegde', 'D'),
  ('NNM23IS202', 'ULLAS', 'Ullas U Shetty', 'D'),
  ('NNM23IS203', 'RONITH', 'V K Ronith', 'D'),
  ('NNM23IS204', 'MITHUN', 'V Mithun Mallya', 'D'),
  ('NNM23IS205', 'VACHAN', 'Vachan J Poojary', 'D'),
  ('NNM23IS206', 'VAISHNAVI', 'Vaishnavi', 'D'),
  ('NNM23IS207', 'VAMSHIKA', 'Vamshika', 'D'),
  ('NNM23IS208', 'VARSHA', 'Varsha Fernandes', 'D'),
  ('NNM23IS209', 'VARSHA', 'Varsha Vinod Shetty', 'D'),
  ('NNM23IS210', 'VEDANTH', 'Vedanth Rai B', 'D'),
  ('NNM23IS212', 'VIGNESH', 'Vignesh N Salian', 'D'),
  ('NNM23IS213', 'VIJETH', 'Vijeth S Kundapur', 'D'),
  ('NNM23IS214', 'VIKYATH', 'Vikyath', 'D'),
  ('NNM23IS215', 'VISHNUMOORTHY', 'Vishnumoorthy Raghavendra Bhat', 'D'),
  ('NNM23IS216', 'VISHRUTH', 'Vishruth M Nayak', 'D'),
  ('NNM23IS217', 'YAKSHITH', 'Yakshith', 'D'),
  ('NNM23IS218', 'YASH', 'Yash', 'D'),
  ('NNM23IS219', 'TRASHIKA', 'Trashika S Karkera', 'D'),
  ('NNM24IS501', 'CHARANRAJ', 'Charanraj M', 'A'),
  ('NNM24IS502', 'CHIRAG', 'Chirag', 'A'),
  ('NNM24IS503', 'CHIRAG', 'Chirag R Poojary', 'A'),
  ('NNM24IS504', 'DEEPAK', 'Deepak', 'A'),
  ('NNM24IS505', 'DHANARAJ', 'Dhanaraj Y Shetty', 'B'),
  ('NNM24IS506', 'KAUSHIK', 'Kaushik D B', 'B'),
  ('NNM24IS507', 'MUKESH', 'Mukesh P', 'B'),
  ('NNM24IS508', 'MUZAIF', 'Muzaif Ahamed', 'B'),
  ('NNM24IS509', 'NEEKSHITH', 'Neekshith', 'C'),
  ('NNM24IS510', 'NIKHIL', 'Nikhil', 'C'),
  ('NNM24IS511', 'PRAVITH', 'Pravith Kumar', 'C'),
  ('NNM24IS512', 'RAQIB', 'Raqib Shamir Ahmad', 'C'),
  ('NNM24IS513', 'SHARATH', 'Sharath Kumar', 'D'),
  ('NNM24IS514', 'SHREYAS', 'Shreyas', 'D'),
  ('NNM24IS515', 'SNEHA', 'Sneha', 'D'),
  ('NNM24IS516', 'SUSAN', 'Susan Riona D Souza', 'D'),
  ('NNM24IS517', 'VIKRAM', 'Vikram V K', 'D'),
  ('NNM24IS518', 'VINEETH', 'Vineeth', 'D');
