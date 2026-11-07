import { useState } from 'react';
import { MEMORY_CATEGORIES } from '../../lib/api';
import { deletePhoto, listPhotos, updatePhoto, type AdminPhoto, type ModStatus } from '../../lib/adminApi';
import { ConfirmDialog, Empty, ErrorBox, PageHeader, Spinner, Tabs, fmtTime, useLoad, useToast, type ConfirmState } from './ui';

export function Photos() {
  const [tab, setTab] = useState<ModStatus>('pending');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const list = useLoad(() => listPhotos(tab), [tab], ['photos']);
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
      <PageHeader title="Photos" sub="Les souvenirs" />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'pending', label: 'Pending' },
          { id: 'approved', label: 'Approved' },
          { id: 'rejected', label: 'Rejected' },
        ]}
      />
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Spinner />}
      {list.data && list.data.length === 0 && <Empty>No {tab} photos.</Empty>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.data?.map((p: AdminPhoto) => (
          <li key={p.id} className="overflow-hidden rounded-sm border border-ivory/10 bg-charcoal/70">
            <div className="aspect-[4/3] bg-black">
              {p.url ? <img src={p.url} alt={p.caption ?? 'Submitted memory'} loading="lazy" className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-sm text-ivory/40">Image unavailable</div>}
            </div>
            <div className="p-3">
              <p className="text-sm text-ivory">{p.caption || <span className="text-ivory/40">No caption</span>}</p>
              <p className="mt-1 text-xs text-ivory/50">
                {MEMORY_CATEGORIES.find((c) => c.id === p.category)?.label ?? p.category}
                {p.year_label ? ` · ${p.year_label}` : ''} · {fmtTime(p.created_at)}
                {p.featured ? ' · ★ featured' : ''}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {p.status !== 'approved' && (
                  <button className="btn-solid" onClick={() => void run(() => updatePhoto(p.id, { status: 'approved' }), 'Approved')}>
                    Approve
                  </button>
                )}
                {p.status !== 'rejected' && (
                  <button className="btn-danger" onClick={() => void run(() => updatePhoto(p.id, { status: 'rejected' }), 'Rejected')}>
                    Reject
                  </button>
                )}
                <button className="btn" onClick={() => void run(() => updatePhoto(p.id, { featured: !p.featured }), p.featured ? 'Unfeatured' : 'Featured')}>
                  {p.featured ? 'Unfeature' : 'Feature'}
                </button>
                <button
                  className="btn-danger ml-auto"
                  onClick={() =>
                    setConfirm({
                      title: 'Delete photo',
                      body: 'This permanently deletes the photo and its file.',
                      confirmLabel: 'Delete',
                      danger: true,
                      onConfirm: () => run(() => deletePhoto(p), 'Photo deleted'),
                    })
                  }
                >
                  Delete
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
