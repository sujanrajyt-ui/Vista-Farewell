import { Link } from 'react-router-dom';
import { recentArrivals, type AdminStats } from '../../lib/adminApi';
import { Card, Empty, ErrorBox, PageHeader, Spinner, fmtClock, useLoad } from './ui';

interface Props {
  stats: { data: AdminStats | null; error: string | null; loading: boolean; reload: () => void };
}

export function Overview({ stats }: Props) {
  const arrivals = useLoad(() => recentArrivals(12), [], ['guests']);
  const s = stats.data;

  const tiles: { label: string; value: number | undefined; to?: string; accent?: boolean }[] = [
    { label: 'Registered', value: s?.registered, to: '/admin/guests' },
    { label: 'Arrived', value: s?.arrived, to: '/admin/checkin', accent: true },
    { label: 'Pending whispers', value: s?.pendingWhispers, to: '/admin/whispers' },
    { label: 'Pending photos', value: s?.pendingPhotos, to: '/admin/photos' },
    { label: 'Pending yearbook', value: s?.pendingYearbook, to: '/admin/yearbook' },
  ];

  return (
    <>
      <PageHeader title="Overview" sub="Overview of the evening" />
      {stats.error && <ErrorBox message={stats.error} onRetry={stats.reload} />}
      {stats.loading && !s && <Spinner />}
      {s && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {tiles.map((t) => (
            <Link
              key={t.label}
              to={t.to ?? '/admin'}
              className={`block min-h-[88px] rounded-sm border p-4 transition-colors hover:border-champagne ${t.accent ? 'border-champagne/60 bg-champagne/10' : 'border-ivory/10 bg-charcoal/70'}`}
            >
              <p className="font-display text-4xl tabular-nums text-ivory">{t.value ?? 0}</p>
              <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-ivory/60">{t.label}</p>
            </Link>
          ))}
        </div>
      )}
      {s && s.registered > 0 && (
        <div className="mt-4" aria-label="Arrival progress">
          <div className="h-1.5 overflow-hidden rounded-full bg-ivory/10">
            <div className="h-full bg-champagne transition-all" style={{ width: `${Math.round((s.arrived / s.registered) * 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-ivory/50">{Math.round((s.arrived / s.registered) * 100)}% of the guest list has arrived</p>
        </div>
      )}

      <Card className="mt-6">
        <h2 className="mb-3 font-display text-lg">Recent arrivals</h2>
        {arrivals.error && <ErrorBox message={arrivals.error} onRetry={arrivals.reload} />}
        {arrivals.loading && !arrivals.data && <Spinner />}
        {arrivals.data && arrivals.data.length === 0 && <Empty>No one has arrived yet.</Empty>}
        <ul className="divide-y divide-ivory/10">
          {arrivals.data?.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span>
                <span className="text-ivory">{g.full_name}</span>
                <span className="ml-2 text-ivory/50">
                  {[g.department, g.batch].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="whitespace-nowrap text-xs text-champagne/80">
                {g.checkin_method === 'manual' ? 'manual · ' : ''}
                {fmtClock(g.checked_in_at)}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
