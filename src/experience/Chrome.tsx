// Navigation that is always obvious: a top bar with breadcrumb/back, a labelled
// Menu drawer listing every destination, and a thumb-reachable tab bar on phones.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LOCATION_NAMES, store, useStore, type Location } from '../lib/store';
import { guestToken } from '../lib/api';
import { needsRegistration, openYearbook } from '../lib/gate';
import { asset } from "../lib/base";
import { startMusic } from './BackgroundMusic';
import { AFTERGLOW } from '../lib/afterglow';

export function Monogram({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <circle cx="24" cy="24" r="22" fill="none" stroke="currentColor" strokeWidth="0.9" />
      <circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" strokeWidth="0.4" />
      <text x="24" y="31" textAnchor="middle" fontFamily="Playfair Display, serif" fontStyle="italic" fontSize="20" fill="currentColor">
        W
      </text>
    </svg>
  );
}

export interface Destination {
  key: string;
  loc?: Location;
  href?: string;
  /** opens The Last Rewind, if the organizers have unlocked it */
  yearbook?: boolean;
  title: string;
  fr: string;
  note: string;
  num: string;
}

/** After the night, the same map reads as a keepsake. */
const AFTER_NOTES: Record<string, Partial<Destination>> = {
  home: { note: 'The street where it all began' },
  entrance: { note: 'Where we gathered, one last time' },
  pass: { title: 'My Keepsake', note: 'Your invitation, kept as a souvenir' },
  guestlist: { title: 'Sign in', fr: 'Sign in', note: 'Enter your email · receive a code' },
  profile: { note: 'Your photo and yearbook tagline' },
  whispers: { note: 'The notes we left each other' },
  ballroom: { note: 'Where we danced the last waltz' },
  hunt: { note: 'How many names do you still remember?' },
  unofficial: { title: 'The Winners', fr: 'The Winners', note: 'Who took home the 2026 awards' },
  wordle: { note: 'The college words, one more time' },
  hidden: { note: 'Ten things still hidden in Paris' },
  bingo: { note: 'The card we filled that day' },
  capsule: { note: 'Sealed · arrives 28 November 2027' },
  passport: { note: 'The stamps you collected' },
};

/** The public map of the evening, in the order a guest experiences it. */
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV'];
export function destinations(registered: boolean): Destination[] {
  const list: (Destination | null)[] = [
    { key: 'home', loc: 'street', title: 'Home', fr: 'Farewell Street', note: 'The street where the invitation waits', num: 'I' },
    { key: 'entrance', loc: 'entrance', title: 'Grand Entrance', fr: 'The Grand Vestibule', note: 'Every door opens from here', num: 'II' },
    registered
      ? { key: 'pass', href: '/pass', title: 'My Invitation', fr: 'Arrival in Paris', note: 'Your QR pass — show it at the door', num: 'III' }
      : AFTERGLOW
        ? { key: 'guestlist', loc: 'guestlist', title: 'Sign in', fr: 'Sign in', note: 'Enter your email · receive a code', num: 'III' }
        : { key: 'guestlist', loc: 'guestlist', title: 'Register', fr: 'Register', note: 'Register in a minute · get your QR pass', num: 'III' },
    registered ? { key: 'profile', href: '/profile', title: 'My Profile', fr: 'My Profile', note: 'Your photo and yearbook tagline · change them', num: 'IV' } : null,
    { key: 'whispers', loc: 'whispers', title: 'The Whisper Wall', fr: 'The Whisper Wall', note: 'Read anonymous notes · leave your own', num: 'IV' },
    { key: 'ballroom', loc: 'ballroom', title: 'The Grand Ball', fr: 'The Grand Ballroom', note: 'Opens on the night · the award show plays here', num: 'V' },
    { key: 'hunt', href: '/batchmate-hunt', title: 'Batchmate Hunt', fr: 'Batchmate Hunt', note: 'Find 10 classmates in 60 seconds · leaderboard', num: 'VII' },
    { key: 'unofficial', href: '/unofficial-awards', title: 'Awards', fr: 'The Awards', note: 'Nominate a batchmate for 11 cheeky awards', num: 'VIII' },
    { key: 'wordle', href: '/wordle', title: 'Farewell Wordle', fr: 'Farewell Wordle', note: 'A college word a day until the farewell', num: 'VIII' },
    { key: 'hidden', href: '/hidden', title: 'Hidden in Paris', fr: 'Hidden in Paris', note: 'Ten things hidden in the street and the hall', num: 'IX' },
    { key: 'bingo', href: '/bingo', title: 'Farewell Bingo', fr: 'Farewell Bingo', note: 'Do it, snap it, tick it · fill all nine to win', num: 'X' },
    { key: 'capsule', href: '/time-capsule', title: 'Time Capsule', fr: 'Time Capsule', note: 'A letter to yourself · arrives 28 Nov 2027', num: 'XI' },
    registered ? { key: 'passport', href: '/passport', title: 'Paris Passport', fr: 'Paris Passport', note: 'Collect stamps · earn your badge', num: 'XII' } : null,
  ];
  return list
    .filter((d): d is Destination => !!d)
    .map((d, i) => ({ ...d, ...(AFTERGLOW ? AFTER_NOTES[d.key] : null), num: ROMAN[i] ?? d.num }));
}

