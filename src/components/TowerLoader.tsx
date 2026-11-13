import { useEffect, useState } from 'react';
import { asset } from '../lib/base';

// Load progress, 1 to 100, from the milestones the street already records:
//   page code arriving -> up to 30, 3D engine started (lw:canvas) -> up to 70,
//   street model in (lw:street-model) -> up to 95, street drawn (lw:street-ready) -> 100.
// Within a stage the number keeps easing toward that stage's ceiling, so it never sits still,
// and it never goes backwards. Shared by every mount of the loader (it is shown in a few places).
let pct = 1;
const reached = (m: string) => typeof performance !== 'undefined' && performance.getEntriesByName(m).length > 0;
function step() {
  const cap = reached('lw:street-ready') ? 100 : reached('lw:street-model') ? 95 : reached('lw:canvas') ? 70 : 30;
  pct = cap === 100 ? Math.min(100, pct + 12) : pct + Math.max(0.15, (cap - pct) * 0.05);
  pct = Math.min(pct, cap === 100 ? 100 : cap - 0.5);
  return Math.max(1, Math.floor(pct));
}

// The first frame of the site: the VISTA logo, the event's name and the load counter on the purple
// night, shown while the 3D world downloads. index.html preloads the logo so it is there at once.
export function TowerLoader() {
  const [shown, setShown] = useState(() => Math.max(1, Math.floor(pct)));
  useEffect(() => {
    const t = window.setInterval(() => setShown(step()), 80);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="fixed inset-0 grid place-items-center bg-midnight" style={{ background: 'radial-gradient(ellipse at 50% 70%, #3a2440 0%, #111522 70%)' }}>
      <div className="flex flex-col items-center px-8">
        <img
          src={asset('brand/vista.png')}
          alt="VISTA"
          width={511}
          height={122}
          className="lw-breathe w-[min(72vw,380px)] drop-shadow-[0_0_28px_rgba(232,190,140,.35)]"
        />
        <p className="mt-8 font-sans text-[11px] uppercase tracking-[0.42em] text-champagne/85">presents · The Last Waltz</p>
        <p className="mt-2 font-script text-4xl text-champagne">Prom in Paris</p>
        <div className="mt-7 flex flex-col items-center gap-2" role="progressbar" aria-label="Loading" aria-valuemin={1} aria-valuemax={100} aria-valuenow={shown}>
          <span className="font-display text-[22px] tabular-nums tracking-[0.12em] text-ivory/90">{shown}%</span>
          <div className="h-px w-44 bg-champagne/15">
            <div className="h-full bg-champagne/80 transition-[width] duration-100 ease-linear" style={{ width: `${shown}%` }} />
          </div>
        </div>
      </div>
      <style>{`
        @keyframes lw-breathe { 0%,100% { opacity: .88; transform: scale(1) } 50% { opacity: 1; transform: scale(1.015) } }
        .lw-breathe { animation: lw-breathe 2.6s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) { .lw-breathe { animation: none } }
      `}</style>
    </div>
  );
}
