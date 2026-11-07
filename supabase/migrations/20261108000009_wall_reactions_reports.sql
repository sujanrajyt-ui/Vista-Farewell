-- The Whisper Wall: five reactions and community reports.
-- Reactions: heart (Love), tear (Emotional), laugh (Hilarious), eyes (Interesting), hug (Wholesome).
-- Reports: any visitor can report a note once per day per device; three reports hide it
-- (back to 'pending') until a moderator reviews it. Reporter identity is never stored —
-- only a salted, daily-rotating device hash used to prevent double reports.

alter table public.whispers alter column reactions set default '{"heart":0,"tear":0,"laugh":0,"eyes":0,"hug":0}'::jsonb;
alter table public.whispers add column if not exists report_count int not null default 0;

create or replace function public.react_whisper(p_whisper_id uuid, p_kind text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare r jsonb;
begin
  if p_kind not in ('heart', 'tear', 'laugh', 'eyes', 'hug', 'candle') then raise exception 'BAD_REACTION' using errcode = 'P0001'; end if;
  perform private.rate_limit('react', private.caller_fingerprint(), 60, interval '1 minute');
  update public.whispers
     set reactions = jsonb_set(reactions, array[p_kind], to_jsonb(coalesce((reactions ->> p_kind)::int, 0) + 1), true)
   where id = p_whisper_id and status = 'approved' and (reveal_at is null or reveal_at <= now())
  returning reactions into r;
  if r is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  return r::json;
end $$;

create table if not exists private.whisper_reports (
  whisper_id uuid not null references public.whispers(id) on delete cascade,
  reporter_hash text not null,
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (whisper_id, reporter_hash)
);

create or replace function public.report_whisper(p_whisper_id uuid, p_reason text default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_fp text := private.caller_fingerprint();
  v_count int;
begin
  perform private.rate_limit('report', v_fp, 20, interval '10 minutes');
  if not exists (select 1 from public.whispers where id = p_whisper_id and status = 'approved') then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into private.whisper_reports (whisper_id, reporter_hash, reason)
  values (p_whisper_id, v_fp, nullif(left(btrim(coalesce(p_reason, '')), 200), ''))
  on conflict do nothing;
  if not found then
    return json_build_object('reported', true, 'already', true);
  end if;
  update public.whispers
     set report_count = report_count + 1,
         auto_flags = case when 'reported' = any(auto_flags) then auto_flags else array_append(auto_flags, 'reported') end,
         -- three reports take it off the wall until a moderator decides
         status = case when report_count + 1 >= 3 then 'pending'::public.moderation_status else status end
   where id = p_whisper_id
  returning report_count into v_count;
  return json_build_object('reported', true, 'count', v_count);
end $$;

-- Moderators read report reasons (never who reported).
create or replace function public.admin_whisper_reports(p_whisper_id uuid)
returns table (reason text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_organizer();
  return query select r.reason, r.created_at from private.whisper_reports r
                where r.whisper_id = p_whisper_id order by r.created_at desc;
end $$;

-- Clearing reports when a moderator re-approves a note.
create or replace function public.admin_clear_reports(p_whisper_id uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform private.require_organizer();
  delete from private.whisper_reports where whisper_id = p_whisper_id;
  update public.whispers set report_count = 0, auto_flags = array_remove(auto_flags, 'reported') where id = p_whisper_id;
end $$;

revoke all on function public.report_whisper(uuid, text), public.admin_whisper_reports(uuid), public.admin_clear_reports(uuid) from public;
grant execute on function public.report_whisper(uuid, text) to anon, authenticated;
grant execute on function public.admin_whisper_reports(uuid), public.admin_clear_reports(uuid) to authenticated;
