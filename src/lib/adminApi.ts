// Organizer-only data functions. Every call relies on RLS / organizer RPCs server-side;
// nothing here is trusted by the database.
import { supabase } from './supabase';
import { downscale, type EventState, type MemoryCategory, type Nominee, type Poll, type Song, type WhisperCategory } from './api';

export type ModStatus = 'pending' | 'approved' | 'rejected';
export type ProjectorMode = EventState['projector_mode'];

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  fail(error);
  return data as T;
}

export async function signedUrls(bucket: string, paths: (string | null | undefined)[], expires = 3600) {
  const list = Array.from(new Set(paths.filter(Boolean) as string[]));
  const out: Record<string, string> = {};
  if (!list.length) return out;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(list, expires);
  fail(error);
  data?.forEach((d) => d.signedUrl && d.path && (out[d.path] = d.signedUrl));
  return out;
}

async function removeObjects(bucket: string, path: string | null | undefined) {
  if (!path) return;
  try {
    await supabase.storage.from(bucket).remove([path]);
  } catch {
    /* best effort */
  }
}

// ─── Auth ────────────────────────────────────────────────────────────────────
export const isOrganizer = () => rpc<boolean>('is_organizer');

// ─── Overview ────────────────────────────────────────────────────────────────
export interface AdminStats {
  registered: number;
  arrived: number;
  /** food coupons scanned at the counter */
  fed: number;
  pendingWhispers: number;
  pendingPhotos: number;
  pendingYearbook: number;
}

async function count(q: PromiseLike<{ count: number | null; error: { message: string } | null }>) {
  const { count: c, error } = await q;
  fail(error);
  return c ?? 0;
}

export async function loadStats(): Promise<AdminStats> {
  const head = { count: 'exact' as const, head: true };
  const [registered, arrived, fed, pendingWhispers, pendingPhotos, pendingYearbook] = await Promise.all([
    count(supabase.from('guests').select('id', head)),
    count(supabase.from('guests').select('id', head).not('checked_in_at', 'is', null)),
    count(supabase.from('guests').select('id', head).not('food_served_at', 'is', null)),
    count(supabase.from('whispers').select('id', head).eq('status', 'pending')),
    count(supabase.from('photos').select('storage_path', head).eq('status', 'pending')),
    count(supabase.from('yearbook_entries').select('guest_id', head).eq('status', 'pending')),
  ]);
  return { registered, arrived, fed, pendingWhispers, pendingPhotos, pendingYearbook };
}

// ─── Guests & check-in ───────────────────────────────────────────────────────
export interface AdminGuest {
  tagline?: string | null;
  id: string;
  guest_code: string;
  full_name: string;
  email: string;
  student_id: string;
  department: string;
  batch: string;
  dietary: string | null;
  photo_path: string | null;
  checked_in_at: string | null;
  checkin_method: 'qr' | 'manual' | null;
  /** when the food coupon was scanned */
  food_served_at?: string | null;
  created_at: string;
}
const GUEST_COLS = 'id, guest_code, full_name, email, student_id, department, batch, dietary, photo_path, tagline, checked_in_at, checkin_method, food_served_at, created_at';

