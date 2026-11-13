// Hidden in Paris: the rules, a guest's progress with a hint for each thing still hidden, and the
// leaderboard. The things themselves live in the 3D street and vestibule (world/parts/HiddenItems).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, guestToken, type HiddenLeader } from '../lib/api';
import { store, useStore } from '../lib/store';
import { Spinner } from '../components/ui';
import { HIDDEN, HIDDEN_TOTAL } from '../lib/hiddenData';

const fmt = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Hidden() {
  const registered = !!guestToken.get();
  const found = useStore((s) => s.hiddenFound);
  const [leaders, setLeaders] = useState<HiddenLeader[] | null>(null);

  useEffect(() => {
    if (registered) api.hiddenMine().then((s) => store.set({ hiddenFound: s.found })).catch(() => {});
    api.hiddenLeaders().then(setLeaders).catch(() => setLeaders([]));
  }, [registered]);

  const have = new Set(found ?? []);
  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-4 pb-16 pt-6 text-ivory">
      <main className="mx-auto w-full max-w-[860px]">
        <div className="flex items-center justify-between">
          <Link to="/entrance" className="plate-ghost">← Back to the hall</Link>
          <span className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/70">The Last Waltz</span>
        </div>
        <header className="mt-6 text-center">
          <h1 className="font-display text-[34px] leading-none sm:text-[44px]">Hidden in Paris</h1>
          <p className="mx-auto mt-3 max-w-[480px] font-serif text-[17px] leading-snug text-ivory/75">
            Ten little things are hidden around the street and the vestibule. Drag to look around, pinch to zoom, and tap one when you spot it. Watch for a faint glint.
          </p>
        </header>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section aria-label="Your finds" className="min-w-0">
            {!registered ? (
              <div className="paper mx-auto max-w-[460px] px-6 py-8 text-center text-ink">
                <p className="font-serif text-[20px] leading-snug">Hidden in Paris is for guests on the list.</p>
                <p className="mt-2 text-[14px] text-ink/65">Register in a minute, then come back and start looking.</p>
                <Link to="/guest-list" className="plate mt-6">Register</Link>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-display text-[22px]">
                    {found === null ? '…' : have.size} <span className="text-ivory/50">of {HIDDEN_TOTAL} found</span>
                  </p>
                  <div className="flex gap-2">
                    <Link to="/" className="plate min-h-[44px]">Search the street</Link>
                    <Link to="/entrance" className="plate-ghost min-h-[44px]">Search the vestibule</Link>
                  </div>
                </div>
                <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                  {HIDDEN.map((h) => {
                    const got = have.has(h.key);
                    return (
                      <li key={h.key} className={`rounded-sm border px-4 py-3 ${got ? 'border-champagne/50 bg-champagne/10' : 'border-ivory/15 bg-white/5'}`}>
                        <p className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.2em] text-champagne/80">
                          {h.world === 'street' ? 'The street' : 'The vestibule'}
                          <span aria-hidden>{got ? '✓' : '?'}</span>
                        </p>
                        <p className="mt-1 font-serif text-[17px] leading-snug">{got ? `Found: the ${h.label}` : h.hint}</p>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          <aside>
            <section aria-label="Leaderboard" className="paper px-5 py-4 text-ink">
              <h2 className="font-display text-[22px]">Leaderboard</h2>
              <p className="text-[12px] text-ink/55">Most found, then whoever found them first</p>
              {leaders === null ? (
                <Spinner className="mx-auto my-6 h-5 w-5" />
              ) : leaders.length === 0 ? (
                <p className="py-4 text-[14px] text-ink/60">Nothing found yet. Be the first.</p>
              ) : (
                <ol className="mt-2 divide-y divide-ink/10">
                  {leaders.map((l) => (
                    <li key={l.rank} className="flex items-center gap-3 py-2">
                      <span className={`w-6 text-center font-display text-[17px] ${l.rank <= 3 ? 'text-burgundy' : 'text-ink/50'}`}>{l.rank}</span>
                      <span className="min-w-0 flex-1 truncate font-serif text-[16px]">{l.name}</span>
                      <span className="text-right">
                        <span className="block font-display text-[16px] leading-none tabular-nums">{l.found}/{HIDDEN_TOTAL}</span>
                        {l.finished_at && <span className="block text-[11px] text-ink/50">{fmt(l.finished_at)}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
