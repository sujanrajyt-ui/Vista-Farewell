// Site-wide background music. Controlled by organizers in /admin/music.
// On by default, and keeps playing across rooms until the guest turns it off with the speaker button.
// It waits for the loader to reach 100% (the street drawn), so the song and the street's fireworks
// start together: the fireworks fill the sky 6 s after the first note. Browsers only allow sound
// after a first tap or key press: a tap during loading quietly unlocks the player so the song can
// start the moment loading ends; with no tap yet, it starts on the first one.
import { useEffect, useRef } from 'react';
import { api, live } from '../lib/api';
import { backendConfigured } from '../lib/supabase';
import { store, useStore } from '../lib/store';
import { PUBLIC_CONFIG } from '../config';
import { ambience, rainAmbience } from '../lib/audio';

// Loud enough to hear on a phone at an ordinary volume (0.175 was too quiet there), still under the fireworks.
const MUSIC_VOLUME = 0.45;

let startNow: (() => void) | null = null;
/** The speaker button's first tap: start the song (a tap is the gesture browsers need), never mute it. */
export function startMusic() {
  store.set({ sound: true });
  startNow?.();
}

export function BackgroundMusic() {
  const sound = useStore((s) => s.sound);
  const audio = useRef<HTMLAudioElement | null>(null);
  const src = useRef<string | null>(null);
  // Other audio playing right now (voice whispers, recording previews): the music waits for them.
  const voices = useRef(new Set<HTMLMediaElement>());
  // the loader has reached 100%: the street is drawn (or the visit began in another room, with no loader)
  const ready = () => store.get().streetReady || store.get().scene !== 'street';
  const resume = () => {
    if (store.get().sound && ready() && voices.current.size === 0 && !document.hidden) void audio.current?.play().catch(() => {});
  };
  const streetReady = useStore((s) => s.streetReady);
  useEffect(() => {
    startNow = () => {
      const a = audio.current;
      if (!a || voices.current.size) return;
      if (ready()) void a.play().catch(() => {});
    };
    return () => {
      startNow = null;
    };
  }, []);
  // 100%: start the song now
  useEffect(() => {
    if (streetReady) resume();
  }, [streetReady]);

  // Another tab, another app or the screen off: the music pauses, and picks up again on return.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) audio.current?.pause();
      else resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    // media events don't bubble, so listen in the capture phase for every player on the page
    const onPlay = (e: Event) => {
      const el = e.target as HTMLMediaElement;
      if (!(el instanceof HTMLMediaElement) || el === audio.current) return;
      voices.current.add(el);
      audio.current?.pause();
    };
    const onStop = (e: Event) => {
      const el = e.target as HTMLMediaElement;
      if (!voices.current.delete(el)) return;
      resume();
    };
    document.addEventListener('play', onPlay, true);
    for (const t of ['pause', 'ended', 'emptied']) document.addEventListener(t, onStop, true);
    return () => {
      document.removeEventListener('play', onPlay, true);
      for (const t of ['pause', 'ended', 'emptied']) document.removeEventListener(t, onStop, true);
    };
  }, []);

  // Follow the organizer's settings, live.
  useEffect(() => {
    const use = (url: string | null) => {
      if (url === src.current) return;
      src.current = url;
      audio.current?.pause();
      audio.current = url ? new Audio(url) : null;
      ambience.musicPresent = !!url;
      store.set({ musicPresent: !!url });
      if (url) rainAmbience(false); // the song replaces the rain
      if (audio.current) {
        // the first (audible) note is the fireworks' cue on the street
        const a = audio.current;
        const cue = () => {
          if (a.muted) return; // the silent unlock during loading is not the start
          ambience.musicStartedAt ??= performance.now();
          if (!store.get().musicStarted) store.set({ musicStarted: true });
          a.removeEventListener('playing', cue);
        };
        a.addEventListener('playing', cue);
        audio.current.loop = true;
        audio.current.volume = MUSIC_VOLUME;
        audio.current.preload = 'auto';
        resume();
      }
    };
    if (!backendConfigured) {
      use(PUBLIC_CONFIG.backgroundMusicUrl || null);
      return () => audio.current?.pause();
    }
    let alive = true;
    const load = () =>
      api
        .eventState()
        .then((st) => {
          if (!alive) return;
          const want = st.background_music_enabled && st.background_music_url ? st.background_music_url : null;
          // the admin's track wins; otherwise fall back to the one in config
          use(want ?? (PUBLIC_CONFIG.backgroundMusicUrl || null));
          resume();
        })
        .catch(() => {});
    load();
    const off = live('event_state', load);
    return () => {
      alive = false;
      off();
      audio.current?.pause();
    };
  }, []);

  // The first tap or key press anywhere is the gesture browsers need: start the music then
  // (unless the guest has turned sound off). Listening stops once it is actually playing.
  useEffect(() => {
    const events = ['pointerdown', 'touchend', 'keydown'] as const;
    const stop = () => events.forEach((e) => window.removeEventListener(e, unlock, true));
    const unlock = () => {
      const a = audio.current;
      if (!a || !store.get().sound || voices.current.size) return;
      if (!ready()) {
        // still loading: unlock the player silently inside this tap (phones only allow play() in a
        // gesture), then rewind, so the song can start on its own the moment loading reaches 100%
        a.muted = true;
        a.play()
          .then(() => {
            a.pause();
            a.currentTime = 0;
            a.muted = false;
            stop();
          })
          .catch(() => {
            a.muted = false;
          });
        return;
      }
      a.play().then(stop).catch(() => {});
    };
    events.forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));
    return stop;
  }, []);

  // Sound toggle is the user gesture that allows playback.
  useEffect(() => {
    if (!audio.current) return;
    if (sound) resume();
    else audio.current.pause();
  }, [sound]);

  return null;
}
