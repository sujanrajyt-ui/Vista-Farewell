// Unofficial Awards: guests write in a name for each award (no fixed nominees). Picking a name from
// the batch list ties the entry to that batchmate so spellings never split the count; free text is
// allowed too. One nomination per award, changeable until the organisers close nominations.
// The organisers' test award shows only while its switch is on (admin Awards page).
// Voting round: once the organisers switch to voting, each award shows its top 4 named as finalists
// and every guest picks one (changeable while voting is open).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, friendly, guestToken, type UaAward, type UaPhase, type UaWinner } from '../lib/api';
import { AFTERGLOW } from '../lib/afterglow';
import { Notice, Spinner } from '../components/ui';

type Person = { usn: string; name: string };

export default function UnofficialPage() {
  return AFTERGLOW ? <Winners /> : <Unofficial />;
}

function Unofficial() {
  const registered = !!guestToken.get();
  const [data, setData] = useState<{ open: boolean; phase?: UaPhase; awards: UaAward[] } | null>(null);
  const [roster, setRoster] = useState<Person[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.unofficialAwards().then(setData).catch((e) => setError(friendly(e)));
    api.unofficialRoster().then(setRoster).catch(() => setRoster([]));
  }, []);

  const voting = data?.phase === 'vote';
  const done = data?.awards.filter((a) => (voting ? a.my_vote : a.mine) && !a.test).length ?? 0;
  const real = data?.awards.filter((a) => !a.test).length ?? 0;

  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-4 pb-16 pt-6 text-ivory">
      <main className="mx-auto w-full max-w-[760px]">
        <div className="flex items-center justify-between">
          <Link to="/entrance" className="plate-ghost">← Back to the hall</Link>
          <span className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/70">The Last Waltz</span>
        </div>
        <header className="mt-6 text-center">
          <p className="font-caps text-[11px] uppercase tracking-[0.36em] text-champagne/80">{voting ? 'The final vote' : 'Write-in nominations'}</p>
          <h1 className="mt-3 font-caps text-[30px] font-semibold uppercase leading-none tracking-[0.12em] text-champagne sm:text-[40px]">The Awards</h1>
          <p className="mx-auto mt-3 max-w-[480px] font-serif text-[17px] leading-snug text-ivory/75">
            {voting
              ? 'The four most-named batchmates in each award are the finalists. Pick one per award: the winners are revealed live at the award show.'
              : 'Type a name for each award. The most-named batchmates are revealed live at the award show on the night.'}
          </p>
          {data && (
            <p className="mt-2 text-[12px] uppercase tracking-[0.24em] text-champagne/80">
              {data.open ? `${Math.min(done, real)} of ${real} ${voting ? 'voted' : 'nominated'}` : voting ? 'Voting is closed' : 'Nominations are closed'}
            </p>
          )}
        </header>

        {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
        {!data && !error && <div className="flex justify-center py-16 text-champagne"><Spinner className="h-6 w-6" /></div>}

        {data && !registered && (
          <div className="paper mx-auto mt-8 max-w-[460px] px-6 py-6 text-center text-ink">
            <p className="font-serif text-[19px] leading-snug">{voting ? 'Voting' : 'Nominating'} is for guests on the list.</p>
            <Link to="/guest-list" className="plate mt-4">Register</Link>
          </div>
        )}

        {data && (
          <ul className="mt-8 space-y-4">
            {data.awards.map((a, i) => voting ? (
              <VoteCard
                key={a.id}
                award={a}
                numeral={a.test ? 'T' : ROMAN[data.awards.slice(0, i + 1).filter((x) => !x.test).length - 1] ?? String(i + 1)}
                canVote={registered && data.open}
                onSaved={(my_vote) => setData((d) => (d ? { ...d, awards: d.awards.map((x) => (x.id === a.id ? { ...x, my_vote } : x)) } : d))}
              />
            ) : (
              <AwardCard
                key={a.id}
                award={a}
                numeral={a.test ? 'T' : ROMAN[data.awards.slice(0, i + 1).filter((x) => !x.test).length - 1] ?? String(i + 1)}
                roster={roster}
                canEdit={registered && data.open}
                onSaved={(mine) => setData((d) => (d ? { ...d, awards: d.awards.map((x) => (x.id === a.id ? { ...x, mine } : x)) } : d))}
              />
            ))}
          </ul>
        )}
        <p className="mt-8 text-center text-[12px] leading-snug text-ivory/50">
          {voting
            ? 'Votes are private: the organisers only see totals, never who voted for whom. You can’t vote for yourself.'
            : 'Nominations are private: the organisers only see totals, never who named whom. You can’t nominate yourself.'}
        </p>
        <p className="mt-4 text-center text-[11px] leading-snug text-ivory/35">
          Award show sounds via Wikimedia Commons: drum roll by the{' '}
          <a className="underline underline-offset-2" href="https://commons.wikimedia.org/wiki/File:Drum_Roll_-_Concert_Band_-_United_States_Air_Force_Band.mp3" target="_blank" rel="noreferrer">United States Air Force Band</a>{' '}
          (public domain); cymbal crash by{' '}
          <a className="underline underline-offset-2" href="https://commons.wikimedia.org/wiki/File:Crash.ogg" target="_blank" rel="noreferrer">ZappaMidiPF</a> and applause by{' '}
          <a className="underline underline-offset-2" href="https://commons.wikimedia.org/wiki/File:2023-06-03_Ronacher_Wien_Schlussaplaus_Publikum-Musical.ogg" target="_blank" rel="noreferrer">DrTrumpet</a>,{' '}
          <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. Trimmed and mixed; the mix is shared under the same licence.
        </p>
      </main>
    </div>
  );
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];

