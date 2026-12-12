import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, type Location } from '../../lib/store';
import { api, guestToken } from '../../lib/api';
import { openYearbook } from '../../lib/gate';
import { GAMES } from '../../lib/games';
import { AFTERGLOW } from '../../lib/afterglow';

type Door = { loc?: Location; href?: string; yearbook?: boolean; games?: boolean; fr: string; en: string; key: string };
// guests already on the list have their pass: their first door is the Time Capsule instead
const REGISTER: Door = { loc: 'guestlist', fr: 'Register', en: 'Get a pass', key: '1' };
const CAPSULE: Door = { href: '/time-capsule', fr: 'Time Capsule', en: 'Write to 2027', key: '1' };
const DOORS: Door[] = [
  REGISTER,
  { loc: 'whispers', fr: 'Whispers', en: 'The wall', key: '2' },
  { loc: 'ballroom', fr: 'Ballroom', en: 'Awards', key: '3' },
  { games: true, fr: 'Games', en: `${GAMES.length} to play`, key: '4' },
];

// after the night the doors lead back through the memories
const AFTER: Door[] = [
  { yearbook: true, fr: 'Yearbook', en: 'The Last Rewind', key: '1' },
  { loc: 'whispers', fr: 'Whispers', en: 'Read the wall', key: '2' },
  { href: '/unofficial-awards', fr: 'The Winners', en: 'Awards 2026', key: '3' },
  { games: true, fr: 'Games', en: 'Play once more', key: '4' },
];

const doorsFor = (registered: boolean) =>
  AFTERGLOW ? AFTER : registered ? [CAPSULE, ...DOORS.slice(1)] : DOORS;

const openDoor = (d: Door, go: (l: Location) => void, toggleGames: () => void, open: (path: string) => void) => {
  if (d.href) open(d.href);
  else if (d.yearbook) void openYearbook();
  else if (d.games) toggleGames();
  else go(d.loc!);
};

export default function Entrance({ go }: { go: (l: Location) => void }) {
  const fast = useStore((st) => st.quality) !== 'high';
  const nav = useNavigate();
  const [stats, setStats] = useState<{ registered: number; arrived: number } | null>(null);
  const [games, setGames] = useState(false);
  const toggleGames = () => setGames((g) => !g);
  const doors = doorsFor(!!guestToken.get());
  useEffect(() => {
    api.stats().then(setStats).catch(() => setStats(null));
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const d = doorsFor(!!guestToken.get()).find((d) => d.key === e.key);
      if (d) openDoor(d, go, toggleGames, nav);
      if (e.key === 'Escape') setGames(false);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [go, nav]);

  return (
    <div className="pointer-events-none relative h-full">
      {/* The 3D farewell wall is the headline now; the HTML keeps out of its way. */}
      <motion.header initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0, transition: { delay: fast ? 0 : 2.2, duration: fast ? 0.2 : 1 } }} className="absolute inset-x-0 top-[calc(env(safe-area-inset-top)+64px)] text-center sm:top-6">
        <h1 className="sr-only">The Grand Vestibule: Happy Farewell, The Last Waltz, Class of 2027</h1>
        <p className="eyebrow [text-shadow:0_2px_10px_rgba(0,0,0,.9)]">The Grand Vestibule</p>
      </motion.header>
      {/* Doorway index: the accessible, touch-friendly mirror of the 3D doors */}
      <motion.nav
        aria-label="Choose your destination"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, transition: { delay: fast ? 0 : 1.8, duration: fast ? 0.2 : 0.9 } }}
        className="pointer-events-auto absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+60px)] px-3 sm:bottom-0 sm:pb-6"
      >
        {stats && (
          <p
            aria-live="polite"
            className="relative z-10 mx-auto -mb-px w-fit rounded-t-[3px] border border-b-0 border-[#8a6a34] px-5 py-1 text-center font-display text-[10px] uppercase tracking-[0.2em] text-[#3a2410] shadow-[inset_0_1px_0_rgba(255,244,214,.75)]"
            style={{ background: 'linear-gradient(180deg, #ecd3a0 0%, #c9a66b 55%, #dcbf88 100%)' }}
          >
            {AFTERGLOW ? `${stats.arrived} guests danced the last waltz` : `${stats.arrived} of ${stats.registered} guests have arrived`}
          </p>
        )}
        {/* the fifth door's choices, opening upward over its corner */}
        {games && (
          <div className="relative mx-auto max-w-3xl">
            <div className="absolute bottom-2 right-0 z-20 grid w-[min(270px,calc(100vw-24px))] gap-1 border border-champagne/60 bg-[#140c10]/95 p-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.6)]" role="menu" aria-label="Games">
              {GAMES.map((g) => (
                <button
                  key={g.path}
                  role="menuitem"
                  onClick={() => nav(g.path)}
                  className="flex min-h-[46px] items-center justify-between gap-3 whitespace-nowrap border border-champagne/25 px-3 text-left transition-colors hover:border-champagne hover:bg-[#3a0f19]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
                >
                  <span className="font-serif text-[16px] text-ivory">{g.title}</span>
                  <span className="text-[10px] uppercase tracking-[0.14em] text-champagne/75">{g.note}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <ul className="mx-auto grid max-w-3xl grid-cols-4 gap-px border border-champagne/30 bg-champagne/30">
          {doors.map((d) => (
            <li key={d.key} className="min-w-0">
              <button
                onClick={() => openDoor(d, go, toggleGames, nav)}
                aria-expanded={d.games ? games : undefined}
                className="group flex h-full min-h-[60px] w-full flex-col items-center justify-center bg-[#140c10]/85 px-1 py-2 text-center sm:px-3 sm:py-3 transition-colors hover:bg-[#3a0f19]/90 focus-visible:bg-[#3a0f19] focus-visible:outline-none"
              >
                <span className="hidden font-display text-[10px] text-champagne/60 sm:block">{d.key}</span>
                <span className="font-serif text-[15px] italic leading-tight text-ivory group-hover:text-white sm:text-lg">{d.fr}</span>
                <span className="block w-full truncate text-[8px] uppercase tracking-[0.12em] text-ivory/55 sm:text-[9px] sm:tracking-[0.22em]">{d.en}</span>
              </button>
            </li>
          ))}
        </ul>
      </motion.nav>
    </div>
  );
}
