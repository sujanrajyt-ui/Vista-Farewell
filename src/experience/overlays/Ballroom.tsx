import { useEffect, useMemo, useState } from 'react';
import { api, friendly, guestToken, type Nominee, type Poll } from '../../lib/api';
import { awards, useAwards } from '../../lib/awards';
import { Button, Empty, Notice, Panel, Spinner } from '../../components/ui';
import type { Location } from '../../lib/store';

const STATUS: Record<Poll['status'], { label: string; cls: string }> = {
  open: { label: 'Voting open', cls: 'bg-[#2f6b43] text-ivory' },
  closed: { label: 'Voting closed', cls: 'bg-ink/15 text-ink/70' },
  revealed: { label: 'Winner revealed', cls: 'bg-champagne text-ink' },
  draft: { label: 'Soon', cls: 'bg-ink/10 text-ink/60' },
};

export default function Ballroom({ go }: { go: (l: Location) => void }) {
  const { polls, loading, error, active } = useAwards((s) => s);
  const registered = !!guestToken.get();

  useEffect(() => {
    awards.load();
    if (registered) awards.loadVoted();
    return awards.watch();
  }, [registered]);

  const openCount = polls.filter((p) => p.status === 'open').length;

  return (
    <Panel
      eyebrow="V · La Grande Salle de Bal"
      title="The Grand Ball Awards"
      intro={openCount ? `${openCount} award${openCount > 1 ? 's are' : ' is'} open for voting. One ballot per guest, per award.` : 'The awards of the evening. Voting opens when the organizers say so.'}
    >
      {!registered && (
        <div className="mb-5">
          <Notice>
            Only registered guests can vote — it keeps every ballot fair.{' '}
            <button onClick={() => go('guestlist')} className="font-medium text-burgundy underline underline-offset-4">
              Register in a minute
            </button>
          </Notice>
        </div>
      )}
      {error ? (
        <Notice tone="error">{friendly(error)}</Notice>
      ) : loading && !polls.length ? (
        <div className="flex justify-center py-10 text-ink/50">
          <Spinner className="h-6 w-6" />
        </div>
      ) : !polls.length ? (
        <Empty title="The awards haven’t been announced yet.">Check back once the music starts.</Empty>
      ) : (
        <ul className="space-y-3">
          {polls.map((p) => (
            <PollCard key={p.id} poll={p} expanded={active === p.id} registered={registered} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function PollCard({ poll, expanded, registered }: { poll: Poll; expanded: boolean; registered: boolean }) {
  const allNominees = useAwards((s) => s.nominees);
  const nominees = useMemo(() => allNominees.filter((n) => n.poll_id === poll.id), [allNominees, poll.id]);
  const tallies = useAwards((s) => s.tallies);
  const voted = useAwards((s) => s.voted.includes(poll.id));
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const st = STATUS[poll.status];
  const showResults = (poll.show_live_results || poll.status === 'revealed') && Object.keys(tallies).length > 0;
  const total = nominees.reduce((a, n) => a + (tallies[n.id] ?? 0), 0);
  const winner = nominees.find((n) => n.id === poll.winner_id);

  const cast = async () => {
    if (!choice) return;
    setBusy(true);
    setErr(null);
    try {
      await api.vote(poll.id, choice);
      awards.set({ voted: [...awards.get().voted, poll.id], tokenTick: awards.get().tokenTick + 1, tokenTarget: choice });
    } catch (e) {
      const m = friendly(e);
      if (/already cast/i.test(m)) awards.set({ voted: [...awards.get().voted, poll.id] });
      setErr(m);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`rounded-sm border transition-colors ${expanded ? 'border-ink/35 bg-white/40' : 'border-ink/15'}`}>
      <button
        onClick={() => awards.set({ active: expanded ? null : poll.id, highlight: null })}
        aria-expanded={expanded}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-serif text-[21px] leading-tight text-ink">{poll.title}</span>
          {poll.subtitle && <span className="block text-[13px] text-ink/60">{poll.subtitle}</span>}
        </span>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] ${voted && poll.status === 'open' ? 'bg-burgundy text-ivory' : st.cls}`}>{voted && poll.status === 'open' ? 'You voted' : st.label}</span>
      </button>

      {expanded && (
        <div className="border-t border-ink/10 px-4 pb-4 pt-3">
          {poll.status === 'revealed' && winner && (
            <div className="mb-3 rounded-sm bg-ink px-4 py-3 text-center text-ivory">
              <p className="text-[10px] uppercase tracking-[0.28em] text-champagne">Et le gagnant est…</p>
              <p className="mt-1 font-display text-2xl italic">{winner.name}</p>
            </div>
          )}
          {!nominees.length ? (
            <p className="py-3 text-[14px] text-ink/60">Nominees will appear here soon.</p>
          ) : (
            <fieldset disabled={poll.status !== 'open' || voted || !registered}>
              <legend className="sr-only">Nominees for {poll.title}</legend>
              <div className="space-y-2">
                {nominees.map((n) => (
                  <NomineeRow
                    key={n.id}
                    n={n}
                    pollId={poll.id}
                    selected={choice === n.id}
                    onSelect={() => setChoice(n.id)}
                    pct={showResults && total ? Math.round(((tallies[n.id] ?? 0) / total) * 100) : null}
                    winner={poll.winner_id === n.id}
                  />
                ))}
              </div>
            </fieldset>
          )}
          {err && (
            <div className="mt-3">
              <Notice tone="error">{err}</Notice>
            </div>
          )}
          {poll.status === 'open' && registered && (
            <div className="mt-4">
              {voted ? (
                <Notice tone="success">Your ballot is in. It has been counted — thank you.</Notice>
              ) : (
                <Button className="w-full" onClick={cast} busy={busy} disabled={!choice}>
                  {choice ? 'Cast my ballot' : 'Choose a nominee'}
                </Button>
              )}
            </div>
          )}
          {poll.status === 'closed' && <p className="mt-3 text-[13px] text-ink/60">Voting has closed. The winner will be revealed on stage.</p>}
        </div>
      )}
    </li>
  );
}

function NomineeRow({ n, pollId, selected, onSelect, pct, winner }: { n: Nominee; pollId: string; selected: boolean; onSelect: () => void; pct: number | null; winner: boolean }) {
  const initials = n.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <label
      onMouseEnter={() => awards.set({ highlight: n.id })}
      onMouseLeave={() => awards.set({ highlight: null })}
      className={`relative flex min-h-[56px] cursor-pointer items-center gap-3 overflow-hidden rounded-sm border px-3 py-2 transition-colors has-[:disabled]:cursor-default ${selected ? 'border-burgundy bg-burgundy/[0.07]' : winner ? 'border-champagne bg-champagne/15' : 'border-ink/15 hover:border-ink/40'}`}
    >
      {pct !== null && <span className="absolute inset-y-0 left-0 bg-champagne/25 transition-[width] duration-700" style={{ width: `${pct}%` }} aria-hidden />}
      <input
        type="radio"
        name={`poll-${pollId}`}
        className="relative h-5 w-5 shrink-0 accent-burgundy"
        checked={selected}
        onChange={() => {
          onSelect();
          awards.set({ highlight: n.id });
        }}
      />
      {n.photo_url ? (
        <img src={n.photo_url} alt="" className="relative h-10 w-10 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-burgundy font-display text-sm italic text-champagne" aria-hidden>
          {initials}
        </span>
      )}
      <span className="relative min-w-0 flex-1">
        <span className="block font-serif text-[18px] leading-tight text-ink">{n.name}</span>
        {n.caption && <span className="block truncate text-[12px] text-ink/55">{n.caption}</span>}
      </span>
      {pct !== null && <span className="relative text-[13px] tabular-nums text-ink/70">{pct}%</span>}
    </label>
  );
}
