import { useEffect, useState } from 'react';
import { REEL_CAPTION_MAX, REEL_MAX, YEARBOOK_REEL_COUNT, addReelPhoto, importYearbookReel, deleteReelPhoto, deleteReelPhotos, listReel, reorderReel, setReelCaption, type ReelPhoto } from '../../lib/reel';
import { ConfirmDialog, Empty, ErrorBox, PageHeader, Spinner, useLoad, useToast, type ConfirmState } from './ui';

/** The Last Rewind's reel: the film strip and Polaroids that scroll past on the yearbook site. */
export function ReelPhotos() {
  const list = useLoad(() => listReel(), []);
  const toast = useToast();
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const rows = list.data ?? [];
  const picked = rows.filter((r) => selected.has(r.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  function removePicked() {
    const these = picked;
    const all = these.length === rows.length;
    setConfirm({
      title: all ? 'Remove every reel photo' : `Remove ${these.length} photo${these.length === 1 ? '' : 's'}`,
      body: `This removes ${all ? `all ${these.length} photos` : these.length === 1 ? 'the selected photo' : `the ${these.length} selected photos`} from the reel and deletes their files. It can't be undone.`,
      confirmLabel: 'Remove',
      danger: true,
      onConfirm: async () => {
        await deleteReelPhotos(these);
        setSelected(new Set());
        toast.ok(these.length === 1 ? 'Photo removed' : `${these.length} photos removed`);
        await list.reload();
      },
    });
  }

  const [importing, setImporting] = useState<string | null>(null);
  const roomForOriginals = rows.length + YEARBOOK_REEL_COUNT <= REEL_MAX;

  async function runImport() {
    try {
      const n = await importYearbookReel((done, total) => setImporting(`Bringing in ${done + 1 > total ? total : done + 1} of ${total}…`));
      toast.ok(`The yearbook's ${n} original photos are in the reel`);
    } catch (e) {
      toast.err(e);
    } finally {
      setImporting(null);
      await list.reload();
    }
  }

  function importOriginals() {
    if (rows.length === 0) return void runImport();
    setConfirm({
      title: `Add the original ${YEARBOOK_REEL_COUNT} photos`,
      body: `This adds the yearbook's original ${YEARBOOK_REEL_COUNT} reel photos after the ${rows.length} already here. If you brought them in before, they'll appear twice.`,
      confirmLabel: 'Add them',
      onConfirm: () => void runImport(),
    });
  }

  async function move(from: number, to: number) {
    if (to < 0 || to >= rows.length || from === to) return;
    const next = rows.slice();
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    list.setData(next);
    try {
      await reorderReel(next.map((r) => r.id));
    } catch (e) {
      toast.err(e);
    }
    await list.reload();
  }

  return (
    <>
      <PageHeader title="Reel photos" sub="The film strip and Polaroids on The Last Rewind">
        <span className="text-sm text-ivory/70" aria-live="polite">
          <strong className={rows.length >= REEL_MAX ? 'text-champagne' : 'text-ivory'}>{list.data ? rows.length : '…'}</strong> / {REEL_MAX}
        </span>
        <button className="btn" onClick={() => void list.reload()}>
          Refresh
        </button>
      </PageHeader>
      <ReelUpload count={list.data ? rows.length : null} onDone={() => void list.reload()} />
      {list.data && (
        <section className="mb-6 rounded-sm border border-ivory/10 bg-charcoal/60 p-4">
          <h2 className="font-display text-lg">The yearbook's original {YEARBOOK_REEL_COUNT} photos</h2>
          <p className="mt-1 text-sm text-ivory/60">
            {rows.length === 0
              ? `The yearbook still shows the ${YEARBOOK_REEL_COUNT} photos it was built with. Bring them in here to reorder, caption or remove any of them. Once the reel below has photos, the yearbook shows only these.`
              : `To keep some of the ${YEARBOOK_REEL_COUNT} photos the yearbook was built with, bring them in and remove the ones you don't want.`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className={rows.length === 0 ? 'btn-solid' : 'btn'} disabled={!!importing || !roomForOriginals} onClick={importOriginals}>
              {importing ?? `Bring in the original ${YEARBOOK_REEL_COUNT}`}
            </button>
            {!roomForOriginals && (
              <span className="text-sm text-ivory/60">There isn't room: the reel holds {REEL_MAX} and has {rows.length}. Remove {rows.length + YEARBOOK_REEL_COUNT - REEL_MAX} first.</span>
            )}
          </div>
        </section>
      )}
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Spinner />}
      {list.data && rows.length === 0 && <Empty>No reel photos here yet, so the yearbook shows its original {YEARBOOK_REEL_COUNT}.</Empty>}
      {rows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button className="btn" onClick={() => setSelected(picked.length === rows.length ? new Set() : new Set(rows.map((r) => r.id)))}>
            {picked.length === rows.length ? 'Clear selection' : 'Select all'}
          </button>
          {picked.length > 0 && (
            <button className="btn-danger" onClick={removePicked}>
              Remove {picked.length === rows.length ? `all ${picked.length}` : `${picked.length} selected`}
            </button>
          )}
          {rows.length > 1 && <p className="text-xs text-ivory/50">Drag a photo, or use the arrows, to change the order. The first photo comes first on the reel.</p>}
        </div>
      )}
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((p, i) => (
          <li
            key={p.id}
            draggable
            onDragStart={(e) => {
              setDragId(p.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (dragId && dragId !== p.id) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = rows.findIndex((r) => r.id === dragId);
              setDragId(null);
              if (from >= 0) void move(from, i);
            }}
            onDragEnd={() => setDragId(null)}
            className={`flex gap-3 rounded-sm border bg-charcoal/70 p-3 ${dragId === p.id ? 'border-champagne/60 opacity-60' : 'border-ivory/10'}`}
          >
            <div className="flex w-24 shrink-0 flex-col items-center gap-1">
              <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-sm bg-black">
                {p.thumb_url ? (
                  <img src={p.thumb_url} alt={p.caption || `Reel photo ${i + 1}`} loading="lazy" draggable={false} className="h-full w-full object-cover" />
                ) : (
                  <span className="text-xs text-ivory/40">Unavailable</span>
                )}
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ivory/60">
                <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select photo ${i + 1}`} />
                #{i + 1}
                {p.width && p.height ? ` · ${p.width}×${p.height}` : ''}
              </label>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <CaptionField photo={p} onSaved={() => void list.reload()} />
              <div className="mt-auto flex flex-wrap gap-2">
                <button className="btn !px-3" disabled={i === 0} onClick={() => void move(i, i - 1)} aria-label={`Move photo ${i + 1} earlier`}>
                  ↑
                </button>
                <button className="btn !px-3" disabled={i === rows.length - 1} onClick={() => void move(i, i + 1)} aria-label={`Move photo ${i + 1} later`}>
                  ↓
                </button>
                {p.photo_url && (
                  <a className="btn" href={p.photo_url} target="_blank" rel="noreferrer">
                    View
                  </a>
                )}
                <button
                  className="btn-danger ml-auto"
                  onClick={() =>
                    setConfirm({
                      title: 'Delete reel photo',
                      body: 'This removes the photo from the reel and deletes its files.',
                      confirmLabel: 'Delete',
                      danger: true,
                      onConfirm: async () => {
                        await deleteReelPhoto(p);
                        toast.ok('Photo deleted');
                        await list.reload();
                      },
                    })
                  }
                >
                  Delete
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function CaptionField({ photo, onSaved }: { photo: ReelPhoto; onSaved: () => void }) {
  const [value, setValue] = useState(photo.caption);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => setValue(photo.caption), [photo.caption]);
  const dirty = value.trim() !== photo.caption;
  async function save() {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      await setReelCaption(photo.id, value);
      toast.ok('Caption saved');
      onSaved();
    } catch (e) {
      toast.err(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <label className="block">
      <span className="label">Caption (optional)</span>
      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1"
          value={value}
          maxLength={REEL_CAPTION_MAX}
          placeholder="e.g. Industrial visit, 2024"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
        />
        {dirty && (
          <button className="btn-solid" disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        )}
      </div>
    </label>
  );
}

function ReelUpload({ count, onDone }: { count: number | null; onDone: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const toast = useToast();
  const left = count === null ? null : Math.max(0, REEL_MAX - count);
  const tooMany = left !== null && files.length > left;

  async function upload() {
    if (left === null || tooMany) return;
    let done = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        setBusy(`Uploading ${i + 1} of ${files.length}…`);
        await addReelPhoto(files[i]);
        done++;
      }
      toast.ok(done > 1 ? `${done} photos added to the reel` : 'Photo added to the reel');
    } catch (e) {
      toast.err(e);
      if (done) toast.ok(`${done} of ${files.length} were added before that.`);
    } finally {
      setBusy(null);
      setFiles([]);
      setInputKey((k) => k + 1);
      onDone();
    }
  }

  return (
    <section className="mb-6 rounded-sm border border-champagne/25 bg-charcoal/60 p-4">
      <h2 className="font-display text-lg">Add to the reel</h2>
      <p className="mt-1 text-sm text-ivory/60">
        Up to {REEL_MAX} photos scroll past on The Last Rewind. Each one is resized here before it uploads (1600 px, plus a small thumbnail). Guests see them only once the yearbook is open; “Preview the yearbook” on the Yearbook page shows them to you now.
      </p>
      {left === 0 ? (
        <p className="mt-3 rounded-sm border border-champagne/40 bg-champagne/10 px-3 py-2 text-sm text-champagne" role="status">
          The reel is full ({REEL_MAX} of {REEL_MAX}). Delete a photo to make room for another.
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="label">Photos (JPG, PNG or WebP){left !== null ? ` · ${left} more can be added` : ''}</span>
            <input
              key={inputKey}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={!!busy || left === null}
              className="input"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
          </label>
          <button className="btn-solid" disabled={!files.length || !!busy || tooMany || left === null} onClick={() => void upload()}>
            {busy ?? `Add ${files.length || ''} photo${files.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
      {tooMany && (
        <p className="mt-2 text-sm text-red-200" role="alert">
          You chose {files.length} photos, but only {left} more fit (the reel holds {REEL_MAX}). Choose {left} or fewer, or delete some first.
        </p>
      )}
    </section>
  );
}
