-- The organizers open the Grand Ballroom when the evening begins.
-- Defaults to open so an existing event never locks unexpectedly; organizers can seal it
-- from the control room (Projector → Guest access). Voting refuses while it is sealed, so the
-- gate holds on the server, not only in the interface.
alter table public.event_state add column if not exists ballroom_open boolean not null default true;

create or replace function public.cast_vote(p_token text, p_poll_id uuid, p_nominee_id uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  g public.guests := private.guest_from_token(p_token);
  v_status public.poll_status;
  v_open boolean;
  v_ballroom boolean;
begin
  select voting_open, ballroom_open into v_open, v_ballroom from public.event_state where id = 1;
  if not coalesce(v_ballroom, true) then raise exception 'BALLROOM_SEALED' using errcode = 'P0001'; end if;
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
