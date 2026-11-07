// THE WHISPER WALL: a full-screen wall of handwritten sticky notes.
// 2D DOM rather than hundreds of 3D meshes: every note is placed once by a deterministic
// layout and the whole board pans/zooms with a single CSS transform, so even hundreds of
// notes stay smooth on phones. Every note on the wall is a real approved whisper; the
// database never returns anything else.
import { motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { api, friendly, WHISPER_CATEGORIES, type ReactionKind, type Whisper, type WhisperCategory } from '../../lib/api';

export const catOf = (id: WhisperCategory) => WHISPER_CATEGORIES.find((c) => c.id === id) ?? WHISPER_CATEGORIES[5];

/** Deterministic hash → [0,1): a note always sits in the same place with the same tilt. */
export function rand(seed: string, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// Five different hands. `k` evens out how large each font looks at the same px size.
export const HANDS = [
  { font: "'Caveat', cursive", k: 1 },
  { font: "'Shadows Into Light', cursive", k: 0.86 },
  { font: "'Reenie Beanie', cursive", k: 1.18 },
  { font: "'Kalam', cursive", k: 0.8 },
  { font: "'Nanum Pen Script', cursive", k: 1.16 },
];
export const handOf = (id: string) => HANDS[Math.floor(rand(id, 11) * HANDS.length)];

export const PAPER_GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='1.05' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.35 0 0 0 0 0.25 0 0 0 0 0.15 0 0 0 0.10 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const CELL = 250;

interface Placed {
  key: string;
  note: Whisper | null; // null = the empty space that invites a new whisper (not a confession)
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  fix: 'pin-red' | 'pin-brass' | 'tape';
}

/** Brick-like rows with jitter, tilt and size from message length: organic, never a grid. */
function layout(list: Whisper[], vw: number, vh: number) {
  const items = list.length + 1; // + one empty space for the next whisper
  const aspect = Math.max(0.45, Math.min(2.2, vw / vh));
  const cols = Math.max(1, Math.round(Math.sqrt(items * aspect * 1.2)));
  const rows = Math.max(1, Math.ceil(items / cols));
  const slots = cols * rows;
  const centre = (i: number) => Math.hypot((i % cols) - (cols - 1) / 2, (Math.floor(i / cols) - (rows - 1) / 2) * 1.15);
  const order = Array.from({ length: slots }, (_, i) => i).sort((a, b) => centre(a) - centre(b) || a - b);
  // featured notes take the very centre, the invitation sits beside them, the newest around them
  const featured = list.filter((w) => w.featured);
  const rest = list.filter((w) => !w.featured);
  const queue: (Whisper | null)[] = [...featured.slice(0, 2), null, ...featured.slice(2), ...rest];
  const out: Placed[] = [];
  queue.forEach((note, i) => {
    const slot = order[i];
    const seed = note?.id ?? 'invite';
    const c = slot % cols;
    const r = Math.floor(slot / cols);
    const len = note?.body.length ?? 30;
    const w = Math.round(158 + Math.min(70, len * 0.24) + (note?.featured ? 28 : 0) + (rand(seed, 3) - 0.5) * 22);
    const h = Math.round(w * (0.9 + rand(seed, 4) * 0.2));
    out.push({
      key: seed,
      note,
      x: c * CELL + (r % 2) * CELL * 0.38 + (rand(seed, 1) - 0.5) * 64,
      y: r * CELL * 0.92 + (rand(seed, 2) - 0.5) * 48,
      w,
      h,
      rot: note ? (rand(seed, 6) - 0.5) * 12 : -2,
      fix: (['pin-red', 'pin-brass', 'tape'] as const)[Math.floor(rand(seed, 8) * 3)],
    });
  });
  const pad = 70;
  const minX = Math.min(...out.map((p) => p.x)) - pad;
  const minY = Math.min(...out.map((p) => p.y)) - pad;
  out.forEach((p) => {
    p.x -= minX;
    p.y -= minY;
  });
  return {
    notes: out,
    width: Math.max(...out.map((p) => p.x + p.w)) + pad,
    height: Math.max(...out.map((p) => p.y + p.h)) + pad,
  };
}

export function Fixing({ kind }: { kind: Placed['fix'] }) {
  if (kind === 'tape')
    return (
      <span
        aria-hidden
        className="absolute -top-3 left-1/2 h-6 w-16 -translate-x-1/2 rotate-[-4deg]"
        style={{ background: 'linear-gradient(180deg, rgba(255,250,235,.7), rgba(232,222,196,.58))', boxShadow: '0 1px 2px rgba(0,0,0,.22)' }}
      />
    );
  const red = kind === 'pin-red';
  return (
    <span aria-hidden className="absolute -top-2 left-1/2 -translate-x-1/2">
      <span
        className="block h-4 w-4 rounded-full"
        style={{
          background: red ? 'radial-gradient(circle at 35% 30%, #ff9a9a, #a3172b 55%, #5a0b16)' : 'radial-gradient(circle at 35% 30%, #fff1c4, #c9a66b 55%, #6b4f1e)',
          boxShadow: '1px 4px 4px rgba(0,0,0,.45)',
        }}
      />
    </span>
  );
}

function Note({ p, isNew, hidden, onOpen, onWrite, onFocusNote }: { p: Placed; isNew: boolean; hidden: boolean; onOpen: (w: Whisper, el: HTMLElement) => void; onWrite: () => void; onFocusNote: (p: Placed) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const base: CSSProperties = { left: p.x, top: p.y, width: p.w, height: p.h, ['--rot' as string]: `${p.rot}deg` };

  if (!p.note)
    return (
      <button
        onClick={onWrite}
        onFocus={() => onFocusNote(p)}
        className="wall-note wall-invite absolute grid place-items-center rounded-[3px] border-2 border-dashed border-champagne/45 p-4 text-center text-champagne/85 outline-none focus-visible:ring-2 focus-visible:ring-champagne"
        style={base}
      >
        <span>
          <span className="block text-3xl leading-none" aria-hidden>
            +
          </span>
          <span className="mt-2 block font-serif text-[17px] italic leading-snug">This space is waiting for your words.</span>
          <span className="mt-2 block text-[10px] uppercase tracking-[0.22em] opacity-70">Leave a whisper</span>
        </span>
      </button>
    );

  const w = p.note;
  const cat = catOf(w.category);
  const hand = handOf(w.id);
  const len = w.body.length;
  const size = (len < 60 ? 25 : len < 140 ? 21 : 18) * hand.k;
  return (
    <button
      ref={ref}
      onClick={() => ref.current && onOpen(w, ref.current)}
      onFocus={() => onFocusNote(p)}
      className={`wall-note absolute rounded-[3px] p-3.5 pt-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-champagne ${isNew ? 'wall-note-new' : ''}`}
      style={{
        ...base,
        background: `${PAPER_GRAIN}, linear-gradient(${150 + rand(w.id, 9) * 40}deg, rgba(255,255,255,${0.2 + rand(w.id, 10) * 0.25}), rgba(0,0,0,.06) 75%), ${cat.paper}`,
        color: cat.ink,
        visibility: hidden ? 'hidden' : undefined,
      }}
      aria-label={`${cat.en}${w.to_name ? `, to ${w.to_name}` : ''}: ${w.body.slice(0, 90)}`}
    >
      <Fixing kind={p.fix} />
      {w.featured && <span className="absolute -right-2 -top-2.5 rounded-full bg-champagne px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-ink shadow">Featured</span>}
      {w.to_name && <span className="mb-0.5 block truncate font-serif text-[14px] italic opacity-80">Dear {w.to_name},</span>}
      <span
        className="block overflow-hidden whitespace-pre-line break-words leading-[1.12]"
        style={{ fontFamily: hand.font, fontSize: size, maxHeight: p.h - (w.to_name ? 64 : 46), WebkitMaskImage: 'linear-gradient(180deg, #000 76%, transparent)', maskImage: 'linear-gradient(180deg, #000 76%, transparent)' }}
      >
        {w.body || (w.voice_path ? '♪ a voice whisper' : '')}
      </span>
      <span className="absolute bottom-2 left-3.5 text-[9px] uppercase tracking-[0.16em] opacity-55">
        {cat.en}
        {w.voice_path ? ' · ♪' : ''}
      </span>
    </button>
  );
}

export interface WallHandle {
  zoom: (k: number) => void;
}

/** The wall itself: drag or swipe to pan, pinch / wheel to zoom, tap a note to read it. */
export function WhisperWall({
  list,
  hiddenId,
  onOpen,
  onWrite,
  handle,
}: {
  list: Whisper[];
  hiddenId: string | null;
  onOpen: (w: Whisper, rect: DOMRect, rot: number) => void;
  onWrite: () => void;
  handle?: React.MutableRefObject<WallHandle | null>;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const view = useRef({ x: 0, y: 0, s: 1 });
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const phone = size.w < 640;
  // space kept clear for the title bar and the control bar
  const top = phone ? 92 : 104;
  const bottom = phone ? 150 : 110;

  const { notes, width, height } = useMemo(() => layout(list, size.w, size.h - top - bottom), [list, size.w, size.h, top, bottom]);

  // notes approved while you are looking get pinned on in front of you
  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(list.map((w) => w.id));
      return;
    }
    const added = list.filter((w) => !seen.current!.has(w.id)).map((w) => w.id);
    added.forEach((id) => seen.current!.add(id));
    if (added.length) setFresh(new Set(added));
  }, [list]);

  const apply = () => {
    const v = view.current;
    if (board.current) board.current.style.transform = `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.s})`;
    // the wallpaper moves a little with you, so the wall feels physical
    if (viewport.current) viewport.current.style.backgroundPosition = `${v.x * 0.35}px ${v.y * 0.35}px, 0 0`;
  };
  const minScale = () => Math.min(0.55, (size.w - 24) / width, (size.h - top - bottom) / height);
  const clamp = () => {
    const v = view.current;
    v.s = Math.max(minScale(), Math.min(1.8, v.s));
    const bw = width * v.s;
    const bh = height * v.s;
    const availH = size.h - top - bottom;
    v.x = bw <= size.w ? (size.w - bw) / 2 : Math.min(40, Math.max(size.w - bw - 40, v.x));
    v.y = bh <= availH ? top + (availH - bh) / 2 : Math.min(top + 20, Math.max(size.h - bottom - bh - 20, v.y));
  };
  const zoomAt = (ns: number, cx: number, cy: number) => {
    const v = view.current;
    ns = Math.max(minScale(), Math.min(1.8, ns));
    const f = ns / v.s;
    v.x = cx - (cx - v.x) * f;
    v.y = cy - (cy - v.y) * f;
    v.s = ns;
    clamp();
    apply();
  };
  if (handle) handle.current = { zoom: (k) => zoomAt(view.current.s * k, size.w / 2, (size.h - bottom + top) / 2) };

  // start on the middle of the wall with the notes at a readable size
  useLayoutEffect(() => {
    const s = phone ? 0.84 : 1;
    view.current = { s, x: size.w / 2 - (width * s) / 2, y: top + (size.h - top - bottom) / 2 - (height * s) / 2 };
    clamp();
    apply();
  }, [width, height, size.w, size.h]);

  useEffect(() => {
    const r = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);

  // keyboard users: tabbing to an off-screen note brings it into view
  const focusNote = (p: Placed) => {
    const v = view.current;
    const sx = v.x + (p.x + p.w / 2) * v.s;
    const sy = v.y + (p.y + p.h / 2) * v.s;
    if (sx < 0 || sx > size.w || sy < top || sy > size.h - bottom) {
      v.x += size.w / 2 - sx;
      v.y += (top + size.h - bottom) / 2 - sy;
      clamp();
      apply();
    }
  };

  // one finger / mouse pans, two fingers pinch; a tap without movement opens a note
  useEffect(() => {
    const el = viewport.current!;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch: { d: number; mx: number; my: number } | null = null;
    let vel = { x: 0, y: 0 };
    let raf = 0;
    const down = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        moved = 0;
        vel = { x: 0, y: 0 };
      }
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      }
    };
    const move = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY };
      pts.set(e.pointerId, cur);
      const v = view.current;
      if (pts.size === 1) {
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 7) {
          if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
          v.x += dx;
          v.y += dy;
          vel = { x: dx, y: dy };
        }
      } else if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const ns = Math.max(minScale(), Math.min(1.8, v.s * (d / pinch.d)));
        const f = ns / v.s;
        v.x = mx - (pinch.mx - v.x) * f;
        v.y = my - (pinch.my - v.y) * f;
        v.s = ns;
        pinch = { d, mx, my };
        moved = 99;
        vel = { x: 0, y: 0 };
      }
      clamp();
      apply();
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      // a flick keeps gliding for a moment
      if (pts.size === 0 && moved > 7 && (Math.abs(vel.x) > 1 || Math.abs(vel.y) > 1)) {
        const glide = () => {
          vel = { x: vel.x * 0.92, y: vel.y * 0.92 };
          view.current.x += vel.x;
          view.current.y += vel.y;
          clamp();
          apply();
          if (Math.abs(vel.x) > 0.3 || Math.abs(vel.y) > 0.3) raf = requestAnimationFrame(glide);
        };
        raf = requestAnimationFrame(glide);
      }
    };
    const click = (e: MouseEvent) => {
      if (moved > 7) {
        e.stopPropagation();
        e.preventDefault();
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      // pinch-zoom on a trackpad and a mouse wheel zoom; two-finger trackpad scroll pans
      const mouseWheel = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 40 && Number.isInteger(e.deltaY));
      if (e.ctrlKey || mouseWheel) zoomAt(view.current.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
      else {
        view.current.x -= e.deltaX;
        view.current.y -= e.deltaY;
        clamp();
        apply();
      }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true);
      el.removeEventListener('wheel', wheel);
    };
  }, [width, height, size.w, size.h]);

  return (
    <div ref={viewport} className="whisper-wall pointer-events-auto fixed inset-0 cursor-grab overflow-hidden active:cursor-grabbing" style={{ touchAction: 'none' }}>
      <div ref={board} className="absolute left-0 top-0 origin-top-left will-change-transform" style={{ width, height }}>
        {notes.map((p) => (
          <Note
            key={p.key}
            p={p}
            isNew={!!p.note && fresh.has(p.note.id)}
            hidden={!!p.note && p.note.id === hiddenId}
            onOpen={(w, el) => onOpen(w, el.getBoundingClientRect(), p.rot)}
            onWrite={onWrite}
            onFocusNote={focusNote}
          />
        ))}
      </div>
      {/* candle light falling on the wall, and the room's darkness at the edges */}
      <div aria-hidden className="whisper-wall-light pointer-events-none absolute inset-0" />
    </div>
  );
}

