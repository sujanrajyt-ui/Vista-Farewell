// Public, committed configuration for hosts that build from source without .env
// (e.g. Embarko). Only PUBLIC values belong here: the Supabase project URL and
// its anon/publishable key are safe in the browser by design (RLS protects data).
// NEVER put the service-role key here.
export const PUBLIC_CONFIG = {
  supabaseUrl: 'https://waltz-api.baddieai.cloud', // self-hosted on the VivahaSetu VPS since 2026-11-10 (was the Supabase Cloud project cpckdsfrjtgllnuurqkm)
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk0MjkyOTU1LCJleHAiOjE5NTE5NzI5NTV9.n-YHdd9Zk3TUSYQU5R-hfGYhnGgWhGf4KNcSnMdKSyo', // public anon key (safe in the browser; RLS protects the data)
  siteUrl: '', // e.g. 'https://the-last-waltz.embarko.app'
  // Background music for the whole site when no database is connected (the admin page overrides it).
  // Use a file you have the rights to, e.g. '/music/background.mp3' placed in public/music/.
  backgroundMusicUrl: '',
};

/** The batch yearbook lives on its own site. */
export const YEARBOOK_URL = 'https://the-last-rewind.embarko.app';
