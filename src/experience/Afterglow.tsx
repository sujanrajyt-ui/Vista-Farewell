// The world seen through an old photograph, once the night is over: a warm wash, a faded vignette,
// a light leak in the corner and the orange date stamp of a film camera. Plain layers (no blend
// modes or filters on the canvas), so it costs the graphics chip next to nothing.
import { AFTERGLOW } from '../lib/afterglow';

export function AfterglowFilm() {
  if (!AFTERGLOW) return null;
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-[20]"
        style={{
          background: [
            // light leak, top left
            'radial-gradient(ellipse 55% 45% at 6% 4%, rgba(255,168,92,.16), transparent 70%)',
            // the old print's edges
            'radial-gradient(ellipse 95% 85% at 50% 46%, transparent 52%, rgba(34,18,10,.5))',
            // warm, faded paper
            'linear-gradient(180deg, rgba(255,214,160,.07), rgba(150,92,52,.12))',
          ].join(','),
        }}
      />
      <p
        aria-hidden
        // under the menu button, clear of the door bar and the buttons at the bottom
        className="pointer-events-none fixed right-4 top-[calc(env(safe-area-inset-top)+64px)] z-[31] select-none font-mono text-[15px] font-bold tracking-[0.12em] text-[#ff8f3a] opacity-85 sm:right-7 sm:top-[84px] sm:text-[17px]"
        style={{ textShadow: '0 0 6px rgba(255,120,40,.65)' }}
      >
        ’26 11 28
      </p>
    </>
  );
}
