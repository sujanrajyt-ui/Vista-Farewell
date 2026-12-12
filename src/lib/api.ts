// All backend access lives here. The 3D world never talks to the database.
import { backendConfigured, supabase } from './supabase';

export type WhisperCategory = 'love_letters' | 'never_sent' | 'behind_the_mask' | 'someone_special' | 'campus_tea' | 'last_postcard';
export type MemoryCategory = 'first_year' | 'classroom' | 'fests' | 'trips' | 'friendships' | 'behind_the_scenes' | 'farewell_night';

/** The six kinds of note on the wall. Ids are the stored enum values; labels and paper colours are what guests see. */
export const WHISPER_CATEGORIES: { id: WhisperCategory; fr: string; en: string; hint: string; seal: string; paper: string; ink: string }[] = [
  { id: 'love_letters', fr: 'Secret Crush', en: 'Secret Crush', hint: 'Someone I secretly liked.', seal: '#8B2332', paper: '#f6cdd3', ink: '#5a1a26' },
  { id: 'never_sent', fr: 'Never Sent', en: 'Never Sent', hint: 'Something I wish I had said.', seal: '#3b4f78', paper: '#cfe0ee', ink: '#22344f' },
  { id: 'behind_the_mask', fr: 'Confessions', en: 'Confessions', hint: 'Something nobody knows about me.', seal: '#5b4a7a', paper: '#ddd2ee', ink: '#3a2c55' },
  { id: 'campus_tea', fr: 'Campus Tea', en: 'Campus Tea', hint: 'A funny or unexpected college incident.', seal: '#8a6a1c', paper: '#f7e9a6', ink: '#4f3d0e' },
  { id: 'someone_special', fr: 'Appreciation', en: 'Appreciation', hint: 'Someone who made my college life special.', seal: '#3f6a3f', paper: '#d3e4c6', ink: '#24401f' },
  { id: 'last_postcard', fr: 'Final Goodbye', en: 'Final Goodbye', hint: 'One last message before we leave.', seal: '#7a5a3a', paper: '#f4ecdc', ink: '#3d2b1d' },
];

export const MEMORY_CATEGORIES: { id: MemoryCategory; label: string; order: number }[] = [
  { id: 'first_year', label: 'First Year', order: 1 },
  { id: 'classroom', label: 'Classroom Memories', order: 2 },
  { id: 'fests', label: 'College Fests', order: 3 },
  { id: 'trips', label: 'Trips', order: 4 },
  { id: 'friendships', label: 'Friendships', order: 5 },
  { id: 'behind_the_scenes', label: 'Behind the Scenes', order: 6 },
  { id: 'farewell_night', label: 'Farewell Night', order: 7 },
];

export type ReactionKind = 'heart' | 'tear' | 'laugh' | 'eyes' | 'hug';
export interface Whisper {
  id: string;
  category: WhisperCategory;
  body: string;
  voice_path: string | null;
  voice_seconds: number | null;
  featured: boolean;
  reactions: Partial<Record<ReactionKind | 'candle', number>>;
  created_at: string;
  /** optional: who the letter is written to */
  to_name: string | null;
}
export interface HuntRound {
  round_id: string;
  seconds: number;
  /** fresh: not yet in this guest's collection */
  names: { word: string; name: string; usn: string; fresh: boolean }[];
}
export interface HuntResult {
  found: number;
  total: number;
  seconds: number;
  score: number;
  best: number;
  rank: number;
  new_best: boolean;
  /** batchmates added to the collection this round */
  newly: number;
  collected: number;
  batch: number;
}
export interface HuntMe {
  collected: number;
  batch: number;
  sections: Record<string, { found: number; total: number }> | null;
  best: number | null;
}
export interface HuntCollector {
  rank: number;
  name: string;
  collected: number;
}
export interface HuntLeader {
  rank: number;
  name: string;
  score: number;
  found: number;
  seconds: number;
}