const REACTIONS: { k: ReactionKind; glyph: string; label: string }[] = [
  { k: 'heart', glyph: '❤️', label: 'Love' },
  { k: 'tear', glyph: '🥹', label: 'Emotional' },
  { k: 'laugh', glyph: '😂', label: 'Hilarious' },
  { k: 'eyes', glyph: '👀', label: 'Interesting' },
  { k: 'hug', glyph: '🫶', label: 'Wholesome' },
];

/** An opened note: it lifts off the wall, turns toward you and grows to a readable size. */
export function OpenNote({ w, from, rot, onClose, onNext }: { w: Whisper; from: DOMRect; rot: number; onClose: () => void; onNext?: () => void }) {
  const cat = catOf(w.category);
  const hand = handOf(w.id);
  const [counts, setCounts] = useState(w.reactions ?? {});
  const [mine, setMine] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`lw:react:${w.id}`);
    } catch {
      return null;
    }
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [reported, setReported] = useState(false);
  const [confirmReport, setConfirmReport] = useState(false);
  const [audio, setAudio] = useState<string | null>(null);
  const W = Math.min(window.innerWidth - 28, 460);
  const start = { x: from.left + from.width / 2 - window.innerWidth / 2, y: from.top + from.height / 2 - window.innerHeight / 2, s: Math.max(0.2, from.width / W) };
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtn.current?.focus({ preventScroll: true });
    if (w.voice_path) api.voiceUrl(w.voice_path).then(setAudio).catch(() => setAudio(null));
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [w.id]);

  const react = async (k: ReactionKind) => {
    if (mine) return;
    setMine(k);
    setCounts((c) => ({ ...c, [k]: (c[k] ?? 0) + 1 }));
    try {
      localStorage.setItem(`lw:react:${w.id}`, k);
    } catch {
      /* private mode: the reaction still counts */
    }
    try {
      setCounts(await api.react(w.id, k));
    } catch (e) {
      setMsg(friendly(e));
    }
  };
  const report = async () => {
    try {
      await api.reportWhisper(w.id);
      setReported(true);
      setConfirmReport(false);
      setMsg('Thank you. The organizers will look at it.');
    } catch (e) {
      setMsg(friendly(e));
    }
  };
  const len = w.body.length;

  return (
    <motion.div
      className="pointer-events-auto fixed inset-0 z-[65] flex items-center justify-center p-3.5"
      style={{ background: 'radial-gradient(ellipse at center, rgba(10,4,8,.55), rgba(5,2,4,.85))' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={`${cat.en} whisper`}
        onClick={(e) => e.stopPropagation()}
        initial={{ x: start.x, y: start.y, scale: start.s, rotate: rot }}
        animate={{ x: 0, y: 0, scale: 1, rotate: -1.2, transition: { type: 'spring', stiffness: 150, damping: 20, mass: 0.9 } }}
        exit={{ x: start.x, y: start.y, scale: start.s, rotate: rot, transition: { duration: 0.32, ease: [0.4, 0, 0.2, 1] } }}
        className="relative flex max-h-[86dvh] flex-col rounded-[4px] shadow-[0_40px_70px_-25px_rgba(0,0,0,.9),0_2px_4px_rgba(0,0,0,.3)]"
        style={{ width: W, background: `${PAPER_GRAIN}, linear-gradient(160deg, rgba(255,255,255,.42), rgba(0,0,0,.05) 70%), ${cat.paper}`, color: cat.ink }}
      >
        <Fixing kind="pin-red" />
        <button ref={closeBtn} onClick={onClose} className="absolute right-1.5 top-1.5 z-10 grid h-11 w-11 place-items-center rounded-full text-[26px] leading-none opacity-70 hover:bg-black/5 hover:opacity-100" aria-label="Close and put the note back">
          ×
        </button>
        <div className="overflow-y-auto px-6 pb-2 pt-7">
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] opacity-60">{cat.en}</p>
          {w.to_name && <p className="mt-2 font-serif text-[21px] italic">Dear {w.to_name},</p>}
          <p className="mt-2 whitespace-pre-wrap break-words leading-[1.22]" style={{ fontFamily: hand.font, fontSize: (len < 120 ? 32 : len < 300 ? 27 : 24) * hand.k }}>
            {w.body}
          </p>
          {w.voice_path && <div className="mt-3">{audio ? <audio src={audio} controls className="h-10 w-full" /> : <p className="text-[13px] opacity-60">Loading the voice whisper…</p>}</div>}
          <p className="mt-3 text-right font-script text-[26px] opacity-50">— someone, anonymously</p>
        </div>
        <div className="border-t border-black/10 px-5 pb-4 pt-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="React to this whisper">
            {REACTIONS.map((r) => (
              <button
                key={r.k}
                onClick={() => react(r.k)}
                disabled={!!mine && mine !== r.k}
                aria-pressed={mine === r.k}
                title={r.label}
                className={`flex min-h-[42px] items-center gap-1 rounded-full border px-2.5 text-[15px] transition-colors disabled:opacity-35 ${mine === r.k ? 'border-current bg-black/10' : 'border-black/15 hover:border-black/40'}`}
              >
                <span aria-hidden>{r.glyph}</span>
                <span className="text-[11px]">{r.label}</span>
                {(counts[r.k] ?? 0) > 0 && <span className="text-[11px] tabular-nums opacity-70">{counts[r.k]}</span>}
              </button>
            ))}
          </div>
          {msg && (
            <p className="mt-2 text-[13px] opacity-80" role="status">
              {msg}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between gap-3">
            {confirmReport ? (
              <span className="flex flex-wrap items-center gap-2 text-[12px]">
                Report as harmful or unkind?
                <button onClick={report} className="min-h-[36px] rounded-full bg-black/80 px-3 text-[11px] uppercase tracking-wider text-white">
                  Report
                </button>
                <button onClick={() => setConfirmReport(false)} className="min-h-[36px] px-1 text-[11px] uppercase tracking-wider opacity-70">
                  Cancel
                </button>
              </span>
            ) : (
              <button onClick={() => setConfirmReport(true)} disabled={reported} className="min-h-[36px] text-[12px] underline decoration-black/25 underline-offset-4 opacity-55 hover:opacity-100 disabled:no-underline">
                {reported ? 'Reported' : 'Report'}
              </button>
            )}
            {onNext && (
              <button onClick={onNext} className="min-h-[40px] rounded-full border border-black/20 px-4 text-[11px] uppercase tracking-[0.18em] hover:bg-black/5">
                Another whisper →
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
