// The first frame of the site: the tower in gold line and the event's name, shown while
// the 3D world downloads, so Paris is there before anything else.
export function TowerLoader() {
  return (
    // the very first frame already says Paris: the tower in gold line while the world loads
    <div className="fixed inset-0 grid place-items-center bg-midnight" style={{ background: 'radial-gradient(ellipse at 50% 70%, #3a2440 0%, #111522 70%)' }}>
      <div className="flex flex-col items-center">
        <svg viewBox="0 0 120 220" className="h-[38vh] max-h-[320px] w-auto drop-shadow-[0_0_24px_rgba(232,190,110,.45)]" aria-hidden>
          <g fill="none" stroke="#e2be7a" strokeWidth="1.6" strokeLinejoin="round">
            <path d="M60 4 L60 18 M57 18 h6 L66 60 L54 60 Z M48 60 h24 L80 110 L40 110 Z M34 110 h52 L104 214 L84 214 Q60 168 36 214 L16 214 Z" />
            <path d="M54 60 L80 110 M66 60 L40 110 M40 110 L96 170 M80 110 L24 170 M44 30 h32" opacity=".55" />
          </g>
        </svg>
        <p className="mt-6 font-sans text-[11px] uppercase tracking-[0.42em] text-champagne/85">The Last Waltz</p>
        <p className="mt-2 font-script text-4xl text-champagne">Prom in Paris</p>
      </div>
    </div>
  );
}

