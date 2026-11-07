// Public, committed configuration for hosts that build from source without .env
// (e.g. Embarko). Only PUBLIC values belong here: the Supabase project URL and
// its anon/publishable key are safe in the browser by design (RLS protects data).
// NEVER put the service-role key here.
export const PUBLIC_CONFIG = {
  supabaseUrl: '', // e.g. 'https://abcdefgh.supabase.co'
  supabaseAnonKey: '', // the project's anon / publishable key
  siteUrl: '', // e.g. 'https://the-last-waltz.embarko.app'
  // Background music for the whole site when no database is connected (the admin page overrides it).
  // Use a file you have the rights to, e.g. '/music/background.mp3' placed in public/music/.
  backgroundMusicUrl: '',
};
