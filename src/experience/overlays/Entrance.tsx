import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { Location } from '../../lib/store';
import { api } from '../../lib/api';

const DOORS: { loc: Location; fr: string; en: string; key: string }[] = [
  { loc: 'guestlist', fr: 'Register', en: 'Get your pass', key: '1' },
  { loc: 'whispers', fr: 'Whispers', en: 'The Whisper Wall', key: '2' },
  { loc: 'ballroom', fr: 'Ballroom', en: 'Ballroom', key: '3' },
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
      {/* The 3D farewell wall is the headline now; the HTML keeps out of its way. */}
      <motion.header initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0, transition: { delay: 2.2, duration: 1 } }} className="absolute inset-x-0 top-[calc(env(safe-area-inset-top)+64px)] text-center sm:top-6">
        <h1 className="sr-only">The Grand Vestibule: Happy Farewell, The Last Waltz, Class of 2026</h1>
        <p className="eyebrow [text-shadow:0_2px_10px_rgba(0,0,0,.9)]">The Grand Vestibule</p>
      </motion.header>
      {/* Doorway index: the accessible, touch-friendly mirror of the 3D doors */}
      <motion.nav
        aria-label="Choose your destination"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, transition: { delay: 1.8, duration: 0.9 } }}
        className="pointer-events-auto absolute inset-x-0 bottom-0 px-3 pb-4 sm:pb-6"
      >
        {stats && (
          <p
            aria-live="polite"
            className="relative z-10 mx-auto -mb-px w-fit rounded-t-[3px] border border-b-0 border-[#8a6a34] px-5 py-1 text-center font-display text-[10px] uppercase tracking-[0.2em] text-[#3a2410] shadow-[inset_0_1px_0_rgba(255,244,214,.75)]"
            style={{ background: 'linear-gradient(180deg, #ecd3a0 0%, #c9a66b 55%, #dcbf88 100%)' }}
          >
            {stats.arrived} of {stats.registered} guests have arrived
          </p>
        )}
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
