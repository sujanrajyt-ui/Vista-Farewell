// The awards show on the projector, paced like a real award show. The admin page steps it forward;
// this screen shows exactly what the server allows for the current step (unofficial_show_state):
//   0          title card: "The nominees for", the award, the blurb
//   1..n       each nominee gets the whole screen in turn: big photo, name, "Nominee 2 of 4"
//   n+1        all nominees side by side, the sealed envelope: "And the award goes to…"
//   n+2        the envelope opens, the card rises with the name, then the winner alone in the
//              spotlight with light rays, a Winner ribbon and confetti. A drum roll builds while the
//              envelope opens and ends on a cymbal crash as the name appears, then applause (a real
//              recording, public/sounds/reveal.wav; see lib/audio.ts for sources and licences).
// Type: Cinzel capitals for titles and labels (trophy-plaque lettering), Cormorant for names,
// Pinyon Script for the spoken lines. It draws its own velvet stage over the 3D ballroom so the
// text never fights the room behind it.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { api, type UaShowState } from '../lib/api';
import { preloadReveal, revealSound } from '../lib/audio';

type Award = NonNullable<UaShowState['award']>;
type Nominee = NonNullable<UaShowState['nominees']>[number];

const GOLD = '#e2be7a';
const ease = [0.22, 1, 0.36, 1] as const;

/** Gold leaf lettering: a vertical gradient clipped to the text, with a soft drop shadow. */
const goldText: React.CSSProperties = {
  backgroundImage: 'linear-gradient(180deg, #fbefcf 0%, #ecc988 45%, #c8984f 100%)',
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
  filter: 'drop-shadow(0 0.5vh 2.5vh rgba(0,0,0,.55))',
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** Upright screens (phones) get a stacked layout. */
function usePortrait() {
  const q = '(orientation: portrait)';
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const h = () => setOn(m.matches);
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, []);
  return on;
}

const awardLabel = (a: Award) => (a.test ? 'Rehearsal' : `Award ${a.number} of ${a.of}`);

export function UnofficialShow({ award, step }: { award: number | null | undefined; step: number | undefined }) {
  const [state, setState] = useState<UaShowState | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .unofficialShow()
      .then((s) => alive && setState(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [award, step]);

  // load the drum roll clip as soon as the show is on screen, so the reveal never waits for it
  useEffect(() => {
    void preloadReveal();
  }, []);

  const a = state?.award;
  const n = state?.count ?? 0;
  const s = state?.step ?? 0;
  const nominees = state?.nominees ?? [];

  let scene: React.ReactNode = null;
  let key = 'none';
  if (a) {
    if (s === 0 || n === 0) {
      key = `title-${a.id}`;
      scene = <TitleCard award={a} empty={n === 0 && s > 0} />;
    } else if (s <= n) {
      key = `nominee-${a.id}-${s}`;
      scene = nominees[s - 1] ? <NomineeSpot award={a} nominee={nominees[s - 1]!} index={s - 1} count={n} /> : null;
    } else if (s === n + 1) {
      key = `all-${a.id}`;
      scene = <AllNominees award={a} nominees={nominees} />;
    } else {
      key = `winner-${a.id}`;
      scene = <WinnerReveal award={a} nominees={nominees} />;
    }
  }

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* the stage: velvet over the ballroom, a spotlight from above, a vignette at the edges */}
      <div className="absolute inset-0 bg-[#0c0710]/90 backdrop-blur-[6px]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_70%_at_50%_0%,rgba(226,190,122,.14),transparent_70%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,.7))]" />
      <Frame />
      <AnimatePresence mode="wait">
        {scene && (
          <motion.div
            key={key}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.7 } }}
            exit={{ opacity: 0, transition: { duration: 0.45 } }}
          >
            {scene}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- pieces ---------- */

