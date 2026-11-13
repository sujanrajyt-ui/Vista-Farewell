// Site-wide background music. Controlled by organizers in /admin/music.
// On by default: browsers only allow sound after the visitor's first tap or key press, so it starts
// then, and keeps playing across rooms until the guest turns it off with the speaker button.
import { useEffect, useRef } from 'react';
import { api, live } from '../lib/api';
import { backendConfigured } from '../lib/supabase';
import { store, useStore } from '../lib/store';
import { PUBLIC_CONFIG } from '../config';
import { ambience, rainAmbience } from '../lib/audio';

// Half the original 0.35, so the music sits under the room rather than over it.
const MUSIC_VOLUME = 0.175;

export function BackgroundMusic() {
  const sound = useStore((s) => s.sound);
  const audio = useRef<HTMLAudioElement | null>(null);
  const src = useRef<string | null>(null);
  // Other audio playing right now (voice whispers, recording previews): the music waits for them.
  const voices = useRef(new Set<HTMLMediaElement>());
  const resume = () => {
    if (store.get().sound && voices.current.size === 0 && !document.hidden) void audio.current?.play().catch(() => {});
  };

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
      if (url) rainAmbience(false); // the song replaces the rain
      if (audio.current) {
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
