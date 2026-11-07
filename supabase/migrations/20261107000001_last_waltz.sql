-- ════════════════════════════════════════════════════════════════════════════
--  THE LAST WALTZ — Une Nuit à Paris
--  Schema, Row Level Security and server-authoritative functions.
--
--  Design principles
--  • Every table has RLS enabled. Anonymous visitors can only READ approved,
--    public content; every WRITE goes through a SECURITY DEFINER function that
--    validates input server-side.
--  • Guests authenticate with a secret guest token issued at registration.
--    Only a SHA-256 hash of the token is stored.
--  • The QR secret (shown to door staff) is different from the guest token
--    (which grants voting/editing), so seeing someone's QR does not let you
--    vote as them.
--  • Whispers (anonymous letters) have NO foreign key, column, or log that
--    links them to a guest, a token, an IP address or a session. Rate limiting
--    uses a salted, daily-rotating hash held in a separate table that is
--    purged automatically and never joined to whispers.
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

-- ─── Private schema for secrets and internals (not exposed via the API) ─────
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.secrets (
  name text primary key,
  value text not null
);
insert into private.secrets (name, value)
values ('rate_salt', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict do nothing;

create table private.rate_buckets (
  bucket text not null,          -- e.g. 'whisper:<hash>' — never stores raw IPs
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, window_start)
);

-- ─── Enums ──────────────────────────────────────────────────────────────────
create type public.moderation_status as enum ('pending', 'approved', 'rejected');
create type public.whisper_category as enum (
  'love_letters', 'never_sent', 'behind_the_mask', 'someone_special', 'campus_tea', 'last_postcard'
);
create type public.memory_category as enum (
  'first_year', 'classroom', 'fests', 'trips', 'friendships', 'behind_the_scenes', 'farewell_night'
);
create type public.poll_status as enum ('draft', 'open', 'closed', 'revealed');
create type public.song_status as enum ('queued', 'playing', 'played', 'rejected');
create type public.projector_mode as enum (
  'ambient', 'whispers', 'awards', 'reveal', 'gallery', 'jukebox', 'announcement', 'final_waltz'
);

-- ─── Organizers (Supabase Auth users with admin rights) ─────────────────────
create table public.organizers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);
alter table public.organizers enable row level security;

create or replace function public.is_organizer()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.organizers o where o.user_id = auth.uid());
$$;

create policy "organizers read own row" on public.organizers
  for select to authenticated using (user_id = auth.uid() or public.is_organizer());

-- ─── Guests (personal data — organizer-only reads) ──────────────────────────
create table public.guests (
  id uuid primary key default gen_random_uuid(),
  guest_code text not null unique,                      -- human readable, e.g. LW-7F3KQ2
  full_name text not null check (char_length(full_name) between 2 and 80),
  email extensions.citext not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  student_id text not null check (char_length(student_id) between 2 and 32),
  department text not null check (char_length(department) between 2 and 80),
  batch text not null check (char_length(batch) between 2 and 20),
  dietary text check (char_length(dietary) <= 120),
  photo_path text,
  qr_secret text not null default encode(extensions.gen_random_bytes(12), 'hex'),
  token_hash text not null unique,
  checked_in_at timestamptz,
  checked_in_by uuid references auth.users(id),
  checkin_method text check (checkin_method in ('qr', 'manual')),
  created_at timestamptz not null default now()
);
create unique index guests_student_id_key on public.guests (lower(student_id));
create index guests_name_search on public.guests (lower(full_name));
alter table public.guests enable row level security;

create policy "organizers read guests" on public.guests
  for select to authenticated using (public.is_organizer());
-- No insert/update/delete policies: writes happen only via functions below.

-- ─── Whispers (anonymous — deliberately no link to guests) ──────────────────
create table public.whispers (
  id uuid primary key default gen_random_uuid(),
  category public.whisper_category not null default 'last_postcard',
  body text not null check (char_length(body) between 1 and 1200),
  voice_path text,                                   -- storage path in 'whisper-voice'
  voice_seconds int check (voice_seconds between 1 and 35),
  status public.moderation_status not null default 'pending',
  featured boolean not null default false,
  on_projector boolean not null default false,
  reveal_at timestamptz,                             -- scheduled reveal
  auto_flags text[] not null default '{}',
  reactions jsonb not null default '{"heart":0,"candle":0,"laugh":0,"tear":0}'::jsonb,
  -- Timestamps are truncated to the hour so they cannot be correlated with
  -- registration or check-in times.
  created_at timestamptz not null default date_trunc('hour', now()),
  moderated_at timestamptz
);
create index whispers_public_idx on public.whispers (status, reveal_at, featured);
alter table public.whispers enable row level security;