/** A fine double gold border, inset from the screen edge, like a theatre programme. */
function Frame() {
  return (
    <div className="pointer-events-none absolute inset-[2.2vmin] rounded-[0.4vmin] border border-[#e2be7a]/35">
      <div className="absolute inset-[0.8vmin] rounded-[0.3vmin] border border-[#e2be7a]/15" />
    </div>
  );
}

/** Small spaced capitals between two fading gold rules. */
function Eyebrow({ children, size = 'max(11px,min(1.1vw,2vh))' }: { children: React.ReactNode; size?: string }) {
  return (
    <div className="flex items-center justify-center gap-[1.8vmin]">
      <span className="h-px w-[7vmin] bg-gradient-to-r from-transparent to-[#e2be7a]/70" />
      <span className="font-caps font-medium uppercase tracking-[0.42em] text-[#e2be7a]" style={{ fontSize: size }}>
        {children}
      </span>
      <span className="h-px w-[7vmin] bg-gradient-to-l from-transparent to-[#e2be7a]/70" />
    </div>
  );
}

function Divider() {
  return (
    <div className="flex items-center justify-center gap-[1.4vmin] text-[#e2be7a]/80">
      <span className="h-px w-[14vmin] bg-gradient-to-r from-transparent to-current" />
      <span className="block h-[1vmin] w-[1vmin] rotate-45 border border-current" />
      <span className="h-px w-[14vmin] bg-gradient-to-l from-transparent to-current" />
    </div>
  );
}

/** The award at the top of the nominee screens. */
function AwardHeader({ award }: { award: Award }) {
  return (
    <div className="absolute inset-x-0 top-[6.5vh] text-center">
      <Eyebrow size="max(10px,min(0.95vw,1.7vh))">{awardLabel(award)}</Eyebrow>
      <p className="mx-auto mt-[1.2vh] max-w-[80vw] font-caps text-[max(15px,min(2.3vw,4.1vh))] font-semibold uppercase leading-tight tracking-[0.08em]" style={goldText}>
        {award.title}
      </p>
    </div>
  );
}

