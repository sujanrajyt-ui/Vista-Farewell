// Time capsule: letters written now and emailed on 28 Nov 2027, to yourself or to someone else
// (their name and email; they hear nothing until then). Up to 20 letters each. Editable until the
// capsule closes (6 Dec 2026, extended from 30 Nov); after that the letters are kept until they arrive.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, friendly, guestToken, type CapsuleLetterMine, type TimeCapsule as Capsule } from '../lib/api';
import { Notice, Spinner } from '../components/ui';

// no length limit for the writer; this only stops a runaway paste (the server allows the same)
const MAX = 100000;
const isCollege = (e: string) => /@nmamit\.in$/i.test(e.trim());
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const words = (s: string) => {
  const w = s.trim() ? s.trim().split(/\s+/).length : 0;
  return w === 1 ? '1 word' : `${w} words`;
};

// a nudge for anyone staring at a blank page: tap one to start a line with it
const PROMPTS_SELF = [
  'Right now, I’m worried about…',
  'The people who made these years were…',
  'I hope by now you’ve…',
  'Never forget the night we…',
  'Something I want to tell you is…',
];
const PROMPTS_FRIEND = [
  'I’ll never forget the time we…',
  'Thank you for…',
  'I hope by now you’ve…',
  'Something I never told you is…',
  'Whatever happens, remember…',
];

type Draft = { id: string | null; toSelf: boolean; toName: string; email: string; body: string };

/** every letter, also on a page served before multiple letters (only `letter`) */
const lettersOf = (c: Capsule | null): CapsuleLetterMine[] =>
  !c ? [] : c.letters ?? (c.letter ? [{ id: '', to_name: null, deliver_to: c.letter.deliver_to, body: c.letter.body, updated_at: c.letter.updated_at, sent_at: c.letter.sent_at }] : []);

