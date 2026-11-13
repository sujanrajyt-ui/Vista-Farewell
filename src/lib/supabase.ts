import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { PUBLIC_CONFIG } from '../config';

// .env (local dev) wins; otherwise the committed public config (hosted builds).
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || PUBLIC_CONFIG.supabaseUrl || undefined;
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || PUBLIC_CONFIG.supabaseAnonKey || undefined;

/** A random, per-browser id used only for rate limiting (never stored with any content). */
function deviceId(): string {
  try {
    let id = localStorage.getItem('lw:device');
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem('lw:device', id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/** True when the public Supabase URL + anon key are configured. */
export const backendConfigured = !!(url && anon && !anon.startsWith('your-'));

// The organizer sign-in is kept per database: a session saved by a build that pointed at another
// backend (the old cloud project) must never be sent here, or every request fails with
// "No suitable key or wrong key type". The old un-named key is dropped.
const sessionKey = backendConfigured ? `lw-organizer:${new URL(url!).host}` : 'lw-organizer';
try {
  localStorage.removeItem('lw-organizer');
} catch {
  /* storage blocked */
}

export const supabase: SupabaseClient = backendConfigured
  ? createClient(url!, anon!, {
      auth: { persistSession: true, storageKey: sessionKey },
      // device id rides in the standard client-info header: rate limits are per phone, not per venue Wi-Fi
      global: { headers: { 'x-client-info': `supabase-js-web/2.45.4 lw-device=${deviceId()}` } },
    })
  : (new Proxy(
      {},
      {
        get() {
          throw new Error('BACKEND_NOT_CONFIGURED');
        },
      },
    ) as SupabaseClient);
