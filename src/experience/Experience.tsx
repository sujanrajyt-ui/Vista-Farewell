import { AnimatePresence, motion } from 'framer-motion';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LOCATION_PATHS, locationFromPath, navRef, store, useStore, type Location } from '../lib/store';
import { POSES, rigSet } from '../world/rig';
import { playIntro, registerVeil, travel } from './travel';
import { rainAmbience } from '../lib/audio';
import { HoverLabel, MenuDrawer, TabBar, TopBar } from './Chrome';
import { ErrorBoundary } from '../components/ui';
import { AfterglowFilm } from './Afterglow';
import { AFTERGLOW } from '../lib/afterglow';
import { BackgroundMusic } from './BackgroundMusic';
import { TowerLoader } from '../components/TowerLoader';
import { ballroomSealed, needsRegistration, watchGate } from '../lib/gate';
import { Toast } from '../components/ui';
import { stripBase, withBase } from '../lib/base';

const WorldCanvas = lazy(() => import('../world/WorldCanvas'));

// First paint: place the camera for whatever URL we landed on (runs once, before render).
{
  let first = locationFromPath(stripBase(window.location.pathname));
  if (first === 'jukebox' || first === 'atelier') {
    first = 'entrance';
    window.history.replaceState(null, '', withBase(LOCATION_PATHS.entrance));
  }
  // deep link into a room without registering: start at Register instead
  if (needsRegistration(first)) {
    first = 'guestlist';
    window.history.replaceState(null, '', withBase(LOCATION_PATHS.guestlist));
  }
  // landing on Register (not registered yet): show it over the street, which loads fastest
  const overStreet = first === 'guestlist' && needsRegistration('entrance');
  store.set({ scene: first, overStreet, invitationOpen: first !== 'street' ? true : store.get().invitationOpen });
  if (first === 'street') playIntro();
  else rigSet(POSES[overStreet ? 'street' : first].rest);
}

const overlays: Record<Location, React.LazyExoticComponent<React.ComponentType<{ go: (l: Location) => void }>>> = {
  street: lazy(() => import('./overlays/Opening')),
  entrance: lazy(() => import('./overlays/Entrance')),
  guestlist: lazy(() => import('./overlays/GuestList')),
  whispers: lazy(() => import('./overlays/Whispers')),
  ballroom: lazy(() => import('./overlays/Ballroom')),
  atelier: lazy(() => import('./overlays/Atelier')),
  jukebox: lazy(() => import('./overlays/Jukebox')),
};