export default function TimeCapsule() {
  const registered = !!guestToken.get();
  const [cap, setCap] = useState<Capsule | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const text = useRef<HTMLTextAreaElement>(null);

  const letters = lettersOf(cap);
  const max = cap?.max_letters ?? 20;

  // a letter to yourself goes where your last one did, or to the email you registered with
  const selfEmail = (c: Capsule | null) => lettersOf(c).find((l) => !l.to_name)?.deliver_to ?? c?.default_email ?? '';
  const fresh = (toSelf: boolean, c: Capsule | null = cap): Draft => ({ id: null, toSelf, toName: '', email: toSelf ? selfEmail(c) : '', body: '' });

  useEffect(() => {
    if (!registered) return;
    api
      .timeCapsule()
      .then((c) => {
        setCap(c);
        // nothing written yet: start straight on a letter to yourself
        if (c.open && lettersOf(c).length === 0) setDraft(fresh(true, c));
      })
      .catch((e) => setError(friendly(e)));
  }, [registered]);

  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(null), 7000);
    return () => clearTimeout(t);
  }, [saved]);

  const start = (d: Draft) => {
    setError(null);
    setDraft(d);
    requestAnimationFrame(() => text.current?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const c = await api.timeCapsuleSave(draft.body, draft.email, { id: draft.id, toName: draft.toSelf ? null : draft.toName.trim() });
      setCap(c);
      setSaved(draft.toSelf ? 'Saved. See you in a year.' : `Saved. ${draft.toName.trim()} won’t hear a thing until 28 November 2027.`);
      setDraft(null);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (l: CapsuleLetterMine) => {
    if (!window.confirm(`Remove your letter to ${l.to_name ?? 'yourself'}? Nothing will arrive in 2027.`)) return;
    setBusy(true);
    setError(null);
    try {
      setCap(await api.timeCapsuleDelete(l.id));
      if (draft?.id === l.id) setDraft(null);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  const prompt = (p: string) => {
    if (!draft) return;
    const lead = draft.body && !draft.body.endsWith('\n') ? '\n\n' : '';
    const next = (draft.body + lead + p + ' ').slice(0, MAX);
    setDraft({ ...draft, body: next });
    requestAnimationFrame(() => {
      const t = text.current;
      if (!t) return;
      t.focus();
      t.setSelectionRange(next.length, next.length);
    });
  };

  const original = draft?.id ? letters.find((l) => l.id === draft.id) : null;
  const dirty =
    !!draft &&
    (!original ||
      draft.body.trim() !== (original.body ?? '').trim() ||
      draft.email.trim().toLowerCase() !== original.deliver_to ||
      (draft.toSelf ? null : draft.toName.trim()) !== original.to_name);
  const canSave =
    !!draft && !busy && !!draft.body.trim() && !!draft.email.trim() && (draft.toSelf || !!draft.toName.trim()) && dirty;

  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-3 pb-16 pt-6 text-ivory sm:px-4">
      <main className="mx-auto w-full max-w-[620px]">
        <div className="flex items-center justify-between px-1">
          <Link to="/entrance" className="plate-ghost">← Back to the hall</Link>
          <span className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/70">The Last Waltz</span>
        </div>

        <header className="mt-6 text-center">
          <p className="font-caps text-[11px] uppercase tracking-[0.36em] text-champagne/80">Letters to 2027</p>
          <h1 className="mt-3 font-caps text-[30px] font-semibold uppercase leading-none tracking-[0.12em] text-champagne sm:text-[40px]">Time Capsule</h1>
          <p className="mx-auto mt-3 max-w-[470px] font-serif text-[17px] leading-snug text-ivory/75">
            Write to the person you’ll be a year from now, or to someone who made these years. On <span className="text-champagne">28 November 2027</span>, every letter lands in its inbox.
          </p>
        </header>

        {!registered && (
          <div className="paper mx-auto mt-8 max-w-[460px] px-6 py-6 text-center text-ink">
            <p className="font-serif text-[19px] leading-snug">The time capsule is for guests on the list.</p>
            <Link to="/guest-list" className="plate mt-4">Register</Link>
          </div>
        )}
        {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
        {registered && !cap && !error && <div className="flex justify-center py-16 text-champagne"><Spinner className="h-6 w-6" /></div>}

        {cap && !cap.open && (
          <div className="paper mx-auto mt-8 max-w-[480px] px-6 py-8 text-center text-ink">
            {letters.length ? (
              <>
                <p className="font-display text-[24px] italic">{letters.length === 1 ? 'Your letter is on its way' : `Your ${letters.length} letters are on their way`}</p>
                <ul className="mt-4 space-y-1.5 text-left font-serif text-[16px] text-ink/75">
                  {letters.map((l) => (
                    <li key={l.id || l.deliver_to}>
                      To <b>{l.to_name ?? 'yourself'}</b> at {l.deliver_to}: {l.sent_at ? `arrived ${day(l.sent_at)}` : `arrives ${day(cap.delivers_at)}`}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p className="font-display text-[24px] italic">The time capsule has closed</p>
                <p className="mt-2 font-serif text-[17px] text-ink/70">Letters were written until {day(cap.closes_at)}.</p>
              </>
            )}
          </div>
        )}

        {cap && cap.open && (
          <>
            {letters.length > 0 && (
              <section className="mt-7" aria-label="Your letters">
                <p className="px-1 text-[11px] uppercase tracking-[0.22em] text-champagne/80">
                  Your letters · {letters.length} of {max}
                </p>
                <ul className="mt-2 space-y-2">
                  {letters.map((l) => (
                    <li key={l.id || l.deliver_to} className={`rounded-sm border px-4 py-3 ${draft?.id && draft.id === l.id ? 'border-champagne bg-white/10' : 'border-ivory/15 bg-white/5'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-serif text-[18px] text-ivory">To {l.to_name ?? 'myself'}</p>
                          <p className="truncate text-[12px] text-ivory/55">{l.deliver_to}</p>
                        </div>
                        {l.id && (
                          <div className="flex shrink-0 gap-3 text-[13px]">
                            <button type="button" className="text-champagne underline underline-offset-4" disabled={busy} onClick={() => start({ id: l.id, toSelf: !l.to_name, toName: l.to_name ?? '', email: l.deliver_to, body: l.body ?? '' })}>
                              Edit
                            </button>
                            <button type="button" className="text-ivory/50 underline underline-offset-4 hover:text-ivory/75" disabled={busy} onClick={() => void remove(l)}>
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                      {l.body && <p className="mt-1.5 line-clamp-2 font-serif text-[15px] italic leading-snug text-ivory/65">{l.body}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <AnimatePresence>
              {saved && (
                <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status" className="mt-4 text-center font-serif text-[17px] text-champagne">
                  {saved} You can change it until {day(cap.closes_at)}.
                </motion.p>
              )}
            </AnimatePresence>

            {!draft && letters.length < max && (
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                <button type="button" className="plate min-h-[50px]" onClick={() => start(fresh(true))}>
                  {letters.some((l) => !l.to_name) ? '+ Another letter to myself' : '+ A letter to myself'}
                </button>
                <button type="button" className="plate min-h-[50px]" onClick={() => start(fresh(false))}>
                  + A letter to someone else
                </button>
              </div>
            )}

            {draft && (
              <section className="mt-7">
                {!draft.id && (
                  <div className="mx-auto mb-4 grid max-w-[360px] grid-cols-2 overflow-hidden rounded-sm border border-champagne/40 text-[13px]" role="radiogroup" aria-label="Who is this letter for">
                    {[
                      [true, 'To myself'],
                      [false, 'To someone else'],
                    ].map(([self, label]) => (
                      <button
                        key={String(self)}
                        type="button"
                        role="radio"
                        aria-checked={draft.toSelf === self}
                        onClick={() => setDraft({ ...draft, toSelf: self as boolean, email: self ? selfEmail(cap) : '', toName: '' })}
                        className={`py-2 ${draft.toSelf === self ? 'bg-champagne text-midnight' : 'text-ivory/75 hover:text-champagne'}`}
                      >
                        {label as string}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap justify-center gap-1.5" aria-label="Ideas to start with">
                  {(draft.toSelf ? PROMPTS_SELF : PROMPTS_FRIEND).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => prompt(p)}
                      className="rounded-full border border-champagne/35 px-3 py-1.5 font-serif text-[14px] italic text-ivory/80 transition hover:border-champagne hover:text-champagne"
                    >
                      {p}
                    </button>
                  ))}
                </div>

                <div className="paper relative mt-4 rounded-md px-5 pb-4 pt-6 text-ink sm:px-7">
                  <div className="pointer-events-none absolute inset-2 rounded-sm border border-champagne/50" aria-hidden />
                  <p className="font-script text-[28px] leading-none text-burgundy">{draft.toSelf ? 'Dear future me,' : `Dear ${draft.toName.trim() || 'friend'},`}</p>
                  <label htmlFor="capsule-body" className="sr-only">Your letter</label>
                  <textarea
                    id="capsule-body"
                    ref={text}
                    value={draft.body}
                    onChange={(e) => setDraft({ ...draft, body: e.target.value.slice(0, MAX) })}
                    rows={11}
                    placeholder={draft.toSelf ? 'Tonight I…' : 'A year ago, at the Last Waltz…'}
                    className="relative mt-3 block w-full resize-y border-0 bg-transparent font-serif text-[18px] leading-[30px] text-ink placeholder:text-ink/35 focus:outline-none focus:ring-0"
                    style={{ backgroundImage: 'repeating-linear-gradient(transparent, transparent 29px, rgba(120,90,60,0.18) 29px, rgba(120,90,60,0.18) 30px)', backgroundAttachment: 'local' }}
                  />
                  <p className="relative mt-1 text-right font-sans text-[11px] tabular-nums text-ink/45">{words(draft.body)}</p>
                </div>

                <div className="mt-4 space-y-3 rounded-sm border border-ivory/10 bg-white/5 px-4 py-3 text-[14px]">
                  {!draft.toSelf && (
                    <label className="block">
                      <span className="block text-[11px] uppercase tracking-[0.22em] text-champagne/80">Their name</span>
                      <input
                        value={draft.toName}
                        onChange={(e) => setDraft({ ...draft, toName: e.target.value.slice(0, 60) })}
                        placeholder="Who is it for?"
                        className="mt-1.5 w-full rounded-sm border border-ivory/20 bg-midnight/60 px-3 py-2 text-ivory focus:border-champagne focus:outline-none"
                      />
                    </label>
                  )}
                  <label className="block">
                    <span className="block text-[11px] uppercase tracking-[0.22em] text-champagne/80">{draft.toSelf ? 'Your personal email' : 'Their email'}</span>
                    <input
                      type="email"
                      value={draft.email}
                      onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                      autoComplete={draft.toSelf ? 'email' : 'off'}
                      placeholder={draft.toSelf ? 'you@gmail.com' : 'their.email@gmail.com'}
                      className="mt-1.5 w-full rounded-sm border border-ivory/20 bg-midnight/60 px-3 py-2 text-ivory focus:border-champagne focus:outline-none"
                    />
                    {isCollege(draft.email) ? (
                      <span className="mt-1.5 block text-[13px] leading-snug text-[#f0b38a]">
                        That’s a college email, which may stop working after graduation. A personal email (Gmail or similar) will still reach {draft.toSelf ? 'you' : 'them'} in 2027.
                      </span>
                    ) : (
                      <span className="mt-1 block text-[12px] text-ivory/55">
                        {draft.toSelf ? 'One you’ll still have in 2027 (not your college email).' : 'One they’ll still have in 2027. They won’t hear a thing until then.'}
                      </span>
                    )}
                  </label>
                </div>

                <button type="button" onClick={save} disabled={!canSave} className="plate mt-5 min-h-[50px] w-full">
                  {busy ? <Spinner /> : null}
                  {draft.id ? (dirty ? 'Save changes' : 'Saved') : 'Save my letter'}
                </button>
                {letters.length > 0 && (
                  <p className="mt-3 text-center">
                    <button type="button" onClick={() => setDraft(null)} className="text-[13px] text-ivory/55 underline underline-offset-4 hover:text-ivory/80">
                      {draft.id ? 'Close without changes' : 'Cancel'}
                    </button>
                  </p>
                )}
                <p className="mt-2 text-center text-[12px] text-ivory/45">Arrives 28 Nov 2027 · only you and the organisers will see it before then</p>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
