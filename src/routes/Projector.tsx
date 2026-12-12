// Fullscreen projector display. Everything here is driven by `event_state`
// (organizers control it from /admin). Only approved content is ever shown —
// RLS guarantees that on the server, regardless of this code.
import { AnimatePresence, motion } from 'framer-motion';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { api, live, WHISPER_CATEGORIES, type EventState, type Photo, type Whisper } from '../lib/api';
import { awards, useAwards } from '../lib/awards';
import { store } from '../lib/store';
import { POSES, rigSet, rigTo } from '../world/rig';
import { liveMode } from '../lib/api';
import { BASE } from '../lib/base';
import { unlockAudio } from '../lib/audio';
import { UnofficialShow } from '../components/UnofficialShow';

// Organizer screens get true live updates over websockets.
liveMode.realtime = true;

const WorldCanvas = lazy(() => import('../world/WorldCanvas'));
const ease = [0.22, 1, 0.36, 1] as const;

function useEventState() {
  const [st, setSt] = useState<EventState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const load = () => api.eventState().then(setSt).catch((e) => setErr(String(e?.message ?? e)));
    load();
    const off = live('event_state', load);
    const iv = setInterval(load, 30000); // safety net if a websocket drops
    return () => {
      off();
      clearInterval(iv);
    };
  }, []);
  return { st, err };
}

function useStats() {
  const [s, setS] = useState<{ registered: number; arrived: number } | null>(null);
  useEffect(() => {
    const load = () => api.stats().then(setS).catch(() => {});
    load();
    const off = live('guests', load);
    const iv = setInterval(load, 15000);
    return () => {
      off();
      clearInterval(iv);
    };
  }, []);
  return s;
}

function useApprovedWhispers() {
  const [list, setList] = useState<Whisper[]>([]);
  useEffect(() => {
    const load = () => api.whispers(null, 60).then(setList).catch(() => {});
    load();
    const off = live('whispers', load);
    return off;
  }, []);
  return list;
}

export default function Projector() {
  const { st, err } = useEventState();
  const [audioOk, setAudioOk] = useState(false);
  const mode = st?.projector_mode ?? 'ambient';

  // the 3D ballroom is the stage for every projector mode
  useEffect(() => {
    store.set({ scene: 'ballroom', quality: 'high', lite: false, reducedMotion: false });
    rigSet({ pos: [0, 4.2, 16], target: [0, 3.6, -14], fov: 44 });
    awards.load();
    return awards.watch();
  }, []);
  useEffect(() => {
    if (st?.current_poll_id) awards.set({ active: st.current_poll_id });
  }, [st?.current_poll_id]);
  useEffect(() => {
    if (mode === 'reveal') rigTo({ pos: [0, 3.2, 4], target: [0, 3.0, -16], fov: 40 }, 4, 'power2.inOut');
    else if (mode === 'final_waltz') rigTo({ pos: [0, 2.2, 10], target: [0, 5.5, -10], fov: 50 }, 6, 'power1.inOut');
    else rigTo({ pos: [0, 4.2, 16], target: [0, 3.6, -14], fov: 44 }, 3, 'power2.inOut');
  }, [mode]);

  return (
    <div className="grain fixed inset-0 cursor-none overflow-hidden bg-midnight text-ivory" onClick={() => { setAudioOk(true); unlockAudio(); }}>
      <Suspense fallback={null}>
        <WorldCanvas />
      </Suspense>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(5,6,10,0.65))]" />
      {err && <p className="absolute bottom-4 left-4 text-sm text-ivory/50">Projector offline: {err}</p>}
      <AnimatePresence mode="wait">
        <motion.div key={mode} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 1.2 } }} exit={{ opacity: 0, transition: { duration: 0.8 } }}>
          {mode === 'ambient' && <Ambient />}
          {mode === 'whispers' && <WhisperWall />}
          {(mode === 'awards' || mode === 'reveal') && <AwardsStage reveal={mode === 'reveal'} />}
          {mode === 'announcement' && <Announcement id={st?.current_announcement_id ?? null} />}
          {mode === 'gallery' && <GalleryWall />}
          {mode === 'jukebox' && <Ambient subtitle="Requests are open — scan the QR to add a song." />}
          {mode === 'final_waltz' && <FinalWaltz musicUrl={st?.final_waltz_music_url ?? null} audioOk={audioOk} />}
          {mode === 'unofficial' && <UnofficialShow award={st?.unofficial_award} step={st?.unofficial_step} />}
        </motion.div>
      </AnimatePresence>
      {mode !== 'unofficial' && <Corner />}
      {mode === 'unofficial' && !audioOk && <p className="absolute bottom-6 left-8 z-10 font-sans text-xs uppercase tracking-[0.3em] text-ivory/40">Click once to allow sound</p>}
    </div>
  );
}