create policy "public reads approved whispers" on public.whispers
  for select to anon, authenticated
  using (status = 'approved' and (reveal_at is null or reveal_at <= now()));
create policy "organizers read all whispers" on public.whispers
  for select to authenticated using (public.is_organizer());
create policy "organizers moderate whispers" on public.whispers
  for update to authenticated using (public.is_organizer()) with check (public.is_organizer());
create policy "organizers delete whispers" on public.whispers
  for delete to authenticated using (public.is_organizer());

-- ─── Private appreciation notes (delivered to a guest code, sender anonymous)
create table public.appreciations (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.guests(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 600),
  status public.moderation_status not null default 'pending',
  created_at timestamptz not null default date_trunc('hour', now())
);
alter table public.appreciations enable row level security;
create policy "organizers manage appreciations" on public.appreciations
  for all to authenticated using (public.is_organizer()) with check (public.is_organizer());

-- ─── Awards / polls ─────────────────────────────────────────────────────────
create table public.polls (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 60),
  subtitle text check (char_length(subtitle) <= 140),
  sort_order int not null default 0,
  status public.poll_status not null default 'draft',
  show_live_results boolean not null default false,
  winner_id uuid,
  revealed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.polls enable row level security;
create policy "public reads non-draft polls" on public.polls
  for select to anon, authenticated using (status <> 'draft' or public.is_organizer());
create policy "organizers manage polls" on public.polls
  for all to authenticated using (public.is_organizer()) with check (public.is_organizer());

create table public.nominees (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  caption text check (char_length(caption) <= 140),
  photo_url text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index nominees_poll_idx on public.nominees (poll_id);
alter table public.polls add constraint polls_winner_fk foreign key (winner_id) references public.nominees(id) on delete set null;
alter table public.nominees enable row level security;
create policy "public reads nominees of visible polls" on public.nominees
  for select to anon, authenticated
  using (exists (select 1 from public.polls p where p.id = poll_id and (p.status <> 'draft' or public.is_organizer())));
create policy "organizers manage nominees" on public.nominees
  for all to authenticated using (public.is_organizer()) with check (public.is_organizer());

create table public.votes (
  poll_id uuid not null references public.polls(id) on delete cascade,
  guest_id uuid not null references public.guests(id) on delete cascade,
  nominee_id uuid not null references public.nominees(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, guest_id)                 -- one vote per guest per award
);
alter table public.votes enable row level security;
-- No policies: individual votes are never readable through the API.

-- Aggregated tallies, maintained by trigger, streamed via Realtime.
create table public.tallies (
  nominee_id uuid primary key references public.nominees(id) on delete cascade,
  poll_id uuid not null references public.polls(id) on delete cascade,
  votes int not null default 0
);
alter table public.tallies enable row level security;
create policy "tallies visible when results are public" on public.tallies
  for select to anon, authenticated
  using (
    public.is_organizer() or exists (
      select 1 from public.polls p
      where p.id = poll_id and (p.show_live_results or p.status = 'revealed')
    )
  );

create or replace function private.bump_tally()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.tallies (nominee_id, poll_id, votes) values (new.nominee_id, new.poll_id, 1)
    on conflict (nominee_id) do update set votes = public.tallies.votes + 1;
  elsif tg_op = 'DELETE' then
    update public.tallies set votes = greatest(votes - 1, 0) where nominee_id = old.nominee_id;
  end if;
  return null;
end $$;
create trigger votes_tally after insert or delete on public.votes
  for each row execute function private.bump_tally();

create or replace function private.init_tally()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.tallies (nominee_id, poll_id, votes) values (new.id, new.poll_id, 0)
  on conflict do nothing;
  return null;
end $$;
create trigger nominees_tally after insert on public.nominees
  for each row execute function private.init_tally();

-- ─── Memories (photos) ──────────────────────────────────────────────────────
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,             -- in 'memories' bucket
  caption text check (char_length(caption) <= 200),
  category public.memory_category not null default 'friendships',
  year_label text check (char_length(year_label) <= 20),
  submitted_by uuid references public.guests(id) on delete set null, -- organizer-only visibility
  status public.moderation_status not null default 'pending',
  featured boolean not null default false,
  reactions int not null default 0,
  created_at timestamptz not null default now()
);
create index photos_public_idx on public.photos (status, category);
alter table public.photos enable row level security;
create policy "public reads approved photos" on public.photos
  for select to anon, authenticated using (status = 'approved' or public.is_organizer());
