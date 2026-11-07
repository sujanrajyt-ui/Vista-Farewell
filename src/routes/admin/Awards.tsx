import { useState, type FormEvent } from 'react';
import type { Nominee, Poll } from '../../lib/api';
import {
  addNominee,
  createPoll,
  deletePoll,
  loadPolls,
  removeNominee,
  revealPoll,
  updatePoll,
  type PollBundle,
} from '../../lib/adminApi';
import { Card, ConfirmDialog, Empty, ErrorBox, PageHeader, Spinner, Toggle, useLoad, useToast, type ConfirmState } from './ui';

const STATUSES: Poll['status'][] = ['draft', 'open', 'closed', 'revealed'];

export function Awards() {
  const data = useLoad(loadPolls, [], ['tallies', 'polls']);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const toast = useToast();

  async function run(fn: () => Promise<unknown>, okMsg: string) {
    try {
      await fn();
      toast.ok(okMsg);
      await data.reload();
    } catch (e) {
      toast.err(e);
    }
  }

  const b: PollBundle | null = data.data;

  return (
    <>
      <PageHeader title="Awards" sub="Les récompenses" />
      <NewPoll nextOrder={(b?.polls.length ?? 0) + 1} onCreate={(v) => run(() => createPoll(v), 'Award created')} />
      {data.error && <ErrorBox message={data.error} onRetry={data.reload} />}
      {data.loading && !b && <Spinner />}
      {b && b.polls.length === 0 && <Empty>No awards yet. Create the first one above.</Empty>}
      <div className="mt-5 space-y-5">
        {b?.polls.map((p) => (
          <PollCard
            key={p.id}
            poll={p}
            nominees={b.nominees.filter((n) => n.poll_id === p.id)}
            tallies={b.tallies}
            run={run}
            askConfirm={setConfirm}
          />
        ))}
      </div>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function NewPoll({ nextOrder, onCreate }: { nextOrder: number; onCreate: (v: { title: string; subtitle: string; sort_order: number }) => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [order, setOrder] = useState<string>('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    await onCreate({ title, subtitle, sort_order: order === '' ? nextOrder : Number(order) });
    setTitle('');
    setSubtitle('');
    setOrder('');
  }
  return (
    <Card>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[2fr_3fr_90px_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="poll-title">
            New award title
          </label>
          <input id="poll-title" className="input" required minLength={2} maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Best Dressed" />
        </div>
        <div>
          <label className="label" htmlFor="poll-sub">
            Subtitle
          </label>
          <input id="poll-sub" className="input" maxLength={140} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Optional" />
        </div>
        <div>
          <label className="label" htmlFor="poll-order">
            Order
          </label>
          <input id="poll-order" className="input" type="number" value={order} onChange={(e) => setOrder(e.target.value)} placeholder={String(nextOrder)} />
        </div>
        <button className="btn-solid">Create</button>
      </form>
    </Card>
  );
}

function PollCard({
  poll,
  nominees,
  tallies,
  run,
  askConfirm,
}: {
  poll: Poll;
  nominees: Nominee[];
  tallies: Record<string, number>;
  run: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
  askConfirm: (c: ConfirmState) => void;
}) {
  const total = nominees.reduce((s, n) => s + (tallies[n.id] ?? 0), 0);
  const max = Math.max(1, ...nominees.map((n) => tallies[n.id] ?? 0));
  const [name, setName] = useState('');
  const [caption, setCaption] = useState('');
  const [photo, setPhoto] = useState('');

  const addNom = async (e: FormEvent) => {
    e.preventDefault();
    await run(() => addNominee({ poll_id: poll.id, name, caption, photo_url: photo, sort_order: nominees.length + 1 }), 'Nominee added');
    setName('');
    setCaption('');
    setPhoto('');
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-ivory">
            {poll.title} <span className="text-sm text-ivory/40">#{poll.sort_order}</span>
          </h2>
          {poll.subtitle && <p className="font-serif italic text-ivory/60">{poll.subtitle}</p>}
          <p className="mt-1 text-xs text-ivory/50">{total} vote{total === 1 ? '' : 's'} cast</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`st-${poll.id}`}>
            Status
          </label>
          <select
            id={`st-${poll.id}`}
            className="input w-auto"
            value={poll.status}
            onChange={(e) => void run(() => updatePoll(poll.id, { status: e.target.value as Poll['status'] }), `Status: ${e.target.value}`)}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <Toggle checked={poll.show_live_results} onChange={(v) => void run(() => updatePoll(poll.id, { show_live_results: v }), v ? 'Live results shown' : 'Live results hidden')} label="Live results" />
          <button
            className="btn-solid"
            disabled={poll.status === 'revealed' || nominees.length === 0}
            onClick={() =>
              askConfirm({
                title: `Reveal winner: ${poll.title}`,
                body: 'This closes the award, publishes the winner and switches the projector to reveal mode. Continue?',
                confirmLabel: 'Reveal winner',
                onConfirm: () => run(() => revealPoll(poll.id), 'Winner revealed — projector switched'),
              })
            }
          >
            Reveal winner
          </button>
          <button
            className="btn-danger"
            onClick={() =>
              askConfirm({
                title: 'Delete award',
                body: `Delete "${poll.title}" with all its nominees and votes? This cannot be undone.`,
                confirmLabel: 'Delete',
                danger: true,
                onConfirm: () => run(() => deletePoll(poll.id), 'Award deleted'),
              })
            }
          >
            Delete
          </button>
        </div>
      </div>

      {nominees.length === 0 ? (
        <p className="mt-4 text-sm text-ivory/50">No nominees yet.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {nominees.map((n) => {
            const v = tallies[n.id] ?? 0;
            const isWinner = poll.winner_id === n.id;
            return (
              <li key={n.id} className="flex items-center gap-3">
                {n.photo_url ? <img src={n.photo_url} alt="" className="h-11 w-11 rounded-full object-cover" /> : <div className="h-11 w-11 rounded-full bg-ivory/10" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-ivory">
                      {isWinner && <span className="mr-1 text-champagne">♛</span>}
                      {n.name}
                      {n.caption && <span className="ml-2 text-xs text-ivory/40">{n.caption}</span>}
                    </p>
                    <span className="tabular-nums text-champagne">{v}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ivory/10">
                    <div className={`h-full transition-all duration-500 ${isWinner ? 'bg-champagne' : 'bg-burgundy'}`} style={{ width: `${(v / max) * 100}%` }} />
                  </div>
                </div>
                <button
                  className="btn-danger"
                  aria-label={`Remove ${n.name}`}
                  onClick={() =>
                    askConfirm({
                      title: 'Remove nominee',
                      body: `Remove ${n.name} and their ${v} vote${v === 1 ? '' : 's'}?`,
                      confirmLabel: 'Remove',
                      danger: true,
                      onConfirm: () => run(() => removeNominee(n.id), 'Nominee removed'),
                    })
                  }
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={addNom} className="mt-4 grid gap-2 border-t border-ivory/10 pt-4 sm:grid-cols-[2fr_2fr_2fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor={`nn-${poll.id}`}>
            Nominee
          </label>
          <input id={`nn-${poll.id}`} className="input" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor={`nc-${poll.id}`}>
            Caption
          </label>
          <input id={`nc-${poll.id}`} className="input" maxLength={140} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor={`np-${poll.id}`}>
            Photo URL (optional)
          </label>
          <input id={`np-${poll.id}`} className="input" type="url" pattern="https://.*" title="Must start with https://" value={photo} onChange={(e) => setPhoto(e.target.value)} placeholder="https://" />
        </div>
        <button className="btn">Add nominee</button>
      </form>
    </Card>
  );
}
