// Time capsule, organisers' side: how many letters are written and every letter, newest first.
// They are emailed to the guests on 28 Nov 2027 by a daily job on the server. A letter shows here as soon
// as it is written: open the page (or press Refresh) to see the newest, at the top.
import { useMemo, useState } from 'react';
import { listCapsules } from '../../lib/adminApi';
import { ErrorBox, PageHeader, Spinner, useLoad } from './ui';

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

export function Capsules() {
  const data = useLoad(listCapsules, []);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const letters = useMemo(() => {
    const all = [...(data.data?.letters ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const s = q.trim().toLowerCase();
    return s ? all.filter((l) => l.name.toLowerCase().includes(s)) : all;
  }, [data.data, q]);

  return (
    <>
      <PageHeader
        title="Time capsule"
        sub={
          data.data
            ? `Guests can write until ${when(data.data.closes_at)}. Every letter is emailed to its writer on ${when(data.data.delivers_at)}.`
            : 'Letters guests write to themselves, emailed back on 28 Nov 2027.'
        }
      >
        <button className="btn" onClick={() => void data.reload()}>Refresh</button>
      </PageHeader>
      {data.error && <ErrorBox message={data.error} onRetry={data.reload} />}
      {!data.data && !data.error && <Spinner />}

      {data.data && (
        <>
          <section className="mb-6 grid grid-cols-3 gap-3 text-center">
            {[
              ['Letters', data.data.count],
              ['Sent', data.data.sent],
              ['Failed', data.data.failed],
            ].map(([label, n]) => (
              <div key={label} className="rounded-sm border border-ivory/10 bg-charcoal/70 px-3 py-3">
                <p className="font-display text-2xl text-champagne">{n}</p>
                <p className="text-[11px] uppercase tracking-[0.2em] text-ivory/50">{label}</p>
              </div>
            ))}
          </section>

          <p className="mb-3 text-[12px] text-ivory/45">Newest first · press Refresh to see letters written since you opened this page</p>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name"
            className="mb-4 w-full max-w-sm rounded-sm border border-ivory/15 bg-charcoal/70 px-3 py-2 text-ivory focus:border-champagne focus:outline-none"
          />

          {letters.length === 0 ? (
            <p className="text-ivory/50">{q ? 'No letter from anyone by that name.' : 'No letters yet.'}</p>
          ) : (
            <ul className="space-y-2">
              {letters.map((l) => {
                const key = l.id ?? l.name + l.created_at;
                const shown = open === key;
                return (
                  <li key={key} className="rounded-sm border border-ivory/10 bg-charcoal/60">
                    <button
                      type="button"
                      onClick={() => setOpen(shown ? null : key)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                      aria-expanded={shown}
                    >
                      <span>
                        <span className="block text-ivory">
                          {l.name}
                        </span>
                        <span className="block text-[12px] text-ivory/50">
                          {[l.department, l.to_name ? `to ${l.to_name} (${l.deliver_to})` : `to themself (${l.deliver_to})`, `written ${when(l.updated_at)}`].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="shrink-0 text-[12px] text-ivory/50">
                        {l.sent_at ? `sent ${when(l.sent_at)}` : l.send_error ? 'failed' : `${l.body.length} chars`} {shown ? '▴' : '▾'}
                      </span>
                    </button>
                    {shown && (
                      <div className="border-t border-ivory/10 px-4 py-3">
                        <p className="whitespace-pre-wrap font-serif text-[16px] leading-relaxed text-ivory/85">{l.body}</p>
                        {l.send_error && <p className="mt-2 text-[12px] text-red-300">Send error: {l.send_error}</p>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}
