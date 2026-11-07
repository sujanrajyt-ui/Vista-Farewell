import { useState, type FormEvent } from 'react';
import { createAnnouncement, deleteAnnouncement, listAnnouncements, setAnnouncementActive } from '../../lib/adminApi';
import { Card, ConfirmDialog, Empty, ErrorBox, PageHeader, Spinner, Toggle, fmtTime, useLoad, useToast, type ConfirmState } from './ui';

export function Announcements() {
  const list = useLoad(listAnnouncements, [], ['announcements']);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const toast = useToast();

  async function run(fn: () => Promise<void>, ok: string) {
    try {
      await fn();
      toast.ok(ok);
      await list.reload();
    } catch (e) {
      toast.err(e);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await run(async () => {
      await createAnnouncement(title, body);
      setTitle('');
      setBody('');
    }, 'Announcement created');
    setBusy(false);
  }

  return (
    <>
      <PageHeader title="Announcements" sub="Les annonces" />
      <Card>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label" htmlFor="an-title">
              Title
            </label>
            <input id="an-title" className="input" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="an-body">
              Message (optional)
            </label>
            <textarea id="an-body" className="input min-h-[88px]" maxLength={400} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <button className="btn-solid" disabled={busy || !title.trim()}>
            {busy ? 'Creating…' : 'Create announcement'}
          </button>
        </form>
      </Card>

      <div className="mt-5">
        {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
        {list.loading && !list.data && <Spinner />}
        {list.data && list.data.length === 0 && <Empty>No announcements yet.</Empty>}
        <ul className="space-y-2">
          {list.data?.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-sm border border-ivory/10 bg-charcoal/70 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-ivory">{a.title}</p>
                {a.body && <p className="text-sm text-ivory/60">{a.body}</p>}
                <p className="mt-1 text-xs text-ivory/40">{fmtTime(a.created_at)}</p>
              </div>
              <Toggle checked={a.active} onChange={(v) => void run(() => setAnnouncementActive(a.id, v), v ? 'Activated' : 'Deactivated')} label={a.active ? 'Active' : 'Inactive'} />
              <button
                className="btn-danger"
                onClick={() =>
                  setConfirm({
                    title: 'Delete announcement',
                    body: `Delete "${a.title}"?`,
                    confirmLabel: 'Delete',
                    danger: true,
                    onConfirm: () => run(() => deleteAnnouncement(a.id), 'Announcement deleted'),
                  })
                }
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </div>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