create policy "organizers moderate photos" on public.photos
  for update to authenticated using (public.is_organizer()) with check (public.is_organizer());
create policy "organizers delete photos" on public.photos
  for delete to authenticated using (public.is_organizer());

-- A public projection that hides who submitted each photo.
create view public.public_photos with (security_invoker = true) as
  select id, storage_path, caption, category, year_label, featured, reactions, created_at
  from public.photos where status = 'approved';

-- ─── Yearbook ───────────────────────────────────────────────────────────────
create table public.yearbook_entries (
  guest_id uuid primary key references public.guests(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 80),
  department text not null check (char_length(department) between 2 and 80),
  photo_path text,
  favourite_memory text check (char_length(favourite_memory) <= 400),
  quote text check (char_length(quote) <= 200),
  one_word text check (char_length(one_word) <= 24),
  message_to_juniors text check (char_length(message_to_juniors) <= 400),
  status public.moderation_status not null default 'pending',
  updated_at timestamptz not null default now()
);
alter table public.yearbook_entries enable row level security;
create policy "organizers manage yearbook" on public.yearbook_entries
  for all to authenticated using (public.is_organizer()) with check (public.is_organizer());

-- Public yearbook view never exposes guest_id.
create view public.public_yearbook with (security_invoker = false) as
  select md5(guest_id::text) as id, display_name, department, photo_path, favourite_memory,
         quote, one_word, message_to_juniors, updated_at
  from public.yearbook_entries where status = 'approved';
grant select on public.public_yearbook to anon, authenticated;

-- ─── Jukebox ────────────────────────────────────────────────────────────────
create table public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  artist text check (char_length(artist) <= 120),
  url text check (url ~* '^https://(www\.|music\.|m\.)?(youtube\.com|youtu\.be|open\.spotify\.com)/'),
  dedication text check (char_length(dedication) <= 140),
  requested_by uuid references public.guests(id) on delete set null,
  status public.song_status not null default 'queued',
  votes int not null default 0,
  played_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.songs enable row level security;
create policy "public reads queue" on public.songs
  for select to anon, authenticated using (status <> 'rejected' or public.is_organizer());
create policy "organizers manage songs" on public.songs
  for update to authenticated using (public.is_organizer()) with check (public.is_organizer());
create policy "organizers delete songs" on public.songs
  for delete to authenticated using (public.is_organizer());

create view public.public_songs with (security_invoker = true) as
  select id, title, artist, url, dedication, status, votes, played_at, created_at from public.songs
  where status <> 'rejected';

create table public.song_votes (
  song_id uuid not null references public.songs(id) on delete cascade,
  guest_id uuid not null references public.guests(id) on delete cascade,
  primary key (song_id, guest_id)
);
alter table public.song_votes enable row level security;

-- ─── Announcements + event state (projector) ────────────────────────────────
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  body text check (char_length(body) <= 400),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
create policy "public reads active announcements" on public.announcements
  for select to anon, authenticated using (active or public.is_organizer());
create policy "organizers manage announcements" on public.announcements
  for all to authenticated using (public.is_organizer()) with check (public.is_organizer());