/** Strip characters that would break a PostgREST `or()` filter or act as LIKE wildcards. */
const cleanTerm = (s: string) => s.replace(/[,()%*_\\"']/g, ' ').trim();

export async function listGuests(search = '', limit = 1000): Promise<AdminGuest[]> {
  let q = supabase.from('guests').select(GUEST_COLS).order('created_at', { ascending: false }).limit(limit);
  const t = cleanTerm(search);
  if (t) q = q.or(`full_name.ilike.%${t}%,guest_code.ilike.%${t}%,email.ilike.%${t}%`);
  const { data, error } = await q;
  fail(error);
  return data as AdminGuest[];
}

export async function listAllGuests(): Promise<AdminGuest[]> {
  const out: AdminGuest[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('guests')
      .select(GUEST_COLS)
      .order('created_at', { ascending: true })
      .range(from, from + 999);
    fail(error);
    out.push(...(data as AdminGuest[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function recentArrivals(limit = 12) {
  const { data, error } = await supabase
    .from('guests')
    .select('id, full_name, department, batch, checked_in_at, checkin_method')
    .not('checked_in_at', 'is', null)
    .order('checked_in_at', { ascending: false })
    .limit(limit);
  fail(error);
  return data as Pick<AdminGuest, 'id' | 'full_name' | 'department' | 'batch' | 'checked_in_at' | 'checkin_method'>[];
}

export interface CheckInResult {
  status: 'ok' | 'duplicate' | 'invalid' | 'food_ok' | 'food_duplicate';
  /** which QR was scanned: the entry pass or the food coupon */
  kind?: 'entry' | 'food';
  food_served_at?: string | null;
  reason?: string;
  guest_code?: string;
  full_name?: string;
  department?: string;
  batch?: string;
  checked_in_at?: string;
  photo_path?: string | null;
}
export const checkInQr = (payload: string) => rpc<CheckInResult>('check_in_qr', { p_payload: payload });
export const checkInManual = (guestId: string) => rpc<CheckInResult>('check_in_manual', { p_guest_id: guestId });
export const undoCheckIn = (guestId: string) => rpc<void>('undo_check_in', { p_guest_id: guestId });
export const reissuePass = (guestId: string) => rpc<{ token: string }>('reissue_pass', { p_guest_id: guestId });

export async function findGuestByCode(code: string) {
  const { data, error } = await supabase.from('guests').select('id').eq('guest_code', code.trim().toUpperCase()).maybeSingle();
  fail(error);
  return (data as { id: string } | null)?.id ?? null;
}

// ─── Whispers ────────────────────────────────────────────────────────────────
export interface AdminWhisper {
  id: string;
  category: WhisperCategory;
  body: string;
  voice_path: string | null;
  voice_seconds: number | null;
  status: ModStatus;
  featured: boolean;
  on_projector: boolean;
  reveal_at: string | null;
  auto_flags: string[];
  /** how many visitors reported it (who reported is never stored) */
  report_count: number;
  created_at: string;
  moderated_at: string | null;
  to_name: string | null;
}
const WHISPER_COLS = 'id, category, body, voice_path, voice_seconds, status, featured, on_projector, reveal_at, auto_flags, created_at, moderated_at, to_name, report_count';

export type WhisperView = ModStatus | 'featured' | 'reported';

export async function listWhispers(view: WhisperView): Promise<AdminWhisper[]> {
  let q = supabase.from('whispers').select(WHISPER_COLS);
  if (view === 'featured') q = q.eq('status', 'approved').eq('featured', true).order('created_at', { ascending: false });
  else if (view === 'reported') q = q.gt('report_count', 0).order('report_count', { ascending: false }).order('created_at', { ascending: false });
  else q = q.eq('status', view).order('created_at', { ascending: view === 'pending' });
  const { data, error } = await q.limit(300);
  fail(error);
  return data as AdminWhisper[];
}

/** Report reasons for one note: never who sent them. */
export const whisperReports = (id: string) => rpc<{ reason: string | null; created_at: string }[]>('admin_whisper_reports', { p_whisper_id: id });
export const clearWhisperReports = (id: string) => rpc<void>('admin_clear_reports', { p_whisper_id: id });

export async function updateWhisper(id: string, patch: Partial<Pick<AdminWhisper, 'status' | 'featured' | 'on_projector' | 'reveal_at'>>) {
  const body: Record<string, unknown> = { ...patch };
  if (patch.status) body.moderated_at = new Date().toISOString();
  const { data, error } = await supabase.from('whispers').update(body).eq('id', id).select('id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was updated (no permission?)');
}

export async function deleteWhisper(w: Pick<AdminWhisper, 'id' | 'voice_path'>) {
  const { data, error } = await supabase.from('whispers').delete().eq('id', w.id).select('id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was deleted (no permission?)');
  await removeObjects('whisper-voice', w.voice_path);
}

export async function whisperVoiceUrl(path: string) {
  const urls = await signedUrls('whisper-voice', [path], 900);
  if (!urls[path]) throw new Error('Could not sign the audio link');
  return urls[path];
}

// ─── Awards ──────────────────────────────────────────────────────────────────
export interface PollBundle {
  polls: Poll[];
  nominees: Nominee[];
  tallies: Record<string, number>; // nominee_id -> votes
}

export async function loadPolls(): Promise<PollBundle> {
  const [p, n, t] = await Promise.all([
    supabase.from('polls').select('id, title, subtitle, sort_order, status, show_live_results, winner_id').order('sort_order').order('created_at'),
    supabase.from('nominees').select('id, poll_id, name, caption, photo_url, sort_order').order('sort_order').order('created_at'),
    supabase.rpc('admin_poll_results'),
  ]);
  fail(p.error);
  fail(n.error);
  fail(t.error);
  const tallies: Record<string, number> = {};
  (t.data as { nominee_id: string; votes: number }[] | null)?.forEach((r) => (tallies[r.nominee_id] = r.votes));
  return { polls: p.data as Poll[], nominees: n.data as Nominee[], tallies };
}

export async function createPoll(input: { title: string; subtitle: string; sort_order: number }) {
  const { error } = await supabase.from('polls').insert({
    title: input.title.trim(),
    subtitle: input.subtitle.trim() || null,
    sort_order: input.sort_order,
  });
  fail(error);
}
export async function updatePoll(id: string, patch: Partial<Pick<Poll, 'status' | 'show_live_results' | 'title' | 'subtitle' | 'sort_order'>>) {
  const { error } = await supabase.from('polls').update(patch).eq('id', id);
  fail(error);
}
export async function deletePoll(id: string) {
  const { error } = await supabase.from('polls').delete().eq('id', id);
  fail(error);
}
export async function addNominee(input: { poll_id: string; name: string; caption: string; photo_url: string; sort_order: number }) {
  const { error } = await supabase.from('nominees').insert({
    poll_id: input.poll_id,
    name: input.name.trim(),
    caption: input.caption.trim() || null,
    photo_url: input.photo_url.trim() || null,
    sort_order: input.sort_order,
  });
  fail(error);
}
export async function removeNominee(id: string) {
  const { error } = await supabase.from('nominees').delete().eq('id', id);
  fail(error);
}
export const revealPoll = (pollId: string) => rpc<{ winner_id: string | null }>('reveal_poll', { p_poll_id: pollId });

// ─── Photos ──────────────────────────────────────────────────────────────────
export interface AdminPhoto {
  id: string;
  storage_path: string;
  caption: string | null;
  category: MemoryCategory;
  year_label: string | null;
  status: ModStatus;
  featured: boolean;
  reactions: number;
  created_at: string;
  url?: string;
}
export async function listPhotos(status: ModStatus): Promise<AdminPhoto[]> {
  const { data, error } = await supabase
    .from('photos')
    .select('id, storage_path, caption, category, year_label, status, featured, reactions, created_at')
    .eq('status', status)
    .order('created_at', { ascending: status === 'pending' })
    .limit(300);
  fail(error);
  const list = data as AdminPhoto[];
  const urls = await signedUrls('memories', list.map((p) => p.storage_path));
  return list.map((p) => ({ ...p, url: urls[p.storage_path] }));
}
export async function updatePhoto(id: string, patch: Partial<Pick<AdminPhoto, 'status' | 'featured'>>) {
  const { data, error } = await supabase.from('photos').update(patch).eq('id', id).select('id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was updated (no permission?)');
}
export async function deletePhoto(p: Pick<AdminPhoto, 'id' | 'storage_path'>) {
  const { data, error } = await supabase.from('photos').delete().eq('id', p.id).select('id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was deleted (no permission?)');
  await removeObjects('memories', p.storage_path);
  await removeObjects('memories', p.storage_path.replace(/\.(jpg|jpeg|png|webp)$/, '_t.jpg'));
}

/** Organizer upload for the vestibule gallery: approved immediately, 1400 px + 420 px thumbnail. */
export async function addGalleryPhoto(file: File, caption: string) {
  const id = crypto.randomUUID();
  const path = `gallery/${id}.jpg`;
  const [full, thumb] = await Promise.all([downscale(file), downscale(file, 640, 0.8)]);
  for (const [name, blob] of [[path, full], [`gallery/${id}_t.jpg`, thumb]] as const) {
    const { error } = await supabase.storage.from('memories').upload(name, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw new Error(error.message);
  }
  const { error } = await supabase.from('photos').insert({ storage_path: path, caption: caption.trim() || null, status: 'approved' });
  if (error) {
    await removeObjects('memories', path);
    await removeObjects('memories', `gallery/${id}_t.jpg`);
    throw new Error(error.message);
  }
}

// ─── Profile photo and tagline (organizer edit) ──────────────────────────────
/**
 * Changes a guest's profile photo and/or yearbook tagline everywhere they appear (registration and
 * yearbook entry). A new photo is shrunk, uploaded first, and the old file removed only after the
 * change is saved; if saving fails, the new upload is removed again.
 */
export async function updateProfile(guestId: string, change: { photo?: File | null; tagline?: string | null }) {
  let newPath: string | null = null;
  if (change.photo) {
    const blob = await downscale(change.photo, 800);
    newPath = `portraits/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage.from('portraits').upload(newPath, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw new Error(error.message);
  }
  try {
    const res = await rpc<{ replaced_photo: string | null }>('admin_update_profile', {
      p_guest_id: guestId,
      p_photo_path: newPath,
      p_tagline: change.tagline ?? null,
    });
    await removeObjects('portraits', res.replaced_photo);
  } catch (e) {
    await removeObjects('portraits', newPath);
    throw e;
  }
}

// ─── Unofficial Awards ───────────────────────────────────────────────────────
export interface UaTallyRow { key: string; name: string; usn: string | null; votes: number }
export interface UaAdminAward {
  id: number; emoji: string; title: string; blurb: string; test: boolean; winner_key: string | null; total: number;
  /** votes cast in the voting round (totals only) */
  vote_total?: number;
  tally: UaTallyRow[];
  /** nominations phase: the top named; voting phase: the 4 finalists with their vote counts */
  nominees: { key: string; name: string; votes: number; winner: boolean }[];
}
export const listUnofficial = () =>
  rpc<{ open: boolean; phase?: 'nominate' | 'vote'; test_on: boolean; award: number | null; step: number; awards: UaAdminAward[] }>('admin_unofficial');
/** Nominations → voting on each award's top 4 (opens voting), or back to nominations. */
export const setUnofficialPhase = (phase: 'nominate' | 'vote') => rpc<void>('admin_unofficial_phase', { p_phase: phase });
export const setUnofficialOpen = (open: boolean) => rpc<void>('admin_unofficial_set', { p_open: open });
/** Show or hide the organisers' test award (Best VISTA Member) for every guest. */
export const setUnofficialTest = (on: boolean) => rpc<void>('admin_unofficial_test', { p_on: on });
export const mergeUnofficial = (award: number, from: string, into: string) => rpc<void>('admin_unofficial_merge', { p_award: award, p_from: from, p_into: into });
export const removeUnofficial = (award: number, key: string) => rpc<void>('admin_unofficial_remove', { p_award: award, p_key: key });
export const pickUnofficialWinner = (award: number, key: string | null) => rpc<void>('admin_unofficial_winner', { p_award: award, p_key: key });
/** Move the show; a null award ends it and returns the projector to ambient. */
export const showUnofficial = (award: number | null, step: number) => rpc<void>('admin_unofficial_show', { p_award: award, p_step: step });

// ─── All the games (admin Games page) ─────────────────────────────────────────
export interface GamesStats {
  registered: number;
  players: number;
  playing_today: number;
  week: { day: string; players: number }[];
  wordle: {
    players: number; plays: number; solved: number; today_word: string | null; today_players: number; today_solved: number;
    avg_guesses: number | null; spread: { guesses: number; count: number }[];
    leaders: { name: string; solved: number; guesses: number }[];
  };
  hidden: { players: number; items: number; finished: number; avg_found: number | null; per_item: { item: string; found: number }[]; leaders: { name: string; found: number; done_at: string | null }[] };
  hunt: { players: number; rounds: number; batch: number; leaders: { name: string; score: number; found: number; seconds: number; rounds: number }[]; collectors: { name: string; collected: number }[] };
  bingo: { players: number; ticks: number; bingos: number; full: number; per_square: { label: string; ticked: number }[]; leaders: { name: string; at: string; full: boolean }[] };
}
export const listGames = () => rpc<GamesStats>('admin_games');
/** Who is playing right now (last 10 minutes) and the overall leaderboard across all four games. */
export interface GamesLive {
  now: { name: string; games: string; at: string }[];
  overall: { name: string; total: number; wordle: number; hidden: number; hunt: number; bingo: number; games: number }[];
}
export const listGamesLive = () => rpc<GamesLive>('admin_games_live');

// ─── Farewell Bingo ──────────────────────────────────────────────────────────
export interface BingoPlayer { guest_id: string; name: string; department: string | null; done: number; lines: number; bingo_at: string | null; full_at: string | null; last_at: string }
export interface BingoRecent { guest_id: string; name: string; pos: number; label: string; at: string; photo: string | null }
// ─── Paris Passport ──────────────────────────────────────────────────────────
export interface PassportTop { name: string; stamps: number; complete: boolean }
export const listPassports = () => rpc<{ guests: number; complete: number; avg: number | null; total: number; top: PassportTop[] }>('admin_passports');
// ─── Time capsule ────────────────────────────────────────────────────────────
export interface CapsuleLetter { id?: string; name: string; department: string | null; to_name?: string | null; deliver_to: string; body: string; created_at: string; updated_at: string; sent_at: string | null; send_error: string | null }
export const listCapsules = () =>
  rpc<{ count: number; sent: number; failed: number; closes_at: string; delivers_at: string; letters: CapsuleLetter[] }>('admin_time_capsules');
export const listBingo = () => rpc<{ players: BingoPlayer[]; recent: BingoRecent[] }>('admin_bingo');
/** Take back a tick that doesn't count (the guest's bingo is recalculated). */
export const removeBingo = (guest: string, pos: number) => rpc<void>('admin_bingo_remove', { p_guest: guest, p_pos: pos });

// ─── Yearbook ────────────────────────────────────────────────────────────────
export interface AdminYearbookRow {
  guest_id: string;
  guest_code: string;
  student_id: string;
  display_name: string;
  department: string | null;
  photo_path: string | null;
  favourite_memory: string | null;
  quote: string | null;
  one_word: string | null;
  message_to_juniors: string | null;
  status: ModStatus;
  updated_at: string;
  photo_url?: string;
}
export async function listYearbook(): Promise<AdminYearbookRow[]> {
  const rows = await rpc<AdminYearbookRow[]>('admin_yearbook');
  let urls: Record<string, string> = {};
  try {
    urls = await signedUrls('portraits', rows.map((r) => r.photo_path));
  } catch {
    /* portraits are optional */
  }
  return rows.map((r) => ({ ...r, photo_url: r.photo_path ? urls[r.photo_path] : undefined }));
}
export async function setYearbookStatus(guestId: string, status: ModStatus) {
  const { data, error } = await supabase.from('yearbook_entries').update({ status }).eq('guest_id', guestId).select('guest_id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was updated (no permission?)');
}

// ─── Jukebox ─────────────────────────────────────────────────────────────────
export async function listSongs(): Promise<Song[]> {
  const { data, error } = await supabase
    .from('songs')
    .select('id, title, artist, url, dedication, status, votes, played_at, created_at')
    .order('votes', { ascending: false })
    .order('created_at');
  fail(error);
  return data as Song[];
}
export async function setSongStatus(id: string, status: Song['status']) {
  const now = new Date().toISOString();
  if (status === 'playing') {
    // Only one song may be "playing": retire the previous one first.
    const { error: e1 } = await supabase.from('songs').update({ status: 'played', played_at: now }).eq('status', 'playing').neq('id', id);
    fail(e1);
  }
  const patch: Record<string, unknown> = { status };
  if (status === 'played') patch.played_at = now;
  const { data, error } = await supabase.from('songs').update(patch).eq('id', id).select('id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was updated (no permission?)');
}
export async function deleteSong(id: string) {
  const { error } = await supabase.from('songs').delete().eq('id', id);
  fail(error);
}

// ─── Announcements ───────────────────────────────────────────────────────────
export interface Announcement {
  id: string;
  title: string;
  body: string | null;
  active: boolean;
  created_at: string;
}
export async function listAnnouncements(): Promise<Announcement[]> {
  const { data, error } = await supabase.from('announcements').select('id, title, body, active, created_at').order('created_at', { ascending: false });
  fail(error);
  return data as Announcement[];
}
export async function createAnnouncement(title: string, body: string) {
  const { error } = await supabase.from('announcements').insert({ title: title.trim(), body: body.trim() || null, active: true });
  fail(error);
}
export async function setAnnouncementActive(id: string, active: boolean) {
  const { error } = await supabase.from('announcements').update({ active }).eq('id', id);
  fail(error);
}
export async function deleteAnnouncement(id: string) {
  const { error } = await supabase.from('announcements').delete().eq('id', id);
  fail(error);
}

// ─── Projector / event state ─────────────────────────────────────────────────
export async function loadEventState(): Promise<EventState> {
  const { data, error } = await supabase.from('event_state').select('*').eq('id', 1).single();
  fail(error);
  return data as EventState;
}
export async function patchEventState(patch: Partial<Omit<EventState, 'updated_at'>>) {
  const { data, error } = await supabase
    .from('event_state')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', 1)
    .select('id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was updated (no permission?)');
}

// ─── Photobooth ──────────────────────────────────────────────────────────────
export interface BoothReel { id: string; session: string; look: string; created_at: string; sent_to: string | null; sent_at: string | null; url: string | null }
/** Keep a finished reel in the organisers' album (private bucket), then note it. */
export async function boothKeep(session: string, blob: Blob, look: string) {
  const path = `reels/${session}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from('photobooth').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  fail(error);
  await rpc<string>('admin_booth_save', { p_session: session, p_path: path, p_look: look });
  return path;
}
/** Email every reel of this visit to the guest, attached as JPEGs (base64). */
export const boothSend = (session: string, email: string, images: string[]) =>
  rpc<{ sent: boolean; reels: number }>('admin_booth_send', { p_session: session, p_email: email, p_images: images });
export const boothAlbum = (limit = 200) => rpc<{ count: number; emailed: number; reels: BoothReel[] }>('admin_booth_album', { p_limit: limit });
/** Remove a reel from the album: its record, then its picture in storage. */
export async function boothDelete(id: string) {
  const path = await rpc<string | null>('admin_booth_delete', { p_id: id });
  if (path) {
    const { error } = await supabase.storage.from('photobooth').remove([path]);
    fail(error);
  }
}