export interface WordleDay { day: string; number: number; status: 'solved' | 'missed' | 'playing' | 'new' }
export interface WordleState {
  available: boolean;
  phase: 'before' | 'on' | 'after';
  /** the day shown (today unless an earlier day was asked for) */
  day: string;
  today: boolean;
  /** every day so far, with this player's result */
  days: WordleDay[];
  number: number;
  total: number;
  guesses: { word: string; marks: string }[];
  solved: boolean;
  finished: boolean;
  answer: string | null;
  played: number;
  won: number;
}
export interface WordleLeader { rank: number; name: string; solved: number; guesses: number }
export interface HiddenState { found: string[]; total: number }
export interface HiddenLeader { rank: number; name: string; found: number; finished_at: string | null }

export interface NoteRecipient { id: string; name: string; department: string | null }
export interface BingoTask { pos: number; label: string; free: boolean; done: boolean; photo: string | null }
export interface PassportStamp { key: string; earned: boolean; at: string | null; progress: string | null }
export interface Passport { name: string; guest_code: string; stamps: PassportStamp[]; count: number; total: number; complete: boolean }
export interface TimeCapsule {
  open: boolean;
  closes_at: string;
  delivers_at: string;
  default_email: string | null;
  /** body is null once the capsule has closed: the letter is kept until it arrives */
  letter: { body: string | null; deliver_to: string; updated_at: string; sent_at: string | null } | null;
  /** every letter, to yourself (to_name null) or to someone else */
  letters?: CapsuleLetterMine[];
  max_letters?: number;
}
export interface CapsuleLetterMine { id: string; to_name: string | null; deliver_to: string; body: string | null; updated_at: string; sent_at: string | null }
export interface BingoCard {
  tasks: BingoTask[];
  lines: number;
  done: number;
  bingo_at: string | null;
  full_at: string | null;
  rank: number | null;
  leaders: { name: string; at: string; full: boolean }[];
}
export interface UaFinalist { key: string; name: string; photo: string | null }
export interface UaAward {
  id: number; emoji: string; title: string; blurb: string; test?: boolean; mine: string | null;
  /** voting round only: the top 4 named, and this guest's vote (a finalist key) */
  finalists?: UaFinalist[] | null; my_vote?: string | null;
}
export type UaPhase = 'nominate' | 'vote';
export interface UaWinner { id: number; emoji: string; title: string; blurb: string; winner: string; photo: string | null }
export interface UaShowState {
  award: null | { id: number; emoji: string; title: string; blurb: string; test: boolean; number: number | null; of: number };
  step?: number;
  count?: number;
  nominees?: { name: string; photo: string | null; winner: boolean; votes: number | null }[];
}

export interface MyProfile {
  photo_url: string | null;
  tagline: string | null;
  yearbook_status: 'pending' | 'approved' | 'rejected' | null;
}

export interface Pass {
  guest_code: string;
  full_name: string;
  department: string;
  batch: string;
  qr_payload: string;
  /** the food counter's coupon: LWF1:<code>:<secret>, scanned once */
  food_qr_payload?: string;
  food_served_at?: string | null;
  checked_in_at: string | null;
  photo_path: string | null;
  voted_poll_ids?: string[];
  voted_song_ids?: string[];
  yearbook?: YearbookEntry & { status: string } | null;
}
export interface Poll {
  id: string;
  title: string;
  subtitle: string | null;
  sort_order: number;
  status: 'draft' | 'open' | 'closed' | 'revealed';
  show_live_results: boolean;
  winner_id: string | null;
}
export interface Nominee {
  id: string;
  poll_id: string;
  name: string;
  caption: string | null;
  photo_url: string | null;
  sort_order: number;
}
export interface Photo {
  id: string;
  storage_path: string;
  caption: string | null;
  category: MemoryCategory;
  year_label: string | null;
  featured: boolean;
  reactions: number;
  created_at: string;
  url?: string;
  /** small 420px copy for grids and 3D frames */
  thumb?: string;
}
export interface YearbookEntry {
  id?: string;
  display_name: string;
  department: string;
  photo_path: string | null;
  favourite_memory: string | null;
  quote: string | null;
  one_word: string | null;
  message_to_juniors: string | null;
  photo_url?: string;
}
export interface Song {
  id: string;
  title: string;
  artist: string | null;
  url: string | null;
  dedication: string | null;
  status: 'queued' | 'playing' | 'played' | 'rejected';
  votes: number;
  played_at: string | null;
  created_at: string;
}
export interface EventState {
  projector_mode: 'ambient' | 'whispers' | 'awards' | 'reveal' | 'gallery' | 'jukebox' | 'announcement' | 'final_waltz' | 'unofficial';
  /** Unofficial Awards: nominations open, and the show's current award and step (migration 26) */
  unofficial_open?: boolean;
  unofficial_award?: number | null;
  unofficial_step?: number;
  current_poll_id: string | null;
  current_announcement_id: string | null;
  final_waltz_started_at: string | null;
  final_waltz_music_url: string | null;
  whispers_open: boolean;
  voting_open: boolean;
  /** organizers open the Grand Ballroom when the evening begins (migration 11) */
  ballroom_open?: boolean;
  /** organizers open The Last Rewind yearbook when they are ready (migration 15); shut until then */
  yearbook_open?: boolean;
  background_music_url: string | null;
  background_music_title: string | null;
  background_music_enabled: boolean;
  updated_at: string;
}

