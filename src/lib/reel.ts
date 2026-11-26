// The Last Rewind's reel photos (film strip and Polaroids), managed by organizers.
// Guests read them on the yearbook site through the reel_feed view once the yearbook is open;
// see supabase/migrations/20261125000046_reel_photos.sql.
import { supabase } from './supabase';
import { asset } from './base';

export const REEL_MAX = 70;
/** How many photos the yearbook shipped with (public/reel-import, copied from its data/reel.json). */
export const YEARBOOK_REEL_COUNT = 24;
export const REEL_CAPTION_MAX = 80;
const BUCKET = 'reel';

export interface ReelPhoto {
  id: string;
  photo_path: string;
  thumb_path: string;
  caption: string;
  position: number;
  width: number | null;
  height: number | null;
  created_at: string;
  photo_url?: string;
  thumb_url?: string;
}

/** What the yearbook preview receives, in reel order. */
export interface ReelPreviewItem {
  photo: string;
  thumb: string;
  caption: string;
  width: number | null;
  height: number | null;
}

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

async function sign(paths: string[], expires: number) {
  const out: Record<string, string> = {};
  if (!paths.length) return out;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, expires);
  fail(error);
  data?.forEach((d) => d.signedUrl && d.path && (out[d.path] = d.signedUrl));
  return out;
}

export async function listReel(expires = 3600): Promise<ReelPhoto[]> {
  const { data, error } = await supabase
    .from('reel_photos')
    .select('id, photo_path, thumb_path, caption, position, width, height, created_at')
    .order('position')
    .order('created_at');
  fail(error);
  const rows = data as ReelPhoto[];
  const urls = await sign(rows.flatMap((r) => [r.photo_path, r.thumb_path]), expires);
  return rows.map((r) => ({ ...r, photo_url: urls[r.photo_path], thumb_url: urls[r.thumb_path] }));
}

/** The reel for the organizer preview: https signed links only, position order. */
export async function reelForPreview(): Promise<ReelPreviewItem[]> {
  const rows = await listReel(3600);
  return rows
    .filter((r) => r.photo_url && r.thumb_url)
    .map((r) => ({ photo: r.photo_url!, thumb: r.thumb_url!, caption: r.caption, width: r.width, height: r.height }));
}

// ─── Resizing in the browser ─────────────────────────────────────────────────
/** Decodes with EXIF orientation applied, so phone photos come out the right way up. */
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try {
      // <img> also honours EXIF orientation (CSS image-orientation defaults to from-image).
      // A data: URL, because the host's CSP refuses blob: images.
      const url = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = () => rej(new Error('PHOTO_UNREADABLE'));
        r.readAsDataURL(file);
      });
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new Error('PHOTO_UNREADABLE');
    }
  }
}

function render(image: ImageBitmap | HTMLImageElement, max: number, quality: number) {
  const [w, h] = image instanceof HTMLImageElement ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, c.width, c.height);
  return new Promise<{ blob: Blob; width: number; height: number }>((res, rej) =>
    c.toBlob((b) => (b ? res({ blob: b, width: c.width, height: c.height }) : rej(new Error('PHOTO_UNREADABLE'))), 'image/jpeg', quality),
  );
}

/** A full image (longest side 1600 px) and a thumbnail (320 px), both JPEG. */
export async function prepareReelPhoto(file: File) {
  const image = await decode(file);
  try {
    const full = await render(image, 1600, 0.82);
    const thumb = await render(image, 320, 0.72);
    return { full, thumb };
  } finally {
    if ('close' in image) image.close();
  }
}

async function remove(paths: string[]) {
  try {
    await supabase.storage.from(BUCKET).remove(paths);
  } catch {
    /* best effort */
  }
}

/** Uploads both files, then adds the row at the end of the reel (the database refuses a 71st). */
export async function addReelPhoto(file: File, caption = '') {
  const { full, thumb } = await prepareReelPhoto(file);
  const id = crypto.randomUUID();
  const photo_path = `full/${id}.jpg`;
  const thumb_path = `thumb/${id}.jpg`;
  for (const [path, blob] of [[photo_path, full.blob], [thumb_path, thumb.blob]] as const) {
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) {
      await remove([photo_path, thumb_path]);
      throw new Error(error.message);
    }
  }
  const { error } = await supabase.from('reel_photos').insert({
    photo_path,
    thumb_path,
    caption: caption.trim().slice(0, REEL_CAPTION_MAX),
    width: full.width,
    height: full.height,
  });
  if (error) {
    await remove([photo_path, thumb_path]);
    throw new Error(error.message);
  }
}

export async function setReelCaption(id: string, caption: string) {
  const { data, error } = await supabase
    .from('reel_photos')
    .update({ caption: caption.trim().slice(0, REEL_CAPTION_MAX) })
    .eq('id', id)
    .select('id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was updated (no permission?)');
}

export async function reorderReel(ids: string[]) {
  const { error } = await supabase.rpc('reel_reorder', { p_ids: ids });
  fail(error);
}

/** Removes photos from the reel and deletes both files of each. */
export async function deleteReelPhotos(list: Pick<ReelPhoto, 'id' | 'photo_path' | 'thumb_path'>[]) {
  if (!list.length) return;
  const { data, error } = await supabase
    .from('reel_photos')
    .delete()
    .in('id', list.map((p) => p.id))
    .select('id');
  fail(error);
  if (!data?.length) throw new Error('Nothing was deleted (no permission?)');
  const gone = new Set((data as { id: string }[]).map((d) => d.id));
  await remove(list.filter((p) => gone.has(p.id)).flatMap((p) => [p.photo_path, p.thumb_path]));
}

export const deleteReelPhoto = (p: Pick<ReelPhoto, 'id' | 'photo_path' | 'thumb_path'>) => deleteReelPhotos([p]);

/**
 * Copies the yearbook's original reel (the 24 photos it shipped with, kept in public/reel-import
 * because the yearbook site doesn't allow cross-site reads) into the uploader, in the same order,
 * so organizers can reorder or remove them like any other photo.
 */
export async function importYearbookReel(onProgress: (done: number, total: number) => void) {
  const res = await fetch(asset('reel-import/manifest.json'), { cache: 'no-cache' });
  if (!res.ok) throw new Error('The original reel photos could not be loaded.');
  const list = (await res.json()) as { file: string; caption: string }[];
  let done = 0;
  onProgress(0, list.length);
  for (const item of list) {
    const r = await fetch(asset(`reel-import/${item.file}`));
    if (!r.ok) throw new Error(`Could not load ${item.file} from the original reel.`);
    await addReelPhoto(new File([await r.blob()], item.file, { type: 'image/jpeg' }), item.caption);
    onProgress(++done, list.length);
  }
  return done;
}
