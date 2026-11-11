import { useEffect, useState } from 'react';
import type { EventState } from '../../lib/api';
import { listAnnouncements, loadEventState, loadPolls, patchEventState, type ProjectorMode } from '../../lib/adminApi';
import { Card, ConfirmDialog, ErrorBox, PageHeader, Spinner, Toggle, fmtTime, useLoad, useToast, type ConfirmState } from './ui';

const MODES: { id: ProjectorMode; label: string }[] = [
  { id: 'ambient', label: 'Ambient' },
  { id: 'whispers', label: 'Whispers' },
  { id: 'awards', label: 'Awards' },
  { id: 'reveal', label: 'Reveal' },
  { id: 'announcement', label: 'Announcement' },
  { id: 'final_waltz', label: 'Final Waltz' },
];

export function Projector() {
  const state = useLoad(loadEventState, [], ['event_state']);
  const polls = useLoad(async () => (await loadPolls()).polls, [], ['polls']);
  const anns = useLoad(listAnnouncements, [], ['announcements']);
  const [music, setMusic] = useState('');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const toast = useToast();
  const s = state.data;

  useEffect(() => {
    if (s) setMusic(s.final_waltz_music_url ?? '');
  }, [s?.final_waltz_music_url]); // eslint-disable-line react-hooks/exhaustive-deps

  async function patch(p: Partial<Omit<EventState, 'updated_at'>>, ok: string) {
    try {
      await patchEventState(p);
      toast.ok(ok);
      await state.reload();
    } catch (e) {
      toast.err(e);
    }
  }

  return (
    <>
      <PageHeader title="Projector" sub="Projector control">
        <a className="btn" href="/projector" target="_blank" rel="noopener noreferrer">
          Open projector ↗
        </a>
      </PageHeader>
      {state.error && <ErrorBox message={state.error} onRetry={state.reload} />}
      {state.loading && !s && <Spinner />}
      {s && (
        <div className="space-y-5">
          <Card>
            <h2 className="mb-3 font-display text-lg">Display mode</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Projector mode">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  aria-pressed={s.projector_mode === m.id}
                  className={`btn ${s.projector_mode === m.id ? '!border-champagne !bg-champagne/20 text-champagne' : ''}`}
                  onClick={() => void patch({ projector_mode: m.id }, `Projector: ${m.label}`)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ivory/40">Last change {fmtTime(s.updated_at)}</p>
          </Card>

          <Card className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="cur-poll">
                Current award
              </label>
              <select id="cur-poll" className="input" value={s.current_poll_id ?? ''} onChange={(e) => void patch({ current_poll_id: e.target.value || null }, 'Current award set')}>
                <option value="">— none —</option>
                {polls.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="cur-ann">
                Current announcement
              </label>
              <select id="cur-ann" className="input" value={s.current_announcement_id ?? ''} onChange={(e) => void patch({ current_announcement_id: e.target.value || null }, 'Current announcement set')}>
                <option value="">— none —</option>
                {anns.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                    {a.active ? '' : ' (inactive)'}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 font-display text-lg">Guest submissions</h2>
            <div className="flex flex-wrap gap-2">
              <Toggle checked={s.whispers_open} onChange={(v) => void patch({ whispers_open: v }, v ? 'Whispers open' : 'Whispers closed')} label="Whispers open" />
              <Toggle checked={s.voting_open} onChange={(v) => void patch({ voting_open: v }, v ? 'Voting open' : 'Voting closed')} label="Voting open" />
              <Toggle checked={s.ballroom_open !== false} onChange={(v) => void patch({ ballroom_open: v }, v ? 'Ballroom doors open' : 'Ballroom sealed')} label="Ballroom open" />
              <Toggle checked={s.yearbook_open === true} onChange={(v) => void patch({ yearbook_open: v }, v ? 'Yearbook unlocked' : 'Yearbook locked')} label="Yearbook open" />
            </div>
          </Card>

          <Card>
            <h2 className="mb-1 font-display text-lg">The Final Waltz</h2>
            <p className="mb-3 text-sm text-ivory/60">Provide an audio file you are licensed to play publicly (direct https link). The app does not supply music.</p>
            <label className="label" htmlFor="fw-music">
              Music URL
            </label>
            <div className="flex flex-wrap gap-2">
              <input id="fw-music" className="input flex-1" type="url" placeholder="https://…/waltz.mp3" value={music} onChange={(e) => setMusic(e.target.value)} />
              <button
                className="btn"
                disabled={music.trim() === (s.final_waltz_music_url ?? '')}
                onClick={() => void patch({ final_waltz_music_url: music.trim() || null }, 'Music URL saved')}
              >
                Save
              </button>
            </div>
            <div className="mt-5 border-t border-ivory/10 pt-4">
              <button
                className="min-h-[56px] w-full rounded-sm border-2 border-champagne bg-burgundy px-6 py-3 font-display text-xl text-ivory transition-colors hover:bg-burgundy/80 sm:w-auto"
                onClick={() =>
                  setConfirm({
                    title: 'Begin the Final Waltz?',
                    body: 'The projector will switch to the Final Waltz immediately and the start time will be recorded. This is the closing moment of the evening.',
                    confirmLabel: 'Begin the Final Waltz',
                    onConfirm: () => patch({ projector_mode: 'final_waltz', final_waltz_started_at: new Date().toISOString() }, 'The Final Waltz begins'),
                  })
                }
              >
                Begin the Final Waltz
              </button>
              {s.final_waltz_started_at && <p className="mt-2 text-xs text-ivory/50">Last started {fmtTime(s.final_waltz_started_at)}</p>}
            </div>
          </Card>
        </div>
      )}
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
