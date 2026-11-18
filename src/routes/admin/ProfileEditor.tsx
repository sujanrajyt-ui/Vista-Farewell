import { useEffect, useState } from 'react';
import { signedUrls, updateProfile } from '../../lib/adminApi';
import { friendly, photoThumbnail } from '../../lib/api';
import { Modal, useToast } from './ui';

export interface ProfileTarget {
  id: string;
  full_name: string;
  student_id: string;
  photo_path: string | null;
  tagline: string | null;
}

const MAX_PHOTO = 8 * 1024 * 1024;

/** Organizer edit of a guest's profile photo and yearbook tagline (both registration and yearbook). */
export function ProfileEditor({ guest, onClose, onSaved }: { guest: ProfileTarget | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [current, setCurrent] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [tagline, setTagline] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPhoto(null);
    setPreview(null);
    setError(null);
    setCurrent(null);
    setTagline(guest?.tagline ?? '');
    if (!guest?.photo_path) return;
    let live = true;
    signedUrls('portraits', [guest.photo_path])
      .then((urls) => live && setCurrent(urls[guest.photo_path!] ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [guest?.id]);

  async function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setError(null);
    if (!f) return;
    if (f.size > MAX_PHOTO) return setError('That photo is larger than 8 MB.');
    try {
      setPreview(await photoThumbnail(f));
      setPhoto(f);
    } catch (err) {
      e.target.value = '';
      setError(friendly(err));
    }
  }

  async function save() {
    if (!guest) return;
    const t = tagline.trim();
    const taglineChanged = t !== (guest.tagline ?? '').trim();
    if (!photo && !taglineChanged) return setError('Nothing changed yet.');
    if (taglineChanged && t.length === 1) return setError('A tagline needs at least 2 characters (or empty to clear it).');
    setBusy(true);
    setError(null);
    try {
      await updateProfile(guest.id, { photo, tagline: taglineChanged ? t : null });
      toast.ok(`Updated ${guest.full_name}`);
      onSaved();
      onClose();
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!guest} title={guest ? `Edit ${guest.full_name} · ${guest.student_id}` : 'Edit profile'} onClose={() => !busy && onClose()}>
      {guest && (
        <div className="space-y-4 text-sm">
          <p className="text-xs text-ivory/55">Changes the photo and tagline on their registration and their yearbook entry. The approval status stays as it is.</p>
          <div className="flex items-center gap-4">
            {preview || current ? (
              <img src={preview ?? current ?? ''} alt="" className="h-24 w-24 shrink-0 rounded-sm object-cover" />
            ) : (
              <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-sm bg-ivory/10 text-xs text-ivory/40">No photo</div>
            )}
            <label className="block">
              <span className="mb-1 block text-xs text-ivory/60">{preview ? 'New photo (not saved yet)' : 'Replace the photo'}</span>
              <input type="file" accept="image/*" onChange={(e) => void choose(e)} className="block w-full text-xs text-ivory/80 file:mr-3 file:rounded-sm file:border file:border-ivory/30 file:bg-transparent file:px-3 file:py-1.5 file:text-ivory" />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs text-ivory/60">Yearbook tagline ({tagline.length}/120)</span>
            <textarea className="input min-h-[72px] w-full" maxLength={120} value={tagline} onChange={(e) => setTagline(e.target.value)} />
          </label>
          {error && <p className="rounded-sm border border-red-400/40 bg-red-500/10 px-3 py-2 text-red-200">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className="btn" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button className="btn-solid" disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
