// Public, committed configuration for hosts that build from source without .env
// (e.g. Embarko). Only PUBLIC values belong here: the Supabase project URL and
// its anon/publishable key are safe in the browser by design (RLS protects data).
// NEVER put the service-role key here.
export const PUBLIC_CONFIG = {
  supabaseUrl: '', // e.g. 'https://abcdefgh.supabase.co'
  supabaseAnonKey: '', // the project's anon / publishable key
  siteUrl: '', // e.g. 'https://the-last-waltz.embarko.app'
};