const MESSAGES: Record<string, string> = {
  BACKEND_NOT_CONFIGURED: 'The ballroom’s ledger is not connected yet. (Supabase URL and anon key are missing.)',
  ALREADY_REGISTERED: 'This guest is already on the list.',
  ALREADY_REGISTERED_EMAIL: 'That email is already on the guest list. Tap “Already registered?” below to get your pass back on this phone.',
  EMAIL_NOT_REGISTERED: 'That email isn’t on the guest list. Check the spelling, or register first.',
  CODE_WRONG:'That code isn’t right. Check the latest email and try again.',
  CODE_EXPIRED: 'That code has expired. Ask for a new one.',
  EMAIL_NOT_READY: 'Email codes aren’t switched on yet. Please ask an organizer to re-issue your pass.',
  ALREADY_REGISTERED_ID: 'That USN is already registered. If it’s yours, tap “Already registered?” below to get your pass back.',
  EMAIL_INVALID: 'Please use a valid email address.',
  NAME_REQUIRED: 'Please write your full name.',
  STUDENT_ID_REQUIRED: 'Please enter your USN.',
  USN_NOT_ALLOWED: 'That doesn’t look like a USN. Please enter your full USN, like NNM23IS001.',
  PHOTO_REQUIRED: 'Please add your profile photo.',
  PHOTO_UNREADABLE: 'We couldn’t read that photo. Phones sometimes save pictures as HEIC. Please choose a JPG or PNG, or take a screenshot of the photo and use that.',
  TAGLINE_REQUIRED: 'Please write your yearbook tagline.',
  TAGLINE_TOO_LONG: 'Your tagline can be up to 120 characters.',
  RATE_LIMITED: 'A little too quickly — please wait a moment and try again.',
  INVALID_TOKEN: 'Your invitation could not be verified on this device. Register, or ask an organizer to re-issue your pass.',
  WHISPERS_CLOSED: 'The Whispering Walls are closed for now.',
  EMPTY_WHISPER: 'Write a few words, or record a voice whisper.',
  WHISPER_TOO_LONG: 'Whispers are limited to 1,200 characters.',
  POLL_NOT_OPEN: 'Voting for this award is not open.',
  VOTING_CLOSED: 'Voting is closed for now.',
  BALLROOM_SEALED: 'The ballroom is still sealed. The organizers will open it soon.',
  ALREADY_VOTED: 'You have already cast your ballot here.',
  URL_INVALID: 'Song links must be YouTube or Spotify links.',
  NOT_AUTHORIZED: 'Organizer access only.',
  REEL_FULL: 'The reel already holds 70 photos. Delete one to make room for another.',
  GUEST_NOT_FOUND: 'No guest with that code.',
  NOTHING_TO_CHANGE: 'Nothing changed yet.',
  WORDLE_DONE: 'You have finished today’s word. A new one comes at midnight.',
  WORDLE_FIVE_LETTERS: 'Guesses are five letters.',
  WORDLE_CLOSED: 'There’s no word today.',
  HIDDEN_UNKNOWN: 'That isn’t one of the hidden things.',
  UA_CLOSED: 'Nominations are closed. See you at the award show!',
  UA_SELF: 'Nice try! You can’t nominate yourself.',
  BINGO_SQUARE: 'That square can’t be ticked.',
  EGG_UNKNOWN: 'That secret isn’t one we know.',
  CAPSULE_CLOSED: 'The time capsule has closed: letters can’t be changed any more.',
  CAPSULE_EMPTY: 'Write a few words first.',
  CAPSULE_TOO_MANY: 'That’s 20 letters already, the most one person can send.',
  CAPSULE_NAME: 'Keep their name under 60 characters.',
  CAPSULE_UNKNOWN: 'That letter isn’t yours, or was removed. Refresh the page.',
  CAPSULE_TOO_LONG: 'That letter is too long to save in one go. Please shorten it a little.',
  WORDLE_FUTURE: 'That day’s word isn’t out yet.',
  UA_NAME: 'Please type a name (2 to 60 characters).',
  UA_UNKNOWN_PERSON: 'That person isn’t on the batch list. Type their name instead.',
  UA_UNKNOWN: 'That award doesn’t exist.',
  UA_VOTING: 'Nominations are over: voting on the finalists has begun. Refresh to vote.',
  UA_NOT_VOTING: 'Voting hasn’t started yet. Refresh the page.',
  UA_VOTE_CLOSED: 'Voting is closed. See you at the award show!',
  UA_NOT_FINALIST: 'That person isn’t a finalist for this award. Refresh the page.',
  UA_SELF_VOTE: 'Nice try! You can’t vote for yourself.',
  ROUND_EXPIRED: 'That round ran out before it reached us. Try another one.',
  ROUND_FINISHED: 'That round is already scored.',
  ROUND_INVALID: 'That round could not be scored. Try another one.',
};