/** A portrait: the yearbook photo, or a monogram on plum when there is none. */
function Portrait({ nominee, glow, zoom }: { nominee: Nominee; glow?: boolean; zoom?: boolean }) {
  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-[0.6vmin] bg-[#160c15]"
      style={{
        containerType: 'inline-size',
        boxShadow: glow
          ? `0 0 0 0.4vmin ${GOLD}, 0 0 0 1.1vmin rgba(226,190,122,.2), 0 0 8vmin rgba(226,190,122,.45), 0 3vmin 8vmin rgba(0,0,0,.7)`
          : `0 0 0 0.2vmin rgba(226,190,122,.7), 0 0 0 0.9vmin rgba(226,190,122,.12), 0 3vmin 7vmin rgba(0,0,0,.65)`,
      }}
    >
      <motion.div
        className="absolute inset-0"
        initial={{ scale: zoom ? 1.12 : 1 }}
        animate={{ scale: 1, transition: { duration: 7, ease: 'easeOut' } }}
      >
        {nominee.photo ? (
          <img src={nominee.photo} alt="" className="h-full w-full object-cover object-[50%_28%]" />
        ) : (
          <div className="grid h-full w-full place-items-center bg-[radial-gradient(circle_at_50%_35%,#5b2140,#24101f_75%)]">
            <div className="grid aspect-square w-[62%] place-items-center rounded-full border border-[#e2be7a]/45">
              <span className="font-caps font-medium leading-none tracking-[0.06em]" style={{ ...goldText, fontSize: '22cqw' }}>
                {initials(nominee.name)}
              </span>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}

/** The sealed golden envelope. `open` lifts the flap and raises the card with the winner's name. */
function Envelope({ open, name, width, label = true, nameDelay = 1.6 }: { open: boolean; name?: string; width: string; label?: boolean; nameDelay?: number }) {
  const [flapBack, setFlapBack] = useState(false);
  useEffect(() => {
    if (!open) return setFlapBack(false);
    const t = setTimeout(() => setFlapBack(true), 450);
    return () => clearTimeout(t);
  }, [open]);

  return (
    <div className="relative mx-auto" style={{ width, aspectRatio: '1.6', perspective: '1400px', containerType: 'inline-size' }}>
      {/* back of the envelope */}
      <div className="absolute inset-0 rounded-[0.6vmin]" style={{ background: 'linear-gradient(160deg,#b8914f,#8a6a36)', boxShadow: '0 3vmin 7vmin rgba(0,0,0,.6)' }} />
      {/* the card inside */}
      <motion.div
        className="absolute inset-x-[6%] bottom-[6%] grid h-[88%] place-items-center rounded-[0.4vmin] bg-[#f8f1e3] px-[4%] text-center"
        style={{ zIndex: 2, boxShadow: '0 1vmin 3vmin rgba(0,0,0,.35)' }}
        initial={{ y: 0 }}
        animate={{ y: open ? '-62%' : 0, transition: { duration: 1.1, delay: open ? 0.75 : 0, ease } }}
      >
        <div className="pb-[38%]">
          <p className="font-caps font-medium uppercase tracking-[0.35em] text-[#9a7840]" style={{ fontSize: '2.6cqw' }}>
            The winner is
          </p>
          {name && (
            <motion.p
              className="mt-[1.5cqw] font-serif font-semibold leading-tight text-[#2a1a14]"
              style={{ fontSize: '7.5cqw' }}
              initial={{ opacity: 0 }}
              animate={{ opacity: open ? 1 : 0, scale: open ? [0.9, 1.06, 1] : 0.9, transition: { duration: 0.45, delay: open ? nameDelay : 0 } }}
            >
              {name}
            </motion.p>
          )}
        </div>
      </motion.div>
      {/* front pocket */}
      <div
        className="absolute inset-0 rounded-[0.6vmin]"
        style={{ zIndex: 3, background: 'linear-gradient(180deg,#e7c787,#c9a35e)', clipPath: 'polygon(0 0, 50% 52%, 100% 0, 100% 100%, 0 100%)' }}
      />
      {label && (
        <div className="absolute inset-x-[8%] bottom-[10%] text-center font-caps font-semibold tracking-[0.3em] text-[#6e5228]/80" style={{ zIndex: 3, fontSize: '3cqw' }}>
          THE LAST WALTZ
        </div>
      )}
      {/* the flap with its wax seal */}
      <motion.div
        className="absolute inset-x-0 top-0 h-[56%]"
        style={{ zIndex: flapBack ? 1 : 4, transformOrigin: 'top center', transformStyle: 'preserve-3d' }}
        animate={{ rotateX: open ? 178 : 0 }}
        transition={{ duration: 0.9, ease }}
      >
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,#d9b46f,#b48c4a)', clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }} />
        <motion.div
          className="absolute left-1/2 top-full grid aspect-square w-[15%] -translate-x-1/2 -translate-y-[60%] place-items-center rounded-full"
          style={{ background: 'radial-gradient(circle at 35% 30%, #9b2a3a, #5e1420)', boxShadow: '0 0.5vmin 1.5vmin rgba(0,0,0,.45)' }}
          animate={{ opacity: open ? 0 : 1 }}
          transition={{ duration: 0.25 }}
        >
          <span className="font-caps font-semibold text-[#f0d9a8]/90" style={{ fontSize: '4cqw' }}>
            LW
          </span>
        </motion.div>
      </motion.div>
    </div>
  );
}

/* ---------- scenes ---------- */

function TitleCard({ award, empty }: { award: Award; empty?: boolean }) {
  const item = (i: number) => ({
    initial: { opacity: 0, y: 24 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.9, delay: 0.15 + i * 0.2, ease } },
  });
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[8vw] text-center">
      <motion.div {...item(0)}>
        <Eyebrow>{awardLabel(award)}</Eyebrow>
      </motion.div>
      <motion.p {...item(1)} className="mt-[6vh] font-script text-[max(26px,min(4vw,7vh))] leading-none text-[#ecd3a0]">
        The nominees for
      </motion.p>
      <motion.h1
        {...item(2)}
        className="mt-[3vh] max-w-[84vw] font-caps text-[max(29px,min(4.6vw,8.4vh))] font-semibold uppercase leading-[1.12] tracking-[0.06em]"
        style={goldText}
      >
        {award.title}
      </motion.h1>
      <motion.div {...item(3)} className="mt-[4vh]">
        <Divider />
      </motion.div>
      <motion.p {...item(4)} className="mt-[3.5vh] max-w-[54vw] font-serif text-[max(13px,min(2.1vw,3.8vh))] italic leading-snug text-ivory/80">
        {empty ? 'No nominations for this one yet.' : award.blurb}
      </motion.p>
    </div>
  );
}

function NomineeSpot({ award, nominee, index, count }: { award: Award; nominee: Nominee; index: number; count: number }) {
  const portrait = usePortrait();
  // phones: a square picture; wide screens: the tall 4:5 portrait
  const frame = portrait ? { width: 'min(80vw,44vh)', height: 'min(80vw,44vh)' } : { height: 'min(66vh,47.5vw)', aspectRatio: '4 / 5' };
  return (
    <div className="absolute inset-0">
      <AwardHeader award={award} />
      <div className={`absolute inset-x-[8vw] bottom-[13vh] top-[21vh] flex items-center justify-center ${portrait ? 'flex-col gap-[4vh]' : 'gap-[5vw]'}`}>
        {/* the portrait slides in with a slow push-in */}
        <motion.div
          className="shrink-0"
          style={frame}
          initial={portrait ? { opacity: 0, y: '4vh' } : { opacity: 0, x: '-6vw' }}
          animate={{ opacity: 1, x: 0, y: 0, transition: { duration: 1, ease } }}
        >
          <Portrait nominee={nominee} zoom />
        </motion.div>
        {/* the name, big */}
        <div className={`min-w-0 ${portrait ? 'max-w-[86vw] text-center' : 'max-w-[40vw] text-left'}`}>
          <motion.p
            className="font-caps text-[max(11px,min(1.25vw,2.2vh))] font-medium uppercase tracking-[0.42em] text-[#e2be7a]"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.7, delay: 0.45, ease } }}
          >
            Nominee {index + 1} of {count}
          </motion.p>
          <motion.span
            className={`mt-[2.6vh] block h-[0.25vmin] ${portrait ? 'mx-auto origin-center bg-gradient-to-r from-transparent via-[#e2be7a] to-transparent' : 'origin-left bg-gradient-to-r from-[#e2be7a] to-transparent'}`}
            style={{ width: portrait ? '40vw' : '14vw', minHeight: 1 }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1, transition: { duration: 0.9, delay: 0.6, ease } }}
          />
          <motion.h2
            className="mt-[2.2vh] font-serif text-[max(41px,min(6.4vw,11.5vh))] font-semibold leading-[0.98] text-[#fbf3e4]"
            style={{ textShadow: '0 0.6vh 4vh rgba(0,0,0,.6)' }}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 1, delay: 0.75, ease } }}
          >
            {nominee.name}
          </motion.h2>
        </div>
      </div>
      <Progress index={index} count={count} />
    </div>
  );
}

