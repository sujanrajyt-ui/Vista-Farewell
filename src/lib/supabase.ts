import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { PUBLIC_CONFIG } from '../config';

// .env (local dev) wins; otherwise the committed public config (hosted builds).
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || PUBLIC_CONFIG.supabaseUrl || undefined;
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || PUBLIC_CONFIG.supabaseAnonKey || undefined;

/** True when the public Supabase URL + anon key are configured. */
export const backendConfigured = !!(url && anon && !anon.startsWith('your-'));

export const supabase: SupabaseClient = backendConfigured
  ? createClient(url!, anon!, { auth: { persistSession: true, storageKey: 'lw-organizer' } })
  : (new Proxy(
      {},
      {
        get() {
          throw new Error('BACKEND_NOT_CONFIGURED');
        },
      },
    ) as SupabaseClient);
