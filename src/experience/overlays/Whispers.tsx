// IV · THE WHISPER WALL. The wall is the interface: a full-screen wall of real, approved
// anonymous notes. A slim title bar on top, filters and LEAVE A WHISPER at the bottom.
import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, friendly, WHISPER_CATEGORIES, type Whisper, type WhisperCategory } from '../../lib/api';
import { useWhispers, whispers } from '../../lib/whispers';
import { Button, Spinner } from '../../components/ui';
import { store, useStore, type Location } from '../../lib/store';
import { crack, rustle } from '../../lib/audio';
import { startMusic } from '../BackgroundMusic';
import { catOf, Fixing, OpenNote, PAPER_GRAIN, WhisperWall, type WallHandle } from './WhisperWall';

const MAX = 500;

type Opened = { w: Whisper; rect: DOMRect; rot: number };

export default function Whispers({ go }: { go: (l: Location) => void }) {
  const list = useWhispers((s) => s.list);
  const loading = useWhispers((s) => s.loading);
  const error = useWhispers((s) => s.error);
  const filter = useWhispers((s) => s.filter);
  const search = useWhispers((s) => s.search);
  const sound = useStore((s) => s.sound);
  const waitingForTap = useStore((s) => s.sound && s.musicPresent && !s.musicStarted);
  const [total, setTotal] = useState<number | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [searchOpen, setSearchOpen] = useState(!!search);
  const [q, setQ] = useState(search);
  const [hint, setHint] = useState(true);
  const wall = useRef<WallHandle | null>(null);

  useEffect(() => {
    whispers.load();
    const off = whispers.watch();
    // the wall covers the whole screen: stop drawing the 3D room behind it once we have arrived
    const t = window.setTimeout(() => store.set({ wallOpen: true }), 1400);
    const h = window.setTimeout(() => setHint(false), 9000);
    return () => {
      off();
      clearTimeout(t);
      clearTimeout(h);
      store.set({ wallOpen: false, focus: null });
    };
  }, []);

  // the real number of approved whispers (not just the ones loaded or filtered)
  useEffect(() => {
    api
      .stats()
      .then((s) => setTotal(s.whispers))
      .catch(() => setTotal(null));
  }, [list.length]);

  // name search, without a request per keystroke
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (q.trim() === whispers.get().search) return;
      whispers.set({ search: q.trim() });
      whispers.load();
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  // Escape closes the note or the writing sheet before it leaves the room
  useEffect(() => {
    store.set({ focus: opened ? opened.w.id : writing ? 'writing' : null });
  }, [opened, writing]);

  const setFilter = (f: WhisperCategory | null) => {
    whispers.set({ filter: f });
    whispers.load();
  };
  const open = (w: Whisper, rect: DOMRect, rot: number) => {
    rustle(0.3);
    setHint(false);
    setHiddenId(w.id);
    setOpened({ w, rect, rot });
  };
  const centreRect = () => new DOMRect(window.innerWidth / 2 - 70, window.innerHeight / 2 - 70, 140, 140);
  const randomNote = (from?: DOMRect) => {
    const pool = list.filter((w) => w.id !== opened?.w.id);
    if (!pool.length) return;
    open(pool[Math.floor(Math.random() * pool.length)], from ?? centreRect(), (Math.random() - 0.5) * 10);
  };

  const shown = list.length;
  const filtered = !!filter || !!search;

  return (
    <>
      <WhisperWall list={list} hiddenId={hiddenId} onOpen={open} onWrite={() => setWriting(true)} handle={wall} />

      {/* ── top: back, title, count, sound ── */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 bg-gradient-to-b from-[#12050a]/85 via-[#12050a]/45 to-transparent px-3 pb-6 pt-[max(10px,env(safe-area-inset-top))] sm:px-6 sm:pt-4">
        <div className="flex items-start justify-between gap-2">
          <button
            onClick={() => go('entrance')}
            className="pointer-events-auto flex h-11 shrink-0 items-center gap-1 rounded-full border border-champagne/35 bg-black/35 pl-2 pr-3 text-ivory backdrop-blur-sm hover:border-champagne"
            aria-label="Back to the entrance"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
            <span className="hidden text-[11px] uppercase tracking-[0.18em] sm:inline">Entrance</span>
          </button>
          <div className="min-w-0 pt-0.5 text-center">
            <h1 className="font-display text-[17px] tracking-[0.24em] text-ivory sm:text-[22px]">THE WHISPER WALL</h1>
            <p className="font-serif text-[13px] italic text-champagne/90 sm:text-[15px]">An archive of everything we never said.</p>
            <p className="mt-0.5 text-[10px] uppercase tracking-[0.2em] text-ivory/60" aria-live="polite">
              {total === null ? ' ' : filtered ? `${shown} of ${total} whispers` : `${total} ${total === 1 ? 'whisper' : 'whispers'} left behind.`}
            </p>
          </div>
          <button
            onClick={() => (waitingForTap ? startMusic() : store.set({ sound: !sound }))}
            className={`pointer-events-auto grid h-11 w-11 shrink-0 place-items-center rounded-full border border-champagne/35 bg-black/35 text-ivory/85 backdrop-blur-sm hover:border-champagne${waitingForTap ? ' animate-pulse' : ''}`}
            aria-pressed={sound}
            aria-label={waitingForTap ? 'Play music' : sound ? 'Mute sound' : 'Turn sound on'}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <path d="M4 9h4l5-4v14l-5-4H4z" />
              {sound ? <path d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11" /> : <path d="M17 9l5 5M22 9l-5 5" />}
            </svg>
          </button>
        </div>
      </header>

      {/* first look: one line, then it gets out of the way */}
      <AnimatePresence>
        {hint && list.length > 0 && (
          <motion.div
            className="pointer-events-none fixed inset-x-0 top-[104px] z-30 mx-auto max-w-[340px] px-4 sm:top-[118px] sm:max-w-md"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0, transition: { delay: 1.2, duration: 0.8 } }}
            exit={{ opacity: 0, transition: { duration: 0.6 } }}
          >
            {/* on its own dark card: the line sits over the notes, and bare text tangled with their handwriting */}
            <p className="rounded-md border border-champagne/25 bg-[#1a0d14]/85 px-4 py-3 text-center font-serif text-[15px] italic leading-snug text-ivory/90 shadow-[0_10px_30px_rgba(0,0,0,.45)] backdrop-blur-sm sm:text-[17px]">
              Somewhere on this wall, someone has written something they never had the courage to say.
              <span className="mt-1.5 block font-sans text-[10px] not-italic uppercase tracking-[0.2em] text-ivory/60">Drag to explore · pinch to zoom · tap a note</span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* states the wall itself cannot show */}
      {(error || (loading && !list.length) || (!loading && !list.length)) && (
        <div className="pointer-events-none fixed inset-x-0 top-[38%] z-30 flex justify-center px-6">
          <div className="pointer-events-auto max-w-xs rounded-sm bg-black/55 px-5 py-3 text-center text-ivory backdrop-blur-sm">
            {error ? (
              <>
                <p className="text-[14px]">{friendly(error)}</p>
                <button onClick={() => whispers.load()} className="mt-2 min-h-[40px] text-[11px] uppercase tracking-[0.2em] text-champagne underline underline-offset-4">
                  Try again
                </button>
              </>
            ) : loading ? (
              <p className="flex items-center gap-2 text-[14px]">
                <Spinner /> Gathering the whispers…
              </p>
            ) : search ? (
              <p className="font-serif text-[16px] italic">No whispers to “{search}” on the wall yet.</p>
            ) : filter ? (
              <p className="font-serif text-[16px] italic">No {catOf(filter).en} whispers yet.</p>
            ) : (
              <p className="font-serif text-[16px] italic">The wall is still quiet. Be the first to leave a whisper.</p>
            )}
          </div>
        </div>
      )}

      {/* desktop zoom */}
      <div className="pointer-events-auto fixed bottom-28 right-5 z-40 hidden flex-col overflow-hidden rounded-full border border-champagne/30 bg-black/40 backdrop-blur-sm sm:flex">
        <button onClick={() => wall.current?.zoom(1.25)} className="grid h-10 w-10 place-items-center text-xl text-ivory/85 hover:bg-white/10" aria-label="Zoom in">
          +
        </button>
        <button onClick={() => wall.current?.zoom(0.8)} className="grid h-10 w-10 place-items-center border-t border-champagne/20 text-xl text-ivory/85 hover:bg-white/10" aria-label="Zoom out">
          −
        </button>
      </div>

      {/* ── bottom: filters, search, a random whisper, LEAVE A WHISPER ── */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-[#0d0307]/90 via-[#0d0307]/60 to-transparent pb-[max(12px,env(safe-area-inset-bottom))] pt-8">
        <div className="pointer-events-auto mx-auto flex max-w-5xl flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4 sm:px-6">
          <div className="min-w-0 flex-1">
            {searchOpen ? (
              <div className="flex items-center gap-2 px-3 sm:px-0">
                <label htmlFor="wall-search" className="sr-only">
                  Find whispers written to a name
                </label>
                <input
                  id="wall-search"
                  type="search"
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Find whispers to a name…"
                  autoComplete="off"
                  className="min-h-[44px] min-w-0 flex-1 rounded-full border border-champagne/40 bg-black/50 px-4 font-serif text-[17px] text-ivory placeholder:text-ivory/40 focus:border-champagne focus:outline-none"
                />
                <button
                  onClick={() => {
                    setQ('');
                    setSearchOpen(false);
                  }}
                  className="min-h-[44px] px-2 text-[11px] uppercase tracking-[0.18em] text-ivory/75 hover:text-ivory"
                >
                  Clear
                </button>
              </div>
            ) : (
              <div role="group" aria-label="Filter the wall" className="no-scrollbar flex snap-x gap-2 overflow-x-auto px-3 sm:px-0" style={{ touchAction: 'pan-x' }}>
                <Chip on={!filter} onClick={() => setFilter(null)}>
                  All
                </Chip>
                {WHISPER_CATEGORIES.map((c) => (
                  <Chip key={c.id} on={filter === c.id} onClick={() => setFilter(filter === c.id ? null : c.id)} dot={c.paper}>
                    {c.en}
                  </Chip>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 px-3 sm:px-0">
            {!searchOpen && (
              <RoundBtn label="Search a name" onClick={() => setSearchOpen(true)}>
                <circle cx="11" cy="11" r="6" />
                <path d="M20 20l-4.5-4.5" />
              </RoundBtn>
            )}
            <RoundBtn label="Read a random whisper" onClick={(e) => randomNote((e.currentTarget as HTMLElement).getBoundingClientRect())} disabled={!list.length}>
              <path d="M4 7h3c4 0 6 10 10 10h3M4 17h3c1.6 0 2.8-1.6 3.9-3.5M13.1 9.5C14.2 7.6 15.4 7 17 7h3M18 4l3 3-3 3M18 14l3 3-3 3" />
            </RoundBtn>
            <button
              onClick={() => setWriting(true)}
              className="flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-full bg-burgundy px-6 text-[12px] font-medium uppercase tracking-[0.24em] text-ivory shadow-[0_8px_24px_-6px_rgba(139,35,50,.8),inset_0_1px_0_rgba(255,255,255,.18)] transition-transform hover:bg-[#9c2a3b] active:scale-[0.98] sm:flex-none"
            >
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <path d="M4 20l4-1 11-11-3-3L5 16z" />
              </svg>
              Leave a whisper
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence onExitComplete={() => setHiddenId(null)}>
        {opened && (
          <OpenNote
            key={opened.w.id}
            w={opened.w}
            from={opened.rect}
            rot={opened.rot}
            onClose={() => setOpened(null)}
            onNext={list.length > 1 ? () => randomNote(centreRect()) : undefined}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{writing && <LeaveWhisper onClose={() => setWriting(false)} />}</AnimatePresence>
    </>
  );
}

function Chip({ on, onClick, dot, children }: { on: boolean; onClick: () => void; dot?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex min-h-[40px] shrink-0 snap-start items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[12px] tracking-[0.06em] transition-colors ${on ? 'border-champagne bg-champagne text-ink' : 'border-ivory/25 bg-black/35 text-ivory/85 backdrop-blur-sm hover:border-ivory/55'}`}
    >
      {dot && <span className="h-3 w-3 rounded-[2px] shadow-[0_1px_2px_rgba(0,0,0,.4)]" style={{ background: dot }} aria-hidden />}
      {children}
    </button>
  );
}

function RoundBtn({ label, onClick, disabled, children }: { label: string; onClick: (e: React.MouseEvent) => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full border border-champagne/40 bg-black/45 text-ivory/90 backdrop-blur-sm hover:border-champagne disabled:opacity-40"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

/* ────────────────────────── Leave a whisper ────────────────────────── */

/** Stationery: pick a paper, write straight onto the note, pin it. */
function LeaveWhisper({ onClose }: { onClose: () => void }) {
  const [category, setCategory] = useState<WhisperCategory>('last_postcard');
  const [body, setBody] = useState('');
  const [toName, setToName] = useState('');
  const [voice, setVoice] = useState<{ blob: Blob; seconds: number; url: string } | null>(null);
  const [showVoice, setShowVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sealed, setSealed] = useState(false);
  const cat = catOf(category);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!body.trim() && !voice) return setError('Write a few words first.');
    setBusy(true);
    try {
      await api.submitWhisper(category, body.trim(), voice, toName);
      crack();
      setSealed(true);
      setBody('');
      setToName('');
      setVoice(null);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      className="pointer-events-auto fixed inset-0 z-[66] overflow-y-auto bg-[#0d0307]/80 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={() => !busy && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Leave a whisper"
        onClick={(e) => e.stopPropagation()}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1, transition: { type: 'spring', stiffness: 220, damping: 26 } }}
        exit={{ y: 30, opacity: 0, transition: { duration: 0.2 } }}
        className="paper relative mx-auto my-3 w-[calc(100%-20px)] max-w-lg rounded-sm px-5 pb-6 pt-5 text-ink shadow-[0_30px_80px_-20px_rgba(0,0,0,.9)] sm:my-10 sm:px-8"
      >
        <button onClick={onClose} disabled={busy} className="absolute right-1.5 top-1.5 grid h-11 w-11 place-items-center rounded-full text-[26px] leading-none text-ink/60 hover:bg-ink/5 hover:text-ink" aria-label="Close">
          ×
        </button>
        {sealed ? (
          <Sealed seal={cat.seal} onAnother={() => setSealed(false)} onDone={onClose} />
        ) : (
          <form onSubmit={submit} noValidate>
            <p className="text-[10px] uppercase tracking-[0.26em] text-burgundy">Leave a whisper</p>
            <h2 className="mt-1 pr-8 font-display text-[24px] italic leading-tight">Some words deserve a place on this wall.</h2>

            <fieldset className="mt-4">
              <legend className="mb-2 text-[12px] font-medium text-ink/75">Choose your paper</legend>
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0" style={{ touchAction: 'pan-x' }}>
                {WHISPER_CATEGORIES.map((c) => {
                  const on = category === c.id;
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => setCategory(c.id)}
                      aria-pressed={on}
                      className={`relative min-h-[54px] w-[118px] shrink-0 rounded-[2px] px-2.5 py-2 text-left transition-transform sm:w-auto ${on ? '-translate-y-0.5 ring-2 ring-ink/70' : 'opacity-85 hover:opacity-100'}`}
                      style={{ background: c.paper, color: c.ink, boxShadow: '0 4px 8px -4px rgba(0,0,0,.45)' }}
                    >
                      <span className="block font-serif text-[15px] font-medium leading-tight">{c.en}</span>
                      <span className="mt-0.5 block text-[10px] leading-snug opacity-70">{c.hint}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="mt-4">
              <label htmlFor="whisper-to" className="mb-1 block text-[12px] font-medium text-ink/75">
                To <span className="font-normal text-ink/45">(optional, so they can find it)</span>
              </label>
              <input
                id="whisper-to"
                value={toName}
                onChange={(e) => setToName(e.target.value.slice(0, 60))}
                placeholder="Their name"
                autoComplete="off"
                className="block min-h-[44px] w-full rounded-sm border border-ink/25 bg-white/55 px-3 font-serif text-[18px] text-ink placeholder:text-ink/35 focus:border-burgundy focus:outline-none focus:ring-2 focus:ring-burgundy/20"
              />
            </div>

            {/* the note you are writing: the text area *is* the sticky note */}
            <div className="mt-5 flex justify-center">
              <div
                className="relative w-full max-w-[340px] rotate-[-1.5deg] rounded-[3px] px-4 pb-7 pt-5 shadow-[0_2px_2px_rgba(0,0,0,.2),0_18px_26px_-14px_rgba(0,0,0,.6)]"
                style={{ background: `${PAPER_GRAIN}, linear-gradient(160deg, rgba(255,255,255,.4), rgba(0,0,0,.05) 70%), ${cat.paper}`, color: cat.ink }}
              >
                <Fixing kind="pin-red" />
                {toName.trim() && <p className="font-serif text-[16px] italic opacity-80">Dear {toName.trim()},</p>}
                <label htmlFor="whisper-body" className="sr-only">
                  Your whisper
                </label>
                <textarea
                  id="whisper-body"
                  value={body}
                  onChange={(e) => setBody(e.target.value.slice(0, MAX))}
                  rows={6}
                  maxLength={MAX}
                  placeholder="Write what you never said…"
                  className="handwriting block w-full resize-none bg-transparent text-[25px] leading-[1.18] placeholder:opacity-40 focus:outline-none"
                  style={{ color: cat.ink }}
                  aria-describedby="whisper-count"
                />
                <span className="absolute bottom-2 left-4 text-[9px] uppercase tracking-[0.16em] opacity-55">{cat.en}</span>
                <span id="whisper-count" className={`absolute bottom-2 right-3 text-[11px] tabular-nums ${body.length > MAX - 50 ? 'font-medium text-[#a3172b]' : 'opacity-50'}`}>
                  {body.length}/{MAX}
                </span>
              </div>
            </div>

            <div className="mt-4">
              {showVoice || voice ? (
                <VoiceRecorder value={voice} onChange={setVoice} />
              ) : (
                <button type="button" onClick={() => setShowVoice(true)} className="min-h-[40px] text-[12px] text-ink/70 underline decoration-ink/25 underline-offset-4 hover:text-ink">
                  + Add your voice (optional, 30 s)
                </button>
              )}
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-sm bg-[#a3172b]/10 px-3 py-2 text-[14px] text-[#7d1020]">
                {error}
              </p>
            )}

            <Button type="submit" busy={busy} className="mt-4 w-full" disabled={!body.trim() && !voice}>
              Pin it to the wall
            </Button>
            <p className="mt-3 flex gap-2 text-[12px] leading-snug text-ink/60">
              <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />
              </svg>
              Anonymous: no name, account or IP address is stored with it. A moderator reads every whisper before it appears on the wall. Please be kind, and don't share anyone's contact details.
            </p>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
}

function Sealed({ seal, onAnother, onDone }: { seal: string; onAnother: () => void; onDone: () => void }) {
  const reduced = useStore((s) => s.reducedMotion);
  const t = (d: number) => (reduced ? 0 : d);
  return (
    <div className="flex flex-col items-center py-4 text-center" role="status">
      <svg viewBox="0 0 200 140" className="w-56" aria-hidden>
        <rect x="10" y="20" width="180" height="110" rx="3" fill="#efe3cb" stroke="#c9b48f" />
        <path d="M10 130 L100 70 L190 130" fill="none" stroke="#c9b48f" />
        <motion.path
          d="M10 20 L100 82 L190 20 Z"
          fill="#e6d6b6"
          stroke="#c9b48f"
          style={{ transformOrigin: '100px 20px' }}
          initial={{ scaleY: -1 }}
          animate={{ scaleY: 1, transition: { duration: t(0.7), ease: 'easeInOut' } }}
        />
        <motion.g initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1, transition: { delay: t(0.65), type: 'spring', stiffness: 260, damping: 14 } }} style={{ transformOrigin: '100px 80px' }}>
          <circle cx="100" cy="80" r="19" fill={seal} />
          <circle cx="100" cy="80" r="13.5" fill="none" stroke="rgba(0,0,0,.3)" strokeWidth="1.5" />
          <text x="100" y="86.5" textAnchor="middle" fontFamily="Playfair Display, serif" fontStyle="italic" fontSize="18" fill="rgba(255,225,205,.88)">
            W
          </text>
        </motion.g>
      </svg>
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { delay: t(1.1) } }}>
        <p className="mt-4 font-display text-2xl italic">Your whisper has been sealed.</p>
        <p className="mx-auto mt-2 max-w-xs font-serif text-[17px] text-ink/70">It will be pinned to the wall once a moderator has read it. No one, not even the organizers, can tell it was yours.</p>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button onClick={onDone}>Back to the wall</Button>
          <Button variant="secondary" onClick={onAnother}>
            Write another
          </Button>
        </div>
      </motion.div>
    </div>
  );
}

/* ────────────────────────── Voice ────────────────────────── */

function pickMime() {
  const c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return c.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? '';
}

function VoiceRecorder({ value, onChange }: { value: { blob: Blob; seconds: number; url: string } | null; onChange: (v: { blob: Blob; seconds: number; url: string } | null) => void }) {
  const [rec, setRec] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [level, setLevel] = useState<number[]>(Array(24).fill(0.1));
  const mr = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const timer = useRef<number>();
  const raf = useRef<number>();
  const stream = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    if (mr.current && mr.current.state !== 'inactive') mr.current.stop();
    clearInterval(timer.current);
    cancelAnimationFrame(raf.current!);
    stream.current?.getTracks().forEach((t) => t.stop());
    setRec(false);
  }, []);
  useEffect(() => stop, [stop]);

  const start = async () => {
    setErr(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return setErr('Voice recording is not supported in this browser.');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      const mime = pickMime();
      const r = new MediaRecorder(s, mime ? { mimeType: mime, audioBitsPerSecond: 48000 } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        const seconds = (Date.now() - started.current) / 1000;
        if (seconds < 2) return setErr('That was very short. Hold on a little longer.');
        const blob = new Blob(chunks.current, { type: r.mimeType || 'audio/webm' });
        if (blob.size > 2_000_000) return setErr('That recording is too large. Try a shorter one.');
        onChange({ blob, seconds: Math.min(seconds, 30), url: URL.createObjectURL(blob) });
      };
      mr.current = r;
      r.start(250);
      started.current = Date.now();
      setRec(true);
      setSecs(0);
      timer.current = window.setInterval(() => {
        const t = (Date.now() - started.current) / 1000;
        setSecs(t);
        if (t >= 30) stop();
      }, 200);
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 64;
      ctx.createMediaStreamSource(s).connect(an);
      const d = new Uint8Array(an.frequencyBinCount);
      const loop = () => {
        an.getByteFrequencyData(d);
        setLevel(Array.from({ length: 24 }, (_, i) => Math.max(0.08, d[i] / 255)));
        raf.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setErr('Microphone access was blocked. You can still send a written whisper.');
    }
  };

  if (value)
    return (
      <div className="flex items-center gap-3 rounded-sm border border-ink/20 bg-white/50 p-2.5">
        <audio src={value.url} controls className="h-10 min-w-0 flex-1" />
        <span className="text-[12px] text-ink/60">{Math.round(value.seconds)}s</span>
        <button type="button" onClick={() => onChange(null)} className="min-h-[40px] rounded-sm px-2 text-[12px] uppercase tracking-[0.14em] text-burgundy hover:bg-burgundy/5">
          Remove
        </button>
      </div>
    );

  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={rec ? stop : start}
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 transition-colors ${rec ? 'border-burgundy bg-burgundy text-ivory' : 'border-burgundy/60 text-burgundy hover:bg-burgundy/5'}`}
          aria-label={rec ? 'Stop recording' : 'Record a voice whisper'}
        >
          {rec ? <span className="h-3.5 w-3.5 rounded-[2px] bg-ivory" /> : <span className="h-4 w-4 rounded-full bg-burgundy" />}
        </button>
        <div className="flex h-10 flex-1 items-center gap-[3px]" aria-hidden>
          {level.map((l, i) => (
            <span key={i} className={`w-full rounded-full ${rec ? 'bg-burgundy/70' : 'bg-ink/15'}`} style={{ height: `${Math.round(l * 100)}%` }} />
          ))}
        </div>
        <span className="w-14 text-right font-mono text-[13px] tabular-nums text-ink/70" aria-live="polite">
          {rec ? `0:${String(Math.floor(secs)).padStart(2, '0')}` : '0:30'}
        </span>
      </div>
      <p className="mt-1.5 text-[12px] text-ink/55">{rec ? 'Recording… tap the square to stop (stops by itself at 30 s).' : 'Tap the red dot to record. Your voice only plays after moderation.'}</p>
      {err && (
        <p role="alert" className="mt-1 text-[13px] text-[#a3172b]">
          {err}
        </p>
      )}
    </div>
  );
}
