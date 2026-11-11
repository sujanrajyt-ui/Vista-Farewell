// Batchmate Hunt: ten classmates' names hidden in a grid of letters, one minute to find them.
// The server deals each round's names and keeps the clock; this page builds the grid, lets a guest
// drag (or tap the first and last letter) across a name, and posts what was found for the leaderboard.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, friendly, guestToken, type HuntCollector, type HuntLeader, type HuntMe, type HuntResult, type HuntRound } from '../lib/api';
import { Notice, Spinner } from '../components/ui';

type Phase = 'idle' | 'loading' | 'playing' | 'scoring' | 'done';
type Placed = { word: string; cells: number[] };

// right, down, down-right, up-right: names always read forwards
const DIRS: [number, number][] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [-1, 1],
];
const INKS = ['#c9a66b', '#d98a94', '#9fb7d6', '#b5c99a', '#e0b07a', '#c4a3d6', '#8fcfc4', '#e3c27a', '#d6a0a0', '#a8b8e8'];

/** Lay the words into a square grid and fill the gaps with letters drawn from the names themselves. */
function buildGrid(words: string[]) {
  const sorted = [...words].sort((a, b) => b.length - a.length);
  let n = Math.max(11, sorted[0]?.length ?? 11);
  for (let tries = 0; ; tries++) {
    if (tries > 0 && tries % 40 === 0) n++;
    const grid: string[] = Array(n * n).fill('');
    const placed: Placed[] = [];
    let ok = true;
    for (const w of sorted) {
      let done = false;
      for (let k = 0; k < 400 && !done; k++) {
        const [dr, dc] = DIRS[Math.floor(Math.random() * DIRS.length)];
        const r0 = Math.floor(Math.random() * n);
        const c0 = Math.floor(Math.random() * n);
        const rEnd = r0 + dr * (w.length - 1);
        const cEnd = c0 + dc * (w.length - 1);
        if (rEnd < 0 || rEnd >= n || cEnd >= n) continue;
        const cells: number[] = [];
        let fits = true;
        for (let i = 0; i < w.length; i++) {
          const idx = (r0 + dr * i) * n + (c0 + dc * i);
          if (grid[idx] && grid[idx] !== w[i]) {
            fits = false;
            break;
          }
          cells.push(idx);
        }
        if (!fits) continue;
        cells.forEach((idx, i) => (grid[idx] = w[i]));
        placed.push({ word: w, cells });
        done = true;
      }
      if (!done) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const pool = words.join('') + 'ABCDEFGHIJKLMNOPRSTUVWY';
    for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = pool[Math.floor(Math.random() * pool.length)];
    return { n, grid, placed };
  }
}

/** Cells on the straight line from a to b (snapped to the nearest of the eight directions). */
function lineCells(a: number, b: number, n: number) {
  const ar = Math.floor(a / n);
  const ac = a % n;
  const dr = Math.floor(b / n) - ar;
  const dc = (b % n) - ac;
  const len = Math.max(Math.abs(dr), Math.abs(dc));
  if (len === 0) return [a];
  const ang = Math.round(Math.atan2(dr, dc) / (Math.PI / 4)) * (Math.PI / 4);
  const sr = Math.round(Math.sin(ang));
  const sc = Math.round(Math.cos(ang));
  const out: number[] = [];
  for (let i = 0; i <= len; i++) {
    const r = ar + sr * i;
    const c = ac + sc * i;
    if (r < 0 || r >= n || c < 0 || c >= n) break;
    out.push(r * n + c);
  }
  return out;
}

export default function Hunt() {
  const registered = !!guestToken.get();
  const [phase, setPhase] = useState<Phase>('idle');
  const [round, setRound] = useState<HuntRound | null>(null);
  const [board, setBoard] = useState<ReturnType<typeof buildGrid> | null>(null);
  const [found, setFound] = useState<Placed[]>([]);
  const [sel, setSel] = useState<number[]>([]);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [left, setLeft] = useState(60);
  const [result, setResult] = useState<HuntResult | null>(null);
  const [leaders, setLeaders] = useState<HuntLeader[] | null>(null);
  const [collectors, setCollectors] = useState<HuntCollector[] | null>(null);
  const [board2, setBoard2] = useState<'collected' | 'best'>('collected');
  const [me, setMe] = useState<HuntMe | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const startedAt = useRef(0);
  const finishing = useRef(false);
  const dragFrom = useRef<number | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const loadLeaders = useCallback(() => {
    api.huntLeaders().then(setLeaders).catch(() => setLeaders((l) => l ?? []));
    api.huntCollectors().then(setCollectors).catch(() => setCollectors((l) => l ?? []));
    if (guestToken.get()) api.huntMe().then(setMe).catch(() => {});
  }, []);
  useEffect(loadLeaders, [loadLeaders]);

  const start = async () => {
    setErr(null);
    setPhase('loading');
    try {
      // always the whole batch
      const r = await api.huntStart(null);
      setRound(r);
      setBoard(buildGrid(r.names.map((x) => x.word)));
      setFound([]);
      setSel([]);
      setAnchor(null);
      setResult(null);
      finishing.current = false;
      startedAt.current = performance.now();
      setLeft(r.seconds);
      setPhase('playing');
    } catch (e) {
      setErr(friendly(e));
      setPhase('idle');
    }
  };

  const finish = useCallback(
    async (words: string[]) => {
      if (!round || finishing.current) return;
      finishing.current = true;
      setSel([]);
      setAnchor(null);
      setPhase('scoring');
      try {
        setResult(await api.huntFinish(round.round_id, words));
      } catch (e) {
        setErr(friendly(e));
      }
      setPhase('done');
      loadLeaders();
    },
    [round, loadLeaders],
  );

  // the clock
  useEffect(() => {
    if (phase !== 'playing' || !round) return;
    const id = window.setInterval(() => {
      const l = Math.max(0, round.seconds - (performance.now() - startedAt.current) / 1000);
      setLeft(l);
      if (l <= 0) finish(found.map((f) => f.word));
    }, 100);
    return () => window.clearInterval(id);
  }, [phase, round, found, finish]);

  const total = round?.names.length ?? 10;
  const foundSet = useMemo(() => new Set(found.map((f) => f.word)), [found]);

  const tryLine = (cells: number[]) => {
    if (!board || cells.length < 2) return false;
    const s = cells.map((c) => board.grid[c]).join('');
    const rev = [...s].reverse().join('');
    const hit = board.placed.find((p) => !foundSet.has(p.word) && (p.word === s || p.word === rev));
    if (!hit) return false;
    const next = [...found, { word: hit.word, cells }];
    setFound(next);
    const who = round?.names.find((x) => x.word === hit.word)?.name ?? hit.word;
    setFlash(who);
    navigator.vibrate?.(18);
    if (next.length === total) finish(next.map((f) => f.word));
    return true;
  };

  const cellAt = (x: number, y: number) => {
    const el = gridRef.current;
    if (!el || !board) return null;
    const r = el.getBoundingClientRect();
    const c = Math.floor(((x - r.left) / r.width) * board.n);
    const row = Math.floor(((y - r.top) / r.height) * board.n);
    if (c < 0 || row < 0 || c >= board.n || row >= board.n) return null;
    return row * board.n + c;
  };

  const onDown = (e: React.PointerEvent) => {
    if (phase !== 'playing' || !board) return;
    const c = cellAt(e.clientX, e.clientY);
    if (c == null) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragFrom.current = anchor ?? c;
    setSel(lineCells(dragFrom.current, c, board.n));
  };
  const onMove = (e: React.PointerEvent) => {
    if (dragFrom.current == null || !board) return;
    const c = cellAt(e.clientX, e.clientY);
    if (c != null) setSel(lineCells(dragFrom.current, c, board.n));
  };
  const onUp = (e: React.PointerEvent) => {
    if (dragFrom.current == null || !board) return;
    const from = dragFrom.current;
    dragFrom.current = null;
    const c = cellAt(e.clientX, e.clientY) ?? from;
    const cells = lineCells(from, c, board.n);
    if (cells.length === 1) {
      // a tap: the first tap marks a start letter, a tap elsewhere completes the line
      setAnchor(anchor === c ? null : c);
      setSel(anchor === c ? [] : [c]);
      return;
    }
    setAnchor(null);
    tryLine(cells);
    setSel([]);
  };

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1400);
    return () => clearTimeout(t);
  }, [flash]);

  const n = board?.n ?? 11;
  const center = (idx: number) => [(idx % n) + 0.5, Math.floor(idx / n) + 0.5];
  const stroke = (cells: number[], color: string, key: string, dashed = false) => {
    const [x1, y1] = center(cells[0]);
    const [x2, y2] = center(cells[cells.length - 1]);
    return (
      <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={dashed ? 0.06 : 0.78} strokeLinecap="round" opacity={dashed ? 0.9 : 0.55} strokeDasharray={dashed ? '0.18 0.16' : undefined} fill="none" />
    );
  };
  const missed = phase === 'done' && board ? board.placed.filter((p) => !foundSet.has(p.word)) : [];
  const playing = phase === 'playing';
  const pct = round ? (left / round.seconds) * 100 : 100;

  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-4 pb-16 pt-6 text-ivory">
      <main className="mx-auto w-full max-w-[980px]">
        <div className="flex items-center justify-between">
          <Link to="/entrance" className="plate-ghost">
            ← Back to the hall
          </Link>
          <span className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/70">The Last Waltz</span>
        </div>
        <header className="mt-6 text-center">
          <h1 className="font-display text-[34px] leading-none text-ivory sm:text-[44px]">Batchmate Hunt</h1>
          <p className="mx-auto mt-3 max-w-[460px] font-serif text-[17px] leading-snug text-ivory/75">Ten classmates are hiding in the letters. You have one minute to find them all.</p>
        </header>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section aria-label="The puzzle" className="min-w-0">
            {!board || phase === 'idle' || phase === 'loading' ? (
              <div className="paper mx-auto max-w-[560px] px-6 py-8 text-center text-ink">
                {!registered ? (
                  <>
                    <p className="font-serif text-[20px] leading-snug">The hunt is for guests on the list.</p>
                    <p className="mt-2 text-[14px] text-ink/65">Register in a minute, then come back and play. Your best score goes on the leaderboard.</p>
                    <Link to="/guest-list" className="plate mt-6">
                      Register to play
                    </Link>
                  </>
                ) : (
                  <>
                    {/* the collection */}
                    <div className="mx-auto mb-6 max-w-[380px]">
                      <p className="font-serif text-[19px] leading-snug">
                        {me && me.collected >= me.batch ? (
                          <>You’ve found every one of your {me.batch} batchmates!</>
                        ) : (
                          <>
                            You’ve found <span className="font-display text-burgundy">{me?.collected ?? 0}</span> of {me?.batch ?? 234} batchmates
                          </>
                        )}
                      </p>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label="Batchmates found" aria-valuemin={0} aria-valuemax={me?.batch ?? 234} aria-valuenow={me?.collected ?? 0}>
                        <div className="h-full rounded-full bg-burgundy transition-[width] duration-700" style={{ width: `${((me?.collected ?? 0) / (me?.batch || 234)) * 100}%` }} />
                      </div>
                      <p className="mt-2 text-[13px] text-ink/60">{me && me.collected >= me.batch ? 'Keep playing to climb the best-round board.' : 'Every round deals classmates you haven’t found yet. Collect the whole batch.'}</p>
                    </div>
                    <ul className="mx-auto mt-2 max-w-[360px] space-y-1.5 text-left text-[14px] text-ink/70">
                      <li>Drag across a name, or tap its first letter and then its last.</li>
                      <li>Names read forwards: across, down, or diagonally.</li>
                      <li>100 points a name. Find all ten and every second left adds 10 more.</li>
                    </ul>
                    <button className="plate mt-7" onClick={start} disabled={phase === 'loading'}>
                      {phase === 'loading' ? <Spinner /> : null}
                      Start the clock
                    </button>
                    {err && (
                      <div className="mt-4 text-left">
                        <Notice tone="error">{err}</Notice>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="mx-auto w-full max-w-[560px]">
                {/* the clock */}
                <div className="mb-3 flex items-center gap-3" aria-live="off">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Time left" aria-valuemin={0} aria-valuemax={60} aria-valuenow={Math.ceil(left)}>
                    <div className={`h-full rounded-full transition-[width] duration-100 ${left <= 10 ? 'bg-[#d9566a]' : 'bg-champagne'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className={`w-14 text-right font-display text-[22px] [font-variant-numeric:lining-nums_tabular-nums] ${left <= 10 && playing ? 'text-[#ff8a9a]' : 'text-ivory'}`}>{Math.ceil(left)}s</span>
                  <span className="w-12 text-right font-sans text-[13px] text-ivory/70">
                    {found.length}/{total}
                  </span>
                </div>
                {/* the letters */}
                <div className="paper relative select-none p-2 sm:p-3">
                  <div
                    ref={gridRef}
                    className="relative grid touch-none"
                    style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
                    onPointerDown={onDown}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={() => {
                      dragFrom.current = null;
                      setSel([]);
                    }}
                    role="grid"
                    aria-label={`Letter grid, ${n} by ${n}`}
                  >
                    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${n} ${n}`} aria-hidden>
                      {found.map((f) => stroke(f.cells, INKS[board.placed.findIndex((p) => p.word === f.word) % INKS.length], f.word))}
                      {missed.map((p) => stroke(p.cells, '#7a1424', `m${p.word}`, true))}
                      {sel.length > 0 && stroke(sel, '#8b2332', 'sel')}
                    </svg>
                    {board.grid.map((ch, i) => (
                      <div key={i} className={`relative grid aspect-square place-items-center font-display uppercase leading-none text-ink ${anchor === i ? 'rounded-full ring-2 ring-burgundy' : ''}`} style={{ fontSize: `min(${62 / n}vw, ${300 / n}px)` }}>
                        {ch}
                      </div>
                    ))}
                  </div>
                  {flash && (
                    <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center" aria-live="polite">
                      <span className="inline-block rounded-sm bg-burgundy/95 px-4 py-2 font-serif text-[19px] text-ivory shadow-lg">Found {flash}!</span>
                    </div>
                  )}
                </div>
                {/* the result */}
                {(phase === 'scoring' || phase === 'done') && (
                  <div className="paper mt-4 px-5 py-5 text-center text-ink" aria-live="polite">
                    {phase === 'scoring' ? (
                      <Spinner className="mx-auto h-6 w-6" />
                    ) : result ? (
                      <>
                        <p className="font-sans text-[10px] uppercase tracking-[0.3em] text-burgundy">{result.found === result.total ? 'All found!' : 'Time’s up'}</p>
                        <p className="mt-1 font-display text-[40px] leading-none">{result.score}</p>
                        <p className="mt-1 text-[14px] text-ink/65">
                          {result.found} of {result.total} found in {result.seconds}s
                        </p>
                        <p className="mt-3 font-serif text-[18px] text-burgundy">
                          {result.newly > 0 ? `+${result.newly} new batchmate${result.newly === 1 ? '' : 's'} · ` : ''}
                          {result.collected >= result.batch ? `All ${result.batch} found!` : `${result.collected} of ${result.batch} found`}
                        </p>
                        <p className="mt-1 font-serif text-[16px]">{result.new_best ? `A new best round, #${result.rank} on the board.` : `Your best round is ${result.best}, #${result.rank} on the board.`}</p>
                        {missed.length > 0 && <p className="mt-1 text-[13px] text-ink/55">The dotted lines show where the others were hiding.</p>}
                      </>
                    ) : (
                      err && <Notice tone="error">{err}</Notice>
                    )}
                    {phase === 'done' && (
                      <button className="plate mt-5" onClick={() => setPhase('idle')}>
                        Play again
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <aside className="space-y-6">
            {round && board && phase !== 'idle' && phase !== 'loading' && (
              <section aria-label="Names to find">
                <h2 className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/80">Find these classmates</h2>
                <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 lg:grid-cols-1">
                  {round.names.map((x) => {
                    const got = foundSet.has(x.word);
                    return (
                      <li key={x.usn} className={`flex items-baseline gap-2 ${got ? 'text-ivory/45' : 'text-ivory'}`}>
                        <span className={`grid h-4 w-4 shrink-0 translate-y-0.5 place-items-center rounded-full border text-[10px] ${got ? 'border-champagne bg-champagne text-midnight' : 'border-ivory/30'}`} aria-hidden>
                          {got ? '✓' : ''}
                        </span>
                        <span className="min-w-0">
                          <span className={`block font-display text-[16px] tracking-[0.08em] ${got ? 'line-through decoration-champagne' : ''}`}>
                            {x.word}
                            {x.fresh && !got && <span className="ml-1.5 rounded-sm bg-champagne/20 px-1 py-px align-middle font-sans text-[9px] uppercase tracking-[0.14em] text-champagne">new</span>}
                          </span>
                          <span className="block truncate text-[12px] text-ivory/55">{x.name}</span>
                        </span>
                        <span className="sr-only">{got ? 'found' : 'not found yet'}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            <section aria-label="Leaderboard" className="paper px-5 py-4 text-ink">
              <h2 className="font-display text-[22px]">Leaderboard</h2>
              <div className="mt-2 grid grid-cols-2 rounded-sm border border-ink/15 p-0.5 text-[12px]" role="tablist" aria-label="Leaderboard">
                {(
                  [
                    ['collected', 'Most found'],
                    ['best', 'Best round'],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} role="tab" aria-selected={board2 === k} onClick={() => setBoard2(k)} className={`rounded-[2px] py-1.5 uppercase tracking-[0.16em] transition-colors ${board2 === k ? 'bg-burgundy text-ivory' : 'text-ink/60 hover:text-ink'}`}>
                    {label}
                  </button>
                ))}
              </div>
              {board2 === 'collected' ? (
                collectors === null ? (
                  <Spinner className="mx-auto my-6 h-5 w-5" />
                ) : collectors.length === 0 ? (
                  <p className="py-4 text-[14px] text-ink/60">Nobody has found a batchmate yet. Be the first.</p>
                ) : (
                  <ol className="mt-2 divide-y divide-ink/10">
                    {collectors.map((l) => (
                      <li key={l.rank} className="flex items-center gap-3 py-2">
                        <span className={`w-6 text-center font-display text-[17px] ${l.rank <= 3 ? 'text-burgundy' : 'text-ink/50'}`}>{l.rank}</span>
                        <span className="min-w-0 flex-1 truncate font-serif text-[16px]">{l.name}</span>
                        <span className="text-right">
                          <span className="block font-display text-[16px] leading-none tabular-nums">{l.collected}</span>
                          <span className="block text-[11px] text-ink/50 tabular-nums">of {me?.batch ?? 234}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                )
              ) : leaders === null ? (
                <Spinner className="mx-auto my-6 h-5 w-5" />
              ) : leaders.length === 0 ? (
                <p className="py-4 text-[14px] text-ink/60">No scores yet. Be the first on the board.</p>
              ) : (
                <ol className="mt-2 divide-y divide-ink/10">
                  {leaders.map((l) => (
                    <li key={l.rank} className="flex items-center gap-3 py-2">
                      <span className={`w-6 text-center font-display text-[17px] ${l.rank <= 3 ? 'text-burgundy' : 'text-ink/50'}`}>{l.rank}</span>
                      <span className="min-w-0 flex-1 truncate font-serif text-[16px]">{l.name}</span>
                      <span className="text-right">
                        <span className="block font-display text-[16px] leading-none tabular-nums">{l.score}</span>
                        <span className="block text-[11px] text-ink/50 tabular-nums">
                          {l.found}/10 · {l.seconds}s
                        </span>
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
