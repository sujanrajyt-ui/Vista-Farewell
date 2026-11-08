// The Grand Ball Awards: one award at a time.
// Phones (upright): the 3D stage fills the top of the screen, the deck sits below in thumb reach.
// Desktop: the same deck in the side panel.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, friendly, guestToken, type Nominee, type Poll } from '../../lib/api';
import { awards, useAwards } from '../../lib/awards';
import { Button, Notice, Spinner } from '../../components/ui';
import type { Location } from '../../lib/store';
import { POSES, rigTo } from '../../world/rig';
import { chime } from '../../lib/audio';

function useMedia(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const h = () => setOn(m.matches);
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, [query]);
  return on;
}

const STATUS: Record<Poll['status'], { label: string; cls: string }> = {
  open: { label: 'Voting open', cls: 'bg-[#2f6b43] text-ivory' },
  closed: { label: 'Voting closed', cls: 'bg-ink/15 text-ink/70' },
  revealed: { label: 'Winner revealed', cls: 'bg-champagne text-ink' },
  draft: { label: 'Soon', cls: 'bg-ink/10 text-ink/60' },
};

export default function Ballroom({ go }: { go: (l: Location) => void }) {
  const polls = useAwards((s) => s.polls);
  const loading = useAwards((s) => s.loading);
  const error = useAwards((s) => s.error);
  const active = useAwards((s) => s.active);
  const registered = !!guestToken.get();
  const upright = useMedia('(orientation: portrait) and (max-width: 639px)');
  // on phones the ballroom owns the screen; the ballot is a compact bar until opened
  const [open, setOpen] = useState(false);

  useEffect(() => {
    awards.load();
    if (registered) awards.loadVoted();
    return awards.watch();
  }, [registered]);

  // re-frame the camera when the phone turns (not on arrival: the travel director frames that)
  const firstFrame = useRef(true);
  useEffect(() => {
    if (firstFrame.current) {
      firstFrame.current = false;
      return;
    }
    rigTo(POSES.ballroom.rest, 0.9, 'power2.inOut');
  }, [upright]);

  // start on the first open award
  useEffect(() => {
    if (!polls.length) return;
    if (!active || !polls.some((p) => p.id === active)) {
      const first = polls.find((p) => p.status === 'open') ?? polls[0];
      awards.set({ active: first.id });
    }
  }, [polls, active]);

  const idx = Math.max(0, polls.findIndex((p) => p.id === active));
  const poll = polls[idx];

  return (
    <section
      aria-label="The Grand Ball Awards"
      className={`paper pointer-events-auto fixed inset-x-0 bottom-14 z-40 flex flex-col rounded-t-2xl shadow-[0_-10px_40px_rgba(0,0,0,.45)] transition-[height] duration-300 sm:bottom-6 sm:left-auto sm:right-6 sm:top-24 sm:h-auto sm:w-[380px] sm:rounded-sm ${open ? 'h-[58dvh]' : 'h-auto'}`}
    >
      <button
        className="flex w-full shrink-0 items-center gap-3 px-5 pb-3 pt-2 text-left sm:pointer-events-none sm:px-6 sm:pt-5"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="min-w-0 flex-1">
          <span className="mx-auto mb-1.5 block h-1 w-10 rounded-full bg-ink/20 sm:hidden" aria-hidden />
          <span className="block font-sans text-[10px] uppercase tracking-[0.3em] text-burgundy">The Grand Ball Awards</span>
          {!open && poll && <span className="mt-0.5 block truncate font-display text-[19px] italic text-ink sm:hidden">{poll.title}</span>}
        </span>
        <span className="rounded-full bg-burgundy px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-ivory sm:hidden">{open ? 'Close' : poll?.status === 'open' ? 'Vote' : 'Open'}</span>
      </button>
      <div className={`${open ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col sm:flex`}>
      {error ? (
        <div className="p-5">
          <Notice tone="error">{friendly(error)}</Notice>
        </div>
      ) : loading && !polls.length ? (
        <div className="flex flex-1 items-center justify-center text-ink/50">
          <Spinner className="h-6 w-6" />
        </div>
      ) : !poll ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <p className="font-display text-2xl italic text-ink">The awards begin soon.</p>
          <p className="mt-2 font-serif text-[17px] text-ink/65">Nominees appear here as soon as the organizers open the first award.</p>
        </div>
      ) : (
        <AwardDeck polls={polls} index={idx} registered={registered} go={go} />
      )}
      </div>
    </section>
  );
}

