import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { store, useStore, type Location } from '../../lib/store';
import { skipIntro } from '../travel';
import { needsRegistration, useBallroomOpen } from '../../lib/gate';
import { Link } from 'react-router-dom';
import { asset } from '../../lib/base';
import { ambience } from '../../lib/audio';
import { AFTERGLOW } from '../../lib/afterglow';
import { guestToken } from '../../lib/api';

const ease = [0.22, 1, 0.36, 1] as const;
const openInvite = () => !store.get().invitationOpen && store.set({ invitationOpen: true, introDone: true });

export default function Opening({ go }: { go: (l: Location) => void }) {
  const fast = useStore((st) => st.quality) !== 'high';
  const ballroomOpen = useBallroomOpen();
  const open = useStore((s) => s.invitationOpen);
  const introDone = useStore((s) => s.introDone);
  const lite = useStore((s) => s.lite);
  const [revealed, setRevealed] = useState(open && (lite || store.get().reducedMotion));
  const titleAway = useTitleAway();

  useEffect(() => {
    if (!open) return;
    const quick = lite || store.get().reducedMotion;
    const t = setTimeout(() => setRevealed(true), quick ? 0 : 3300);
    // the evening's order: invitation -> register -> ballroom
    const t2 = needsRegistration('entrance') ? setTimeout(() => go('guestlist'), quick ? 700 : 2500) : undefined;
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, [open, lite]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'BUTTON' && openInvite();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  return (
    <div className="pointer-events-none relative h-full">
      {/* legibility scrim, bottom-left on desktop / top on phones */}
      <AnimatePresence>
        {!open && !titleAway && (
          <motion.div
            key="scrim"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 2 } }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-[radial-gradient(ellipse_90%_55%_at_50%_0%,rgba(8,9,16,0.78),transparent_70%)] sm:bg-[radial-gradient(ellipse_60%_65%_at_8%_92%,rgba(8,9,16,0.82),transparent_70%)]"
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!open && (
          <motion.div
            key="prologue"
            // kept to the left third until the window is wide: the tower stands mid-screen and the
            // words must not run across it or the lamp posts
            className="absolute inset-x-0 top-20 px-5 sm:inset-x-auto sm:bottom-[10vh] sm:left-12 sm:top-auto sm:max-w-[19rem] sm:px-0 lg:left-16 xl:max-w-[30rem]"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0, transition: fast ? { duration: 0.25 } : { duration: 1.4, delay: 0.8, ease } }}
            exit={{ opacity: 0, y: -8, transition: { duration: 0.5 } }}
          >
            {/* phones: the title gives the sky to the fireworks once the show peaks (the button stays) */}
            <div style={{ opacity: titleAway ? 0 : 1, transition: 'opacity 1.4s ease', pointerEvents: titleAway ? 'none' : undefined }}>
            {/* sized by width and by height, so it never climbs into the top bar on short windows */}
            <img
              src={asset("brand/last-waltz.webp")}
              alt="The Last Waltz"
              width={720}
              height={549}
              decoding="async"
              className="-ml-2 h-auto w-[170px] drop-shadow-[0_6px_18px_rgba(0,0,0,.55)] sm:w-[min(260px,32vh)] xl:w-[min(340px,36vh)]"
            />
            <p className="mt-1 flex items-center gap-3 font-sans text-[11px] uppercase tracking-[0.42em] text-champagne [text-shadow:0_1px_8px_rgba(30,16,70,.8)]">
              Prom in Paris
              <span className="h-px w-12 bg-champagne/70" aria-hidden />
            </p>
            <h1 className="mt-3 font-serif text-[1.3rem] font-normal italic leading-snug text-ivory/95 [text-shadow:0_2px_12px_rgba(30,16,70,.7)] sm:text-[1.7rem]">
              {AFTERGLOW ? 'That night, Paris was dressed for our prom.' : 'Tonight, Paris is dressed for our prom.'}
            </h1>
            <p className="mt-3 hidden max-w-[26rem] font-serif text-[18px] leading-snug text-ivory/85 sm:block sm:text-[19px] [@media(max-height:820px)]:!hidden">
              {AFTERGLOW
                ? 'The invitation is still on the marble table, its burgundy seal broken. It still bears your name.'
                : 'Your invitation waits on the marble table, sealed in burgundy wax. It bears your name.'}
            </p>
            </div>
            <div className="pointer-events-auto mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 sm:mt-6" style={{ visibility: titleAway ? 'hidden' : undefined }}>
              <button className="plate min-h-[48px] !px-6 !text-[12px]" onClick={openInvite}>
                <span className="h-1.5 w-1.5 rotate-45 bg-champagne" aria-hidden />
                {AFTERGLOW ? 'Open it once more' : 'Open the invitation'}
              </button>
              <span className="hidden items-center gap-2 font-serif text-[16px] italic text-ivory/70 sm:inline-flex">
                or tap the envelope <span aria-hidden>→</span>
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* phones, once the title has given the sky to the fireworks: the invitation button waits at the bottom */}
      <AnimatePresence>
        {!open && titleAway && (
          <motion.div
            key="invite-bottom"
            className="pointer-events-auto absolute inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] flex justify-center"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.9, ease } }}
            exit={{ opacity: 0, transition: { duration: 0.4 } }}
          >
            <button className="plate min-h-[46px] !px-6 !text-[12px] shadow-[0_8px_30px_rgba(0,0,0,.5)]" onClick={openInvite}>
              <span className="h-1.5 w-1.5 rotate-45 bg-champagne" aria-hidden />
              {AFTERGLOW ? 'Open it once more' : 'Open the invitation'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {revealed && (
          <motion.div
            key="title"
            className="absolute inset-x-0 bottom-16 flex flex-col items-center px-5 text-center sm:bottom-0 sm:pb-[7vh]"
            initial="hide"
            animate="show"
            variants={{ show: { transition: { staggerChildren: 0.16 } } }}
          >
            <motion.p variants={{ hide: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 1, ease } } }} className="font-serif text-[19px] italic text-ivory sm:text-2xl" style={{ textShadow: '0 2px 18px rgba(0,0,0,.8)' }}>
              A night of elegance. A lifetime of memories.
            </motion.p>
            {AFTERGLOW && (
              <motion.p variants={{ hide: { opacity: 0 }, show: { opacity: 1, transition: { duration: 1, ease } } }} className="mt-2 font-sans text-[11px] font-semibold uppercase tracking-[0.24em] text-[#f6e2b8]" style={{ textShadow: '0 0 2px rgba(0,0,0,.95), 0 1px 10px rgba(0,0,0,.95), 0 0 22px rgba(20,8,14,.9)' }}>
                28 November 2026 · Thank you for the last dance
              </motion.p>
            )}
            {AFTERGLOW && (
              <motion.p variants={{ hide: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0, transition: { duration: 1.2, ease } } }} className="mt-3 font-serif text-[17px] italic text-ivory sm:text-[20px]" style={{ textShadow: '0 0 2px rgba(0,0,0,.95), 0 2px 14px rgba(0,0,0,.95), 0 0 26px rgba(20,8,14,.9)' }}>
                We will all miss you. Thank you, batch of 2027.
              </motion.p>
            )}
            {!AFTERGLOW && !ballroomOpen && !needsRegistration('entrance') && (
              <motion.p variants={{ hide: { opacity: 0 }, show: { opacity: 1, transition: { duration: 1, ease } } }} className="mt-2 font-sans text-[11px] uppercase tracking-[0.24em] text-champagne/85" style={{ textShadow: '0 1px 8px rgba(0,0,0,.8)' }}>
                The ballroom opens later tonight
              </motion.p>
            )}
            <motion.div variants={{ hide: { opacity: 0, scaleX: 0 }, show: { opacity: 1, scaleX: 1, transition: { duration: 1, ease } } }} className="my-4 h-px w-40 bg-gradient-to-r from-transparent via-champagne to-transparent" />
            <motion.div variants={{ hide: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 0.9, ease } } }} className="pointer-events-auto flex w-full max-w-xs flex-col items-stretch gap-3 sm:max-w-none sm:flex-row sm:items-center sm:justify-center sm:gap-6">
              {needsRegistration('entrance') ? (
                <button className="plate min-h-[50px] !text-[12px]" onClick={() => go('guestlist')} autoFocus>
                  {AFTERGLOW ? 'Sign the guestbook' : 'Reply to the invitation'}
                </button>
              ) : (
                <>
                  {/* the hall is always open to guests; only the ballroom beyond it waits for the organizers */}
                  <button className="plate min-h-[50px] !text-[12px]" onClick={() => go('entrance')} autoFocus>
                    {AFTERGLOW ? 'Walk back in' : ballroomOpen ? 'Enter the Ballroom' : 'Enter the Grand Vestibule'}
                  </button>
                  {(!AFTERGLOW || guestToken.get()) && (
                    <Link to="/pass" className="plate-ghost min-h-[44px] justify-center !text-[12px]">
                      {AFTERGLOW ? 'My keepsake' : 'My invitation'}
                    </Link>
                  )}
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {!introDone && !open && (
        <button onClick={skipIntro} className="plate-ghost pointer-events-auto absolute bottom-20 right-5 min-h-[44px] sm:bottom-8 sm:right-8">
          Skip intro
        </button>
      )}
      {open && !revealed && (
        <button onClick={() => setRevealed(true)} className="plate-ghost pointer-events-auto absolute bottom-20 right-5 min-h-[44px] sm:bottom-8 sm:right-8">
          Skip
        </button>
      )}
    </div>
  );
}

/** Phones only: true once the fireworks reach full sky (6 s after the song starts, or a little after
 * the street appears when there is no song), so the title can fade and leave the sky to the show. */
function useTitleAway() {
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (window.innerWidth >= 640) return;
    let readyAt: number | null = null;
    const id = window.setInterval(() => {
      const now = performance.now();
      if (readyAt === null && store.get().streetReady) readyAt = now;
      const song = ambience.musicStartedAt;
      if ((song !== null && now > song + 6000) || (readyAt !== null && now > readyAt + 14000)) {
        setAway(true);
        clearInterval(id);
      }
    }, 400);
    return () => clearInterval(id);
  }, []);
  return away;
}
