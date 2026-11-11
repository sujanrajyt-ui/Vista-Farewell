import { useMemo, useState } from 'react';
import { listYearbook, setYearbookStatus, type ModStatus } from '../../lib/adminApi';
import { Empty, ErrorBox, PageHeader, Spinner, Tabs, fmtTime, useLoad, useToast } from './ui';
import { YEARBOOK_URL } from '../../config';

export function Yearbook() {
  const [tab, setTab] = useState<ModStatus>('pending');
  // yearbook_entries is not in the realtime publication, so this view refreshes on demand.
  const list = useLoad(listYearbook, []);
  const toast = useToast();

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0 };
    list.data?.forEach((r) => c[r.status]++);
    return c;
  }, [list.data]);
  const rows = (list.data ?? []).filter((r) => r.status === tab);

  async function set(guestId: string, status: ModStatus) {
    try {
      await setYearbookStatus(guestId, status);
      toast.ok(status === 'approved' ? 'Approved' : status === 'rejected' ? 'Rejected' : 'Back to pending');
      await list.reload();
    } catch (e) {
      toast.err(e);
    }
  }

  return (
    <>
      <PageHeader title="Yearbook" sub="Approved photos and taglines appear on The Last Rewind under that USN. Registration doesn't prove identity, so check each one is really that student.">
        <button className="btn" onClick={() => void list.reload()}>
          Refresh
        </button>
      </PageHeader>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'pending', label: 'Pending', count: counts.pending },
          { id: 'approved', label: 'Approved', count: counts.approved },
          { id: 'rejected', label: 'Rejected', count: counts.rejected },
        ]}
      />
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Spinner />}
      {list.data && rows.length === 0 && <Empty>No {tab} yearbook entries.</Empty>}
      <ul className="grid gap-4 lg:grid-cols-2">
        {rows.map((r) => (
          <li key={r.guest_id} className="flex gap-4 rounded-sm border border-ivory/10 bg-charcoal/70 p-4">
            {r.photo_url ? (
              <img src={r.photo_url} alt="" className="h-24 w-24 shrink-0 rounded-sm object-cover" />
            ) : (
              <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-sm bg-ivory/10 text-xs text-ivory/40">No portrait</div>
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-display text-lg text-ivory">{r.display_name}</p>
              <p className="text-xs text-ivory/50">
                {[r.student_id, r.department, r.guest_code].filter(Boolean).join(' · ')} · {fmtTime(r.updated_at)}
              </p>
              <a className="text-xs text-champagne underline" href={`${YEARBOOK_URL}/#${encodeURIComponent(r.student_id)}`} target="_blank" rel="noreferrer">
                Compare with their yearbook page
              </a>
              {r.one_word && <p className="mt-2 text-champagne">“{r.one_word}”</p>}
              {r.quote && <p className="mt-1 font-serif italic text-ivory/80">{r.quote}</p>}
              {r.favourite_memory && <p className="mt-2 text-ivory/70"><span className="text-ivory/40">Memory: </span>{r.favourite_memory}</p>}
              {r.message_to_juniors && <p className="mt-1 text-ivory/70"><span className="text-ivory/40">To juniors: </span>{r.message_to_juniors}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status !== 'approved' && (
                  <button className="btn-solid" onClick={() => void set(r.guest_id, 'approved')}>
                    Approve
                  </button>
                )}
                {r.status !== 'rejected' && (
                  <button className="btn-danger" onClick={() => void set(r.guest_id, 'rejected')}>
                    Reject
                  </button>
                )}
                {r.status !== 'pending' && (
                  <button className="btn" onClick={() => void set(r.guest_id, 'pending')}>
                    Back to pending
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
