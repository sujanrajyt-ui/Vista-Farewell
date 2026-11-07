import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, friendly, WHISPER_CATEGORIES, type Whisper, type WhisperCategory } from '../../lib/api';
import { useWhispers, whispers } from '../../lib/whispers';
import { Button, Chips, Empty, Notice, Panel, Spinner, Toast } from '../../components/ui';
import { store, useStore, type Location } from '../../lib/store';
import { crack, rustle } from '../../lib/audio';

const MAX = 1200;
const catOf = (id: WhisperCategory) => WHISPER_CATEGORIES.find((c) => c.id === id)!;

export default function Whispers(_: { go: (l: Location) => void }) {
  const [tab, setTab] = useState<'write' | 'read'>('write');
  const count = useWhispers((s) => s.list.length);
  const open = useWhispers((s) => s.open);

  useEffect(() => {
    whispers.load();
    return whispers.watch();
  }, []);

  return (
    <>
      <Panel
        eyebrow="IV · The Whispering Walls"
        title="The Whispering Walls"
        intro={<>Leave a letter you never signed. Read the ones others left. <span className="whitespace-nowrap">Completely anonymous.</span></>}
      >
        <div role="tablist" aria-label="Whispering Walls" className="mb-5 grid grid-cols-2 rounded-sm border border-ink/20 p-1">
          {(['write', 'read'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-[42px] rounded-[2px] text-[12px] uppercase tracking-[0.18em] transition-colors ${tab === t ? 'bg-ink text-ivory' : 'text-ink/70 hover:bg-ink/5'}`}
            >
              {t === 'write' ? 'Write a whisper' : `Read the wall${count ? ` (${count})` : ''}`}
            </button>
          ))}
        </div>
        {tab === 'write' ? <WriteWhisper onRead={() => setTab('read')} /> : <ReadWall />}
      </Panel>
      <AnimatePresence>{open && <LetterReader id={open} />}</AnimatePresence>
    </>
  );
}

/* ────────────────────────── Write ────────────────────────── */

function WriteWhisper({ onRead }: { onRead: () => void }) {
  const [category, setCategory] = useState<WhisperCategory | null>(null);
  const [body, setBody] = useState('');
  const [toName, setToName] = useState('');
  const [voice, setVoice] = useState<{ blob: Blob; seconds: number; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sealed, setSealed] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!body.trim() && !voice) return setError('Write a few words, or record a voice whisper.');
    setBusy(true);
    try {
      await api.submitWhisper(category ?? 'last_postcard', body.trim(), voice, toName);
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

  if (sealed) return <Sealed category={category} onAnother={() => setSealed(false)} onRead={onRead} />;

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium text-ink/85">
          1 · Choose a kind of letter <span className="font-normal text-ink/45">(optional)</span>
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {WHISPER_CATEGORIES.map((c) => {
            const on = category === c.id;
            return (
              <button
                type="button"
                key={c.id}
                onClick={() => setCategory(on ? null : c.id)}
                aria-pressed={on}
                className={`flex min-h-[56px] items-start gap-2.5 rounded-sm border px-3 py-2 text-left transition-colors ${on ? 'border-burgundy bg-burgundy/[0.07]' : 'border-ink/20 hover:border-ink/45'}`}
              >
                <span className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full shadow-inner" style={{ background: c.seal }} aria-hidden />
                <span className="min-w-0">
                  <span className="block font-serif text-[16px] leading-tight text-ink">{c.en}</span>
                  <span className="block text-[11px] leading-snug text-ink/55">{c.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <label htmlFor="whisper-to" className="mb-2 block text-[13px] font-medium text-ink/85">
          To <span className="font-normal text-ink/45">(optional — their name, so they can find it)</span>
        </label>
        <input
          id="whisper-to"
          value={toName}
          onChange={(e) => setToName(e.target.value.slice(0, 60))}
          placeholder="e.g. Sujan Raj"
          autoComplete="off"
          className="block min-h-[46px] w-full rounded-sm border border-ink/25 bg-white/60 px-3 py-2 font-serif text-[18px] text-ink placeholder:text-ink/35 focus:border-burgundy focus:outline-none focus:ring-2 focus:ring-burgundy/20"
        />
      </div>

      <div>
        <label htmlFor="whisper-body" className="mb-2 block text-[13px] font-medium text-ink/85">
          2 · Your whisper
        </label>
        <div className="relative rounded-sm border border-ink/25 bg-[repeating-linear-gradient(transparent_0_31px,rgba(42,29,26,0.09)_31px_32px)] focus-within:border-burgundy focus-within:ring-2 focus-within:ring-burgundy/20">
          <textarea
            id="whisper-body"
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX))}
            rows={5}
            placeholder="Dear you, I never told you that…"
            className="handwriting block w-full resize-none bg-transparent px-3 pt-1 text-[24px] leading-[32px] text-ink placeholder:text-ink/30 focus:outline-none"
            aria-describedby="whisper-count"
          />
          <span id="whisper-count" className={`absolute bottom-1.5 right-2.5 text-[11px] ${body.length > MAX - 100 ? 'text-burgundy' : 'text-ink/40'}`}>
            {body.length}/{MAX}
          </span>
        </div>
      </div>

      <div>
        <p className="mb-2 text-[13px] font-medium text-ink/85">
          3 · Add your voice <span className="font-normal text-ink/45">(optional, up to 30 s)</span>
        </p>
        <VoiceRecorder value={voice} onChange={setVoice} />
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="space-y-3 pt-1">
        <Button type="submit" busy={busy} className="w-full" disabled={!body.trim() && !voice}>
          Seal my whisper
        </Button>
        <p className="flex gap-2 text-[12px] leading-snug text-ink/60">
          <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />
          </svg>
          No name, account, device ID or IP address is stored with your letter. A moderator reads it before it appears on the wall. Please don’t include anyone’s contact details.
        </p>
      </div>
    </form>
  );
}

function Sealed({ category, onAnother, onRead }: { category: WhisperCategory | null; onAnother: () => void; onRead: () => void }) {
  const reduced = useStore((s) => s.reducedMotion);
  const seal = category ? catOf(category).seal : '#8B2332';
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
          <circle cx="100" cy="80" r="17" fill={seal} />
          <circle cx="100" cy="80" r="12" fill="none" stroke="rgba(0,0,0,.3)" strokeWidth="1.5" />
          <text x="100" y="86.5" textAnchor="middle" fontFamily="Playfair Display, serif" fontStyle="italic" fontSize="17" fill="rgba(255,220,200,.85)">
            W
          </text>
        </motion.g>
      </svg>
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { delay: t(1.1) } }}>
        <p className="mt-4 font-display text-2xl italic text-ink">Your whisper has been sealed.</p>
        <p className="mx-auto mt-2 max-w-xs font-serif text-[17px] text-ink/70">It will appear on the wall once a moderator has read it. No one — not even the organizers — can tell it was yours.</p>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button onClick={onRead}>Read the wall</Button>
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
        if (seconds < 2) return setErr('That was very short — hold on a little longer.');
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
      // live level meter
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
      <p className="mt-1.5 text-[12px] text-ink/55">{rec ? 'Recording… tap the square to stop (stops automatically at 30 s).' : 'Tap the red dot to record. Your voice will only play after moderation.'}</p>
      {err && <p role="alert" className="mt-1 text-[13px] text-[#a3172b]">{err}</p>}
    </div>
  );
}

/* ────────────────────────── Read ────────────────────────── */

function ReadWall() {
  const { list, loading, error, filter } = useWhispers((s) => s);
  const search = useWhispers((s) => s.search);
  const [q, setQ] = useState(search);
  const setFilter = (f: WhisperCategory | null) => {
    whispers.set({ filter: f });
    whispers.load();
  };
  // search as you type, without a request per keystroke
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (q.trim() === whispers.get().search) return;
      whispers.set({ search: q.trim() });
      whispers.load();
    }, 350);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div>
      <label htmlFor="whisper-search" className="mb-1.5 block text-[13px] font-medium text-ink/85">
        Find letters written to a name
      </label>
      <input
        id="whisper-search"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search a name…"
        autoComplete="off"
        className="mb-3 block min-h-[46px] w-full rounded-sm border border-ink/25 bg-white/60 px-3 py-2 font-serif text-[18px] text-ink placeholder:text-ink/35 focus:border-burgundy focus:outline-none focus:ring-2 focus:ring-burgundy/20"
      />
      <Chips label="Filter by kind of letter" options={WHISPER_CATEGORIES.map((c) => ({ id: c.id, label: c.en }))} value={filter} onChange={setFilter} />
      <div className="mt-4">
        {error ? (
          <Notice tone="error">{friendly(error)}</Notice>
        ) : loading && !list.length ? (
          <div className="flex justify-center py-10 text-ink/50">
            <Spinner className="h-6 w-6" />
          </div>
        ) : !list.length ? (
          <Empty title={search ? `No letters to “${search}” yet.` : 'The wall is still quiet.'}>{search ? 'Letters appear here once an organizer approves them.' : filter ? 'No letters of this kind yet.' : 'Be the first to leave a whisper.'}</Empty>
        ) : (
          <ul className="space-y-2.5">
            {list.map((w) => (
              <li key={w.id}>
                <button
                  onClick={() => {
                    rustle(0.3);
                    whispers.set({ open: w.id });
                  }}
                  className="group flex w-full gap-3 rounded-sm border border-ink/15 bg-[#f7f0e2] p-3 text-left shadow-[0_1px_0_rgba(255,255,255,.6)_inset] transition-all hover:-translate-y-px hover:border-ink/35 hover:shadow-md"
                >
                  <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full" style={{ background: catOf(w.category).seal }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-ink/50">
                      {catOf(w.category).en}
                      {w.featured && <span className="rounded-full bg-champagne/30 px-1.5 py-px text-[9px] text-ink/70">Featured</span>}
                      {w.voice_path && <span className="text-[9px]">· Voice</span>}
                    </span>
                    {w.to_name && <span className="mt-0.5 block font-serif text-[15px] italic text-burgundy">To {w.to_name}</span>}
                    <span className="handwriting mt-0.5 line-clamp-2 block text-[21px] leading-[1.15] text-ink">{w.body}</span>
                  </span>
                  <span className="self-center text-ink/30 group-hover:text-burgundy" aria-hidden>
                    →
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const REACTIONS: { k: 'heart' | 'candle' | 'laugh' | 'tear'; label: string; glyph: string }[] = [
  { k: 'heart', label: 'Touched', glyph: '♥' },
  { k: 'candle', label: 'Light a candle', glyph: '✦' },
  { k: 'laugh', label: 'Made me laugh', glyph: '☺' },
  { k: 'tear', label: 'Made me cry', glyph: '◌' },
];

/** The letter moves toward you and unfolds: three panels hinge open in sequence. */
function LetterReader({ id }: { id: string }) {
  const list = useWhispers((s) => s.list);
  const idx = list.findIndex((w) => w.id === id);
  const w = list[idx] as Whisper | undefined;
  const reduced = useStore((s) => s.reducedMotion);
  const [reacted, setReacted] = useState<string | null>(null);
  const [counts, setCounts] = useState(w?.reactions);
  const [audio, setAudio] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const close = () => whispers.set({ open: null });
  const step = (d: number) => {
    const n = list[(idx + d + list.length) % list.length];
    if (n) whispers.set({ open: n.id });
  };
  useEffect(() => {
    setCounts(w?.reactions);
    setReacted(null);
    setAudio(null);
    if (w?.voice_path) api.voiceUrl(w.voice_path).then(setAudio).catch(() => setAudio(null));
    store.set({ focus: id });
    return () => store.set({ focus: null });
  }, [id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  if (!w) return null;
  const cat = catOf(w.category);
  const react = async (k: (typeof REACTIONS)[number]['k']) => {
    if (reacted) return;
    setReacted(k);
    setCounts((c) => (c ? { ...c, [k]: c[k] + 1 } : c));
    try {
      setCounts(await api.react(w.id, k));
      setToast('Your reaction was added');
    } catch (e) {
      setReacted(null);
      setToast(friendly(e));
    }
  };
  const d = (x: number) => (reduced ? 0 : x);
  return (
    <motion.div className="pointer-events-auto fixed inset-0 z-[65] flex items-center justify-center bg-black/65 p-3 sm:p-8" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
      <div role="dialog" aria-modal="true" aria-label={`Whisper — ${cat.en}`} className="relative w-full max-w-lg" style={{ perspective: 1400 }} onClick={(e) => e.stopPropagation()}>
        <motion.div
          key={w.id}
          initial={{ y: 60, scale: 0.85, rotateZ: -3 }}
          animate={{ y: 0, scale: 1, rotateZ: 0, transition: { duration: d(0.5), ease: [0.22, 1, 0.36, 1] } }}
          className="relative"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* top fold */}
          <motion.div className="paper relative origin-bottom rounded-t-sm px-6 pb-2 pt-6 sm:px-9" initial={{ rotateX: reduced ? 0 : -165 }} animate={{ rotateX: 0, transition: { delay: d(0.35), duration: d(0.7), ease: 'easeOut' } }} style={{ backfaceVisibility: 'hidden' }}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-ink/55">
                <span className="h-3 w-3 rounded-full" style={{ background: cat.seal }} />
                {cat.en}
              </span>
              <span className="font-script text-2xl text-ink/40">{cat.fr}</span>
            </div>
          </motion.div>
          {/* middle */}
          <div className="paper relative max-h-[52dvh] overflow-y-auto px-6 py-3 sm:px-9">
            {w.to_name && <p className="mb-1 font-serif text-[19px] italic text-burgundy">Dear {w.to_name},</p>}
            <p className="handwriting whitespace-pre-wrap text-[26px] leading-[1.25] text-ink sm:text-[29px]">{w.body}</p>
            {w.voice_path && (
              <div className="mt-3">
                {audio ? <audio src={audio} controls className="h-10 w-full" /> : <p className="text-[13px] text-ink/50">Loading voice whisper…</p>}
              </div>
            )}
          </div>
          {/* bottom fold */}
          <motion.div className="paper relative origin-top rounded-b-sm px-6 pb-5 pt-3 sm:px-9" initial={{ rotateX: reduced ? 0 : 165 }} animate={{ rotateX: 0, transition: { delay: d(0.6), duration: d(0.7), ease: 'easeOut' } }} style={{ backfaceVisibility: 'hidden' }}>
            <p className="text-right font-script text-2xl text-ink/50">— anonyme</p>
            <div className="mt-3 flex flex-wrap gap-2" aria-label="React to this whisper">
              {REACTIONS.map((r) => (
                <button
                  key={r.k}
                  onClick={() => react(r.k)}
                  disabled={!!reacted && reacted !== r.k}
                  aria-pressed={reacted === r.k}
                  className={`flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors disabled:opacity-40 ${reacted === r.k ? 'border-burgundy bg-burgundy text-ivory' : 'border-ink/25 text-ink/75 hover:border-burgundy/60'}`}
                  title={r.label}
                >
                  <span aria-hidden>{r.glyph}</span>
                  <span className="sr-only">{r.label}</span>
                  <span className="tabular-nums">{counts?.[r.k] ?? 0}</span>
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
        <div className="mt-3 flex items-center justify-between">
          <button onClick={() => step(-1)} className="min-h-[44px] px-3 text-[12px] uppercase tracking-[0.18em] text-ivory/80 hover:text-ivory" aria-label="Previous whisper">
            ← Previous
          </button>
          <button onClick={close} className="min-h-[44px] rounded-sm border border-champagne/60 px-5 text-[12px] uppercase tracking-[0.2em] text-ivory hover:bg-white/5">
            Close
          </button>
          <button onClick={() => step(1)} className="min-h-[44px] px-3 text-[12px] uppercase tracking-[0.18em] text-ivory/80 hover:text-ivory" aria-label="Next whisper">
            Next →
          </button>
        </div>
      </div>
      <Toast message={toast} onDone={() => setToast(null)} />
    </motion.div>
  );
}
