import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { Location } from '../../lib/store';
import { api } from '../../lib/api';

const DOORS: { loc: Location; fr: string; en: string; key: string }[] = [
  { loc: 'guestlist', fr: 'Register', en: 'Get your pass', key: '1' },
  { loc: 'whispers', fr: 'Whispers', en: 'Whispering Walls', key: '2' },
  { loc: 'ballroom', fr: 'Ballroom', en: 'Ballroom', key: '3' },
  { loc: 'atelier', fr: "The Atelier", en: 'Memories', key: '4' },
  { loc: 'jukebox', fr: 'Music Salon', en: 'Jukebox', key: '5' },
];

export default function Entrance({ go }: { go: (l: Location) => void }) {
  const [stats, setStats] = useState<{ registered: number; arrived: number } | null>(null);
  useEffect(() => {
    api.stats().then(setStats).catch(() => setStats(null));
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const d = DOORS.find((d) => d.key === e.key);
      if (d) go(d.loc);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [go]);

  return (
    <div className="pointer-events-none relative h-full">
      <motion.header initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0, transition: { delay: 1.4, duration: 1 } }} className="absolute inset-x-0 top-[13vh] text-center sm:top-[11vh]">
        <p className="eyebrow">The Grand Vestibule</p>
        <h1 className="mt-2 font-display text-3xl italic text-ivory sm:text-5xl" style={{ textShadow: '0 4px 30px rgba(0,0,0,.7)' }}>
          Welcome to the ball.
        </h1>
        {stats && (
          <p className="mt-3 font-serif text-base italic text-ivory/70">
            {stats.arrived} of {stats.registered} guests have arrived tonight
          </p>
        )}
      </motion.header>

      {/* Doorway index: the accessible, touch-friendly mirror of the 3D doors */}
      <motion.nav
        aria-label="Choose your destination"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, transition: { delay: 1.8, duration: 0.9 } }}
        className="pointer-events-auto absolute inset-x-0 bottom-0 px-3 pb-4 sm:pb-6"
      >
        <ul className="mx-auto flex max-w-3xl snap-x gap-px overflow-x-auto border border-champagne/30 bg-champagne/30 sm:overflow-visible">
          {DOORS.map((d) => (
            <li key={d.loc} className="min-w-[33%] flex-1 snap-start sm:min-w-0">
              <button
                onClick={() => go(d.loc)}
                className="group flex h-full w-full flex-col items-center bg-[#140c10]/85 px-3 py-3 text-center transition-colors hover:bg-[#3a0f19]/90 focus-visible:bg-[#3a0f19] focus-visible:outline-none"
              >
                <span className="font-display text-[10px] text-champagne/60">{d.key}</span>
                <span className="font-serif text-lg italic leading-tight text-ivory group-hover:text-white">{d.fr}</span>
                <span className="text-[9px] uppercase tracking-[0.22em] text-ivory/50">{d.en}</span>
              </button>
            </li>
          ))}
        </ul>
      </motion.nav>
    </div>
  );
}