function Corner() {
  const s = useStats();
  return (
    <div className="absolute bottom-8 right-10 text-right">
      <p className="font-display text-[15px] tracking-[0.3em] text-ivory/80">THE LAST WALTZ</p>
      {s && <p className="mt-1 font-serif text-xl italic text-champagne">{s.arrived} guests in the ballroom</p>}
    </div>
  );
}

function Ambient({ subtitle }: { subtitle?: string }) {
  const site = (import.meta.env.VITE_SITE_URL as string) || location.origin + BASE.replace(/\/$/, '');
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <p className="font-sans text-sm uppercase tracking-[0.5em] text-champagne">Prom in Paris</p>
      <h1 className="mt-4 font-display text-[8vw] font-normal leading-none tracking-[0.08em]" style={{ textShadow: '0 10px 60px rgba(0,0,0,.7)' }}>
        THE LAST WALTZ
      </h1>
      <p className="mt-6 font-serif text-[2.2vw] italic text-ivory/85">{subtitle ?? 'A night of elegance. A lifetime of memories.'}</p>
      <p className="mt-10 font-sans text-[1vw] uppercase tracking-[0.3em] text-ivory/60">{site.replace(/^https?:\/\//, '')}</p>
    </div>
  );
}

/** The special wall: approved whispers drift in one at a time, large and readable from the back of the hall. */
function WhisperWall() {
  const list = useApprovedWhispers();
  const pool = useMemo(() => {
    const flagged = list.filter((w) => (w as any).on_projector);
    return flagged.length ? flagged : list;
  }, [list]);
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => x + 1), 9000);
    return () => clearInterval(t);
  }, []);
  if (!pool.length) return <Ambient subtitle="The Whisper Wall is listening…" />;
  const w = pool[i % pool.length];
  const cat = WHISPER_CATEGORIES.find((c) => c.id === w.category)!;
  return (
    <div className="flex h-full items-center justify-center px-[10vw]">
      <AnimatePresence mode="wait">
        <motion.figure key={w.id} initial={{ opacity: 0, y: 30, rotate: -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0, transition: { duration: 1.4, ease } }} exit={{ opacity: 0, y: -20, transition: { duration: 0.9 } }} className="paper max-w-[62vw] px-[4vw] py-[3.5vw]">
          <p className="flex items-center gap-3 font-sans text-[0.9vw] uppercase tracking-[0.3em] text-ink/60">
            <span className="h-[1vw] w-[1vw] rounded-full" style={{ background: cat.seal }} />
            {cat.en} · {cat.fr}
          </p>
          <blockquote className="handwriting mt-[1.5vw] text-[3.2vw] leading-[1.15] text-ink">{w.body}</blockquote>
          <figcaption className="mt-[1.5vw] text-right font-script text-[2.4vw] text-ink/50">— anonyme</figcaption>
        </motion.figure>
      </AnimatePresence>
    </div>
  );
}