function AwardCard({ award, numeral, roster, canEdit, onSaved }: { award: UaAward; numeral: string; roster: Person[]; canEdit: boolean; onSaved: (mine: string | null) => void }) {
  const [editing, setEditing] = useState(!award.mine);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (q.length < 2) return [];
    return roster.filter((p) => p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || p.name.toLowerCase().includes(q)).slice(0, 6);
  }, [text, roster]);

  async function save(pick: { usn?: string; name?: string }) {
    setBusy(true);
    setError(null);
    try {
      const r = await api.unofficialNominate(award.id, pick);
      onSaved(r.mine);
      setEditing(false);
      setText('');
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    setBusy(true);
    setError(null);
    try {
      await api.unofficialWithdraw(award.id);
      onSaved(null);
      setEditing(true);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`paper px-5 py-4 text-ink ${award.test ? 'border-2 border-dashed border-burgundy/40' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full border border-burgundy/35 font-caps text-[13px] font-semibold tracking-[0.04em] text-burgundy" aria-hidden>{numeral}</span>
        <div className="min-w-0 flex-1">
          <h2 className="font-caps text-[17px] font-semibold uppercase leading-snug tracking-[0.05em]">
            {award.title}
            {award.test && <span className="ml-2 align-middle font-sans text-[10px] normal-case tracking-[0.2em] text-burgundy">TEST · organisers only</span>}
          </h2>
          <p className="mt-1 font-serif text-[16px] leading-snug text-ink/70">{award.blurb}</p>

          {award.mine && !editing ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-[14px]">
                Your nomination: <b className="font-medium">{award.mine}</b>
              </p>
              {canEdit && (
                <>
                  <button className="text-[12px] uppercase tracking-[0.14em] text-burgundy underline underline-offset-4" onClick={() => { setEditing(true); setTimeout(() => input.current?.focus(), 30); }}>Change</button>
                  <button className="text-[12px] uppercase tracking-[0.14em] text-ink/50 underline underline-offset-4" disabled={busy} onClick={() => void withdraw()}>Remove</button>
                </>
              )}
            </div>
          ) : canEdit ? (
            <form
              className="relative mt-3"
              onSubmit={(e) => {
                e.preventDefault();
                // an exact match from the list counts for that batchmate
                const exact = roster.find((p) => p.name.toLowerCase() === text.trim().toLowerCase());
                if (exact) void save({ usn: exact.usn });
                else if (text.trim()) void save({ name: text.trim() });
              }}
            >
              <div className="flex gap-2">
                <input
                  ref={input}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onFocus={() => setFocus(true)}
                  onBlur={() => setTimeout(() => setFocus(false), 150)}
                  placeholder="Type a batchmate’s name"
                  maxLength={60}
                  autoComplete="off"
                  className="min-h-[44px] w-full min-w-0 rounded-sm border border-ink/25 bg-white/70 px-3 text-[16px] focus:border-burgundy focus:outline-none focus:ring-2 focus:ring-burgundy/20"
                />
                <button type="submit" disabled={busy || text.trim().length < 2} className="plate min-h-[44px] shrink-0 !px-4 !text-[11px]">
                  {busy ? <Spinner /> : 'Nominate'}
                </button>
              </div>
              {focus && suggestions.length > 0 && (
                <ul className="absolute left-0 right-16 z-10 mt-1 overflow-hidden rounded-sm border border-ink/15 bg-[#fbf6ec] shadow-lg" role="listbox">
                  {suggestions.map((p) => (
                    <li key={p.usn}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={false}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-[15px] hover:bg-burgundy/10"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => void save({ usn: p.usn })}
                      >
                        {p.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {award.mine && (
                <button type="button" className="mt-2 text-[12px] uppercase tracking-[0.14em] text-ink/50 underline underline-offset-4" onClick={() => setEditing(false)}>
                  Keep {award.mine}
                </button>
              )}
            </form>
          ) : null}
          {error && <p className="mt-2 text-[13px] text-[#a3172b]">{error}</p>}
        </div>
      </div>
    </li>
  );
}

function VoteCard({ award, numeral, canVote, onSaved }: { award: UaAward; numeral: string; canVote: boolean; onSaved: (key: string | null) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finalists = award.finalists ?? [];

  async function vote(key: string) {
    if (busy || key === award.my_vote) return;
    setBusy(key);
    setError(null);
    try {
      const r = await api.unofficialVote(award.id, key);
      onSaved(r.my_vote);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }
  async function clear() {
    setBusy('clear');
    setError(null);
    try {
      await api.unofficialWithdraw(award.id);
      onSaved(null);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className={`paper px-5 py-4 text-ink ${award.test ? 'border-2 border-dashed border-burgundy/40' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full border border-burgundy/35 font-caps text-[13px] font-semibold tracking-[0.04em] text-burgundy" aria-hidden>{numeral}</span>
        <div className="min-w-0 flex-1">
          <h2 className="font-caps text-[17px] font-semibold uppercase leading-snug tracking-[0.05em]">
            {award.title}
            {award.test && <span className="ml-2 align-middle font-sans text-[10px] normal-case tracking-[0.2em] text-burgundy">TEST · organisers only</span>}
          </h2>
          <p className="mt-1 font-serif text-[16px] leading-snug text-ink/70">{award.blurb}</p>
        </div>
      </div>

      {finalists.length === 0 ? (
        <p className="mt-3 text-[14px] text-ink/60">No finalists for this award.</p>
      ) : (
        <div role="radiogroup" aria-label={`Vote for ${award.title}`} className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {finalists.map((f) => {
            const mine = award.my_vote === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="radio"
                aria-checked={mine}
                disabled={!canVote || !!busy}
                onClick={() => void vote(f.key)}
                className={`relative flex flex-col items-center rounded-sm border px-2 pb-2.5 pt-3 text-center transition ${
                  mine ? 'border-burgundy bg-burgundy/10 shadow-[inset_0_0_0_1px_rgba(122,28,43,.5)]' : 'border-ink/15 bg-white/50 hover:border-burgundy/50'
                } disabled:cursor-default`}
              >
                {f.photo ? (
                  <img src={f.photo} alt="" loading="lazy" className="h-16 w-16 rounded-full border border-champagne/60 object-cover" />
                ) : (
                  <span className="grid h-16 w-16 place-items-center rounded-full border border-champagne/60 bg-burgundy/10 font-display text-[22px] italic text-burgundy" aria-hidden>
                    {initials(f.name)}
                  </span>
                )}
                <span className="mt-2 line-clamp-2 font-serif text-[15px] leading-tight">{f.name}</span>
                <span className={`mt-1 font-sans text-[10px] uppercase tracking-[0.2em] ${mine ? 'text-burgundy' : 'text-ink/40'}`}>
                  {busy === f.key ? <Spinner /> : mine ? '✓ Your vote' : canVote ? 'Vote' : ''}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {award.my_vote && canVote && (
        <button className="mt-3 text-[12px] uppercase tracking-[0.14em] text-ink/50 underline underline-offset-4" disabled={!!busy} onClick={() => void clear()}>
          Remove my vote
        </button>
      )}
      {error && <p className="mt-2 text-[13px] text-[#a3172b]">{error}</p>}
    </li>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

/** After the night: the winners, as they were revealed at the award show. */
function Winners() {
  const [list, setList] = useState<UaWinner[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.unofficialWinners().then(setList).catch((e) => setError(friendly(e)));
  }, []);
  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-4 pb-16 pt-6 text-ivory">
      <main className="mx-auto w-full max-w-[860px]">
        <div className="flex items-center justify-between">
          <Link to="/entrance" className="plate-ghost">← Back to the hall</Link>
          <span className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/70">The Last Waltz</span>
        </div>
        <header className="mt-6 text-center">
          <p className="font-caps text-[11px] uppercase tracking-[0.36em] text-champagne/80">28 November 2026</p>
          <h1 className="mt-3 font-caps text-[30px] font-semibold uppercase leading-none tracking-[0.12em] text-champagne sm:text-[40px]">The Winners</h1>
          <p className="mx-auto mt-3 max-w-[480px] font-serif text-[17px] italic leading-snug text-ivory/75">
            Named by the batch, voted by the batch, revealed on the night. For the record, and for the years to come.
          </p>
        </header>
        {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
        {!list && !error && <div className="flex justify-center py-16 text-champagne"><Spinner className="h-6 w-6" /></div>}
        {list && list.length === 0 && <p className="mt-10 text-center font-serif text-[18px] italic text-ivory/60">The winners will be written here once the evening is over.</p>}
        {list && list.length > 0 && (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {list.map((w, i) => (
              <li key={w.id} className="paper relative overflow-hidden px-5 py-5 text-ink">
                <div className="flex items-center gap-4">
                  <div className="relative shrink-0">
                    {w.photo ? (
                      <img src={w.photo} alt="" loading="lazy" className="h-20 w-20 rounded-full border-2 border-[#b38a4a] object-cover [filter:sepia(.25)_saturate(.9)]" />
                    ) : (
                      <span className="grid h-20 w-20 place-items-center rounded-full border-2 border-[#b38a4a] bg-burgundy/10 font-display text-[26px] italic text-burgundy" aria-hidden>
                        {w.winner.split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('')}
                      </span>
                    )}
                    <span className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full bg-burgundy font-caps text-[11px] text-[#f1d3c8] shadow" aria-hidden>{ROMAN[i] ?? i + 1}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="font-caps text-[12px] font-semibold uppercase leading-snug tracking-[0.06em] text-burgundy">{w.title}</p>
                    <p className="mt-1 font-serif text-[24px] leading-tight">{w.winner}</p>
                    <p className="mt-1 font-serif text-[14px] italic leading-snug text-ink/60">{w.blurb}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-10 text-center font-serif text-[18px] italic text-ivory/80">We will all miss you. Thank you, batch of 2027.</p>
        <p className="mt-2 text-center font-serif text-[13px] italic text-ivory/45">Made with love by Sujanraj N ♥</p>
      </main>
    </div>
  );
}
