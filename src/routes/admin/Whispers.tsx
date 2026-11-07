import { useState, type KeyboardEvent } from 'react';
import { WHISPER_CATEGORIES } from '../../lib/api';
import { clearWhisperReports, deleteWhisper, listWhispers, updateWhisper, whisperReports, whisperVoiceUrl, type AdminWhisper, type ModStatus, type WhisperView } from '../../lib/adminApi';
import { ConfirmDialog, Empty, ErrorBox, PageHeader, Spinner, Tabs, Toggle, fmtTime, useLoad, useToast, type ConfirmState } from './ui';

const DANGER_FLAGS = new Set(['phone_number', 'email_address', 'possible_threat']);

const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function Whispers() {
  const [tab, setTab] = useState<WhisperView>('pending');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const list = useLoad(() => listWhispers(tab), [tab], ['whispers']);
  const toast = useToast();

  async function run(fn: () => Promise<void>, okMsg: string) {
    try {
      await fn();
      toast.ok(okMsg);
      await list.reload();
    } catch (e) {
      toast.err(e);
    }
  }

  return (
    <>
      <PageHeader title="Whispers" sub="Modération des murmures">
        <p className="text-xs text-ivory/50">Focus a card, then press A to approve or R to reject.</p>
      </PageHeader>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'pending', label: 'Pending' },
          { id: 'approved', label: 'Approved' },
          { id: 'rejected', label: 'Rejected' },
          { id: 'featured', label: 'Featured' },
          { id: 'reported', label: 'Reported' },
        ]}
      />
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Spinner />}
      {tab === 'reported' && (
        <p className="mb-3 text-sm text-ivory/60">Visitors can report a note once. Three reports take it off the wall (back to Pending) until you decide. You see the reasons, never who reported.</p>
      )}
      {list.data && list.data.length === 0 && <Empty>No {tab} whispers.</Empty>}
      <ul className="space-y-3">
        {list.data?.map((w) => (
          <WhisperCard
            key={w.id}
            w={w}
            onStatus={(s) => run(() => updateWhisper(w.id, { status: s }), s === 'approved' ? 'Approved' : s === 'rejected' ? 'Rejected' : 'Moved to pending')}
            onPatch={(p, msg) => run(() => updateWhisper(w.id, p), msg)}
            onKeep={() =>
              run(async () => {
                await clearWhisperReports(w.id);
                if (w.status !== 'approved') await updateWhisper(w.id, { status: 'approved' });
              }, 'Reports dismissed; the note stays on the wall')
            }
            onDelete={() =>
              setConfirm({
                title: 'Delete whisper',
                body: 'This permanently deletes the whisper (and its voice recording). It cannot be undone.',
                confirmLabel: 'Delete',
                danger: true,
                onConfirm: () => run(() => deleteWhisper(w), 'Whisper deleted'),
              })
            }
          />
        ))}
      </ul>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function WhisperCard({
  w,
  onStatus,
  onPatch,
  onKeep,
  onDelete,
}: {
  w: AdminWhisper;
  onStatus: (s: ModStatus) => void;
  onPatch: (p: Partial<Pick<AdminWhisper, 'featured' | 'on_projector' | 'reveal_at'>>, msg: string) => void;
  onKeep: () => void;
  onDelete: () => void;
}) {
  const cat = WHISPER_CATEGORIES.find((c) => c.id === w.category);
  const [reveal, setReveal] = useState(toLocalInput(w.reveal_at));
  const [audio, setAudio] = useState<{ url?: string; error?: string; loading?: boolean }>({});
  const [reasons, setReasons] = useState<{ reason: string | null; created_at: string }[] | null>(null);

  function onKey(e: KeyboardEvent<HTMLElement>) {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'a' && w.status !== 'approved') onStatus('approved');
    else if (k === 'r' && w.status !== 'rejected') onStatus('rejected');
  }

  async function loadAudio() {
    if (!w.voice_path) return;
    setAudio({ loading: true });
    try {
      setAudio({ url: await whisperVoiceUrl(w.voice_path) });
    } catch {
      setAudio({ error: 'Could not load the recording.' });
    }
  }

  return (
    <li
      tabIndex={0}
      onKeyDown={onKey}
      aria-label={`Whisper in ${cat?.en ?? w.category}`}
      className="rounded-sm border border-ivory/10 bg-charcoal/70 p-4 focus:border-champagne focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60"
    >
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-sm border border-champagne/40 px-2 py-0.5 uppercase tracking-[0.14em] text-champagne">{cat?.en ?? w.category}</span>
        {w.auto_flags.map((f) => (
          <span key={f} className={`rounded-sm px-2 py-0.5 ${DANGER_FLAGS.has(f) ? 'bg-red-800 font-semibold text-red-50' : 'bg-amber-500/20 text-amber-200'}`}>
            {f.replace(/_/g, ' ')}
          </span>
        ))}
        {w.featured && <span className="text-champagne">★ featured</span>}
        {w.report_count > 0 && <span className="rounded-sm bg-red-800/70 px-2 py-0.5 font-semibold text-red-50">⚑ {w.report_count} report{w.report_count > 1 ? 's' : ''}</span>}
        {w.on_projector && <span className="text-champagne">▣ on projector</span>}
        <span className="ml-auto text-ivory/40">{fmtTime(w.created_at)}</span>
      </div>

      {w.to_name && <p className="mb-1 text-sm text-champagne">To: <strong>{w.to_name}</strong> — check this is kind before making it public</p>}
      <p className="whitespace-pre-wrap break-words font-serif text-xl leading-snug text-ivory">{w.body}</p>

      {w.voice_path && (
        <div className="mt-3">
          {audio.url ? (
            <audio controls autoPlay src={audio.url} className="w-full max-w-md" />
          ) : (
            <button className="btn" onClick={() => void loadAudio()} disabled={audio.loading}>
              {audio.loading ? 'Loading…' : `Play voice${w.voice_seconds ? ` (${w.voice_seconds}s)` : ''}`}
            </button>
          )}
          {audio.error && <p className="mt-1 text-sm text-red-300">{audio.error}</p>}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {w.status !== 'approved' && (
          <button className="btn-solid" onClick={() => onStatus('approved')}>
            Approve <kbd className="opacity-60">A</kbd>
          </button>
        )}
        {w.status !== 'rejected' && (
          <button className="btn-danger" onClick={() => onStatus('rejected')}>
            Reject <kbd className="opacity-60">R</kbd>
          </button>
        )}
        {w.status !== 'pending' && (
          <button className="btn" onClick={() => onStatus('pending')}>
            {w.status === 'approved' ? 'Hide from wall' : 'Back to pending'}
          </button>
        )}
        {w.report_count > 0 && (
          <>
            <button className="btn" onClick={() => void whisperReports(w.id).then(setReasons).catch(() => setReasons([]))}>
              Read reports
            </button>
            <button className="btn" onClick={onKeep}>
              Dismiss reports{w.status !== 'approved' ? ' & approve' : ''}
            </button>
          </>
        )}
        <Toggle checked={w.featured} onChange={(v) => onPatch({ featured: v }, v ? 'Featured' : 'Unfeatured')} label="Feature" />
        <Toggle checked={w.on_projector} onChange={(v) => onPatch({ on_projector: v }, v ? 'Shown on projector' : 'Removed from projector')} label="Projector" />
        <button className="btn-danger ml-auto" onClick={onDelete}>
          Delete
        </button>
      </div>

      {reasons && (
        <ul className="mt-3 space-y-1 rounded-sm border border-ivory/10 bg-black/30 p-3 text-sm text-ivory/80">
          {reasons.length === 0 && <li>No reasons were given.</li>}
          {reasons.map((r, i) => (
            <li key={i}>
              <span className="text-ivory/40">{fmtTime(r.created_at)}</span> · {r.reason || 'No reason given'}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor={`rv-${w.id}`}>
            Scheduled reveal
          </label>
          <input id={`rv-${w.id}`} type="datetime-local" className="input w-auto" value={reveal} onChange={(e) => setReveal(e.target.value)} />
        </div>
        <button
          className="btn"
          disabled={!reveal || reveal === toLocalInput(w.reveal_at)}
          onClick={() => onPatch({ reveal_at: new Date(reveal).toISOString() }, 'Reveal scheduled')}
        >
          Schedule
        </button>
        {w.reveal_at && (
          <button
            className="btn"
            onClick={() => {
              setReveal('');
              onPatch({ reveal_at: null }, 'Reveal cleared');
            }}
          >
            Clear
          </button>
        )}
      </div>
    </li>
  );
}
