import { useEffect, useMemo, useState } from 'react';
import {
  checkInManual,
  listAllGuests,
  listGuests,
  reissuePass,
  undoCheckIn,
  type AdminGuest,
} from '../../lib/adminApi';
import { ConfirmDialog, Empty, ErrorBox, Modal, PageHeader, Spinner, Tabs, fmtTime, useLoad, useToast, type ConfirmState } from './ui';
import { withBase } from '../../lib/base';
import { ProfileEditor, type ProfileTarget } from './ProfileEditor';

type Filter = 'all' | 'arrived' | 'pending' | 'fed' | 'unfed';

const csvCell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
};

export function Guests() {
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [editing, setEditing] = useState<ProfileTarget | null>(null);
  const [link, setLink] = useState<{ guest: AdminGuest; url: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(term), 300);
    return () => window.clearTimeout(t);
  }, [term]);

  const guests = useLoad(() => listGuests(debounced), [debounced], ['guests']);

  const rows = useMemo(() => {
    const q = term.trim().toLowerCase();
    return (guests.data ?? []).filter((g) => {
      if (filter === 'arrived' && !g.checked_in_at) return false;
      if (filter === 'pending' && g.checked_in_at) return false;
      if (filter === 'fed' && !g.food_served_at) return false;
      if (filter === 'unfed' && (!g.checked_in_at || g.food_served_at)) return false;
      if (!q) return true;
      return g.full_name.toLowerCase().includes(q) || g.guest_code.toLowerCase().includes(q) || g.email.toLowerCase().includes(q);
    });
  }, [guests.data, term, filter]);

  const arrivedCount = (guests.data ?? []).filter((g) => g.checked_in_at).length;
  const fedCount = (guests.data ?? []).filter((g) => g.food_served_at).length;

  async function act(g: AdminGuest, fn: () => Promise<unknown>, okMsg: string) {
    setBusyId(g.id);
    try {
      await fn();
      toast.ok(okMsg);
      await guests.reload();
    } catch (e) {
      toast.err(e);
    } finally {
      setBusyId(null);
    }
  }

  const checkIn = (g: AdminGuest) =>
    act(g, async () => {
      const r = await checkInManual(g.id);
      if (r.status === 'duplicate') throw new Error('Already checked in');
    }, `${g.full_name} checked in`);

  const undo = (g: AdminGuest) =>
    setConfirm({
      title: 'Undo check-in',
      body: <>Mark {g.full_name} as not arrived?</>,
      confirmLabel: 'Undo check-in',
      onConfirm: () => act(g, () => undoCheckIn(g.id), `${g.full_name} marked not arrived`),
    });

  const reissue = (g: AdminGuest) =>
    setConfirm({
      title: 'Re-issue pass',
      body: <>This creates a new pass for {g.full_name} and immediately invalidates their old QR code and link. Continue?</>,
      confirmLabel: 'Re-issue',
      danger: true,
      onConfirm: async () => {
        const { token } = await reissuePass(g.id);
        setLink({ guest: g, url: `${location.origin}${withBase('/pass')}?t=${token}` });
      },
    });

  async function exportCsv() {
    setExporting(true);
    try {
      const all = await listAllGuests();
      const head = ['guest_code', 'full_name', 'email', 'usn', 'tagline', 'registered_at', 'checked_in_at', 'checkin_method', 'food_served_at'];
      const lines = [head.join(',')].concat(
        all.map((g) => [g.guest_code, g.full_name, g.email, g.student_id, g.tagline, g.created_at, g.checked_in_at, g.checkin_method, g.food_served_at].map(csvCell).join(',')),
      );
      const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `last-waltz-guests-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast.ok(`Exported ${all.length} guests`);
    } catch (e) {
      toast.err(e);
    } finally {
      setExporting(false);
    }
  }

  const Actions = ({ g }: { g: AdminGuest }) => (
    <div className="flex flex-wrap gap-2">
      {g.checked_in_at ? (
        <button className="btn" disabled={busyId === g.id} onClick={() => undo(g)}>
          Undo
        </button>
      ) : (
        <button className="btn-solid" disabled={busyId === g.id} onClick={() => void checkIn(g)}>
          Check in
        </button>
      )}
      <button className="btn" disabled={busyId === g.id} onClick={() => reissue(g)}>
        Re-issue pass
      </button>
      <button className="btn" disabled={busyId === g.id} onClick={() => setEditing({ id: g.id, full_name: g.full_name, student_id: g.student_id, photo_path: g.photo_path, tagline: g.tagline ?? null })}>
        Edit photo & tagline
      </button>
    </div>
  );

  return (
    <>
      <PageHeader title="Guests" sub="Guest list">
        <button className="btn" onClick={() => void exportCsv()} disabled={exporting}>
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label htmlFor="guest-search" className="sr-only">
          Search guests
        </label>
        <input id="guest-search" className="input max-w-md" type="search" placeholder="Search name, code or email" value={term} onChange={(e) => setTerm(e.target.value)} />
        <p className="text-sm text-ivory/50">
          {rows.length} shown · {arrivedCount} arrived · {fedCount} food served
        </p>
      </div>
      <Tabs
        value={filter}
        onChange={setFilter}
        items={[
          { id: 'all', label: 'All' },
          { id: 'arrived', label: 'Arrived' },
          { id: 'pending', label: 'Not arrived' },
          { id: 'fed', label: 'Food served' },
          { id: 'unfed', label: 'Arrived, no food yet' },
        ]}
      />

      {guests.error && <ErrorBox message={guests.error} onRetry={guests.reload} />}
      {guests.loading && !guests.data && <Spinner />}
      {guests.data && rows.length === 0 && <Empty>{term ? 'No guest matches that search.' : 'No guests in this view.'}</Empty>}

      {rows.length > 0 && (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-champagne/30 text-[11px] uppercase tracking-[0.16em] text-ivory/50">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="pr-3">Code</th>
                  <th className="pr-3">Email</th>
                  <th className="pr-3">Dept · Batch</th>
                  <th className="pr-3">Arrived</th>
                  <th className="pr-3">Food</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory/10">
                {rows.map((g) => (
                  <tr key={g.id} className="align-middle">
                    <td className="py-2.5 pr-3 text-ivory">{g.full_name}</td>
                    <td className="pr-3 font-mono text-xs text-ivory/70">{g.guest_code}</td>
                    <td className="pr-3 text-ivory/70">{g.email}</td>
                    <td className="pr-3 text-ivory/70">
                      {[g.student_id, g.department, g.batch].filter(Boolean).join(' · ')}
                    </td>
                    <td className={`whitespace-nowrap pr-3 ${g.checked_in_at ? 'text-champagne' : 'text-ivory/30'}`}>{fmtTime(g.checked_in_at)}</td>
                    <td className={`whitespace-nowrap pr-3 ${g.food_served_at ? 'text-emerald-300' : 'text-ivory/30'}`}>{g.food_served_at ? fmtTime(g.food_served_at) : '—'}</td>
                    <td className="py-2">
                      <Actions g={g} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-3 md:hidden">
            {rows.map((g) => (
              <li key={g.id} className="rounded-sm border border-ivory/10 bg-charcoal/70 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-ivory">{g.full_name}</p>
                  <span className="font-mono text-xs text-ivory/60">{g.guest_code}</span>
                </div>
                <p className="mt-0.5 break-all text-xs text-ivory/60">{g.email}</p>
                <p className="text-xs text-ivory/60">
                  {[g.student_id, g.department, g.batch].filter(Boolean).join(' · ')}
                </p>
                <p className={`mt-1 text-xs ${g.checked_in_at ? 'text-champagne' : 'text-ivory/30'}`}>{g.checked_in_at ? `Arrived ${fmtTime(g.checked_in_at)}` : 'Not arrived'}</p>
                {g.food_served_at && <p className="text-xs text-emerald-300">Food served {fmtTime(g.food_served_at)}</p>}
                <div className="mt-3">
                  <Actions g={g} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <ProfileEditor guest={editing} onClose={() => setEditing(null)} onSaved={() => void guests.reload()} />

      <Modal open={!!link} title="New pass issued" onClose={() => setLink(null)}>
        {link && <PassLink guest={link.guest} url={link.url} onClose={() => setLink(null)} />}
      </Modal>
    </>
  );
}

function PassLink({ guest, url, onClose }: { guest: AdminGuest; url: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="space-y-3 text-sm">
      <p className="text-ivory/80">
        Send this link to <strong>{guest.full_name}</strong>. Opening it restores their pass with a fresh QR code.
      </p>
      <p className="rounded-sm border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-amber-200">
        The old QR code and any previous pass link are now invalid. This link is shown only once, so copy it now.
      </p>
      <input className="input font-mono text-xs" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="New pass link" />
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
        <button className="btn-solid" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