export default function Experience() {
  const loc = useLocation();
  const nav = useNavigate();
  const scene = useStore((s) => s.scene);
  const lite = useStore((s) => s.lite);
  const sound = useStore((s) => s.sound);
  const streetReady = useStore((s) => s.streetReady);
  const quality = useStore((s) => s.quality);
  const [menuOpen, setMenuOpen] = useState(false);
  const veilRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => watchGate(), []);

  useEffect(() => registerVeil(veilRef.current), []);

  // Fetch every room's panel quietly once the first screen is up (about 30 KB in all), so tapping
  // Register, the Whisper Wall or the ballroom shows its panel at once instead of waiting on the
  // network; on phones each missing file cost a round trip, and Register needed two in a row.
  useEffect(() => {
    const t = window.setTimeout(() => {
      void Promise.allSettled([
        import('./overlays/Entrance'),
        import('./overlays/GuestList'),
        import('../components/RestorePass'),
        import('./overlays/Whispers'),
        import('./overlays/Ballroom'),
      ]);
    }, streetReady ? 1500 : 6000);
    return () => clearTimeout(t);
  }, [streetReady]);

  // URL is the source of truth for back/forward.
  useEffect(() => {
    const target = locationFromPath(loc.pathname);
    // the jukebox was retired: old links go to the hall
    if (target === 'jukebox' || target === 'atelier') {
      nav(LOCATION_PATHS.entrance, { replace: true });
      return;
    }
    if (needsRegistration(target)) {
      nav(LOCATION_PATHS.guestlist, { replace: true });
      return;
    }
    if (ballroomSealed(target)) {
      setNotice('The ballroom remains sealed. The organizers will open the doors soon.');
      nav(LOCATION_PATHS.entrance, { replace: true });
      return;
    }
    if (target !== store.get().scene) travel(target);
  }, [loc.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape' && store.get().scene !== 'entrance' && store.get().scene !== 'street' && !store.get().focus) go('entrance');
      if (e.key.toLowerCase() === 'm') setMenuOpen((o) => !o);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    rainAmbience(scene === 'street');
  }, [scene, sound]);

  const go = (to: Location) => {
    setMenuOpen(false);
    if (!needsRegistration(to) && ballroomSealed(to)) {
      setNotice('The ballroom remains sealed. The organizers will open the doors soon.');
      return;
    }
    const l = needsRegistration(to) ? 'guestlist' : to;
    if (l === store.get().scene) return;
    store.set({ invitationOpen: true });
    nav(LOCATION_PATHS[l]);
  };

  navRef.go = go;
  navRef.notify = setNotice;
  navRef.open = (path: string) => nav(path);
  const Overlay = overlays[scene];

  return (
    <div className="grain fixed inset-0 overflow-hidden bg-midnight">
      {!lite ? (
        <Suspense fallback={scene === 'street' ? <TowerLoader /> : null}>
          <ErrorBoundary label="world">
            <WorldCanvas />
          </ErrorBoundary>
        </Suspense>
      ) : (
        <div className="velvet fixed inset-0" aria-hidden />
      )}

      <div aria-hidden className="pointer-events-none fixed inset-0" style={{ background: 'radial-gradient(ellipse 85% 75% at 50% 48%, transparent 58%, rgba(30,16,58,.34))' }} />
      {/* after the night: the world as an old photograph */}
      <AfterglowFilm />

      {/* first frame: the gold tower holds the screen until the street has drawn itself */}
      <AnimatePresence>
        {scene === 'street' && !streetReady && !lite && (
          <motion.div key="tower-loader" className="pointer-events-none fixed inset-0 z-[35]" exit={{ opacity: 0, transition: { duration: quality === 'high' ? 0.9 : 0.3 } }}>
            <TowerLoader />
          </motion.div>
        )}
      </AnimatePresence>

      {/* travel veil: candle-black with a whisper of burgundy */}
      <div
        ref={veilRef}
        className="pointer-events-none fixed inset-0 z-40 opacity-0"
        style={{ background: 'radial-gradient(ellipse at center, #1a0a10 0%, #07080d 70%)' }}
        aria-hidden
      />

      <main className="pointer-events-none relative z-30 h-full">
        <Suspense fallback={null}>
          <AnimatePresence mode="wait">
            <motion.div
              key={scene === 'guestlist' ? 'guestlist' : scene}
              className="h-full"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: quality === 'high' ? { duration: 0.45, delay: 0.1 } : { duration: 0.2 } }}
              exit={{ opacity: 0, transition: { duration: 0.3 } }}
            >
              <ErrorBoundary label={scene}>
                <Overlay go={go} />
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </Suspense>
      </main>

      {/* the Whisper Wall brings its own slim controls: the wall is the interface */}
      {scene !== 'whispers' && <TopBar scene={scene} go={go} onMenu={() => setMenuOpen(true)} />}
      {scene !== 'whispers' && <TabBar scene={scene} go={go} onMenu={() => setMenuOpen(true)} />}
      <BackgroundMusic />
      {/* Model credit (CC BY 4.0 requires attribution) */}
      {scene === 'street' && <p className="pointer-events-none fixed bottom-1 right-2 z-30 hidden text-[10px] text-ivory/35 sm:block">Model credit: “La tour Eiffel” by SDC PERFORMANCE, CC BY 4.0</p>}
      {scene === 'street' && <p className="pointer-events-none fixed bottom-1 left-3 z-30 hidden font-serif text-[12px] italic text-ivory/55 sm:block">Made with love by Sujanraj N ♥</p>}
      <HoverLabel />
      <Toast message={notice} onDone={() => setNotice(null)} />
      <MenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} go={go} current={scene} />
    </div>
  );
}
