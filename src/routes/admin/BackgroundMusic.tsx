import { useState } from 'react';
import { supabase, backendConfigured } from '../../lib/supabase';
import { friendly } from '../../lib/api';
import { loadEventState, patchEventState } from '../../lib/adminApi';
import { Card, ErrorBox, PageHeader, Spinner, Toggle, useLoad, useToast } from './ui';

const MAX_BYTES = 15 * 1024 * 1024;

/** Background music for the whole site. It plays quietly once a guest turns sound on
 * (browsers never allow autoplay). Only upload music you have the rights to, or link a licensed track. */
export function BackgroundMusic() {
  const state = useLoad(loadEventState, [], ['event_state']);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const s = state.data;

  async function save(p: Parameters<typeof patchEventState>[0], ok: string) {
    try {
      await patchEventState(p);
      toast.ok(ok);
      await state.reload();
    } catch (e) {
      toast.err(e);
    }
  }

  async function upload(file: File) {
    if (!backendConfigured) return toast.err(new Error('Backend not connected'));
    if (!file.type.startsWith('audio/')) return toast.err(new Error('Please choose an audio file (mp3, m4a, ogg or wav).'));
    if (file.size > MAX_BYTES) return toast.err(new Error('That file is over 15 MB. Please compress it first.'));
    setBusy(true);
    try {
      const ext = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
      const path = `bg-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from('background-music').upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from('background-music').getPublicUrl(path);
      await patchEventState({
        background_music_url: data.publicUrl,
        background_music_title: title.trim() || file.name,
        background_music_enabled: true,
      });
      toast.ok('Background music is live for guests');
      await state.reload();
    } catch (e) {
      toast.err(new Error(friendly(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Site music" sub="Background music" />
      {state.error && <ErrorBox message={state.error} onRetry={state.reload} />}
      {state.loading && !s && <Spinner />}
      {s && (
        <div className="space-y-5">
          <Card>
            <h2 className="mb-2 font-display text-lg">Now set</h2>
            <p className="mb-3 text-sm text-ivory/70">{s.background_music_title ?? 'Nothing yet'}</p>
            {s.background_music_url && (
              <audio controls preload="none" src={s.background_music_url} className="w-full" aria-label="Preview of the background track" />
            )}
            <div className="mt-4">
              <Toggle
                label="Background music enabled"
                checked={s.background_music_enabled}
                onChange={(v) => void save({ background_music_enabled: v }, v ? 'Music on' : 'Music off')}
              />
            </div>
          </Card>

          <Card>
            <h2 className="mb-2 font-display text-lg">Upload a track</h2>
            <p className="mb-3 text-sm text-ivory/60">
              Only upload music you have the rights to. Up to 15 MB; mp3, m4a, ogg or wav. Guests hear it after turning sound on.
            </p>
            <label className="block text-sm">
              Title shown to guests
              <input className="admin-input mt-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Valse d’Amélie" maxLength={120} />
            </label>
            <label className="mt-3 block text-sm">
              Audio file
              <input
                type="file"
                accept="audio/*"
                disabled={busy}
                className="mt-1 block w-full text-sm"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void upload(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
            {busy && <p className="mt-2 text-sm text-ivory/60">Uploading…</p>}
          </Card>

          <Card>
            <h2 className="mb-2 font-display text-lg">Or link a licensed track</h2>
            <label className="block text-sm">
              Direct audio file URL (https)
              <input className="admin-input mt-1" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…/track.mp3" />
            </label>
            <button
              className="admin-btn mt-3"
              disabled={!/^https:\/\//.test(link.trim())}
              onClick={() =>
                void save(
                  { background_music_url: link.trim(), background_music_title: title.trim() || 'Background music', background_music_enabled: true },
                  'Background music set',
                )
              }
            >
              Use this link
            </button>
          </Card>
        </div>
      )}
    </>
  );
}
