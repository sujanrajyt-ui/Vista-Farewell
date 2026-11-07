// The evening's order: open the invitation -> register -> the ballroom.
// Every room inside the hall is behind registration. The gate only applies when a database is
// connected (otherwise nobody could register and everyone would be locked out).
import { guestToken } from './api';
import { backendConfigured } from './supabase';
import type { Location } from './store';

const INSIDE: Location[] = ['entrance', 'whispers', 'ballroom', 'atelier', 'jukebox'];

export const needsRegistration = (l: Location) => backendConfigured && INSIDE.includes(l) && !guestToken.get();