export function friendly(e: unknown): string {
  const raw = (e as any)?.message ?? String(e);
  const code = Object.keys(MESSAGES).find((k) => raw.includes(k));
  if (code) return MESSAGES[code];
  if (/Failed to fetch|NetworkError/i.test(raw)) return 'The connection faltered. Please try again.';
  // storage errors, in plain words
  if (/mime type|invalid_mime/i.test(raw)) return 'That file type isn’t supported here. Please choose a different file.';
  if (/maximum allowed size|payload too large|entity too large/i.test(raw)) return 'That file is too large.';
  if (/row-level security|not authorized|unauthorized/i.test(raw)) return 'You don’t have permission to do that. Are you signed in as an organizer?';
  if (/already exists|duplicate/i.test(raw)) return 'That file already exists. Please try again.';
  // the short reason lets a guest's screenshot say what actually failed
  console.error(e);
  return `Something went wrong. Please try again. (${raw.slice(0, 80)})`;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// ─── Guest token (proof of registration on this device) ─────────────────────
const TOKEN_KEY = 'lw:guest-token';
export const guestToken = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, t);
    } catch {
      /* ignore */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
};

function requireToken() {
  const t = guestToken.get();
  if (!t) throw new Error('INVALID_TOKEN');
  return t;
}

async function upload(bucket: string, prefix: string, file: Blob, ext: string) {
  if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
  const path = `${prefix}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

/** Downscale an image client-side before upload (keeps storage and bandwidth small). */
export async function downscale(file: File, max = 1400, quality = 0.84): Promise<Blob> {
  const image = await decodePhoto(file);
  const [w, h] = image instanceof HTMLImageElement ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PHOTO_UNREADABLE'))), 'image/jpeg', quality));
}

const asDataUrl = (blob: Blob) =>
  new Promise<string>((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(reader.result as string);
    reader.onerror = () => rej(new Error('PHOTO_UNREADABLE'));
    reader.readAsDataURL(blob);
  });

/** Some phones can only decode a photo through an <img>. It's a data: URL because the host's CSP refuses blob: images. */
async function decodePhoto(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file);
  } catch {
    try {
      const image = new Image();
      image.src = await asDataUrl(file);
      await image.decode();
      return image;
    } catch {
      throw new Error('PHOTO_UNREADABLE');
    }
  }
}

/** A small preview, which also proves the photo can be read before the guest fills in the rest. */
export const photoThumbnail = async (file: File) => asDataUrl(await downscale(file, 240));

async function signedUrls(bucket: string, paths: string[], expires = 3600) {
  if (!paths.length) return {} as Record<string, string>;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, expires);
  if (error) throw new Error(error.message);
  const out: Record<string, string> = {};
  data?.forEach((d) => d.signedUrl && d.path && (out[d.path] = d.signedUrl));
  return out;
}

export const api = {
  configured: backendConfigured,

  stats: () => rpc<{ registered: number; arrived: number; whispers: number; memories: number }>('event_stats'),

  // ── Registration & pass
  /** Step 1 of registering: checks the USN and email are free, then emails a 6-digit code. */
  async requestSignupCode(email: string, student_id: string) {
    const res = await rpc<{ sent: boolean; reason?: string }>('request_signup_code', { p_email: email.trim(), p_student_id: student_id.trim() });
    if (!res.sent) throw new Error(res.reason === 'usn_registered' ? 'ALREADY_REGISTERED_ID' : 'ALREADY_REGISTERED_EMAIL');
  },
  /** Step 2: is the code right? Checked before the photo uploads. */
  async checkSignupCode(email: string, code: string) {
    const res = await rpc<{ ok?: boolean; error?: string; tries_left?: number }>('check_signup_code', { p_email: email.trim(), p_code: code });
    if (res.error === 'CODE_WRONG') throw new Error((res.tries_left ?? 0) > 0 ? `CODE_WRONG:${res.tries_left}` : 'CODE_EXPIRED');
    if (res.error) throw new Error(res.error);
  },
  async register(input: { full_name: string; email: string; student_id: string; department?: string; batch?: string; dietary?: string; photo?: File | null; tagline?: string; code: string }) {
    // same format rule as the database (migration 16), checked first so a typo doesn't upload a photo
    if (!/^NNM?\d{2}[A-Z]{2,4}\d{2,3}$/.test(input.student_id.replace(/\s+/g, '').toUpperCase()))
      throw new Error('USN_NOT_ALLOWED');
    let photo_path: string | null = null;
    if (input.photo) photo_path = await upload('portraits', 'portraits', await downscale(input.photo, 800), 'jpg');
    const res = await rpc<Pass & { token: string }>('register_guest', {
      p_full_name: input.full_name,
      p_email: input.email,
      p_student_id: input.student_id,
      p_department: input.department || null,
      p_batch: input.batch || null,
      p_dietary: input.dietary || null,
      p_photo_path: photo_path,
      p_tagline: input.tagline?.trim() || null,
      p_code: input.code,
    });
    guestToken.set(res.token);
    return res;
  },
  /** Emails a 6-digit code to a registered email; throws EMAIL_NOT_REGISTERED for any other. */
  async requestPassCode(email: string) {
    const res = await rpc<{ sent: boolean; reason?: string }>('request_pass_code', { p_email: email.trim() });
    if (!res.sent) throw new Error('EMAIL_NOT_REGISTERED');
    return res;
  },
  /** Exchanges the code for a pass key on this device; other devices stay signed in. */
  async redeemPassCode(email: string, code: string) {
    const res = await rpc<(Pass & { token: string }) | { error: 'CODE_WRONG'; tries_left: number }>('redeem_pass_code', { p_email: email.trim(), p_code: code });
    if ('error' in res) throw new Error(res.tries_left > 0 ? `CODE_WRONG:${res.tries_left}` : 'CODE_EXPIRED');
    guestToken.set(res.token);
    return res as Pass & { token: string };
  },
  myPass: () => rpc<Pass>('get_my_pass', { p_token: requireToken() }),
  /** The guest's own photo (a 1-hour link), tagline and yearbook status. */
  myProfile: () => rpc<MyProfile>('my_profile', { p_token: requireToken() }),
  /** Change their own photo and/or tagline; the yearbook entry goes back to pending approval. */
  async updateMyProfile(change: { photo?: File | null; tagline?: string | null }) {
    const token = requireToken();
    const photo_path = change.photo ? await upload('portraits', 'portraits', await downscale(change.photo, 800), 'jpg') : null;
    return rpc<MyProfile>('update_my_profile', { p_token: token, p_photo_path: photo_path, p_tagline: change.tagline ?? null });
  },
  myAppreciations: () => rpc<{ body: string; created_at: string }[]>('my_appreciations', { p_token: requireToken() }),
  sendAppreciation: (guest_code: string, body: string) => rpc('send_appreciation', { p_guest_code: guest_code, p_body: body }),
  /** Registered guests whose name matches (2+ letters; never yourself). For addressing a private note. */
  noteRecipients: (query: string) => rpc<NoteRecipient[]>('note_recipients', { p_token: requireToken(), p_query: query }),
  /** Send a note by the recipient's id. Like before, the send carries no identity: notes stay anonymous. */
  sendAppreciationTo: (recipient: string, body: string) => rpc('send_appreciation_to', { p_recipient: recipient, p_body: body }),

  // ── Farewell Bingo
  bingoCard: () => rpc<BingoCard>('bingo_card', { p_token: requireToken() }),
  /** the Paris Passport: the stamps this guest has earned */
  passport: () => rpc<Passport>('my_passport', { p_token: requireToken() }),
  /** a little secret in the street or the hall was found (counted once per guest) */
  foundEgg: (egg: string) => rpc<{ new: boolean; found: number; total: number }>('found_egg', { p_token: requireToken(), p_egg: egg }),
  /** the time capsule: a letter to yourself, emailed back on 28 Nov 2027 */
  timeCapsule: () => rpc<TimeCapsule>('time_capsule', { p_token: requireToken() }),
  /** save a letter: id to edit one, otherwise a new one; toName for a letter to someone else */
  timeCapsuleSave: (body: string, email: string, opts: { id?: string | null; toName?: string | null } = {}) =>
    rpc<TimeCapsule>('time_capsule_save', { p_token: requireToken(), p_body: body, p_email: email, p_id: opts.id ?? null, p_to_name: opts.toName ?? null, p_new: !opts.id }),
  timeCapsuleDelete: (id: string) => rpc<TimeCapsule>('time_capsule_delete', { p_token: requireToken(), p_id: id }),
  /** Tick a square with a photo (shrunk on the phone, stored privately). */
  async bingoMark(pos: number, file: File) {
    const token = requireToken();
    const path = await upload('bingo', 'cards', await downscale(file, 1200), 'jpg');
    return rpc<BingoCard>('bingo_mark', { p_token: token, p_pos: pos, p_photo_path: path });
  },
  bingoUnmark: (pos: number) => rpc<BingoCard>('bingo_unmark', { p_token: requireToken(), p_pos: pos }),

  // ── Whispers (anonymous: no token is ever sent)
  async submitWhisper(category: WhisperCategory, body: string, voice?: { blob: Blob; seconds: number } | null, toName?: string) {
    let voice_path: string | null = null;
    if (voice) {
      const ext = voice.blob.type.includes('mp4') ? 'mp4' : voice.blob.type.includes('ogg') ? 'ogg' : 'webm';
      voice_path = await upload('whisper-voice', 'pending', voice.blob, ext);
    }
    return rpc<{ sealed: boolean }>('submit_whisper', { p_category: category, p_body: body, p_voice_path: voice_path, p_voice_seconds: voice ? Math.round(voice.seconds) : null, p_to_name: toName?.trim() || null });
  },
  async whispers(category?: WhisperCategory | null, limit = 60, offset = 0, toName?: string) {
    if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
    let q = supabase
      .from('whispers')
      .select('id, category, body, voice_path, voice_seconds, featured, reactions, created_at, to_name')
      // explicit, not just RLS: an organizer signed in on the same browser can read every
      // whisper, and the public wall must still show approved, revealed notes only
      .eq('status', 'approved')
      .or(`reveal_at.is.null,reveal_at.lte.${new Date().toISOString()}`)
      .order('featured', { ascending: false })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (category) q = q.eq('category', category);
    // the name board: letters written to a person (case-insensitive, partial match)
    const name = toName?.trim().replace(/[%_,()]/g, ' ');
    if (name) q = q.ilike('to_name', `%${name}%`);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return data as Whisper[];
  },
  react: (id: string, kind: ReactionKind) => rpc<Whisper['reactions']>('react_whisper', { p_whisper_id: id, p_kind: kind }),
  reportWhisper: (id: string, reason?: string) => rpc<{ reported: boolean; already?: boolean }>('report_whisper', { p_whisper_id: id, p_reason: reason ?? null }),
  async voiceUrl(path: string) {
    const urls = await signedUrls('whisper-voice', [path], 600);
    return urls[path];
  },

  // ── Awards
  async polls() {
    if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
    const [{ data: polls, error: e1 }, { data: nominees, error: e2 }] = await Promise.all([
      supabase.from('polls').select('*').order('sort_order'),
      supabase.from('nominees').select('*').order('sort_order'),
    ]);
    if (e1 || e2) throw new Error((e1 || e2)!.message);
    return { polls: polls as Poll[], nominees: nominees as Nominee[] };
  },
  async tallies() {
    const { data, error } = await supabase.from('tallies').select('*');
    if (error) throw new Error(error.message);
    return data as { nominee_id: string; poll_id: string; votes: number }[];
  },
  vote: (poll_id: string, nominee_id: string) => rpc('cast_vote', { p_token: requireToken(), p_poll_id: poll_id, p_nominee_id: nominee_id }),

  // ── Batchmate Hunt
  huntStart: (section: string | null) => rpc<HuntRound>('word_hunt_start', { p_token: requireToken(), p_section: section }),
  huntFinish: (round_id: string, found: string[]) => rpc<HuntResult>('word_hunt_finish', { p_token: requireToken(), p_round: round_id, p_found: found }),
  huntLeaders: () => rpc<HuntLeader[]>('word_hunt_leaderboard'),

  // ── Farewell Wordle and Hidden in Paris
  /** a day's game (today when no day is given; earlier days can be played too) */
  wordleState: (day?: string | null) => rpc<WordleState>('wordle_state', { p_token: requireToken(), p_day: day ?? null }),
  wordleGuess: (guess: string, day?: string | null) => rpc<WordleState>('wordle_guess', { p_token: requireToken(), p_guess: guess, p_day: day ?? null }),
  wordleLeaders: () => rpc<WordleLeader[]>('wordle_leaderboard'),
  hiddenMine: () => rpc<HiddenState>('hidden_mine', { p_token: requireToken() }),
  hiddenFind: (item: string) => rpc<HiddenState>('hidden_find', { p_token: requireToken(), p_item: item }),
  hiddenLeaders: () => rpc<HiddenLeader[]>('hidden_leaderboard'),

  // ── Unofficial Awards (write-in nominations, migration 26)
  /** after the night: each award's winner (names and yearbook photos only) */
  unofficialWinners: () => rpc<UaWinner[]>('unofficial_winners'),
  unofficialAwards: (includeTest = false) => rpc<{ open: boolean; phase?: UaPhase; awards: UaAward[] }>('unofficial_awards', { p_token: guestToken.get(), p_include_test: includeTest }),
  unofficialVote: (award: number, key: string) => rpc<{ award: number; my_vote: string }>('unofficial_vote', { p_token: requireToken(), p_award: award, p_key: key }),
  unofficialRoster: () => rpc<{ usn: string; name: string }[]>('unofficial_roster'),
  unofficialNominate: (award: number, pick: { usn?: string; name?: string }) =>
    rpc<{ award: number; mine: string }>('unofficial_nominate', { p_token: requireToken(), p_award: award, p_usn: pick.usn ?? null, p_name: pick.name ?? null }),
  unofficialWithdraw: (award: number) => rpc<void>('unofficial_withdraw', { p_token: requireToken(), p_award: award }),
  unofficialShow: () => rpc<UaShowState>('unofficial_show_state'),
  huntCollectors: () => rpc<HuntCollector[]>('word_hunt_collectors'),
  huntMe: () => rpc<HuntMe>('word_hunt_me', { p_token: requireToken() }),

  // ── Memories
  async photos() {
    if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
    const { data, error } = await supabase.from('public_photos').select('*').order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    const list = data as Photo[];
    const thumbOf = (path: string) => path.replace(/\.(jpg|jpeg|png|webp)$/, '_t.jpg');
    const urls = await signedUrls('memories', [...list.map((p) => p.storage_path), ...list.map((p) => thumbOf(p.storage_path))]);
    // older uploads have no thumbnail: fall back to the full image
    return list.map((p) => ({ ...p, url: urls[p.storage_path], thumb: urls[thumbOf(p.storage_path)] ?? urls[p.storage_path] }));
  },
  async submitPhoto(file: File, caption: string, category: MemoryCategory, year_label?: string) {
    const token = requireToken();
    if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
    // full image (1400 px) + thumbnail (420 px) under the same id
    const id = crypto.randomUUID();
    const path = `pending/${id}.jpg`;
    const [full, thumb] = await Promise.all([downscale(file), downscale(file, 420, 0.72)]);
    for (const [name, blob] of [[path, full], [`pending/${id}_t.jpg`, thumb]] as const) {
      const { error } = await supabase.storage.from('memories').upload(name, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw new Error(error.message);
    }
    return rpc('submit_photo', { p_token: token, p_storage_path: path, p_caption: caption, p_category: category, p_year_label: year_label || null });
  },
  reactPhoto: (id: string) => rpc<number>('reaction_photo', { p_photo_id: id }),

  // ── Yearbook
  async yearbook() {
    if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
    const { data, error } = await supabase.from('public_yearbook').select('*').order('display_name');
    if (error) throw new Error(error.message);
    const list = data as YearbookEntry[];
    const urls = await signedUrls('portraits', list.map((y) => y.photo_path).filter(Boolean) as string[]);
    return list.map((y) => ({ ...y, photo_url: y.photo_path ? urls[y.photo_path] : undefined }));
  },
  async saveYearbook(entry: { display_name: string; favourite_memory: string; quote: string; one_word: string; message_to_juniors: string; photo?: File | null }) {
    const token = requireToken();
    let photo_path: string | null = null;
    if (entry.photo) photo_path = await upload('portraits', 'portraits', await downscale(entry.photo, 800), 'jpg');
    return rpc('upsert_yearbook', {
      p_token: token,
      p_display_name: entry.display_name,
      p_favourite_memory: entry.favourite_memory,
      p_quote: entry.quote,
      p_one_word: entry.one_word,
      p_message_to_juniors: entry.message_to_juniors,
      p_photo_path: photo_path,
    });
  },

  // ── Jukebox
  async songs() {
    if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
    const { data, error } = await supabase.from('public_songs').select('*').order('votes', { ascending: false }).order('created_at');
    if (error) throw new Error(error.message);
    return data as Song[];
  },
  requestSong: (title: string, artist: string, url: string, dedication: string) =>
    rpc('request_song', { p_token: requireToken(), p_title: title, p_artist: artist, p_url: url, p_dedication: dedication }),
  voteSong: (id: string) => rpc('vote_song', { p_token: requireToken(), p_song_id: id }),

  // ── Event state
  async eventState() {
    if (!backendConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
    const { data, error } = await supabase.from('event_state').select('*').eq('id', 1).single();
    if (error) throw new Error(error.message);
    return data as EventState;
  },
  async announcements() {
    const { data, error } = await supabase.from('announcements').select('*').eq('active', true).order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data as { id: string; title: string; body: string | null; created_at: string }[];
  },
};

/** Subscribe to Postgres changes on a table; returns an unsubscribe fn. Safe when offline. */
/** Live updates. Organizer screens (admin, projector) use websockets; guest phones poll
 * every ~25 s instead, so 1000 phones never hold 1000 open connections. Polling pauses while
 * the tab is hidden and refreshes as soon as the guest comes back. */
export const liveMode = { realtime: false };
const POLL_MS = 25_000;

export function live(table: string, onChange: (payload: any) => void, filter?: string) {
  if (!backendConfigured) return () => {};
  if (liveMode.realtime) {
    const ch = supabase
      .channel(`lw:${table}:${filter ?? 'all'}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, onChange)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }
  // jitter spreads requests so the whole room doesn't poll at the same second
  const period = POLL_MS + Math.random() * 8000;
  const tick = () => !document.hidden && onChange(null);
  const iv = window.setInterval(tick, period);
  const onVisible = () => !document.hidden && onChange(null);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(iv);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

// ─── the photobooth page (/photobooth, open to anyone with the link) ─────────
/** Keep a finished reel in the organisers' album: upload it (a new random file), then note it. */
export async function boothKeep(session: string, blob: Blob, look: string) {
  const path = `reels/${session}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from('photobooth').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error(error.message);
  await rpc<string>('booth_save', { p_session: session, p_path: path, p_look: look });
  return path;
}
/** Email this visit's reels to the guest, attached (base64 JPEGs). */
export const boothSend = (session: string, email: string, images: string[]) =>
  rpc<{ sent: boolean; reels: number }>('booth_send', { p_session: session, p_email: email, p_images: images });