create table public.event_state (
  id int primary key default 1 check (id = 1),
  projector_mode public.projector_mode not null default 'ambient',
  current_poll_id uuid references public.polls(id) on delete set null,
  current_announcement_id uuid references public.announcements(id) on delete set null,
  final_waltz_started_at timestamptz,
  final_waltz_music_url text,          -- organizer-provided, licensed audio file
  whispers_open boolean not null default true,
  voting_open boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.event_state (id) values (1) on conflict do nothing;
alter table public.event_state enable row level security;
create policy "public reads event state" on public.event_state
  for select to anon, authenticated using (true);
create policy "organizers update event state" on public.event_state
  for update to authenticated using (public.is_organizer()) with check (public.is_organizer());

-- ════════════════════════════════════════════════════════════════════════════
--  Helpers
-- ════════════════════════════════════════════════════════════════════════════

create or replace function private.hash_token(p_token text)
returns text language sql immutable as $$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

create or replace function private.guest_from_token(p_token text)
returns public.guests language plpgsql stable security definer set search_path = public as $$
declare g public.guests;
begin
  if p_token is null or char_length(p_token) < 32 then
    raise exception 'INVALID_TOKEN' using errcode = 'P0001';
  end if;
  select * into g from public.guests where token_hash = private.hash_token(p_token);
  if not found then
    raise exception 'INVALID_TOKEN' using errcode = 'P0001';
  end if;
  return g;
end $$;

-- Salted, daily-rotating fingerprint of the caller's network address.
-- Raw IPs are never stored; the hash changes every day.
create or replace function private.caller_fingerprint()
returns text language plpgsql stable security definer set search_path = public as $$
declare
  headers json := nullif(current_setting('request.headers', true), '')::json;
  ip text;
  salt text;
begin
  ip := coalesce(
    headers ->> 'cf-connecting-ip',
    split_part(headers ->> 'x-forwarded-for', ',', 1),
    headers ->> 'x-real-ip',
    'unknown'
  );
  select value into salt from private.secrets where name = 'rate_salt';
  return encode(extensions.digest(salt || ':' || current_date::text || ':' || trim(ip), 'sha256'), 'hex');
end $$;

-- Fixed-window rate limiter. Raises RATE_LIMITED when exceeded.
create or replace function private.rate_limit(p_scope text, p_key text, p_max int, p_window interval)
returns void language plpgsql security definer set search_path = public as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / extract(epoch from p_window)) * extract(epoch from p_window));
  n int;
begin
  insert into private.rate_buckets (bucket, window_start, hits)
  values (p_scope || ':' || p_key, w, 1)
  on conflict (bucket, window_start) do update set hits = private.rate_buckets.hits + 1
  returning hits into n;
  if n > p_max then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  -- Opportunistic cleanup: rate data never lives longer than a day.
  if random() < 0.02 then
    delete from private.rate_buckets where window_start < now() - interval '1 day';
  end if;
end $$;

create or replace function private.new_guest_code()
returns text language plpgsql volatile as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := 'LW-';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.guests where guest_code = code);
  end loop;
  return code;
end $$;

-- Heuristic auto-flags for moderators (contact details, threats, slurs list kept short and editable).
create or replace function private.whisper_flags(p_body text)
returns text[] language plpgsql immutable as $$
declare flags text[] := '{}';
begin
  if p_body ~ '(\+?\d[\d\s\-]{8,}\d)' then flags := flags || 'phone_number'; end if;
  if p_body ~* '[^@\s]+@[^@\s]+\.[a-z]{2,}' then flags := flags || 'email_address'; end if;
  if p_body ~* '(instagram\.com|insta:|snap(chat)?:|@[a-z0-9_.]{3,})' then flags := flags || 'social_handle'; end if;
  if p_body ~* '\m(kill|hurt|beat up|stab|threat|die)\M' then flags := flags || 'possible_threat'; end if;
  if p_body ~* '\m(address|lives at|room no|hostel room)\M' then flags := flags || 'location_detail'; end if;
  return flags;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  Public RPCs (callable with the anon key)
-- ════════════════════════════════════════════════════════════════════════════

-- Register a guest. Returns the one-time plaintext token ONCE.
create or replace function public.register_guest(
  p_full_name text, p_email text, p_student_id text, p_department text,
  p_batch text, p_dietary text default null, p_photo_path text default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_guest public.guests;
begin
  perform private.rate_limit('register', private.caller_fingerprint(), 12, interval '10 minutes');

  p_full_name := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  p_email := lower(btrim(coalesce(p_email, '')));
  p_student_id := upper(btrim(coalesce(p_student_id, '')));
  p_department := btrim(coalesce(p_department, ''));
  p_batch := btrim(coalesce(p_batch, ''));

  if char_length(p_full_name) < 2 then raise exception 'NAME_REQUIRED' using errcode = 'P0001'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALID' using errcode = 'P0001'; end if;
  if char_length(p_student_id) < 2 then raise exception 'STUDENT_ID_REQUIRED' using errcode = 'P0001'; end if;
  if p_photo_path is not null and p_photo_path !~ '^portraits/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.guests where email = p_email) then
    raise exception 'ALREADY_REGISTERED_EMAIL' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.guests where lower(student_id) = lower(p_student_id)) then
    raise exception 'ALREADY_REGISTERED_ID' using errcode = 'P0001';
  end if;

  insert into public.guests (guest_code, full_name, email, student_id, department, batch, dietary, photo_path, token_hash)
  values (private.new_guest_code(), p_full_name, p_email, p_student_id, p_department, p_batch,
          nullif(btrim(coalesce(p_dietary, '')), ''), p_photo_path, private.hash_token(v_token))
  returning * into v_guest;

  return json_build_object(
    'token', v_token,
    'guest_code', v_guest.guest_code,
    'full_name', v_guest.full_name,
    'department', v_guest.department,
    'batch', v_guest.batch,
    'qr_payload', 'LW1:' || v_guest.guest_code || ':' || v_guest.qr_secret,
    'checked_in_at', v_guest.checked_in_at,
    'photo_path', v_guest.photo_path
  );
