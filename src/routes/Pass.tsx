import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { api, friendly, guestToken, type Pass as PassT, type NoteRecipient } from '../lib/api';
import { Notice, Spinner } from '../components/ui';
import { RestorePass } from '../components/RestorePass';
import { asset } from '../lib/base';
import { AFTERGLOW, atTime } from '../lib/afterglow';

type Status = 'loading' | 'none' | 'invalid' | 'error' | 'ready';

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

export default function Pass() {
  const [status, setStatus] = useState<Status>('loading');
  const [pass, setPass] = useState<PassT | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);

  // Organizer re-issue link: /pass?t=<token>
  useEffect(() => {
    const u = new URL(window.location.href);
    const t = u.searchParams.get('t');
    if (t) {
      guestToken.set(t);
      u.searchParams.delete('t');
      window.history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    }
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!guestToken.get()) {
      setStatus('none');
      return;
    }
    try {
      const p = await api.myPass();
      setPass(p);
      setStatus('ready');
    } catch (e) {
      if (quiet) return;
      if (String((e as Error)?.message).includes('INVALID_TOKEN')) setStatus('invalid');
      else {
        setErr(friendly(e));
        setStatus('error');
      }
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Poll until checked in: every few seconds while the pass is on screen, so the welcome
  // appears on the guest's phone moments after the door scans it
  // (and after that until the food coupon is served, so its stamp lands the same way)
  const checkedIn = !!pass?.checked_in_at;
  const fed = !!pass?.food_served_at || !pass?.food_qr_payload;
  useEffect(() => {
    // nothing will be scanned any more once the night is over
    if (AFTERGLOW || status !== 'ready' || (checkedIn && fed)) return;
    const tick = () => {
      if (document.visibilityState === 'visible') load(true);
    };
    const id = window.setInterval(tick, checkedIn ? 8000 : 4000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [status, checkedIn, fed, load]);

  // The welcome: shown once per pass, when the scan lands (or the first time the pass is
  // opened after it, within the hour)
  const [welcome, setWelcome] = useState(false);
  const arrivedAt = pass?.checked_in_at ?? null;
  const code = pass?.guest_code;
  useEffect(() => {
    if (!arrivedAt || !code) return;
    const key = 'lw:arrival-seen:' + code;
    let seen = false;
    try {
      seen = localStorage.getItem(key) === '1';
    } catch {
      /* storage blocked: show it anyway */
    }
    if (seen || Date.now() - new Date(arrivedAt).getTime() > 60 * 60 * 1000) return;
    try {
      localStorage.setItem(key, '1');
    } catch {
      /* ignore */
    }
    setWelcome(true);
    try {
      navigator.vibrate?.([60, 60, 120]);
    } catch {
      /* not supported */
    }
  }, [arrivedAt, code]);

  const payload = pass?.qr_payload;
  useEffect(() => {
    if (!payload) return;
    let live = true;
    QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 1, width: 480, color: { dark: '#2a1d1a', light: '#f3ebdd' } }).then((u) => live && setQr(u));
    return () => {
      live = false;
    };
  }, [payload]);

  const save = async () => {
    if (!pass || !qr) return;
    setSaving(true);
    try {
      await drawAndDownload(pass, qr);
    } catch {
      setErr('Could not save the invitation image on this device.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-4 pb-16 pt-8 text-ivory">
      <main className="mx-auto w-full max-w-[400px]">
        {status === 'loading' && (
          <div className="flex justify-center py-32 text-champagne" role="status" aria-label="Loading your invitation">
            <Spinner className="h-8 w-8" />
          </div>
        )}

        {(status === 'none' || status === 'invalid') && !restoring && (
          <Message
            title={
              status === 'none'
                ? AFTERGLOW
                  ? 'Your keepsake is waiting'
                  : 'No invitation on this phone'
                : 'We couldn’t verify this invitation'
            }
            body={
              status === 'none'
                ? AFTERGLOW
                  ? 'Sign in with the email you registered with, and we’ll email you a 6-digit code.'
                  : 'Registered on another phone? Get your pass back with a code sent to your email.'
                : 'This phone’s invitation is no longer valid. Get it back with a code sent to your email.'
            }
          >
            <button className="plate" onClick={() => setRestoring(true)}>{AFTERGLOW ? 'Sign in' : 'Get my pass back'}</button>
            {AFTERGLOW ? (
              <Link to="/entrance" className="mt-4 text-[13px] text-ink/70 underline underline-offset-4">
                Back to the keepsake
              </Link>
            ) : (
              <Link to="/guest-list" onClick={() => guestToken.clear()} className="mt-4 text-[13px] text-ink/70 underline underline-offset-4">
                Not registered yet? Register
              </Link>
            )}
          </Message>
        )}

        {(status === 'none' || status === 'invalid') && restoring && (
          <div className="paper mt-16 rounded-md px-6 py-8">
            <h1 className="mb-4 text-center font-display text-2xl italic text-ink">Welcome back</h1>
            <RestorePass
              onDone={() => {
                setRestoring(false);
                setStatus('loading');
                load();
              }}
              onCancel={() => setRestoring(false)}
              signIn={AFTERGLOW}
            />
          </div>
        )}

        {status === 'error' && (
          <Message title="The ledger is unreachable" body={err ?? ''}>
            <button className="plate" onClick={() => { setStatus('loading'); load(); }}>Try again</button>
          </Message>
        )}

        {status === 'ready' && pass && (
          <>
            {welcome && pass.checked_in_at && (
              <Welcome name={pass.full_name} at={pass.checked_in_at} onClose={() => setWelcome(false)} />
            )}
            {AFTERGLOW ? (
              <div role="status" className="mb-4 rounded-md border border-champagne/50 bg-[#2a1720]/70 px-4 py-3 text-center">
                <p className="font-sans text-[11px] uppercase tracking-[0.28em] text-champagne">
                  {pass.checked_in_at ? `You were there · 28 November 2026 · ${atTime(pass.checked_in_at)}` : 'The Last Waltz · 28 November 2026'}
                </p>
                <p className="mt-1 font-serif text-[19px] italic leading-snug text-ivory">
                  {pass.checked_in_at
                    ? `Thank you for coming, ${firstName(pass.full_name)}. We will miss you.`
                    : `We missed you that night, ${firstName(pass.full_name)}. Your invitation is still yours to keep.`}
                </p>
              </div>
            ) : checkedIn && pass.checked_in_at ? (
              <div role="status" className="mb-4 rounded-md border border-emerald-400/50 bg-emerald-900/30 px-4 py-3 text-center">
                <p className="font-sans text-[11px] uppercase tracking-[0.28em] text-emerald-300">✓ Checked in · {fmtTime(pass.checked_in_at)}</p>
                <p className="mt-1 font-serif text-[19px] leading-snug text-ivory">
                  You’ve been checked in, {firstName(pass.full_name)}. Enjoy the evening.
                </p>
              </div>
            ) : (
              <p className="mb-4 text-center font-serif text-[19px] leading-snug text-ivory">
                Show this QR at the entrance
                <span className="mt-0.5 block text-[13px] font-sans text-champagne/80">Turn your brightness up at the door.</span>
              </p>
            )}

            <article aria-label="Your invitation" className="relative drop-shadow-[0_30px_40px_rgba(0,0,0,0.55)]">
              <div className="paper relative rounded-t-md px-6 pb-6 pt-8 text-center">
                <div className="pointer-events-none absolute inset-2 rounded-sm border border-champagne/70" aria-hidden />
                <div className="pointer-events-none absolute inset-[11px] rounded-sm border border-champagne/40" aria-hidden />
                <div className="absolute -right-3 -top-4 grid h-12 w-12 rotate-12 place-items-center rounded-full bg-burgundy shadow-[inset_0_0_0_2px_rgba(0,0,0,.25),0_2px_4px_rgba(0,0,0,.3)]" aria-hidden>
                  <span className="font-display text-[22px] italic leading-none text-[#f1d3c8]/90">W</span>
                </div>
                <h1 className="sr-only">The Last Waltz</h1>
                <img src={asset("brand/last-waltz.webp")} alt="" width={720} height={549} decoding="async" className="mx-auto -mt-2 h-auto w-[210px] drop-shadow-[0_3px_6px_rgba(90,60,10,.25)]" />
                <p className="-mt-1 font-script text-[26px] leading-tight text-burgundy">Prom in Paris</p>
                <div className="mx-auto my-3 h-px w-16 bg-champagne" aria-hidden />
                <p className="font-sans text-[10px] uppercase tracking-[0.3em] text-ink/55">Invitation for</p>
                <h2 className="mt-1 font-serif text-[34px] font-medium leading-tight text-ink">{pass.full_name}</h2>
                <p className="mt-1 font-sans text-[13px] text-ink/65">
                  {[pass.department, pass.batch].filter(Boolean).join(' · ') || 'Guest of the evening'}
                </p>
                <p className="mt-3 font-sans text-[15px] font-medium tracking-[0.3em] text-ink">{pass.guest_code}</p>

                <div className="relative mx-auto mt-4 w-[240px]">
                  {qr ? (
                    <img src={qr} alt="" width={240} height={240} className="block h-[240px] w-[240px]" role="img" aria-label={`QR code for guest ${pass.guest_code}`} />
                  ) : (
                    <div className="grid h-[240px] w-[240px] place-items-center text-ink/40">
                      <Spinner className="h-6 w-6" />
                    </div>
                  )}
                  {checkedIn && pass.checked_in_at && (
                    <div
                      role="img"
                      aria-label={`Checked in at ${fmtTime(pass.checked_in_at)}`}
                      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[14deg] whitespace-nowrap rounded-sm border-[3px] border-double border-[#b38a4a] bg-ivory/80 px-4 py-1.5 text-center text-[#9a7330] shadow-[0_0_0_1px_rgba(179,138,74,.4)]"
                    >
                      <span className="block font-display text-[26px] font-bold uppercase leading-none tracking-[0.18em]">Checked in</span>
                      <span className="block font-sans text-[12px] tracking-[0.25em]">{fmtTime(pass.checked_in_at)}</span>
                    </div>
                  )}
                </div>
                <p className="sr-only">Guest code {pass.guest_code}</p>
              </div>

              {/* perforation */}
              <div className="relative h-0" aria-hidden>
                <div className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-midnight" />
                <div className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-midnight" />
                <div
                  className="absolute inset-x-5 -top-px h-[2px]"
                  style={{ backgroundImage: 'radial-gradient(circle, #111522 1.5px, transparent 2px)', backgroundSize: '9px 4px', backgroundRepeat: 'repeat-x' }}
                />
              </div>
              <div className="paper rounded-b-md px-6 py-4 text-center">
                <p className="font-sans text-[10px] uppercase tracking-[0.22em] text-ink/70 sm:text-[11px] sm:tracking-[0.3em]">Admit one · Grand Ballroom · Tonight</p>
                <p className="mt-2 flex items-center justify-center gap-2 font-sans text-[9px] uppercase tracking-[0.3em] text-ink/55">
                  Presented by
                  <img src={asset("brand/vista.png")} alt="VISTA" width={511} height={122} decoding="async" className="h-[20px] w-auto" />
                </p>
              </div>
            </article>

            {pass.food_qr_payload && <FoodCoupon payload={pass.food_qr_payload} checkedIn={checkedIn} servedAt={pass.food_served_at ?? null} />}

            <div className="mt-6 flex flex-col gap-3">
              <button onClick={save} disabled={!qr || saving} className="plate min-h-[48px] w-full">
                {saving ? <Spinner /> : null}Save invitation
              </button>
              <Link to="/entrance" className="plate-ghost min-h-[44px] justify-center self-center">Back to Paris</Link>
            </div>
            {err && <div className="mt-3"><Notice tone="error">{err}</Notice></div>}

            <Link to="/profile" className="mt-10 flex items-center justify-between gap-3 rounded-sm border border-champagne/30 bg-white/5 px-4 py-3 text-ivory hover:border-champagne">
              <span>
                <span className="block text-[10px] uppercase tracking-[0.24em] text-champagne/80">My profile</span>
                <span className="block font-serif text-[17px]">Your photo and yearbook tagline · change them</span>
              </span>
              <span aria-hidden className="text-champagne">→</span>
            </Link>

            <Link to="/passport" className="mt-3 flex items-center justify-between gap-3 rounded-sm border border-champagne/30 bg-white/5 px-4 py-3 text-ivory hover:border-champagne">
              <span>
                <span className="block text-[10px] uppercase tracking-[0.24em] text-champagne/80">Paris Passport</span>
                <span className="block font-serif text-[17px]">Collect stamps · earn your badge</span>
              </span>
              <span aria-hidden className="text-champagne">→</span>
            </Link>

            <Notes code={pass.guest_code} />
          </>
        )}
      </main>
    </div>
  );
}

const firstName = (full: string) => full.trim().split(/\s+/)[0] || full;

/** The dinner coupon: a second, smaller ticket. It appears once the guest is checked in at the
 *  door (so only the entry QR is on screen at the entrance) and is stamped when the counter scans it. */
function FoodCoupon({ payload, checkedIn, servedAt }: { payload: string; checkedIn: boolean; servedAt: string | null }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!checkedIn) return;
    let live = true;
    QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 1, width: 360, color: { dark: '#2a1d1a', light: '#f3ebdd' } }).then((u) => live && setQr(u));
    return () => {
      live = false;
    };
  }, [payload, checkedIn]);

  return (
    <section aria-label="Food coupon" className="relative mt-6 drop-shadow-[0_20px_30px_rgba(0,0,0,0.5)]">
      <div className="paper relative overflow-hidden rounded-md px-5 py-5">
        <div className="pointer-events-none absolute inset-2 rounded-sm border border-dashed border-burgundy/35" aria-hidden />
        <div className="relative flex items-center gap-4">
          <div className="relative grid h-[132px] w-[132px] shrink-0 place-items-center">
            {!checkedIn ? (
              <div className="grid h-full w-full place-items-center rounded-sm border border-ink/15 bg-ink/[0.04] text-center" aria-hidden>
                <span className="font-display text-[34px] italic text-burgundy/40">✦</span>
              </div>
            ) : qr ? (
              <img src={qr} alt="" width={132} height={132} className={`block h-[132px] w-[132px] ${servedAt ? 'opacity-40' : ''}`} role="img" aria-label="Food coupon QR code" />
            ) : (
              <Spinner className="h-5 w-5 text-ink/40" />
            )}
            {servedAt && (
              <div
                role="img"
                aria-label={`Served at ${fmtTime(servedAt)}`}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[14deg] whitespace-nowrap rounded-sm border-[3px] border-double border-burgundy/80 bg-ivory/85 px-3 py-1 text-center text-burgundy"
              >
                <span className="block font-display text-[19px] font-bold uppercase leading-none tracking-[0.16em]">Served</span>
                <span className="block font-sans text-[10px] tracking-[0.2em]">{fmtTime(servedAt)}</span>
              </div>
            )}
          </div>
          <div className="min-w-0 text-ink">
            <p className="font-sans text-[10px] uppercase tracking-[0.3em] text-burgundy">Food coupon</p>
            <p className="mt-1 font-script text-[26px] leading-tight text-burgundy">Le Dîner</p>
            <p className="mt-1 font-serif text-[15px] leading-snug text-ink/75">
              {!checkedIn
                ? 'Opens here once you’re checked in at the door.'
                : servedAt
                  ? 'Enjoy your dinner. This coupon has been used.'
                  : 'Show this at the food counter. One meal, scanned once.'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Full-screen welcome the moment the door scans the pass */
function Welcome({ name, at, onClose }: { name: string; at: string; onClose: () => void }) {
  return (
    <AnimatePresence>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 grid place-items-center bg-midnight/95 bg-[radial-gradient(ellipse_at_50%_35%,rgba(212,175,106,0.22),transparent_65%)] px-6 text-center"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.85, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 160, damping: 16, delay: 0.1 }}
          className="max-w-[340px]"
        >
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 220, damping: 12, delay: 0.3 }}
            className="mx-auto grid h-20 w-20 place-items-center rounded-full border-2 border-champagne bg-emerald-700/80 shadow-[0_0_40px_rgba(212,175,106,.45)]"
            aria-hidden
          >
            <svg viewBox="0 0 24 24" className="h-10 w-10 text-ivory" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </motion.div>
          <p className="mt-6 font-sans text-[11px] uppercase tracking-[0.32em] text-champagne">Checked in · {fmtTime(at)}</p>
          <h2 id="welcome-title" className="mt-3 font-serif text-[30px] leading-tight text-ivory">
            You’ve been checked in, {firstName(name)}
          </h2>
          <p className="mt-2 font-script text-[28px] leading-tight text-champagne">Welcome to the Last Waltz</p>
          <p className="mt-3 font-serif text-[16px] text-ivory/70">The ballroom is yours tonight. Enjoy every dance.</p>
          <button type="button" onClick={onClose} className="plate mt-7 min-h-[48px] w-full" autoFocus>
            Step inside
          </button>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

function Message({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="paper mt-16 rounded-md px-6 py-10 text-center">
      <h1 className="font-display text-2xl italic text-ink">{title}</h1>
      <p className="mx-auto mt-3 max-w-xs font-serif text-[18px] text-ink/70">{body}</p>
      <div className="mt-6 flex flex-col items-center [&_.plate]:min-h-[46px]">{children}</div>
      <Link to="/entrance" className="mt-5 inline-flex min-h-[44px] items-center text-[12px] uppercase tracking-[0.2em] text-ink/60 underline underline-offset-4">Back to Paris</Link>
    </div>
  );
}

/* ───────── Notes ───────── */

function Notes(_props: { code: string }) {
  const [notes, setNotes] = useState<{ body: string; created_at: string }[] | null>(null);
  const [noteErr, setNoteErr] = useState<string | null>(null);
  // the recipient, found by name (the search never lists yourself)
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<NoteRecipient[]>([]);
  const [searching, setSearching] = useState(false);
  const [to, setTo] = useState<NoteRecipient | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    api.myAppreciations().then(setNotes).catch((e) => { setNotes([]); setNoteErr(friendly(e)); });
  }, []);

  // search as they type, a beat after the last key
  useEffect(() => {
    const q = query.trim();
    if (to || q.length < 2) {
      setMatches([]);
      return;
    }
    let alive = true;
    setSearching(true);
    const t = window.setTimeout(() => {
      api
        .noteRecipients(q)
        .then((m) => alive && setMatches(m))
        .catch(() => alive && setMatches([]))
        .finally(() => alive && setSearching(false));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, to]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setRes(null);
    if (!to) return setRes({ tone: 'error', text: 'Search for your friend’s name and pick them first.' });
    if (!msg.trim()) return setRes({ tone: 'error', text: 'Write a few words first.' });
    setBusy(true);
    try {
      await api.sendAppreciationTo(to.id, msg.trim());
      setRes({ tone: 'success', text: `Your note to ${to.name} is on its way. It will be delivered once a moderator has read it.` });
      setMsg('');
      setTo(null);
      setQuery('');
    } catch (err) {
      const raw = String((err as Error)?.message);
      setRes({ tone: 'error', text: raw.includes('BODY_INVALID') ? 'Notes must be between 1 and 600 characters.' : friendly(err) });
    } finally {
      setBusy(false);
    }
  };

  const field = 'block w-full min-h-[46px] rounded-sm border border-champagne/30 bg-white/5 px-3 py-2 text-[16px] text-ivory placeholder:text-ivory/35 focus:border-champagne focus:outline-none focus:ring-2 focus:ring-champagne/30';
  return (
    <section aria-labelledby="notes-h" className="mt-12">
      <h2 id="notes-h" className="font-display text-2xl text-ivory">Notes left for you</h2>
      {notes === null ? (
        <div className="py-6 text-champagne"><Spinner /></div>
      ) : noteErr ? (
        <div className="mt-3"><Notice tone="error">{noteErr}</Notice></div>
      ) : notes.length === 0 ? (
        <p className="mt-3 font-serif text-[18px] italic text-ivory/60">No notes yet.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {notes.map((n, i) => (
            <li key={i} className="paper rounded-sm px-4 py-3">
              <p className="handwriting whitespace-pre-wrap text-[26px] leading-[1.15] text-ink">{n.body}</p>
              <p className="mt-1 text-right font-script text-xl text-ink/45">— anonyme</p>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={send} className="mt-8 space-y-3 border-t border-champagne/20 pt-6" noValidate>
        <h3 className="font-serif text-[22px] text-ivory">Leave someone a private note</h3>
        <p className="text-[13px] leading-snug text-ivory/60">Notes are anonymous — the recipient never sees who wrote them — and a moderator reads each one before it is delivered.</p>
        <div>
          <label htmlFor="n-to" className="mb-1 block text-[13px] text-ivory/80">To</label>
          {to ? (
            <div className="flex min-h-[46px] items-center justify-between gap-3 rounded-sm border border-champagne/50 bg-white/5 px-3 py-2">
              <span className="min-w-0 truncate text-[16px] text-ivory">
                {to.name}
                {to.department && <span className="ml-2 text-[12px] text-ivory/50">{to.department}</span>}
              </span>
              <button type="button" className="shrink-0 text-[12px] uppercase tracking-[0.14em] text-champagne underline underline-offset-4" onClick={() => { setTo(null); setQuery(''); }}>
                Change
              </button>
            </div>
          ) : (
            <div className="relative">
              <input
                id="n-to"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Start typing their name"
                autoComplete="off"
                role="combobox"
                aria-expanded={matches.length > 0}
                aria-controls="n-to-list"
                className={field}
              />
              {query.trim().length >= 2 && (
                <ul id="n-to-list" role="listbox" className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-auto rounded-sm border border-champagne/30 bg-midnight shadow-xl">
                  {matches.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={false}
                        className="flex w-full items-baseline justify-between gap-3 px-3 py-2.5 text-left hover:bg-white/10 focus:bg-white/10 focus:outline-none"
                        onClick={() => { setTo(m); setMatches([]); }}
                      >
                        <span className="text-[16px] text-ivory">{m.name}</span>
                        {m.department && <span className="shrink-0 text-[12px] text-ivory/50">{m.department}</span>}
                      </button>
                    </li>
                  ))}
                  {!searching && matches.length === 0 && <li className="px-3 py-2.5 text-[14px] text-ivory/55">No registered guest by that name yet.</li>}
                  {searching && matches.length === 0 && <li className="px-3 py-2.5 text-[14px] text-ivory/55">Searching…</li>}
                </ul>
              )}
            </div>
          )}
        </div>
        <div>
          <label htmlFor="n-msg" className="mb-1 block text-[13px] text-ivory/80">Your note</label>
          <textarea id="n-msg" value={msg} onChange={(e) => setMsg(e.target.value.slice(0, 600))} rows={4} className={`${field} handwriting text-[22px] leading-tight`} aria-describedby="n-count" />
          <p id="n-count" className="mt-1 text-right text-[11px] text-ivory/45">{msg.length}/600</p>
        </div>
        {res && <Notice tone={res.tone}>{res.text}</Notice>}
        <button type="submit" disabled={busy} className="plate min-h-[48px] w-full">{busy ? <Spinner /> : null}Send anonymously</button>
      </form>
    </section>
  );
}

/* ───────── Save as image ───────── */

async function drawAndDownload(pass: PassT, qrUrl: string) {
  await document.fonts.ready;
  await Promise.all(
    ['700 40px "Playfair Display"', 'italic 40px "Playfair Display"', '40px "Pinyon Script"', '500 40px "Cormorant Garamond"', '500 40px "DM Sans"'].map((f) => document.fonts.load(f).catch(() => [])),
  );
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  // background
  const bg = g.createRadialGradient(W / 2, 0, 50, W / 2, 0, 1400);
  bg.addColorStop(0, '#3a1520');
  bg.addColorStop(1, '#111522');
  g.fillStyle = '#111522';
  g.fillRect(0, 0, W, H);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  const cx = 90, cw = 900, top = 250, mainH = 1100, stubH = 230;
  const cardGrad = g.createLinearGradient(0, top, 0, top + mainH + stubH);
  cardGrad.addColorStop(0, '#f7f0e2');
  cardGrad.addColorStop(1, '#eadfc8');
  g.fillStyle = cardGrad;
  rr(g, cx, top, cw, mainH + stubH, 18);
  g.fill();
  // gilt double border
  g.strokeStyle = 'rgba(179,138,74,.85)';
  g.lineWidth = 3;
  rr(g, cx + 22, top + 22, cw - 44, mainH + stubH - 44, 8);
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(179,138,74,.5)';
  rr(g, cx + 34, top + 34, cw - 68, mainH + stubH - 68, 6);
  g.stroke();

  const mid = W / 2;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // the gold The Last Waltz logo, then the script line under it (text title if the logo can't load)
  const logo = await loadImage(asset('brand/last-waltz.webp'));
  if (logo) {
    const lw = 280, lh = Math.round((lw * logo.naturalHeight) / logo.naturalWidth);
    g.drawImage(logo, mid - lw / 2 - 8, top + 22, lw, lh);
  } else {
    g.fillStyle = '#2a1d1a';
    g.font = '700 58px "Playfair Display", Georgia, serif';
    (g as any).letterSpacing = '10px';
    g.fillText('THE LAST WALTZ', mid, top + 130);
    (g as any).letterSpacing = '0px';
  }
  g.fillStyle = '#8B2332';
  g.font = '64px "Pinyon Script", cursive';
  g.fillText('Prom in Paris', mid, top + 272);
  g.fillStyle = '#C9A66B';
  g.fillRect(mid - 70, top + 294, 140, 3);

  g.fillStyle = 'rgba(42,29,26,.55)';
  g.font = '500 24px "DM Sans", sans-serif';
  (g as any).letterSpacing = '7px';
  g.fillText('INVITATION FOR', mid, top + 330);
  (g as any).letterSpacing = '0px';
  g.fillStyle = '#2a1d1a';
  let size = 96;
  g.font = `500 ${size}px "Cormorant Garamond", Georgia, serif`;
  while (g.measureText(pass.full_name).width > cw - 140 && size > 44) {
    size -= 4;
    g.font = `500 ${size}px "Cormorant Garamond", Georgia, serif`;
  }
  g.fillText(pass.full_name, mid, top + 430);
  g.fillStyle = 'rgba(42,29,26,.65)';
  g.font = '500 32px "DM Sans", sans-serif';
  g.fillText([pass.department, pass.batch].filter(Boolean).join(' · ') || 'Guest of the evening', mid, top + 490);
  g.fillStyle = '#2a1d1a';
  g.font = '500 40px "DM Sans", sans-serif';
  (g as any).letterSpacing = '12px';
  g.fillText(pass.guest_code, mid, top + 560);
  (g as any).letterSpacing = '0px';

  const img = new Image();
  img.src = qrUrl;
  await img.decode();
  const q = 440;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, mid - q / 2, top + 600, q, q);

  // perforation
  const py = top + mainH;
  g.fillStyle = '#111522';
  g.beginPath(); g.arc(cx, py, 26, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(cx + cw, py, 26, 0, Math.PI * 2); g.fill();
  for (let x = cx + 50; x < cx + cw - 40; x += 22) {
    g.beginPath(); g.arc(x, py, 3.5, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(42,29,26,.75)';
  g.font = '500 28px "DM Sans", sans-serif';
  (g as any).letterSpacing = '7px';
  g.fillText('ADMIT ONE · GRAND BALLROOM · TONIGHT', mid, py + 100);
  (g as any).letterSpacing = '0px';
  const vista = await loadImage(asset('brand/vista.png'));
  if (vista) {
    g.fillStyle = 'rgba(42,29,26,.55)';
    g.font = '500 20px "DM Sans", sans-serif';
    (g as any).letterSpacing = '6px';
    g.textAlign = 'right';
    g.fillText('PRESENTED BY', mid - 10, py + 162);
    g.textAlign = 'center';
    (g as any).letterSpacing = '0px';
    const vh = 44, vw = Math.round((vh * vista.naturalWidth) / vista.naturalHeight);
    g.drawImage(vista, mid + 4, py + 130, vw, vh);
  }

  // wax seal
  const sx = cx + cw - 100, sy = top + 100;
  g.fillStyle = '#8B2332';
  g.beginPath(); g.arc(sx, sy, 48, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 3;
  g.beginPath(); g.arc(sx, sy, 38, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(241,211,200,.9)';
  g.font = 'italic 48px "Playfair Display", serif';
  g.fillText('W', sx, sy + 16);

  g.fillStyle = 'rgba(243,235,221,.7)';
  g.font = '500 30px "DM Sans", sans-serif';
  g.fillText('Show this QR at the entrance', mid, top + mainH + stubH + 110);
  g.fillStyle = 'rgba(201,166,107,.8)';
  g.font = '500 24px "DM Sans", sans-serif';
  g.fillText('Turn your brightness up at the door', mid, top + mainH + stubH + 155);

  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/png'));
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `last-waltz-${pass.guest_code}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
