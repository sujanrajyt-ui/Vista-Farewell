import { useState } from 'react';
import { MEMORY_CATEGORIES } from '../../lib/api';
import { addGalleryPhoto, deletePhoto, listPhotos, updatePhoto, type AdminPhoto, type ModStatus } from '../../lib/adminApi';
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
      <PageHeader title="Gallery photos" sub="Framed on the vestibule walls" />
      <GalleryUpload onDone={() => void list.reload()} />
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

/** Add real batch photographs to the gold frames in the Grand Vestibule. */
function GalleryUpload({ onDone }: { onDone: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  async function upload() {
    try {
      for (let i = 0; i < files.length; i++) {
        setBusy(`Uploading ${i + 1} of ${files.length}…`);
        await addGalleryPhoto(files[i], caption);
      }
      toast.ok(files.length > 1 ? `${files.length} photos added to the gallery` : 'Photo added to the gallery');
      setFiles([]);
      setCaption('');
      onDone();
    } catch (e) {
      toast.err(e);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="mb-6 rounded-sm border border-champagne/25 bg-charcoal/60 p-4">
      <h2 className="font-display text-lg">Add to the vestibule gallery</h2>
      <p className="mt-1 text-sm text-ivory/60">Real photographs of the batch hang in the gold frames on the entrance walls (newest and featured first). Until there are some, the frames show Parisian artwork. Uploads here are approved straight away.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="label">Photos (JPG, PNG or WebP)</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="input" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
        </label>
        <label className="block min-w-[200px] flex-1">
          <span className="label">Caption (optional)</span>
          <input className="input" value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. Fresher's day, 2022" />
        </label>
        <button className="btn-solid" disabled={!files.length || !!busy} onClick={() => void upload()}>
          {busy ?? `Add ${files.length || ''} photo${files.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </section>
  );
}
