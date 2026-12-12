// Farewell Bingo, organisers' side: everyone's progress (bingos first, in the order they got them),
// and the latest ticks with their photos. Refreshes every 10 s. A tick that doesn't count can be
// removed; the guest's bingo is recalculated.
import { useEffect, useState } from 'react';
import { listBingo, removeBingo, type BingoRecent } from '../../lib/adminApi';
import { ErrorBox, PageHeader, Spinner, useLoad, useToast } from './ui';

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';

export function Bingo() {
  const data = useLoad(listBingo, []);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  // live: quietly refresh every 10 s
  useEffect(() => {
    const t = window.setInterval(() => void data.reload(), 10000);
    return () => clearInterval(t);
  }, []);

  const remove = async (r: BingoRecent) => {
    if (!window.confirm(`Remove ${r.name}'s tick for “${r.label}”? Their bingo is recalculated.`)) return;
    setBusy(true);
    try {
      await removeBingo(r.guest_id, r.pos);
      toast.ok('Tick removed');
      await data.reload();
    } catch (e) {
      toast.err(e);
    } finally {
      setBusy(false);
    }
  };

  const players = data.data?.players ?? [];
  const bingos = players.filter((p) => p.bingo_at);

  return (
    <>
      <PageHeader title="Farewell Bingo" sub="Live: refreshes every 10 seconds. Winners are ranked by the time they filled all nine squares.">
        <button className="btn" onClick={() => void data.reload()}>Refresh</button>
      </PageHeader>
      {data.error && <ErrorBox message={data.error} onRetry={data.reload} />}
      {!data.data && !data.error && <Spinner />}

      {data.data && (
        <>
          <section className="mb-6 grid grid-cols-3 gap-3 text-center">
            {[
              ['Playing', players.length],
              ['Cards filled', bingos.length],
              ['Photos', players.reduce((n, p) => n + p.done, 0)],
            ].map(([label, n]) => (
              <div key={label} className="rounded-sm border border-ivory/10 bg-charcoal/70 px-3 py-3">
                <p className="font-display text-2xl text-champagne">{n}</p>
                <p className="text-[11px] uppercase tracking-[0.2em] text-ivory/50">{label}</p>
              </div>
            ))}
          </section>

          <section className="mb-8 rounded-sm border border-ivory/10 bg-charcoal/70 p-4">
            <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-champagne">Progress</h2>
            {players.length === 0 ? (
              <p className="text-sm text-ivory/50">Nobody has ticked a square yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-[11px] uppercase tracking-[0.14em] text-ivory/50">
                    <tr>
                      <th className="py-1.5 pr-3">#</th>
                      <th className="py-1.5 pr-3">Guest</th>
                      <th className="py-1.5 pr-3">Squares</th>
                      <th className="py-1.5 pr-3">Card filled at</th>
                      <th className="py-1.5">Last tick</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ivory/10">
                    {players.map((p, i) => (
                      <tr key={p.guest_id} className={p.bingo_at ? 'text-ivory' : 'text-ivory/75'}>
                        <td className="py-1.5 pr-3 text-champagne">{p.bingo_at ? i + 1 : ''}</td>
                        <td className="py-1.5 pr-3">
                          {p.name}
                          {p.department && <span className="ml-2 text-[11px] text-ivory/40">{p.department}</span>}
                        </td>
                        <td className="py-1.5 pr-3 tabular-nums">{p.done}/9</td>
                        <td className="py-1.5 pr-3">{when(p.bingo_at)}</td>
                        <td className="py-1.5">{when(p.last_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-champagne">Latest ticks</h2>
            {data.data.recent.length === 0 ? (
              <p className="text-sm text-ivory/50">No photos yet.</p>
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {data.data.recent.map((r) => (
                  <li key={`${r.guest_id}-${r.pos}`} className="overflow-hidden rounded-sm border border-ivory/10 bg-charcoal/70">
                    {r.photo ? (
                      <a href={r.photo} target="_blank" rel="noreferrer">
                        <img src={r.photo} alt={`${r.name}: ${r.label}`} className="aspect-square w-full object-cover" loading="lazy" />
                      </a>
                    ) : (
                      <div className="aspect-square w-full bg-black/40" />
                    )}
                    <div className="p-2">
                      <p className="truncate text-sm text-ivory">{r.name}</p>
                      <p className="truncate text-[12px] text-ivory/60">{r.label}</p>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="text-[11px] text-ivory/40">{when(r.at)}</span>
                        <button className="btn-danger !px-2 !py-0.5 text-[11px]" disabled={busy} onClick={() => void remove(r)}>Remove</button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