/** Dots along the bottom: which nominee of how many. */
function Progress({ index, count }: { index: number; count: number }) {
  return (
    <div className="absolute inset-x-0 bottom-[6.5vh] flex justify-center gap-[1.4vmin]">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="h-[0.9vmin] rounded-full transition-all duration-700"
          style={{ width: i === index ? '4vmin' : '0.9vmin', background: i <= index ? GOLD : 'rgba(226,190,122,.25)' }}
        />
      ))}
    </div>
  );
}

function AllNominees({ award, nominees }: { award: Award; nominees: Nominee[] }) {
  const portrait = usePortrait();
  const n = nominees.length;
  const tileW = portrait ? 'min(38vw,21vh)' : n > 3 ? 'min(18vw,33vh)' : 'min(22vw,39vh)';
  return (
    <div className="absolute inset-0">
      <AwardHeader award={award} />
      <div className="absolute inset-x-[5vw] top-[21vh] flex flex-wrap justify-center" style={{ columnGap: portrait ? '6vw' : n > 3 ? '2.4vw' : '3.4vw', rowGap: '3vh' }}>
        {nominees.map((nm, i) => (
          <motion.div
            key={nm.name + i}
            style={{ width: tileW }}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.8, delay: 0.15 + i * 0.15, ease } }}
          >
            <div className={`${portrait ? 'aspect-square' : 'aspect-[4/5]'} w-full`}>
              <Portrait nominee={nm} />
            </div>
            <p className="mt-[2vh] truncate text-center font-serif text-[max(13px,min(2vw,3.6vh))] font-semibold text-[#fbf3e4]">{nm.name}</p>
          </motion.div>
        ))}
      </div>
      <div className="absolute inset-x-0 bottom-[6.5vh] flex flex-col items-center gap-[2.4vh]">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: [0, -6, 0], transition: { opacity: { duration: 0.8, delay: 0.9 }, y: { duration: 3, repeat: Infinity, ease: 'easeInOut' } } }}
        >
          <Envelope open={false} width={portrait ? 'min(26vw,11vh)' : 'min(10vw,17vh)'} label={false} />
        </motion.div>
        <motion.p
          className="font-script text-[max(22px,min(3.4vw,6vh))] leading-none text-[#ecd3a0]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 1, delay: 1.3 } }}
        >
          And the award goes to…
        </motion.p>
      </div>
    </div>
  );
}

