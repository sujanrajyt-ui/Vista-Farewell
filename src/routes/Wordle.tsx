// Farewell Wordle: one five-letter college word a day until the farewell (WALTZ on the night).
// The server holds the answers and marks each guess; this page is the board and the keyboard.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, friendly, guestToken, type WordleLeader, type WordleState } from '../lib/api';
import { Notice, Spinner } from '../components/ui';

const ROWS = 6;
const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const TILE: Record<string, string> = {
  G: 'bg-[#5f8f5a] border-[#5f8f5a] text-white',
  Y: 'bg-[#c9a227] border-[#c9a227] text-[#1b1410]',
  B: 'bg-[#3b3346] border-[#3b3346] text-ivory/80',
};
const EMOJI: Record<string, string> = { G: '🟩', Y: '🟨', B: '⬛' };

export default function Wordle() {
  const registered = !!guestToken.get();
  const [state, setState] = useState<WordleState | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [leaders, setLeaders] = useState<WordleLeader[] | null>(null);
  const [copied, setCopied] = useState(false);

  // which day is on the board: null = today; earlier days can be opened from the chips
  const [day, setDay] = useState<string | null>(null);
  useEffect(() => {
    if (registered) api.wordleState(day).then(setState).catch((e) => setError(friendly(e)));
  }, [registered, day]);
  useEffect(() => {
    api.wordleLeaders().then(setLeaders).catch(() => setLeaders([]));
  }, []);
  const openDay = (d: string | null) => {
    setTyped('');
    setError(null);
    setDay(d);
  };

  const done = !!state?.finished;

  const submit = useCallback(async () => {
    if (!state || done || busy) return;
    if (typed.length !== 5) {
      setShake(true);
      window.setTimeout(() => setShake(false), 450);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await api.wordleGuess(typed, day);
      setState(next);
      setTyped('');
      if (next.finished) api.wordleLeaders().then(setLeaders).catch(() => {});
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }, [state, done, busy, typed, day]);

  const press = useCallback(
    (k: string) => {
      if (!state || done || busy) return;
      setError(null);
      if (k === 'ENTER') return void submit();
      if (k === 'BACK') return setTyped((t) => t.slice(0, -1));
      if (/^[A-Z]$/.test(k)) setTyped((t) => (t.length < 5 ? t + k : t));
    },
    [state, done, busy, submit],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter') press('ENTER');
      else if (e.key === 'Backspace') press('BACK');
      else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toUpperCase());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  // best mark each letter has earned, for the keyboard colours
  const keyMark: Record<string, string> = {};
  for (const g of state?.guesses ?? [])
    [...g.word].forEach((ch, i) => {
      const m = g.marks[i];
      if (keyMark[ch] === 'G' || (keyMark[ch] === 'Y' && m === 'B')) return;
      keyMark[ch] = m;
    });

  async function share() {
    if (!state) return;
    const lines = state.guesses.map((g) => [...g.marks].map((m) => EMOJI[m]).join(''));
    const text = `The Last Waltz · Farewell Wordle ${state.number}/${state.total} ${state.solved ? state.guesses.length : 'X'}/6\n${lines.join('\n')}\nvistanmamit.in/farewell/wordle`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      /* the guest closed the share sheet */
    }
  }

  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-4 pb-16 pt-6 text-ivory">
      <main className="mx-auto w-full max-w-[860px]">
        <div className="flex items-center justify-between">
          <Link to="/entrance" className="plate-ghost">← Back to the hall</Link>
          <span className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/70">The Last Waltz</span>
        </div>
        <header className="mt-6 text-center">
          <h1 className="font-display text-[34px] leading-none sm:text-[44px]">Farewell Wordle</h1>
          <p className="mx-auto mt-3 max-w-[460px] font-serif text-[17px] leading-snug text-ivory/75">
            A college word a day, five letters, six tries. A new one every midnight until the farewell.
          </p>
          {state?.available && (
            <p className="mt-2 text-[12px] uppercase tracking-[0.24em] text-champagne/80">
              Day {state.number} of {state.total}
              {!state.today && ' · an earlier word'}
            </p>
          )}
          {/* every day so far: tap one to play it (missed a day? catch up) */}
          {state && state.days.length > 1 && (
            <div className="mx-auto mt-4 flex max-w-[520px] flex-wrap justify-center gap-1.5" aria-label="Pick a day">
              {state.days.map((d) => {
                const current = d.day === state.day;
                const look =
                  d.status === 'solved'
                    ? 'border-emerald-500/70 bg-emerald-600/80 text-white'
                    : d.status === 'missed'
                      ? 'border-ivory/20 bg-ivory/10 text-ivory/50 line-through'
                      : d.status === 'playing'
                        ? 'border-champagne bg-champagne/15 text-champagne'
                        : 'border-ivory/25 text-ivory/80';
                const isToday = d.day === new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
                return (
                  <button
                    key={d.day}
                    type="button"
                    onClick={() => openDay(d.day)}
                    className={`min-h-[34px] min-w-[38px] rounded-sm border px-2 text-[13px] tabular-nums transition ${look} ${current ? 'ring-2 ring-champagne ring-offset-2 ring-offset-midnight' : ''}`}
                    aria-pressed={current}
                    aria-label={`Day ${d.number}${isToday ? ', today' : ''}: ${d.status === 'new' ? 'not played' : d.status}`}
                  >
                    {isToday ? 'Today' : d.number}
                  </button>
                );
              })}
            </div>
          )}
        </header>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section aria-label="Today’s word" className="min-w-0">
            {!registered ? (
              <div className="paper mx-auto max-w-[460px] px-6 py-8 text-center text-ink">
                <p className="font-serif text-[20px] leading-snug">Farewell Wordle is for guests on the list.</p>
                <p className="mt-2 text-[14px] text-ink/65">Register in a minute, then come back for today’s word.</p>
                <Link to="/guest-list" className="plate mt-6">Register</Link>
              </div>
            ) : !state ? (
              error ? <Notice tone="error">{error}</Notice> : <div className="flex justify-center py-16 text-champagne"><Spinner className="h-6 w-6" /></div>
            ) : !state.available ? (
              <div className="paper mx-auto max-w-[460px] px-6 py-8 text-center text-ink">
                <p className="font-serif text-[20px] leading-snug">
                  {state.phase === 'after' ? 'The last word was WALTZ. See you on the dance floor.' : 'The first word arrives soon.'}
                </p>
              </div>
            ) : (
              <div className="mx-auto flex max-w-[360px] flex-col items-center">
                <div className="grid w-full gap-1.5" role="grid" aria-label="Guesses">
                  {Array.from({ length: ROWS }, (_, r) => {
                    const g = state.guesses[r];
                    const current = !g && r === state.guesses.length && !done;
                    const letters = g ? g.word : current ? typed.padEnd(5) : '     ';
                    return (
                      <div key={r} role="row" className={`grid grid-cols-5 gap-1.5 ${current && shake ? 'animate-[lw-shake_.4s]' : ''}`}>
                        {[...letters].map((ch, i) => (
                          <div
                            key={i}
                            role="gridcell"
                            aria-label={g ? `${ch} ${g.marks[i] === 'G' ? 'correct' : g.marks[i] === 'Y' ? 'in the word' : 'not in the word'}` : ch.trim() || 'empty'}
                            className={`grid aspect-square place-items-center rounded-sm border-2 font-display text-[26px] uppercase ${
                              g ? TILE[g.marks[i]] : ch.trim() ? 'border-champagne/70 text-ivory' : 'border-ivory/15 text-ivory'
                            }`}
                          >
                            {ch.trim()}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>

                {error && <div className="mt-4 w-full"><Notice tone="error">{error}</Notice></div>}

                {done ? (
                  <div className="paper mt-6 w-full px-5 py-5 text-center text-ink">
                    <p className="font-display text-[22px]">{state.solved ? 'Bravo!' : 'So close.'}</p>
                    <p className="mt-1 font-serif text-[17px]">
                      {state.today ? 'Today’s word was' : `Day ${state.number}’s word was`} <b className="tracking-[0.12em]">{state.answer}</b>.
                    </p>
                    <p className="mt-1 text-[13px] text-ink/60">
                      You’ve solved {state.won} of {state.played} days.
                      {state.days.some((d) => d.status === 'new' || d.status === 'playing') ? ' Catch up on another day above.' : ' A new word comes at midnight.'}
                    </p>
                    <button className="plate mt-4 min-h-[46px]" onClick={() => void share()}>{copied ? 'Copied: paste it in the group' : 'Share my result'}</button>
                  </div>
                ) : (
                  <div className="mt-6 w-full select-none space-y-1.5" aria-label="Keyboard">
                    {KEYS.map((row, ri) => (
                      <div key={row} className="flex justify-center gap-1">
                        {ri === 2 && (
                          <button onClick={() => press('ENTER')} disabled={busy} className="min-h-[50px] rounded-sm bg-burgundy px-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-ivory">
                            {busy ? <Spinner /> : 'Enter'}
                          </button>
                        )}
                        {[...row].map((k) => (
                          <button
                            key={k}
                            onClick={() => press(k)}
                            className={`min-h-[50px] flex-1 rounded-sm text-[15px] font-medium ${keyMark[k] ? TILE[keyMark[k]] : 'bg-ivory/10 text-ivory hover:bg-ivory/20'}`}
                          >
                            {k}
                          </button>
                        ))}
                        {ri === 2 && (
                          <button onClick={() => press('BACK')} aria-label="Delete letter" className="min-h-[50px] rounded-sm bg-ivory/10 px-3 text-[16px] text-ivory">⌫</button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <aside className="space-y-6">
            <section className="paper px-5 py-4 text-ink">
              <h2 className="font-display text-[20px]">How to play</h2>
              <ul className="mt-2 space-y-1.5 text-[14px] text-ink/75">
                <li><span className="mr-1.5 inline-block h-3.5 w-3.5 rounded-[2px] bg-[#5f8f5a] align-middle" />right letter, right place</li>
                <li><span className="mr-1.5 inline-block h-3.5 w-3.5 rounded-[2px] bg-[#c9a227] align-middle" />in the word, somewhere else</li>
                <li><span className="mr-1.5 inline-block h-3.5 w-3.5 rounded-[2px] bg-[#3b3346] align-middle" />not in the word</li>
              </ul>
            </section>
            <section aria-label="Leaderboard" className="paper px-5 py-4 text-ink">
              <h2 className="font-display text-[22px]">Leaderboard</h2>
              <p className="text-[12px] text-ink/55">Most days solved, then fewest guesses</p>
              {leaders === null ? (
                <Spinner className="mx-auto my-6 h-5 w-5" />
              ) : leaders.length === 0 ? (
                <p className="py-4 text-[14px] text-ink/60">Nobody has solved a word yet. Be the first.</p>
              ) : (
                <ol className="mt-2 divide-y divide-ink/10">
                  {leaders.map((l) => (
                    <li key={l.rank} className="flex items-center gap-3 py-2">
                      <span className={`w-6 text-center font-display text-[17px] ${l.rank <= 3 ? 'text-burgundy' : 'text-ink/50'}`}>{l.rank}</span>
                      <span className="min-w-0 flex-1 truncate font-serif text-[16px]">{l.name}</span>
                      <span className="text-right">
                        <span className="block font-display text-[16px] leading-none tabular-nums">{l.solved}</span>
                        <span className="block text-[11px] text-ink/50 tabular-nums">{l.guesses} guesses</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </aside>
        </div>
      </main>
      <style>{`@keyframes lw-shake { 0%,100% { transform: translateX(0) } 20%,60% { transform: translateX(-6px) } 40%,80% { transform: translateX(6px) } }`}</style>
    </div>
  );
}