function Icon({ d, className = 'h-5 w-5' }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
const I = {
  back: 'M15 5l-7 7 7 7',
  menu: 'M4 7h16M4 12h16M4 17h10',
  close: 'M6 6l12 12M18 6L6 18',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  letter: 'M3 6h18v12H3zM3 7l9 6 9-6',
  crown: 'M4 18h16M5 16l-1-9 5 4 3-6 3 6 5-4-1 9z',
  ticket: 'M4 7h16v3a2 2 0 000 4v3H4v-3a2 2 0 000-4zM10 7v10',
  soundOn: 'M4 10v4h3l5 4V6L7 10H4zM15.5 8.5a5 5 0 010 7M18 6a8.5 8.5 0 010 12',
  soundOff: 'M4 10v4h3l5 4V6L7 10H4zM16 9l5 6M21 9l-5 6',
  gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
};

/** Top bar: brand + breadcrumb/back on the left, sound/settings/Menu on the right. */
export function TopBar({ scene, onMenu, go }: { scene: Location; onMenu: () => void; go: (l: Location) => void }) {
  const sound = useStore((s) => s.sound);
  // sound is on but the browser has not let the song start yet: the speaker's tap plays it
  const waitingForTap = useStore((s) => s.sound && s.musicPresent && !s.musicStarted);
  // phones: when the song starts, a note says to turn the volume up (a page can't set the phone's volume)
  const musicStarted = useStore((s) => s.musicStarted);
  const [volumeNote, setVolumeNote] = useState(false);
  useEffect(() => {
    if (!musicStarted || window.innerWidth >= 640) return;
    setVolumeNote(true);
    const t = window.setTimeout(() => setVolumeNote(false), 5000);
    return () => clearTimeout(t);
  }, [musicStarted]);
  const [settings, setSettings] = useState(false);
  const atHome = scene === 'street';
  // unregistered guests on Register go back to the street (the hall is behind registration)
  const parent: Location | null = atHome ? null : scene === 'entrance' || (scene === 'guestlist' && needsRegistration('entrance')) ? 'street' : 'entrance';
  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-50 flex items-start justify-between gap-3 px-3 pt-3 sm:px-6 sm:pt-5">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2">
          {parent ? (
            <button
              onClick={() => go(parent)}
              className="flex h-11 items-center gap-1.5 rounded-sm border border-champagne/40 bg-midnight/70 pl-2 pr-3 text-ivory backdrop-blur-sm transition-colors hover:border-champagne hover:bg-midnight/90 active:scale-[0.98]"
              aria-label={`Back to ${LOCATION_NAMES[parent].en}`}
            >
              <Icon d={I.back} />
              <span className="text-[11px] uppercase tracking-[0.18em]">{parent === 'street' ? 'Home' : 'Entrance'}</span>
            </button>
          ) : (
            <img
              src={asset('brand/nmamit.png')}
              alt="NITTE · NMAM Institute of Technology"
              width={656}
              height={80}
              decoding="async"
              className="mt-1.5 h-[22px] w-auto drop-shadow-[0_1px_6px_rgba(0,0,0,.7)] sm:h-[34px]"
            />
          )}
          {/* breadcrumb: where am I */}
          {!atHome && (
            <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 pl-2 text-[11px] uppercase tracking-[0.2em] md:flex">
              <button onClick={() => go('street')} className="text-ivory/60 hover:text-ivory">Paris</button>
              <span className="text-champagne/50">/</span>
              {scene !== 'entrance' && (
                <>
                  <button onClick={() => go('entrance')} className="text-ivory/60 hover:text-ivory">Entrance</button>
                  <span className="text-champagne/50">/</span>
                </>
              )}
              <span aria-current="page" className="truncate text-ivory">{LOCATION_NAMES[scene].en}</span>
            </nav>
          )}
        </div>
        <div className="pointer-events-auto flex items-center gap-1">
          <img
            src={asset('brand/vista.png')}
            alt="VISTA"
            width={511}
            height={122}
            decoding="async"
            className="mr-1 h-[20px] w-auto drop-shadow-[0_1px_6px_rgba(0,0,0,.7)] sm:mr-2 sm:h-[30px]"
          />
          <button
            onClick={() => (waitingForTap ? startMusic() : store.set({ sound: !sound }))}
            className={`grid h-11 w-11 place-items-center rounded-sm text-ivory/80 hover:bg-white/5 hover:text-ivory${waitingForTap ? ' animate-pulse' : ''}`}
            aria-pressed={sound}
            aria-label={waitingForTap ? 'Play music' : sound ? 'Mute sound' : 'Turn sound on'}
            title={waitingForTap ? 'Tap to play music' : sound ? 'Sound on' : 'Sound off'}
          >
            <Icon d={sound ? I.soundOn : I.soundOff} />
          </button>
          <AnimatePresence>
            {volumeNote && (
              <motion.p
                key="volume-note"
                role="status"
                className="pointer-events-none fixed right-3 top-[64px] z-50 rounded-full border border-champagne/40 bg-midnight/85 px-3 py-1.5 font-sans text-[11px] tracking-[0.06em] text-champagne backdrop-blur-sm"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
              >
                Music is on · turn your volume up
              </motion.p>
            )}
          </AnimatePresence>
          <button onClick={() => setSettings((s) => !s)} className="hidden h-11 w-11 place-items-center rounded-sm text-ivory/80 hover:bg-white/5 hover:text-ivory sm:grid" aria-label="Display settings" aria-expanded={settings}>
            <Icon d={I.gear} />
          </button>
          <button
            onClick={onMenu}
            className="ml-1 hidden h-11 items-center gap-2 rounded-sm border border-champagne/50 bg-midnight/70 px-4 text-[11px] uppercase tracking-[0.24em] text-ivory backdrop-blur-sm transition-colors hover:border-champagne hover:bg-burgundy/60 sm:flex"
            aria-haspopup="dialog"
          >
            <Icon d={I.menu} className="h-4 w-4" />
            Menu
          </button>
        </div>
      </header>
      <AnimatePresence>{settings && <SettingsCard onClose={() => setSettings(false)} />}</AnimatePresence>
    </>
  );
}

