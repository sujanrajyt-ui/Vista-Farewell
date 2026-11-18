import { useEffect, useState } from 'react';
import { api, downscale, friendly, photoThumbnail, type MyProfile as Profile } from '../lib/api';
import { Notice, Spinner } from './ui';

const MAX_PHOTO = 8 * 1024 * 1024;

const STATUS: Record<string, string> = {
  approved: 'In The Last Rewind yearbook.',
  pending: 'Waiting for an organizer to approve it for the yearbook.',
  rejected: 'Not used in the yearbook. Try a clearer photo of yourself, and it will be checked again.',
};

/** "Your profile" on My Invitation: the guest's photo and tagline, and a way to change them. */
export function MyProfile({ heading = 'Your profile' }: { heading?: string }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [tagline, setTagline] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.myProfile().then(setProfile).catch((e) => setLoadErr(friendly(e)));
  }, []);

  const start = () => {
    setEditing(true);
    setSaved(false);
    setPhoto(null);
    setPreview(null);
    setError(null);
    setTagline(profile?.tagline ?? '');
  };

  async function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setError(null);
    if (!f) return;
    if (f.size > MAX_PHOTO) return setError('That photo is larger than 8 MB. Please choose a smaller one.');
    try {
      setPreview(await photoThumbnail(f));
      // our own copy now: some phones stop letting the page read a picked file later
      setPhoto(new File([await downscale(f, 800)], 'portrait.jpg', { type: 'image/jpeg' }));
    } catch (err) {
      e.target.value = '';
      setError(friendly(err));
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const t = tagline.trim();
    const taglineChanged = t !== (profile?.tagline ?? '').trim();
    if (!photo && !taglineChanged) return setError('Nothing changed yet.');
    if (taglineChanged && t.length === 1) return setError('A tagline needs at least two characters, or leave it empty.');
    setBusy(true);
    setError(null);
    try {
      setProfile(await api.updateMyProfile({ photo, tagline: taglineChanged ? t : null }));
      setEditing(false);
      setSaved(true);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  const field =
    'block w-full rounded-sm border border-champagne/30 bg-white/5 px-3 py-2 text-[16px] text-ivory placeholder:text-ivory/35 focus:border-champagne focus:outline-none focus:ring-2 focus:ring-champagne/30';

  return (
    <section aria-labelledby="profile-h" className="mt-12">
      <h2 id="profile-h" className="font-display text-2xl text-ivory">{heading}</h2>
      <p className="mt-1 text-[13px] leading-snug text-ivory/60">This photo and tagline are on your pass and your page in The Last Rewind yearbook.</p>
      {loadErr ? (
        <div className="mt-3"><Notice tone="error">{loadErr}</Notice></div>
      ) : !profile ? (
        <div className="py-6 text-champagne"><Spinner /></div>
      ) : !editing ? (
        <div className="mt-4 flex gap-4">
          {profile.photo_url ? (
            <img src={profile.photo_url} alt="Your profile photo" className="h-28 w-28 shrink-0 rounded-sm border border-champagne/30 object-cover" />
          ) : (
            <div className="grid h-28 w-28 shrink-0 place-items-center rounded-sm border border-champagne/20 text-[12px] text-ivory/40">No photo</div>
          )}
          <div className="min-w-0">
            <p className="font-serif text-[19px] italic leading-snug text-ivory">{profile.tagline ? `“${profile.tagline}”` : 'No tagline yet.'}</p>
            {profile.yearbook_status && <p className="mt-2 text-[12px] leading-snug text-champagne/80">{STATUS[profile.yearbook_status]}</p>}
            {saved && <p className="mt-2 text-[12px] text-ivory/70">Saved. An organizer will check it before it shows in the yearbook.</p>}
            <button className="plate-ghost mt-3 min-h-[44px]" onClick={start}>Change photo or tagline</button>
          </div>
        </div>
      ) : (
        <form onSubmit={save} className="mt-4 space-y-3" noValidate>
          <div className="flex items-center gap-4">
            {preview || profile.photo_url ? (
              <img src={preview ?? profile.photo_url ?? ''} alt="" className="h-24 w-24 shrink-0 rounded-sm border border-champagne/30 object-cover" />
            ) : null}
            <label className="block min-w-0">
              <span className="mb-1 block text-[13px] text-ivory/80">{preview ? 'New photo (not saved yet)' : 'New photo (optional)'}</span>
              <input type="file" accept="image/*" onChange={(e) => void choose(e)} className="block w-full text-[13px] text-ivory/80 file:mr-3 file:min-h-[40px] file:rounded-sm file:border file:border-champagne/40 file:bg-transparent file:px-3 file:text-[12px] file:uppercase file:tracking-[0.12em] file:text-ivory" />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-[13px] text-ivory/80">Yearbook tagline, optional ({tagline.length}/120)</span>
            <textarea className={`${field} min-h-[72px] resize-none`} maxLength={120} value={tagline} onChange={(e) => setTagline(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
          </label>
          <p className="text-[12px] leading-snug text-ivory/55">Changes go back to an organizer for approval before they appear in the yearbook.</p>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex gap-3">
            <button type="submit" disabled={busy} className="plate min-h-[46px] flex-1">{busy ? <Spinner /> : null}Save</button>
            <button type="button" disabled={busy} className="plate-ghost min-h-[46px]" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