function AwardsStage({ reveal }: { reveal: boolean }) {
  const { polls, nominees, active, tallies } = useAwards((s) => s);
  const poll = polls.find((p) => p.id === active);
  const list = nominees.filter((n) => n.poll_id === active);
  const winner = list.find((n) => n.id === poll?.winner_id);
  const [phase, setPhase] = useState<'drum' | 'name'>('drum');
  useEffect(() => {
    if (!reveal) return;
    setPhase('drum');
    const t = setTimeout(() => setPhase('name'), 5200); // spotlights sweep, then the name
    return () => clearTimeout(t);
  }, [reveal, poll?.winner_id]);
  if (!poll) return <Ambient subtitle="The awards begin shortly." />;
  const total = list.reduce((a, n) => a + (tallies[n.id] ?? 0), 0);
  return (
    <div className="flex h-full flex-col items-center justify-start pt-[7vh] text-center">
      <p className="font-sans text-[1vw] uppercase tracking-[0.5em] text-champagne">The Grand Ball Awards</p>
      <h2 className="mt-2 font-display text-[5vw] leading-none" style={{ textShadow: '0 8px 40px rgba(0,0,0,.8)' }}>
        {poll.title}
      </h2>
      {poll.subtitle && <p className="mt-2 font-serif text-[1.8vw] italic text-ivory/80">{poll.subtitle}</p>}
      {reveal ? (
        <div className="mt-auto mb-[16vh]">
          <AnimatePresence mode="wait">
            {phase === 'drum' || !winner ? (
              <motion.p key="d" initial={{ opacity: 0 }} animate={{ opacity: [0.4, 1, 0.4], transition: { repeat: Infinity, duration: 1.6 } }} exit={{ opacity: 0 }} className="font-serif text-[3vw] italic">
                And the winner is…
              </motion.p>
            ) : (
              <motion.div key="n" initial={{ opacity: 0, scale: 0.85, letterSpacing: '0.5em' }} animate={{ opacity: 1, scale: 1, letterSpacing: '0.04em', transition: { duration: 1.8, ease } }}>
                <p className="font-display text-[7vw] italic leading-none text-champagne" style={{ textShadow: '0 0 60px rgba(201,166,107,.45)' }}>
                  {winner.name}
                </p>
                {winner.caption && <p className="mt-3 font-serif text-[1.8vw] italic text-ivory/85">{winner.caption}</p>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ) : (
        <div className="mt-auto mb-[14vh] grid w-[70vw] gap-[1.2vh]">
          {list.map((n) => {
            const pct = poll.show_live_results && total ? Math.round(((tallies[n.id] ?? 0) / total) * 100) : null;
            return (
              <div key={n.id} className="relative overflow-hidden border border-champagne/40 bg-black/40 px-[2vw] py-[1.2vh] text-left backdrop-blur-sm">
                {pct !== null && <motion.div className="absolute inset-y-0 left-0 bg-champagne/25" animate={{ width: `${pct}%` }} transition={{ duration: 1.2 }} />}
                <div className="relative flex items-baseline justify-between">
                  <span className="font-serif text-[2vw]">{n.name}</span>
                  {pct !== null && <span className="font-sans text-[1.3vw] tabular-nums text-champagne">{pct}%</span>}
                </div>
              </div>
            );
          })}
          {poll.status === 'open' && <p className="mt-2 font-sans text-[1vw] uppercase tracking-[0.3em] text-ivory/70">Voting is open — on your phone, in the Grand Ballroom</p>}
        </div>
      )}
    </div>
  );
}

function Announcement({ id }: { id: string | null }) {
  const [a, setA] = useState<{ title: string; body: string | null } | null>(null);
  useEffect(() => {
    api.announcements().then((l) => setA(l.find((x) => x.id === id) ?? l[0] ?? null)).catch(() => setA(null));
  }, [id]);
  if (!a) return <Ambient />;
  return (
    <div className="flex h-full flex-col items-center justify-center px-[12vw] text-center">
      <p className="font-sans text-[1vw] uppercase tracking-[0.5em] text-champagne">Annonce</p>
      <h2 className="mt-4 font-display text-[5.5vw] leading-tight">{a.title}</h2>
      {a.body && <p className="mt-6 max-w-[60vw] font-serif text-[2.2vw] italic text-ivory/85">{a.body}</p>}
    </div>
  );
}

function GalleryWall() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [i, setI] = useState(0);
  useEffect(() => {
    api.photos().then(setPhotos).catch(() => {});
    const t = setInterval(() => setI((x) => x + 1), 7000);
    return () => clearInterval(t);
  }, []);
  if (!photos.length) return <Ambient subtitle="Share your photographs in Fragments of Forever." />;
  const p = photos[i % photos.length];
  return (
    <div className="flex h-full items-center justify-center">
      <AnimatePresence mode="wait">
        <motion.figure key={p.id} initial={{ opacity: 0, rotate: -3, scale: 0.95 }} animate={{ opacity: 1, rotate: (i % 2 ? 1.5 : -1.5), scale: 1, transition: { duration: 1.2 } }} exit={{ opacity: 0 }} className="bg-[#f6f0e3] p-[1.2vw] pb-[4vw] shadow-2xl">
          <img src={p.url} alt={p.caption ?? 'Memory'} className="max-h-[66vh] max-w-[60vw] object-contain" />
          {p.caption && <figcaption className="handwriting mt-[1vw] text-center text-[2vw] text-ink">{p.caption}</figcaption>}
        </motion.figure>
      </AnimatePresence>
    </div>
  );
}

/** The finale: lights fall, whispers rise as golden script, photographs drift across the ballroom, the closing words. */
function FinalWaltz({ musicUrl, audioOk }: { musicUrl: string | null; audioOk: boolean }) {
  const whispers = useApprovedWhispers();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [act, setAct] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    api.photos().then(setPhotos).catch(() => {});
    // choreography: 0 dim → 1 memories → 2 whispers → 3 closing words
    const ts = [setTimeout(() => setAct(1), 4000), setTimeout(() => setAct(2), 22000), setTimeout(() => setAct(3), 44000)];
    return () => ts.forEach(clearTimeout);
  }, []);
  useEffect(() => {
    if (audioOk && musicUrl && audio.current) audio.current.play().catch(() => {});
  }, [audioOk, musicUrl]);
  const lines = ['WE CAME HERE AS STRANGERS.', 'WE LEAVE AS MEMORIES.', 'THE LAST WALTZ.', 'PROM IN PARIS.'];
  return (
    <div className="absolute inset-0">
      {musicUrl && <audio ref={audio} src={musicUrl} loop={false} preload="auto" />}
      <motion.div className="absolute inset-0 bg-black" initial={{ opacity: 0 }} animate={{ opacity: 0.55, transition: { duration: 4 } }} />
      {act >= 1 &&
        photos.slice(0, 14).map((p, k) => (
          <motion.img
            key={p.id}
            src={p.url}
            alt=""
            className="absolute w-[14vw] bg-[#f6f0e3] p-[0.5vw] pb-[1.6vw] shadow-2xl"
            style={{ left: `${(k * 37) % 86}vw`, top: `${10 + ((k * 53) % 60)}vh` }}
            initial={{ opacity: 0, y: 60, rotate: (k % 2 ? 6 : -6) }}
            animate={{ opacity: [0, 0.95, 0.95, 0], y: [60, 0, -20, -60], transition: { duration: 14, delay: k * 1.3, ease: 'easeInOut' } }}
          />
        ))}
      {act >= 2 &&
        whispers.slice(0, 10).map((w, k) => (
          <motion.p
            key={w.id}
            className="handwriting absolute max-w-[40vw] text-[2.4vw] leading-tight text-champagne"
            style={{ left: `${8 + ((k * 41) % 60)}vw`, top: `${70 - ((k * 29) % 55)}vh`, textShadow: '0 0 24px rgba(201,166,107,.55)' }}
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: [0, 1, 1, 0], y: [40, 0, -30, -90], transition: { duration: 12, delay: k * 1.8 } }}
          >
            {w.body.length > 120 ? w.body.slice(0, 118) + '…' : w.body}
          </motion.p>
        ))}
      {act >= 3 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {lines.map((l, k) => (
            <motion.p
              key={l}
              className={`font-display ${k < 2 ? 'text-[4vw]' : 'text-[3vw] text-champagne'} leading-[1.3] tracking-[0.12em]`}
              initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { delay: k * 2.6, duration: 2.2, ease } }}
            >
              {l}
            </motion.p>
          ))}
        </div>
      )}
      {musicUrl && !audioOk && <p className="absolute bottom-8 left-10 font-sans text-xs uppercase tracking-[0.3em] text-ivory/40">Click once to allow music</p>}
    </div>
  );
}

export { POSES };
