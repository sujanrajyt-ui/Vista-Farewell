import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, friendly, guestToken, MEMORY_CATEGORIES, type MemoryCategory, type Photo, type YearbookEntry } from '../../lib/api';
import { atelier, useAtelier } from '../../lib/atelier';
import { Button, Chips, Empty, Field, inputCls, Notice, Panel, Spinner, Toast } from '../../components/ui';
import type { Location } from '../../lib/store';

type Tab = 'gallery' | 'yearbook';

export default function Atelier({ go }: { go: (l: Location) => void }) {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('view') === 'yearbook' ? 'yearbook' : 'gallery';
  const setTab = (t: Tab) => setParams({ view: t }, { replace: true });
  const open = useAtelier((s) => s.open);

  useEffect(() => {
    atelier.load();
    return atelier.watch();
  }, []);

  return (
    <>
      <Panel
        eyebrow="VI · The Memory Atelier"
        title="The Memory Atelier"
        intro="Photographs from four years, and the yearbook of everyone who was here."
        wide
      >
        <div role="tablist" aria-label="Memory Atelier sections" className="mb-5 grid grid-cols-2 rounded-sm border border-ink/20 p-1">
          {(
            [
              ['gallery', 'Fragments of Forever'],
              ['yearbook', 'The Yearbook'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`min-h-[42px] rounded-[2px] px-2 text-[12px] uppercase tracking-[0.14em] transition-colors ${tab === id ? 'bg-ink text-ivory' : 'text-ink/70 hover:bg-ink/5'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'gallery' ? <Gallery go={go} /> : <Yearbook go={go} />}
      </Panel>
      {open && <Lightbox id={open} />}
    </>
  );
}

/* ───────────────────────── Gallery ───────────────────────── */

function Gallery({ go }: { go: (l: Location) => void }) {
  const { photos, loading, error, filter } = useAtelier((s) => s);
  const [timeline, setTimeline] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const visible = useMemo(() => (filter ? photos.filter((p) => p.category === filter) : photos), [photos, filter]);
  const groups = useMemo(
    () =>
      MEMORY_CATEGORIES.map((c) => ({ ...c, items: visible.filter((p) => p.category === c.id) })).filter((g) => g.items.length > 0),
    [visible],
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Chips
          label="Filter by memory category"
          options={MEMORY_CATEGORIES.map((c) => ({ id: c.id, label: c.label }))}
          value={filter}
          onChange={(f) => atelier.set({ filter: f })}
        />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          className="min-h-[40px] rounded-full border border-ink/25 px-4 text-[13px] text-ink/80 aria-pressed:border-burgundy aria-pressed:bg-burgundy aria-pressed:text-ivory"
          aria-pressed={timeline}
          onClick={() => setTimeline((t) => !t)}
        >
          {timeline ? 'Showing timeline' : 'Show as timeline'}
        </button>
        <Button variant="secondary" className="!min-h-[40px]" onClick={() => setSharing((s) => !s)} aria-expanded={sharing}>
          {sharing ? 'Close' : 'Share a memory'}
        </Button>
      </div>

      {sharing && <ShareForm onDone={(m) => { setToast(m); setSharing(false); }} go={go} />}

      {error ? (
        <Notice tone="error">{friendly(error)}</Notice>
      ) : loading && !photos.length ? (
        <div className="flex justify-center py-10 text-ink/50">
          <Spinner className="h-6 w-6" />
        </div>
      ) : !visible.length ? (
        <Empty title={filter ? 'No photographs in this chapter yet.' : 'The album is waiting for its first photograph.'}>
          Share one from the farewell night, a fest, or a trip.
        </Empty>
      ) : timeline ? (
        <div className="space-y-7">
          {groups.map((g) => (
            <section key={g.id} aria-labelledby={`ch-${g.id}`}>
              <h2 id={`ch-${g.id}`} className="mb-3 border-b border-ink/15 pb-1 font-display text-xl text-ink">
                {g.label}
              </h2>
              <PolaroidGrid items={g.items} />
            </section>
          ))}
        </div>
      ) : (
        <PolaroidGrid items={visible} />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function PolaroidGrid({ items }: { items: Photo[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
      {items.map((p, i) => (
        <li key={p.id}>
          <button
            onClick={() => atelier.set({ open: p.id })}
            className="group block w-full bg-[#f6f0e3] p-2 pb-3 text-left shadow-[0_6px_18px_-8px_rgba(42,29,26,.5)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy"
            style={{ transform: `rotate(${i % 2 ? 1.2 : -1.2}deg)` }}
            aria-label={`Open photograph${p.caption ? `: ${p.caption}` : ''}`}
          >
            {p.thumb || p.url ? (
              <img src={p.thumb ?? p.url} alt={p.caption ?? ''} width={400} height={400} loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
            ) : (
              <span className="grid aspect-square w-full place-items-center bg-ink/10 text-ink/40">…</span>
            )}
            <span className="handwriting mt-2 block truncate px-1 text-[18px] leading-tight text-ink">{p.caption || '—'}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Lightbox({ id }: { id: string }) {
  const photos = useAtelier((s) => s.photos);
  const idx = photos.findIndex((p) => p.id === id);
  const p = photos[idx];
  const cat = MEMORY_CATEGORIES.find((c) => c.id === p?.category);
  const [liked, setLiked] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const close = () => atelier.set({ open: null });
  const step = (d: number) => {
    const n = photos[(idx + d + photos.length) % photos.length];
    if (n) atelier.set({ open: n.id });
  };

  useEffect(() => {
    setCount(p?.reactions ?? 0);
    setLiked(sessionStorage.getItem(`lw:liked:${id}`) === '1');
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!p) return null;

  const like = async () => {
    if (liked) return;
    setLiked(true);
    sessionStorage.setItem(`lw:liked:${id}`, '1');
    setCount((c) => (c ?? 0) + 1);
    try {
      setCount(await api.reactPhoto(id));
    } catch (e) {
      setToast(friendly(e));
    }
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-[65] flex items-center justify-center bg-black/85 p-3 sm:p-8" onClick={close}>
      <figure role="dialog" aria-modal="true" aria-label="Photograph" className="relative flex max-h-full w-full max-w-4xl flex-col items-center" onClick={(e) => e.stopPropagation()}>
        <div className="bg-[#f6f0e3] p-3 pb-5 shadow-2xl">
          {p.url && <img src={p.url} alt={p.caption ?? ''} className="max-h-[68dvh] max-w-full object-contain" />}
        </div>
        <figcaption className="mt-4 flex w-full flex-wrap items-center justify-between gap-3 text-ivory">
          <span className="min-w-0">
            <span className="handwriting block text-[24px] leading-tight">{p.caption || 'A memory'}</span>
            <span className="text-[11px] uppercase tracking-[0.2em] text-ivory/60">
              {cat?.label}
              {p.year_label ? ` · ${p.year_label}` : ''}
            </span>
          </span>
          <span className="flex gap-2">
            <button
              onClick={like}
              aria-pressed={liked}
              className={`min-h-[44px] rounded-full border px-4 text-[14px] ${liked ? 'border-burgundy bg-burgundy' : 'border-champagne/60 hover:bg-white/5'}`}
            >
              ♥ {count ?? 0}
            </button>
            <button onClick={close} className="min-h-[44px] rounded-sm border border-champagne/60 px-4 text-[12px] uppercase tracking-[0.18em] hover:bg-white/5">
              Close
            </button>
          </span>
        </figcaption>
        <button onClick={() => step(-1)} aria-label="Previous photograph" className="absolute left-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center text-ivory/80 hover:text-ivory sm:-left-14">
          ←
        </button>
        <button onClick={() => step(1)} aria-label="Next photograph" className="absolute right-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center text-ivory/80 hover:text-ivory sm:-right-14">
          →
        </button>
      </figure>
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function ShareForm({ go, onDone }: { go: (l: Location) => void; onDone: (msg: string) => void }) {
  const registered = !!guestToken.get();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('friendships');
  const [year, setYear] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  if (!registered)
    return (
      <div className="mb-5">
        <Notice>Only registered guests can share photographs.</Notice>
        <div className="mt-3">
          <Button onClick={() => go('guestlist')}>Register in a minute</Button>
        </div>
      </div>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!file) return setErr('Please choose a photograph.');
    if (!file.type.startsWith('image/')) return setErr('Please choose an image file.');
    if (file.size > 8 * 1024 * 1024) return setErr('That photograph is over 8 MB. Please choose a smaller one.');
    setBusy(true);
    try {
      await api.submitPhoto(file, caption.trim(), category, year.trim() || undefined);
      onDone('Thank you — your photograph will appear once approved.');
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mb-6 space-y-4 border border-ink/15 bg-white/40 p-4" noValidate>
      <Field id="ph-file" label="Photograph" hint="JPEG, PNG or WebP, up to 8 MB. It is resized on your phone before upload.">
        <input id="ph-file" type="file" accept="image/*" className="block w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </Field>
      {preview && <img src={preview} alt="Preview of your photograph" className="max-h-48 bg-white p-2 shadow" />}
      <Field id="ph-caption" label="Caption" optional hint="A line the photograph should carry.">
        <input id="ph-caption" className={inputCls} maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="ph-cat" label="Chapter">
          <select id="ph-cat" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as MemoryCategory)}>
            {MEMORY_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="ph-year" label="Year" optional>
          <input id="ph-year" className={inputCls} maxLength={20} placeholder="e.g. 2024" value={year} onChange={(e) => setYear(e.target.value)} />
        </Field>
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      <Button type="submit" busy={busy} className="w-full">
        Send for approval
      </Button>
    </form>
  );
}

/* ───────────────────────── Yearbook ───────────────────────── */

function Yearbook({ go }: { go: (l: Location) => void }) {
  const [entries, setEntries] = useState<YearbookEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = () =>
    api
      .yearbook()
      .then(setEntries)
      .catch((e) => setErr(friendly(e)));
  useEffect(() => {
    load();
  }, []);

  const list = useMemo(
    () => (entries ?? []).filter((y) => !q || `${y.display_name} ${y.department}`.toLowerCase().includes(q.toLowerCase())),
    [entries, q],
  );
  const current = entries?.find((y) => y.id === open) ?? null;

  return (
    <div>
      {guestToken.get() && (
        <div className="mb-5">
          <Button variant="secondary" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
            {editing ? 'Close my page' : 'Edit my page'}
          </Button>
          {editing && <MyPageForm onSaved={() => { setEditing(false); load(); }} go={go} />}
        </div>
      )}
      {!guestToken.get() && (
        <div className="mb-5">
          <Notice>Registered guests can write their own yearbook page.</Notice>
        </div>
      )}

      {current ? (
        <YearbookPage y={current} onBack={() => setOpen(null)} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <Field id="yb-search" label="Find a classmate">
              <input id="yb-search" type="search" className={`${inputCls} sm:w-72`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or department" />
            </Field>
            <button onClick={() => window.print()} className="min-h-[44px] rounded-sm border border-ink/25 px-4 text-[12px] uppercase tracking-[0.16em] text-ink hover:bg-ink/5">
              Print the yearbook
            </button>
          </div>
          {err ? (
            <Notice tone="error">{err}</Notice>
          ) : !entries ? (
            <div className="flex justify-center py-10 text-ink/50">
              <Spinner className="h-6 w-6" />
            </div>
          ) : !list.length ? (
            <Empty title="No pages published yet.">Pages appear here once they’ve been reviewed by the organizers.</Empty>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {list.map((y) => (
                <li key={y.id}>
                  <button onClick={() => setOpen(y.id ?? null)} className="flex w-full flex-col items-center gap-2 border border-ink/15 bg-[#fbf7ee] p-3 text-center hover:border-ink/40">
                    <Portrait y={y} size="h-20 w-20" />
                    <span className="font-serif text-[17px] leading-tight text-ink">{y.display_name}</span>
                    <span className="text-[11px] uppercase tracking-[0.14em] text-ink/55">{y.department}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="print-yearbook hidden">
            {(entries ?? []).map((y) => (
              <section key={y.id} className="yb-print-page">
                <h2>{y.display_name}</h2>
                <p>{y.department}</p>
                {y.one_word && <p>{y.one_word}</p>}
                {y.quote && <blockquote>“{y.quote}”</blockquote>}
                {y.favourite_memory && <p>Favourite memory: {y.favourite_memory}</p>}
                {y.message_to_juniors && <p>To juniors: {y.message_to_juniors}</p>}
              </section>
            ))}
          </div>
          <style>{`
            @media print {
              body * { visibility: hidden; }
              .print-yearbook, .print-yearbook * { visibility: visible; }
              .print-yearbook { display: block !important; position: absolute; inset: 0; }
              .yb-print-page { page-break-inside: avoid; height: 50vh; padding: 1cm; border-bottom: 1px dashed #999; }
            }
          `}</style>
          {/* Print note: browsers print the current page; each guest page takes half a sheet. */}
        </>
      )}
    </div>
  );
}

function Portrait({ y, size }: { y: YearbookEntry; size: string }) {
  const initials = y.display_name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return y.photo_url ? (
    <img src={y.photo_url} alt={y.display_name} width={80} height={80} loading="lazy" className={`${size} rounded-full object-cover`} />
  ) : (
    <span className={`${size} grid place-items-center rounded-full bg-burgundy font-display text-xl italic text-champagne`} aria-hidden>
      {initials}
    </span>
  );
}

function YearbookPage({ y, onBack }: { y: YearbookEntry; onBack: () => void }) {
  return (
    <article className="mx-auto max-w-xl border border-ink/15 bg-[#fbf7ee] p-6 text-center sm:p-9">
      <button onClick={onBack} className="mb-4 min-h-[44px] text-[12px] uppercase tracking-[0.16em] text-burgundy underline underline-offset-4">
        ← Back to the yearbook
      </button>
      <div className="mx-auto mb-4 w-fit">
        <Portrait y={y} size="h-32 w-32" />
      </div>
      <h2 className="font-display text-3xl text-ink">{y.display_name}</h2>
      <p className="mt-1 text-[12px] uppercase tracking-[0.2em] text-ink/55">{y.department}</p>
      {y.one_word && <p className="mt-4 font-display text-lg italic text-burgundy">“{y.one_word}”</p>}
      {y.quote && <blockquote className="mt-4 font-serif text-[20px] italic leading-snug text-ink/85">“{y.quote}”</blockquote>}
      {y.favourite_memory && (
        <p className="mt-5 text-[15px] text-ink/80">
          <span className="block text-[11px] uppercase tracking-[0.18em] text-ink/50">Favourite memory</span>
          {y.favourite_memory}
        </p>
      )}
      {y.message_to_juniors && (
        <p className="mt-5 text-[15px] text-ink/80">
          <span className="block text-[11px] uppercase tracking-[0.18em] text-ink/50">A message to juniors</span>
          <span className="handwriting text-[22px] leading-snug">{y.message_to_juniors}</span>
        </p>
      )}
    </article>
  );
}

function MyPageForm({ onSaved, go }: { onSaved: () => void; go: (l: Location) => void }) {
  const [name, setName] = useState('');
  const [memory, setMemory] = useState('');
  const [quote, setQuote] = useState('');
  const [word, setWord] = useState('');
  const [juniors, setJuniors] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    api
      .myPass()
      .then((p) => {
        setName(p.yearbook?.display_name ?? p.full_name);
        setMemory(p.yearbook?.favourite_memory ?? '');
        setQuote(p.yearbook?.quote ?? '');
        setWord(p.yearbook?.one_word ?? '');
        setJuniors(p.yearbook?.message_to_juniors ?? '');
        setStatus(p.yearbook?.status ?? null);
      })
      .catch((e) => setErr(friendly(e)));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (name.trim().length < 2) return setErr('Please keep your name (at least two letters).');
    setBusy(true);
    try {
      await api.saveYearbook({ display_name: name.trim(), favourite_memory: memory, quote, one_word: word, message_to_juniors: juniors, photo });
      setOk(true);
      setTimeout(onSaved, 1400);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  if (ok)
    return (
      <div className="mt-4">
        <Notice tone="success">Saved. Your page will appear once the organizers have reviewed it.</Notice>
      </div>
    );

  return (
    <form onSubmit={submit} className="mt-4 space-y-4 border border-ink/15 bg-white/40 p-4" noValidate>
      <p className="text-[13px] text-ink/65">
        {status === 'approved'
          ? 'Your page is live. Any change you make is reviewed again before it shows.'
          : 'Pending approval — every edit is reviewed before it appears.'}
      </p>
      <Field id="yb-name" label="Name as it should appear">
        <input id="yb-name" className={inputCls} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="yb-memory" label="Favourite memory" optional>
        <textarea id="yb-memory" className={inputCls} rows={3} maxLength={400} value={memory} onChange={(e) => setMemory(e.target.value)} />
      </Field>
      <Field id="yb-quote" label="A quote you live by" optional>
        <input id="yb-quote" className={inputCls} maxLength={200} value={quote} onChange={(e) => setQuote(e.target.value)} />
      </Field>
      <Field id="yb-word" label="One word for college" optional hint="Up to 24 characters.">
        <input id="yb-word" className={inputCls} maxLength={24} value={word} onChange={(e) => setWord(e.target.value)} />
      </Field>
      <Field id="yb-juniors" label="A message to juniors" optional>
        <textarea id="yb-juniors" className={inputCls} rows={3} maxLength={400} value={juniors} onChange={(e) => setJuniors(e.target.value)} />
      </Field>
      <Field id="yb-photo" label="Portrait" optional hint="Replaces your current portrait, if you add one.">
        <input id="yb-photo" type="file" accept="image/*" className="block w-full text-sm" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
      </Field>
      {err && <Notice tone="error">{err}</Notice>}
      <Button type="submit" busy={busy} className="w-full">
        Save my page
      </Button>
      <button type="button" className="text-[12px] text-ink/60 underline" onClick={() => go('entrance')}>
        Back to the Grand Entrance
      </button>
    </form>
  );
}