function AwardDeck({ polls, index, registered, go }: { polls: Poll[]; index: number; registered: boolean; go: (l: Location) => void }) {
  const poll = polls[index];
  const allNominees = useAwards((s) => s.nominees);
  const tallies = useAwards((s) => s.tallies);
  const votedIds = useAwards((s) => s.voted);
  const nominees = useMemo(() => allNominees.filter((n) => n.poll_id === poll.id), [allNominees, poll.id]);
  const voted = votedIds.includes(poll.id);
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dir, setDir] = useState(1);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const st = STATUS[poll.status];
  const showResults = poll.show_live_results || poll.status === 'revealed';
  const total = nominees.reduce((a, n) => a + (tallies[n.id] ?? 0), 0);
  const winner = nominees.find((n) => n.id === poll.winner_id);
  const canVote = registered && poll.status === 'open' && !voted;

  useEffect(() => {
    setChoice(null);
    setErr(null);
  }, [poll.id]);

  const goTo = (i: number) => {
    if (i < 0 || i >= polls.length) return;
    setDir(i > index ? 1 : -1);
    awards.set({ active: polls[i].id, highlight: null });
  };
  const nextOpen = () => {
    const after = [...polls.slice(index + 1), ...polls.slice(0, index)];
    const n = after.find((p) => p.status === 'open' && !awards.get().voted.includes(p.id));
    if (n) goTo(polls.indexOf(n));
  };

  const cast = async () => {
    if (!choice) return;
    setBusy(true);
    setErr(null);
    try {
      await api.vote(poll.id, choice);
      awards.set({ voted: [...awards.get().voted, poll.id], tokenTick: awards.get().tokenTick + 1, tokenTarget: choice });
      chime(1.4);
      // carry on to the next award once the gold token has landed
      window.setTimeout(nextOpen, 1700);
    } catch (e) {
      const m = friendly(e);
      if (/already cast/i.test(m)) awards.set({ voted: [...awards.get().voted, poll.id] });
      setErr(m);
    } finally {
      setBusy(false);
    }
  };

  const chosen = nominees.find((n) => n.id === choice);

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const t = touch.current;
        touch.current = null;
        if (!t) return;
        const dx = e.changedTouches[0].clientX - t.x;
        const dy = e.changedTouches[0].clientY - t.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goTo(index + (dx < 0 ? 1 : -1));
      }}
    >
      {/* award title with previous / next */}
      <div className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-1 sm:px-5">
        <button
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-2xl text-ink/70 hover:bg-ink/5 disabled:opacity-25"
          aria-label="Previous award"
        >
          ‹
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="text-[11px] uppercase tracking-[0.2em] text-ink/50">
            Award {index + 1} of {polls.length}
          </p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.h2
              key={poll.id}
              initial={{ opacity: 0, x: dir * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -24 }}
              transition={{ duration: 0.22 }}
              className="truncate font-display text-[24px] leading-tight text-ink sm:text-[28px]"
            >
              {poll.title}
            </motion.h2>
          </AnimatePresence>
          <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[10px] uppercase tracking-[0.14em] ${voted && poll.status === 'open' ? 'bg-burgundy text-ivory' : st.cls}`}>
            {voted && poll.status === 'open' ? 'You voted ✓' : st.label}
          </span>
        </div>
        <button
          onClick={() => goTo(index + 1)}
          disabled={index === polls.length - 1}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-2xl text-ink/70 hover:bg-ink/5 disabled:opacity-25"
          aria-label="Next award"
        >
          ›
        </button>
      </div>

      {/* nominees */}
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-3 sm:px-6">
        {poll.subtitle && <p className="mb-3 text-center font-serif text-[16px] italic text-ink/65">{poll.subtitle}</p>}
        {poll.status === 'revealed' && winner && (
          <div className="mb-3 rounded-lg bg-ink px-4 py-3 text-center text-ivory">
            <p className="text-[10px] uppercase tracking-[0.28em] text-champagne">And the winner is…</p>
            <p className="mt-1 font-display text-2xl italic">{winner.name}</p>
          </div>
        )}
        {!nominees.length ? (
          <p className="py-8 text-center font-serif text-[17px] italic text-ink/60">Nominees will appear here soon.</p>
        ) : (
          <div role="radiogroup" aria-label={`Nominees for ${poll.title}`} className="grid grid-cols-2 gap-3">
            {nominees.map((n) => (
              <NomineeTile
                key={n.id}
                n={n}
                selected={choice === n.id}
                disabled={!canVote}
                winner={poll.winner_id === n.id}
                pct={showResults && total ? Math.round(((tallies[n.id] ?? 0) / total) * 100) : null}
                onSelect={() => {
                  setChoice(n.id);
                  awards.set({ highlight: n.id });
                }}
              />
            ))}
          </div>
        )}
        {err && (
          <div className="mt-3">
            <Notice tone="error">{err}</Notice>
          </div>
        )}
      </div>

      {/* the one action, always in thumb reach */}
      <div className="shrink-0 border-t border-ink/10 px-4 py-3 sm:px-6">
        {!registered ? (
          <Button className="w-full" onClick={() => go('guestlist')}>
            Register to vote
          </Button>
        ) : poll.status === 'open' && !voted ? (
          <Button className="w-full !min-h-[52px] !text-[13px]" onClick={cast} busy={busy} disabled={!choice}>
            {chosen ? `Vote for ${chosen.name}` : 'Tap a nominee to choose'}
          </Button>
        ) : poll.status === 'open' && voted ? (
          <div className="flex items-center justify-between gap-3">
            <p className="font-serif text-[17px] text-ink">Your vote is in. Thank you.</p>
            {index < polls.length - 1 && (
              <Button variant="secondary" onClick={() => goTo(index + 1)}>
                Next ›
              </Button>
            )}
          </div>
        ) : poll.status === 'closed' ? (
          <p className="text-center font-serif text-[16px] text-ink/70">Voting has closed. The winner is revealed on stage.</p>
        ) : (
          <p className="text-center font-serif text-[16px] text-ink/70">{poll.status === 'revealed' ? 'Congratulations to the winner!' : 'Opens soon.'}</p>
        )}
        {/* progress dots */}
        {polls.length > 1 && (
          <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
            {polls.map((p, i) => (
              <span
                key={p.id}
                className={`h-1.5 rounded-full transition-all ${i === index ? 'w-5 bg-burgundy' : votedIds.includes(p.id) ? 'w-1.5 bg-champagne' : 'w-1.5 bg-ink/20'}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function NomineeTile({
  n,
  selected,
  disabled,
  winner,
  pct,
  onSelect,
}: {
  n: Nominee;
  selected: boolean;
  disabled: boolean;
  winner: boolean;
  pct: number | null;
  onSelect: () => void;
}) {
  const initials = n.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <button
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`relative flex flex-col items-center overflow-hidden rounded-xl border-2 bg-white/50 p-3 text-center transition-all active:scale-[0.98] disabled:cursor-default ${
        selected ? 'border-burgundy bg-burgundy/[0.06] shadow-md' : winner ? 'border-champagne bg-champagne/15' : 'border-ink/12 hover:border-ink/35'
      }`}
    >
      {n.photo_url ? (
        <img src={n.photo_url} alt="" className="h-20 w-20 rounded-full object-cover sm:h-24 sm:w-24" />
      ) : (
        <span className="grid h-20 w-20 place-items-center rounded-full bg-burgundy font-display text-2xl italic text-champagne sm:h-24 sm:w-24" aria-hidden>
          {initials}
        </span>
      )}
      <span className="mt-2 line-clamp-2 font-serif text-[18px] leading-tight text-ink">{n.name}</span>
      {n.caption && <span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-ink/55">{n.caption}</span>}
      {pct !== null && (
        <span className="mt-2 w-full">
          <span className="block h-1.5 w-full overflow-hidden rounded-full bg-ink/10">
            <span className="block h-full bg-champagne transition-[width] duration-700" style={{ width: `${pct}%` }} />
          </span>
          <span className="mt-0.5 block text-[12px] tabular-nums text-ink/60">{pct}%</span>
        </span>
      )}
      {selected && (
        <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-burgundy text-[13px] text-ivory" aria-hidden>
          ✓
        </span>
      )}
      {winner && <span className="absolute left-2 top-2 rounded-full bg-champagne px-2 py-0.5 text-[10px] uppercase tracking-wider text-ink">Winner</span>}
    </button>
  );
}