exception when unique_violation then
  raise exception 'ALREADY_REGISTERED' using errcode = 'P0001';
end $$;

-- Fetch the pass that belongs to a token.
create or replace function public.get_my_pass(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return json_build_object(
    'guest_code', g.guest_code,
    'full_name', g.full_name,
    'department', g.department,
    'batch', g.batch,
    'qr_payload', 'LW1:' || g.guest_code || ':' || g.qr_secret,
    'checked_in_at', g.checked_in_at,
    'photo_path', g.photo_path,
    'voted_poll_ids', coalesce((select json_agg(v.poll_id) from public.votes v where v.guest_id = g.id), '[]'::json),
    'voted_song_ids', coalesce((select json_agg(s.song_id) from public.song_votes s where s.guest_id = g.id), '[]'::json),
    'yearbook', (select row_to_json(y) from (
      select display_name, department, photo_path, favourite_memory, quote, one_word, message_to_juniors, status
      from public.yearbook_entries where guest_id = g.id) y)
  );
end $$;

-- Anonymous whisper. No identity is recorded.
create or replace function public.submit_whisper(
  p_category public.whisper_category, p_body text,
  p_voice_path text default null, p_voice_seconds int default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
  v_open boolean;
begin
  select whispers_open into v_open from public.event_state where id = 1;
  if not coalesce(v_open, true) then raise exception 'WHISPERS_CLOSED' using errcode = 'P0001'; end if;

  perform private.rate_limit('whisper', private.caller_fingerprint(), 6, interval '10 minutes');
  perform private.rate_limit('whisper-global', 'all', 600, interval '1 minute');

  p_body := btrim(coalesce(p_body, ''));
  if char_length(p_body) < 1 and p_voice_path is null then raise exception 'EMPTY_WHISPER' using errcode = 'P0001'; end if;
  if char_length(p_body) > 1200 then raise exception 'WHISPER_TOO_LONG' using errcode = 'P0001'; end if;
  if p_voice_path is not null and p_voice_path !~ '^pending/[0-9a-f\-]{36}\.(webm|ogg|mp4|m4a)$' then
    raise exception 'VOICE_PATH_INVALID' using errcode = 'P0001';
  end if;
  if char_length(p_body) = 0 then p_body := '· a whisper in voice ·'; end if;

  insert into public.whispers (category, body, voice_path, voice_seconds, auto_flags)
  values (coalesce(p_category, 'last_postcard'), p_body, p_voice_path,
          case when p_voice_path is null then null else least(greatest(coalesce(p_voice_seconds, 1), 1), 35) end,
          private.whisper_flags(p_body))
  returning id into v_id;

  -- Only a confirmation is returned. The id is NOT returned, so a submitter
  -- cannot later prove which letter is theirs.
  return json_build_object('sealed', true);
end $$;

-- Private appreciation note addressed to a guest code.
create or replace function public.send_appreciation(p_guest_code text, p_body text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare v_rid uuid;
begin
  perform private.rate_limit('appreciation', private.caller_fingerprint(), 10, interval '10 minutes');
  select id into v_rid from public.guests where guest_code = upper(btrim(p_guest_code));
  if v_rid is null then raise exception 'GUEST_NOT_FOUND' using errcode = 'P0001'; end if;
  p_body := btrim(coalesce(p_body, ''));
  if char_length(p_body) not between 1 and 600 then raise exception 'BODY_INVALID' using errcode = 'P0001'; end if;
  insert into public.appreciations (recipient_id, body) values (v_rid, p_body);
  return json_build_object('sent', true);
end $$;

-- A guest reads their approved appreciation notes.
create or replace function public.my_appreciations(p_token text)
returns setof json language plpgsql stable security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  return query select json_build_object('body', a.body, 'created_at', a.created_at)
    from public.appreciations a where a.recipient_id = g.id and a.status = 'approved'
    order by a.created_at desc;
end $$;

-- Reactions on approved whispers (anonymous; rate limited).
create or replace function public.react_whisper(p_whisper_id uuid, p_kind text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare r jsonb;
begin
  if p_kind not in ('heart', 'candle', 'laugh', 'tear') then raise exception 'BAD_REACTION' using errcode = 'P0001'; end if;
  perform private.rate_limit('react', private.caller_fingerprint(), 60, interval '1 minute');
  update public.whispers
     set reactions = jsonb_set(reactions, array[p_kind], to_jsonb(coalesce((reactions ->> p_kind)::int, 0) + 1))
   where id = p_whisper_id and status = 'approved' and (reveal_at is null or reveal_at <= now())
  returning reactions into r;
  if r is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  return r::json;
end $$;

-- Server-authoritative vote: one per guest per poll, poll must be open.
create or replace function public.cast_vote(p_token text, p_poll_id uuid, p_nominee_id uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_status public.poll_status;
  v_open boolean;
begin
  select voting_open into v_open from public.event_state where id = 1;
  if not coalesce(v_open, true) then raise exception 'VOTING_CLOSED' using errcode = 'P0001'; end if;
  select status into v_status from public.polls where id = p_poll_id;
  if v_status is distinct from 'open' then raise exception 'POLL_NOT_OPEN' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.nominees where id = p_nominee_id and poll_id = p_poll_id) then
    raise exception 'NOMINEE_INVALID' using errcode = 'P0001';
  end if;
  begin
    insert into public.votes (poll_id, guest_id, nominee_id) values (p_poll_id, g.id, p_nominee_id);
  exception when unique_violation then
    raise exception 'ALREADY_VOTED' using errcode = 'P0001';
  end;
  return json_build_object('voted', true, 'poll_id', p_poll_id);
end $$;

create or replace function public.reaction_photo(p_photo_id uuid)
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  perform private.rate_limit('photo-react', private.caller_fingerprint(), 60, interval '1 minute');
  update public.photos set reactions = reactions + 1 where id = p_photo_id and status = 'approved'
  returning reactions into n;
  return coalesce(n, 0);
end $$;

create or replace function public.submit_photo(
  p_token text, p_storage_path text, p_caption text, p_category public.memory_category, p_year_label text default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  perform private.rate_limit('photo', g.id::text, 25, interval '1 hour');
  if p_storage_path !~ '^pending/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  insert into public.photos (storage_path, caption, category, year_label, submitted_by)
  values (p_storage_path, nullif(btrim(coalesce(p_caption, '')), ''), coalesce(p_category, 'friendships'),
          nullif(btrim(coalesce(p_year_label, '')), ''), g.id);
  return json_build_object('submitted', true);
end $$;

create or replace function public.upsert_yearbook(
  p_token text, p_display_name text, p_favourite_memory text, p_quote text,
  p_one_word text, p_message_to_juniors text, p_photo_path text default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  perform private.rate_limit('yearbook', g.id::text, 20, interval '1 hour');
  if p_photo_path is not null and p_photo_path !~ '^portraits/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$' then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  insert into public.yearbook_entries as y (guest_id, display_name, department, photo_path, favourite_memory, quote,
                                       one_word, message_to_juniors, status, updated_at)
  values (g.id, coalesce(nullif(btrim(p_display_name), ''), g.full_name), g.department,
          coalesce(p_photo_path, g.photo_path), nullif(btrim(p_favourite_memory), ''), nullif(btrim(p_quote), ''),
          nullif(btrim(p_one_word), ''), nullif(btrim(p_message_to_juniors), ''), 'pending', now())
  on conflict (guest_id) do update set
    display_name = excluded.display_name,
    photo_path = coalesce(p_photo_path, y.photo_path),
    favourite_memory = excluded.favourite_memory,
    quote = excluded.quote,
    one_word = excluded.one_word,
    message_to_juniors = excluded.message_to_juniors,
    status = 'pending',               -- every edit is re-moderated
    updated_at = now();
  return json_build_object('saved', true, 'status', 'pending');
end $$;

create or replace function public.request_song(
  p_token text, p_title text, p_artist text, p_url text, p_dedication text default null
) returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  perform private.rate_limit('song', g.id::text, 5, interval '1 hour');
  if p_url is not null and btrim(p_url) <> '' and p_url !~* '^https://(www\.|music\.|m\.)?(youtube\.com|youtu\.be|open\.spotify\.com)/' then
    raise exception 'URL_INVALID' using errcode = 'P0001';
  end if;
  insert into public.songs (title, artist, url, dedication, requested_by)
  values (btrim(p_title), nullif(btrim(p_artist), ''), nullif(btrim(p_url), ''), nullif(btrim(p_dedication), ''), g.id);
  return json_build_object('queued', true);
end $$;

create or replace function public.vote_song(p_token text, p_song_id uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests := private.guest_from_token(p_token);
begin
  begin
    insert into public.song_votes (song_id, guest_id) values (p_song_id, g.id);
  exception when unique_violation then
    raise exception 'ALREADY_VOTED' using errcode = 'P0001';
  end;
  update public.songs set votes = votes + 1 where id = p_song_id and status = 'queued';
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  return json_build_object('voted', true);
end $$;

-- Public aggregate stats (no personal data).
create or replace function public.event_stats()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'registered', (select count(*) from public.guests),
    'arrived', (select count(*) from public.guests where checked_in_at is not null),
    'whispers', (select count(*) from public.whispers where status = 'approved'),
    'memories', (select count(*) from public.photos where status = 'approved')
  );
$$;

-- ════════════════════════════════════════════════════════════════════════════
--  Organizer RPCs
-- ════════════════════════════════════════════════════════════════════════════

create or replace function private.require_organizer()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_organizer() then raise exception 'NOT_AUTHORIZED' using errcode = '42501'; end if;
end $$;

-- QR check-in. Payload format: LW1:<guest_code>:<qr_secret>
create or replace function public.check_in_qr(p_payload text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  parts text[];
  g public.guests;
begin
  perform private.require_organizer();
  parts := string_to_array(btrim(coalesce(p_payload, '')), ':');
  if array_length(parts, 1) <> 3 or parts[1] <> 'LW1' then
    return json_build_object('status', 'invalid', 'reason', 'Not a Last Waltz pass');
  end if;
  select * into g from public.guests where guest_code = parts[2] for update;
  if not found or g.qr_secret <> parts[3] then
    return json_build_object('status', 'invalid', 'reason', 'Pass not recognised or revoked');
  end if;
  if g.checked_in_at is not null then
    return json_build_object('status', 'duplicate', 'guest_code', g.guest_code, 'full_name', g.full_name,
                             'department', g.department, 'batch', g.batch, 'checked_in_at', g.checked_in_at,
                             'photo_path', g.photo_path);
  end if;
  update public.guests set checked_in_at = now(), checked_in_by = auth.uid(), checkin_method = 'qr'
   where id = g.id returning * into g;
  return json_build_object('status', 'ok', 'guest_code', g.guest_code, 'full_name', g.full_name,
                           'department', g.department, 'batch', g.batch, 'checked_in_at', g.checked_in_at,
                           'photo_path', g.photo_path);
end $$;

create or replace function public.check_in_manual(p_guest_id uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare g public.guests;
begin
  perform private.require_organizer();
  select * into g from public.guests where id = p_guest_id for update;
  if not found then return json_build_object('status', 'invalid', 'reason', 'Guest not found'); end if;
  if g.checked_in_at is not null then
    return json_build_object('status', 'duplicate', 'full_name', g.full_name, 'checked_in_at', g.checked_in_at);
  end if;
  update public.guests set checked_in_at = now(), checked_in_by = auth.uid(), checkin_method = 'manual'
   where id = g.id returning * into g;
  return json_build_object('status', 'ok', 'full_name', g.full_name, 'checked_in_at', g.checked_in_at);
end $$;

create or replace function public.undo_check_in(p_guest_id uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.require_organizer();
  update public.guests set checked_in_at = null, checked_in_by = null, checkin_method = null where id = p_guest_id;
end $$;

-- Re-issue a lost pass: rotates QR secret and token; returns the new token once.
create or replace function public.reissue_pass(p_guest_id uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  perform private.require_organizer();
  update public.guests
     set token_hash = private.hash_token(v_token),
         qr_secret = encode(extensions.gen_random_bytes(12), 'hex')
   where id = p_guest_id;
  if not found then raise exception 'GUEST_NOT_FOUND' using errcode = 'P0001'; end if;
  return json_build_object('token', v_token);
end $$;

-- Live results for organizers regardless of visibility.
create or replace function public.admin_poll_results()
returns table (poll_id uuid, nominee_id uuid, votes int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return query select t.poll_id, t.nominee_id, t.votes from public.tallies t;
end $$;

-- Reveal the winner (highest tally; ties broken by earliest nominee).
create or replace function public.reveal_poll(p_poll_id uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare v_winner uuid;
begin
  perform private.require_organizer();
  select n.id into v_winner from public.nominees n
    left join public.tallies t on t.nominee_id = n.id
   where n.poll_id = p_poll_id
   order by coalesce(t.votes, 0) desc, n.sort_order, n.created_at limit 1;
  update public.polls set status = 'revealed', winner_id = v_winner, revealed_at = now() where id = p_poll_id;
  update public.event_state set projector_mode = 'reveal', current_poll_id = p_poll_id, updated_at = now() where id = 1;
  return json_build_object('winner_id', v_winner);
end $$;

create or replace function public.admin_yearbook()
returns table (guest_id uuid, guest_code text, display_name text, department text, photo_path text,
               favourite_memory text, quote text, one_word text, message_to_juniors text,
               status public.moderation_status, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return query select y.guest_id, g.guest_code, y.display_name, y.department, y.photo_path, y.favourite_memory,
                      y.quote, y.one_word, y.message_to_juniors, y.status, y.updated_at
                 from public.yearbook_entries y join public.guests g on g.id = y.guest_id
                order by y.updated_at desc;
end $$;

-- ─── Grants ────────────────────────────────────────────────────────────────
revoke all on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public;
grant execute on function
  public.is_organizer(), public.register_guest(text, text, text, text, text, text, text),
  public.get_my_pass(text), public.submit_whisper(public.whisper_category, text, text, int),
  public.send_appreciation(text, text), public.my_appreciations(text), public.react_whisper(uuid, text),
  public.cast_vote(text, uuid, uuid), public.reaction_photo(uuid),
  public.submit_photo(text, text, text, public.memory_category, text),
  public.upsert_yearbook(text, text, text, text, text, text, text),
  public.request_song(text, text, text, text, text), public.vote_song(text, uuid), public.event_stats()
to anon, authenticated;
grant execute on function
  public.check_in_qr(text), public.check_in_manual(uuid), public.undo_check_in(uuid),
  public.reissue_pass(uuid), public.admin_poll_results(), public.reveal_poll(uuid), public.admin_yearbook()
to authenticated;

grant select on public.public_photos, public.public_songs to anon, authenticated;
-- Belt and braces: anon may not select the raw songs/photos submitter columns.
revoke select (requested_by) on public.songs from anon, authenticated;
revoke select (submitted_by) on public.photos from anon, authenticated;

-- ─── Realtime ──────────────────────────────────────────────────────────────
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.event_state, public.tallies, public.whispers, public.polls, public.songs,
      public.announcements, public.photos, public.guests;
  end if;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  Storage buckets and policies
-- ════════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('portraits', 'portraits', false, 3145728, array['image/jpeg', 'image/png', 'image/webp']),
  ('memories', 'memories', false, 6291456, array['image/jpeg', 'image/png', 'image/webp']),
  ('whisper-voice', 'whisper-voice', false, 2097152, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg'])
on conflict (id) do nothing;

-- Uploads: anyone may add a NEW object under the expected prefix (no overwrite: no update policy).
create policy "upload portraits" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'portraits' and name ~ '^portraits/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$');
create policy "upload memories" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'memories' and name ~ '^pending/[0-9a-f\-]{36}\.(jpg|jpeg|png|webp)$');
create policy "upload voice" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'whisper-voice' and name ~ '^pending/[0-9a-f\-]{36}\.(webm|ogg|mp4|m4a)$');

-- Reads: only content that has passed moderation, or organizers.
create policy "read approved memories" on storage.objects for select to anon, authenticated
  using (bucket_id = 'memories' and (
    public.is_organizer() or exists (select 1 from public.photos p where p.storage_path = name and p.status = 'approved')));
create policy "read approved voice" on storage.objects for select to anon, authenticated
  using (bucket_id = 'whisper-voice' and (
    public.is_organizer() or exists (
      select 1 from public.whispers w where w.voice_path = name and w.status = 'approved'
        and (w.reveal_at is null or w.reveal_at <= now()))));
create policy "read portraits of approved yearbook or organizers" on storage.objects for select to anon, authenticated
  using (bucket_id = 'portraits' and (
    public.is_organizer() or exists (select 1 from public.yearbook_entries y where y.photo_path = name and y.status = 'approved')));
create policy "organizers delete objects" on storage.objects for delete to authenticated
  using (bucket_id in ('portraits', 'memories', 'whisper-voice') and public.is_organizer());
