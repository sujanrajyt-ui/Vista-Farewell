// Public, committed configuration for hosts that build from source without .env
// (e.g. Embarko). Only PUBLIC values belong here: the Supabase project URL and
// its anon/publishable key are safe in the browser by design (RLS protects data).
// NEVER put the service-role key here.
export const PUBLIC_CONFIG = {
  supabaseUrl: 'https://cpckdsfrjtgllnuurqkm.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNwY2tkc2ZyanRnbGxudXVycWttIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQwNDc3MjMsImV4cCI6MjEwOTYyMzcyM30.WRneE8RrijgBEL38TWIZY1QZwnsXmjhYZXxhIgN2ATU', // public anon key (safe in the browser; RLS protects the data)
  siteUrl: '', // e.g. 'https://the-last-waltz.embarko.app'
  // Background music for the whole site when no database is connected (the admin page overrides it).
  // Use a file you have the rights to, e.g. '/music/background.mp3' placed in public/music/.
  backgroundMusicUrl: '',
};