/** Seconds of drum roll before the crash and the name. */
const ROLL = 3.2;

function WinnerReveal({ award, nominees }: { award: Award; nominees: Nominee[] }) {
  const portrait = usePortrait();
  const winner = nominees.find((x) => x.winner) ?? nominees[0];
  const [phase, setPhase] = useState<'envelope' | 'open' | 'winner'>('envelope');
  useEffect(() => {
    // the drum roll runs ROLL seconds; the envelope opens at 0.7 s and the name lands on the crash
    const started = performance.now();
    const stop = revealSound(ROLL);
    const a = setTimeout(() => setPhase('open'), 700);
    const b = setTimeout(() => setPhase('winner'), (ROLL + 1.5) * 1000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
      // stepping back before the crash silences the roll; after it, the applause plays out
      if (performance.now() - started < ROLL * 1000) stop();
    };
  }, []);
  if (!winner) return null;

  return (
    <div className="absolute inset-0">
      <AnimatePresence mode="wait">
        {phase !== 'winner' ? (
          <motion.div
            key="envelope"
            className="absolute inset-0 flex flex-col items-center justify-center"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.6, ease } }}
            exit={{ opacity: 0, scale: 1.08, transition: { duration: 0.5 } }}
          >
            <p className="mb-[17vh] font-script text-[max(23px,min(3.6vw,6.4vh))] leading-none text-[#ecd3a0]">And the award goes to…</p>
            <Envelope open={phase === 'open'} name={winner.name} width={portrait ? 'min(84vw,52vh)' : 'min(36vw,52vh)'} nameDelay={ROLL + 0.06 - 0.7} />
          </motion.div>
        ) : (
          <motion.div key="winner" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.6 } }}>
            <WinnerScreen award={award} winner={winner} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function WinnerScreen({ award, winner }: { award: Award; winner: Nominee }) {
  const portrait = usePortrait();
  const frame = portrait ? { width: 'min(76vw,40vh)', height: 'min(76vw,40vh)' } : { height: '46vh', aspectRatio: '4 / 5' };
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
      {/* light rays turning slowly behind the winner */}
      <motion.div
        className="pointer-events-none absolute left-1/2 top-[45%] h-[150vmax] w-[150vmax] -translate-x-1/2 -translate-y-1/2 opacity-60"
        style={{
          background: 'repeating-conic-gradient(from 0deg, rgba(240,217,168,.13) 0deg 6deg, transparent 6deg 18deg)',
          maskImage: 'radial-gradient(circle, black 0%, transparent 45%)',
          WebkitMaskImage: 'radial-gradient(circle, black 0%, transparent 45%)',
        }}
        animate={{ rotate: 360 }}
        transition={{ duration: 90, repeat: Infinity, ease: 'linear' }}
      />
      <div className="pointer-events-none absolute left-1/2 top-[45%] h-[70vmin] w-[70vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,214,140,.32),transparent_65%)]" />

      <motion.div className="relative" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.8, delay: 0.2 } }}>
        <p className="font-caps text-[max(11px,min(0.95vw,1.7vh))] font-medium uppercase tracking-[0.42em] text-[#e2be7a]/85">{awardLabel(award)}</p>
        <p className="mt-[0.8vh] font-caps text-[max(12px,min(1.9vw,3.4vh))] font-semibold uppercase tracking-[0.08em]" style={goldText}>
          {award.title}
        </p>
      </motion.div>

      <motion.div
        className="relative mt-[3.5vh]"
        style={frame}
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 90, damping: 14, delay: 0.1 } }}
      >
        <Portrait nominee={winner} glow zoom />
        {/* centred by a plain wrapper: the animation owns the ribbon's transform */}
        <div className="absolute inset-x-0 -bottom-[2.2vh] flex justify-center">
        <motion.div
          className="whitespace-nowrap"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 200, damping: 14, delay: 0.8 } }}
        >
          <span
            className="inline-block rounded-full py-[1vh] pl-[calc(3vmin+0.4em)] pr-[3vmin] font-caps text-[max(11px,min(1.2vw,2.1vh))] font-bold uppercase tracking-[0.4em] text-[#2a1a10]"
            style={{ background: `linear-gradient(180deg, #f6dfa8, ${GOLD})`, boxShadow: '0 1vh 3vh rgba(0,0,0,.5)' }}
          >
            Winner
          </span>
        </motion.div>
        </div>
      </motion.div>

      <motion.h2
        className="relative mt-[5.5vh] font-serif text-[max(40px,min(6.2vw,11vh))] font-semibold leading-none"
        style={{ ...goldText, filter: 'drop-shadow(0 0 3vh rgba(226,190,122,.4)) drop-shadow(0 0.6vh 2vh rgba(0,0,0,.6))' }}
        initial={{ opacity: 0, y: 20, letterSpacing: '0.1em' }}
        animate={{ opacity: 1, y: 0, letterSpacing: '0.01em', transition: { duration: 1.2, delay: 0.5, ease } }}
      >
        {winner.name}
      </motion.h2>
      {/* no count on screen: the winner is announced, not how many named them */}

      <Confetti />
    </div>
  );
}

/** Gold and blush confetti: one burst, then a gentle drift. */
function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 110 }, (_, i) => ({
        x: Math.random() * 100,
        delay: Math.random() * 1.4,
        dur: 3.5 + Math.random() * 3,
        size: 0.45 + Math.random() * 0.55,
        color: ['#e2be7a', '#f3d9a4', '#d98a94', '#f6efe2', '#c9a66b'][i % 5],
        spin: (Math.random() - 0.5) * 900,
        drift: (Math.random() - 0.5) * 10,
      })),
    [],
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {bits.map((b, i) => (
        <motion.span
          key={i}
          className="absolute top-0 block rounded-[1px]"
          style={{ left: `${b.x}vw`, width: `${b.size}vw`, height: `${b.size * 0.45}vw`, background: b.color }}
          initial={{ y: '-5vh', x: 0, rotate: 0, opacity: 1 }}
          animate={{ y: '105vh', x: `${b.drift}vw`, rotate: b.spin, opacity: [1, 1, 0.7] }}
          transition={{ duration: b.dur, delay: 0.3 + b.delay, ease: 'easeIn' }}
        />
      ))}
    </div>
  );
}