/** Phone tab bar: the four things most guests came to do + the full menu. */
export function TabBar({ scene, go, onMenu }: { scene: Location; go: (l: Location) => void; onMenu: () => void }) {
  const registered = !!guestToken.get();
  const tabs: { label: string; icon: string; active: boolean; onClick: () => void; href?: string }[] = [
    { label: 'Home', icon: I.home, active: scene === 'street' || scene === 'entrance', onClick: () => go('entrance') },
    { label: 'Whispers', icon: I.letter, active: scene === 'whispers', onClick: () => go('whispers') },
    { label: 'Awards', icon: I.crown, active: false, onClick: () => {}, href: '/unofficial-awards' },
    registered || !['street', 'guestlist'].includes(scene)
      ? { label: 'My pass', icon: I.ticket, active: false, onClick: () => {}, href: '/pass' }
      : { label: AFTERGLOW ? 'Sign in' : 'Register', icon: I.ticket, active: scene === 'guestlist', onClick: () => go('guestlist') },
  ];
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-50 border-t border-champagne/25 bg-[#0d0f18]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
      <ul className="grid grid-cols-5">
        {tabs.map((t) => (
          <li key={t.label}>
            {t.href ? (
              <Link to={t.href} className="flex h-14 flex-col items-center justify-center gap-0.5 text-ivory/70 active:bg-white/5">
                <Icon d={t.icon} />
                <span className="text-[10px] tracking-wide">{t.label}</span>
              </Link>
            ) : (
              <button onClick={t.onClick} aria-label={t.label} aria-current={t.active ? 'page' : undefined} className={`relative flex h-14 w-full flex-col items-center justify-center gap-0.5 active:bg-white/5 ${t.active ? 'text-champagne' : 'text-ivory/70'}`}>
                <Icon d={t.icon} />
                <span className="text-[10px] tracking-wide">{t.label}</span>
                {t.active && <span className="absolute bottom-1 h-0.5 w-6 bg-champagne" aria-hidden />}
              </button>
            )}
          </li>
        ))}
        <li>
          <button onClick={onMenu} aria-label="Menu — all destinations" className="flex h-14 w-full flex-col items-center justify-center gap-0.5 text-ivory/70 active:bg-white/5" aria-haspopup="dialog">
            <Icon d={I.menu} />
            <span className="text-[10px] tracking-wide">Menu</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Full destination list. Right drawer on desktop, full sheet on phones. */
export function MenuDrawer({ open, onClose, go, current }: { open: boolean; onClose: () => void; go: (l: Location) => void; current: Location }) {
  const registered = !!guestToken.get();
  const list = destinations(registered);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  const isActive = (d: Destination) => (d.loc ? d.loc === current : false);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button className="absolute inset-0 h-full w-full cursor-default bg-black/60" onClick={onClose} aria-label="Close menu" tabIndex={-1} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Menu — all destinations"
            className="paper absolute inset-y-0 right-0 flex w-full flex-col sm:w-[440px]"
            initial={{ x: '100%' }}
            animate={{ x: 0, transition: { type: 'tween', duration: 0.32, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ x: '100%', transition: { duration: 0.22 } }}
          >
            <div className="flex items-center justify-between border-b border-ink/15 px-5 py-4 sm:px-7">
              <div>
                <p className="font-sans text-[10px] uppercase tracking-[0.3em] text-burgundy">The Last Waltz</p>
                <p className="font-display text-2xl text-ink">Where to tonight?</p>
              </div>
              <button ref={first} onClick={onClose} className="grid h-11 w-11 place-items-center rounded-sm border border-ink/20 text-ink hover:bg-ink/5" aria-label="Close menu">
                <Icon d={I.close} />
              </button>
            </div>
            {/* role-aware primary card */}
            <div className="border-b border-ink/10 px-5 py-4 sm:px-7">
              {registered ? (
                <Link to="/pass" onClick={onClose} className="flex items-center justify-between gap-3 rounded-sm bg-burgundy px-4 py-3 text-ivory hover:bg-burgundy/90">
                  <span>
                    <span className="block text-[10px] uppercase tracking-[0.24em] text-ivory/70">You are on the list</span>
                    <span className="block font-serif text-lg">Open my invitation & QR pass</span>
                  </span>
                  <Icon d={I.ticket} />
                </Link>
              ) : (
                <button onClick={() => go('guestlist')} className="flex w-full items-center justify-between gap-3 rounded-sm bg-burgundy px-4 py-3 text-left text-ivory hover:bg-burgundy/90">
                  <span>
                    <span className="block text-[10px] uppercase tracking-[0.24em] text-ivory/70">{AFTERGLOW ? 'Been here that night?' : 'Not registered yet'}</span>
                    <span className="block font-serif text-lg">{AFTERGLOW ? 'Sign in with your email' : 'Reply to the invitation'}</span>
                  </span>
                  <Icon d={I.ticket} />
                </button>
              )}
            </div>
            <ol className="scroll-thin flex-1 overflow-y-auto">
              {list.map((d) => {
                const active = isActive(d);
                const inner = (
                  <>
                    <span className="w-8 shrink-0 pt-1 font-display text-sm italic text-burgundy/70">{d.num}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block font-serif text-[21px] leading-tight ${active ? 'text-burgundy' : 'text-ink'}`}>{d.title}</span>
                      <span className="block text-[13px] text-ink/60">{d.note}</span>
                    </span>
                    {active ? (
                      <span className="shrink-0 self-center rounded-full bg-burgundy px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-ivory">You are here</span>
                    ) : (
                      <span className="shrink-0 self-center text-ink/30" aria-hidden>
                        →
                      </span>
                    )}
                  </>
                );
                const cls = `flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-burgundy/[0.06] focus-visible:bg-burgundy/[0.08] focus-visible:outline-none sm:px-7 ${active ? 'bg-burgundy/[0.07]' : ''}`;
                return (
                  <li key={d.key} className="border-b border-ink/[0.07]">
                    {d.loc ? (
                      <button onClick={() => go(d.loc!)} className={cls} aria-current={active ? 'page' : undefined}>
                        {inner}
                      </button>
                    ) : d.yearbook ? (
                      <button
                        onClick={() => {
                          onClose();
                          void openYearbook();
                        }}
                        className={cls}
                      >
                        {inner}
                      </button>
                    ) : (
                      <Link to={d.href!} onClick={onClose} className={cls}>
                        {inner}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
            {AFTERGLOW && (
              <p className="border-t border-ink/15 px-5 pt-3 text-center font-serif text-[16px] italic leading-snug text-burgundy sm:px-7">
                We will all miss you. Thank you, batch of 2027.
              </p>
            )}
            <p className="px-5 pt-2 text-center font-serif text-[13px] italic text-ink/55 sm:px-7">
              Made with love by Sujanraj N <span className="not-italic text-burgundy" aria-hidden>♥</span>
            </p>
            <div className="flex items-center justify-between border-t border-ink/15 px-5 py-3 text-[12px] text-ink/55 sm:px-7">
              <span>Press <kbd className="rounded border border-ink/20 px-1">M</kbd> to open this menu</span>
              <Link to="/admin" onClick={onClose} className="underline decoration-ink/30 underline-offset-4 hover:text-ink">
                Organizer access
              </Link>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SettingsCard({ onClose }: { onClose: () => void }) {
  const reducedMotion = useStore((s) => s.reducedMotion);
  const quality = useStore((s) => s.quality);
  const lite = useStore((s) => s.lite);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const t = setTimeout(() => window.addEventListener('click', h), 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener('click', h);
    };
  }, [onClose]);
  const Row = ({ label, on, set, hint }: { label: string; on: boolean; set: (v: boolean) => void; hint: string }) => (
    <label className="flex cursor-pointer items-center justify-between gap-6 py-3">
      <span>
        <span className="block font-serif text-lg leading-tight text-ink">{label}</span>
        <span className="block text-[12px] text-ink/60">{hint}</span>
      </span>
      <input type="checkbox" className="h-5 w-5 accent-burgundy" checked={on} onChange={(e) => set(e.target.checked)} />
    </label>
  );
  return (
    <motion.div ref={ref} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="paper fixed right-4 top-16 z-[55] w-[310px] px-5 py-3 sm:right-6 sm:top-20" role="dialog" aria-label="Display settings">
      <div className="divide-y divide-ink/10">
        <Row label="Reduced motion" hint="Instant transitions, no camera drift" on={reducedMotion} set={(v) => store.set({ reducedMotion: v })} />
        <Row label="High fidelity 3D" hint="Reflections, glow and shadows" on={quality === 'high'} set={(v) => store.set({ quality: v ? 'high' : 'low' })} />
        <Row label="2D mode" hint="No 3D at all — every feature still works" on={lite} set={(v) => store.set({ lite: v })} />
      </div>
    </motion.div>
  );
}

export function HoverLabel() {
  const label = useStore((s) => s.hoverLabel);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const m = (e: PointerEvent) => {
      if (ref.current) ref.current.style.transform = `translate(${e.clientX + 18}px, ${e.clientY + 14}px)`;
    };
    window.addEventListener('pointermove', m);
    return () => window.removeEventListener('pointermove', m);
  }, []);
  return (
    <div ref={ref} className="pointer-events-none fixed left-0 top-0 z-50 hidden sm:block" aria-hidden>
      <AnimatePresence>
        {label && (
          <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="block whitespace-nowrap border-l-2 border-champagne bg-midnight/85 px-3 py-1.5 font-serif text-[15px] italic text-ivory">
            {label}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
