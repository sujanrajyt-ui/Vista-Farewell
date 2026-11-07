// Site-wide background music. Controlled by organizers in /admin/music.
// Browsers block autoplay, so it starts only after a guest turns sound on.
import { useEffect, useRef } from 'react';
import { api, live } from '../lib/api';
import { backendConfigured } from '../lib/supabase';
import { store, useStore } from '../lib/store';

export function BackgroundMusic() {
  const sound = useStore((s) => s.sound);
  const audio = useRef<HTMLAudioElement | null>(null);
  const src = useRef<string | null>(null);

  // Follow the organizer's settings, live.
  useEffect(() => {
    if (!backendConfigured) return;
    let alive = true;
    const load = () =>
      api
        .eventState()
        .then((st) => {
          if (!alive) return;
          const want = st.background_music_enabled && st.background_music_url ? st.background_music_url : null;
          if (want !== src.current) {
            src.current = want;
            audio.current?.pause();
            audio.current = want ? new Audio(want) : null;
            if (audio.current) {
              audio.current.loop = true;
              audio.current.volume = 0.35;
              audio.current.preload = 'auto';
            }
          }
          if (store.get().sound) void audio.current?.play().catch(() => {});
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

  // Sound toggle is the user gesture that allows playback.
  useEffect(() => {
    if (!audio.current) return;
    if (sound) void audio.current.play().catch(() => {});
    else audio.current.pause();
  }, [sound]);

  return null;
}
