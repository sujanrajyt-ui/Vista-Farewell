// Unofficial Awards, organisers' side: open/close nominations, see each award's tally (most
// entries first), fold spellings together, remove entries, settle ties, and run the award show
// with Back / Next. The organisers' test award is marked TEST and skipped by the show order.
// Voting round: one switch turns each award's top 4 named into finalists that guests vote on;
// the show then reveals the finalists and the winner by votes.
import { useMemo, useState } from 'react';
import {
  listUnofficial,
  mergeUnofficial,
  pickUnofficialWinner,
  removeUnofficial,
  setUnofficialOpen,
  setUnofficialPhase,
  setUnofficialTest,
  showUnofficial,
  type UaAdminAward,
} from '../../lib/adminApi';
import { ErrorBox, PageHeader, Spinner, Toggle, useLoad, useToast } from './ui';

function stepLabel(step: number, n: number) {
  if (step === 0) return 'Title card';
  if (step <= n) return `Nominee ${step} of ${n}`;
  if (step === n + 1) return 'All nominees';
  return 'Winner revealed';
}

export function Unofficial() {
  const data = useLoad(listUnofficial, [], ['event_state']);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const awards = data.data?.awards ?? [];
  const order = useMemo(() => awards.filter((a) => !a.test), [awards]);
  const current = awards.find((a) => a.id === data.data?.award) ?? null;
  const step = data.data?.step ?? 0;
  const n = current?.nominees.length ?? 0;
  const voting = data.data?.phase === 'vote';

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.ok(ok);
      await data.reload();
    } catch (e) {
      toast.err(e);
    } finally {
      setBusy(false);
    }
  };

  // Next: through this award's steps, then on to the next real award, then end of show
  const next = () => {
    if (!current) return run(() => showUnofficial(order[0]?.id ?? null, 0));
    if (step < n + 2) return run(() => showUnofficial(current.id, step + 1));
    const i = order.findIndex((a) => a.id === current.id);
    const after = i >= 0 ? order[i + 1] : undefined;
    return run(() => showUnofficial(after?.id ?? null, 0), after ? undefined : 'That’s a wrap! The projector is back to ambient.');
  };
  const back = () => {
    if (!current) return;
    if (step > 0) return run(() => showUnofficial(current.id, step - 1));
    const i = order.findIndex((a) => a.id === current.id);
    const before = i > 0 ? order[i - 1] : undefined;
    if (before) return run(() => showUnofficial(before.id, before.nominees.length + 2));
  };

  return (
    <>
      <PageHeader title="Awards" sub={voting ? 'Voting round: guests vote on the top 4 named in each award; the show reveals the winner by votes.' : 'Write-in nominations (the only awards now). Each award shows the people named most; the show reveals them on the projector.'}>
        <button className="btn" onClick={() => void data.reload()}>Refresh</button>
      </PageHeader>
      {data.error && <ErrorBox message={data.error} onRetry={data.reload} />}
      {!data.data && !data.error && <Spinner />}

      {data.data && (
        <>
          <section className="mb-6 grid gap-4 lg:grid-cols-2">
            <div className="rounded-sm border border-ivory/10 bg-charcoal/70 p-4">
              <div className="mb-4 border-b border-ivory/10 pb-4">
                <p className="text-xs uppercase tracking-[0.2em] text-champagne">Round</p>
                <p className="mt-1 text-sm text-ivory">{voting ? 'Voting on the top 4' : 'Write-in nominations'}</p>
                {voting ? (
                  <button
                    className="btn mt-2"
                    disabled={busy}
                    onClick={() =>
                      window.confirm('Go back to nominations? Guests can nominate again; votes cast so far are kept for anyone still in the top 4 if you switch back to voting.') &&
                      void run(() => setUnofficialPhase('nominate'), 'Back to nominations')
                    }
                  >
                    Back to nominations
                  </button>
                ) : (
                  <button
                    className="btn-solid mt-2"
                    disabled={busy}
                    onClick={() =>
                      window.confirm('Switch to voting? The top 4 named in each award become the finalists (fixed from now), nominating stops and voting opens for every guest.') &&
                      void run(() => setUnofficialPhase('vote'), 'Voting is open on the top 4')
                    }
                  >
                    Switch to voting (top 4)
                  </button>
                )}
                <p className="mt-2 text-xs text-ivory/50">
                  {voting
                    ? 'Finalists were fixed when voting started. Merging or removing nominations now doesn’t change them.'
                    : 'Fold spellings together first: the top 4 at the moment you switch become the finalists.'}
                </p>
              </div>
              <Toggle
                checked={data.data.open}
                disabled={busy}
                onChange={(v) => void run(() => setUnofficialOpen(v), voting ? (v ? 'Voting open' : 'Voting closed') : v ? 'Nominations open' : 'Nominations closed')}
                label={voting ? 'Voting open' : 'Nominations open'}
              />
              <p className="mt-2 text-xs text-ivory/50">
                Close this before the night so the results are fixed. Guests then see “{voting ? 'Voting is closed' : 'Nominations are closed'}”.
              </p>
              <div className="mt-4 border-t border-ivory/10 pt-4">
                <Toggle checked={!!data.data.test_on} disabled={busy} onChange={(v) => void run(() => setUnofficialTest(v), v ? 'Best VISTA Member is showing to guests' : 'Best VISTA Member is hidden')} label="Best VISTA Member (test award)" />
                <p className="mt-2 text-xs text-ivory/50">On: every guest sees it on the awards page, marked TEST, and can nominate. Off: hidden. It is never part of the real show order.</p>
              </div>
            </div>

            <div className="rounded-sm border border-champagne/40 bg-charcoal/80 p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-champagne">Award show remote</p>
              <p className="mt-2 text-sm text-ivory">
                {current ? (
                  <>
                    {current.title} {current.test && <span className="text-xs text-champagne">(TEST)</span>}
                    <span className="block text-xs text-ivory/60">{stepLabel(step, n)}</span>
                  </>
                ) : (
                  'Not running. The projector shows its usual screen.'
                )}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn" disabled={busy || !current} onClick={() => void back()}>◀ Back</button>
                <button className="btn-solid" disabled={busy} onClick={() => void next()}>{current ? 'Next ▶' : 'Start the show ▶'}</button>
                {current && <button className="btn-danger" disabled={busy} onClick={() => void run(() => showUnofficial(null, 0), 'Show ended')}>End show</button>}
              </div>
              <label className="mt-3 block text-xs text-ivory/60">
                Jump to award
                <select className="input mt-1" value={current?.id ?? ''} disabled={busy} onChange={(e) => e.target.value && void run(() => showUnofficial(Number(e.target.value), 0))}>
                  <option value="">Choose…</option>
                  {awards.map((a) => (
                    <option key={a.id} value={a.id}>{a.title}{a.test ? ' (TEST rehearsal)' : ''}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <ul className="grid gap-4 lg:grid-cols-2">
            {awards.map((a) => (
              <AwardTally key={a.id} award={a} busy={busy} run={run} voting={voting} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function AwardTally({ award, busy, run, voting }: { award: UaAdminAward; busy: boolean; run: (fn: () => Promise<unknown>, ok?: string) => Promise<unknown>; voting: boolean }) {
  const [merging, setMerging] = useState<string | null>(null);
  if (voting) return <VoteTally award={award} busy={busy} run={run} />;
  const top = award.tally[0]?.votes ?? 0;
  const tied = award.tally.filter((t) => t.votes === top && top > 0).length > 1;
  return (
    <li className={`rounded-sm border p-4 ${award.test ? 'border-dashed border-champagne/40 bg-charcoal/40' : 'border-ivory/10 bg-charcoal/70'}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-lg text-ivory">
            {award.title} {award.test && <span className="ml-1 rounded-sm bg-champagne/20 px-1.5 py-0.5 align-middle text-[10px] text-champagne">TEST</span>}
          </p>
          <p className="text-xs text-ivory/50">{award.total} nomination{award.total === 1 ? '' : 's'} · shows top {award.nominees.length || (award.total >= 20 ? 4 : 3)}</p>
        </div>
      </div>

      {award.nominees.length > 0 && (
        <p className="mt-2 text-xs text-ivory/70">
          On stage:{' '}
          {award.nominees.map((nm, i) => (
            <span key={nm.key}>
              {i > 0 && ', '}
              <span className={nm.winner ? 'font-semibold text-champagne' : ''}>{nm.name}{nm.winner ? ' (winner)' : ''}</span>
            </span>
          ))}
        </p>
      )}
      {tied && <p className="mt-1 text-xs text-amber-300">Tie at the top: tap “Make winner” on the one who should win.</p>}

      {award.tally.length === 0 ? (
        <p className="mt-3 text-sm text-ivory/40">No nominations yet.</p>
      ) : (
        <ol className="mt-3 divide-y divide-ivory/10 text-sm">
          {award.tally.map((t, i) => (
            <li key={t.key} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="w-5 text-right text-ivory/40">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-ivory">
                {t.name}
                {!t.usn && <span className="ml-1 text-[10px] text-ivory/40">(typed)</span>}
              </span>
              <span className="w-8 text-right font-semibold tabular-nums text-champagne">{t.votes}</span>
              {merging === t.key ? (
                <select
                  className="input !py-1 text-xs"
                  autoFocus
                  defaultValue=""
                  onChange={(e) => {
                    const into = e.target.value;
                    setMerging(null);
                    if (into) void run(() => mergeUnofficial(award.id, t.key, into), `Merged into ${award.tally.find((x) => x.key === into)?.name}`);
                  }}
                  onBlur={() => setMerging(null)}
                >
                  <option value="">Merge into…</option>
                  {award.tally.filter((x) => x.key !== t.key).map((x) => (
                    <option key={x.key} value={x.key}>{x.name}</option>
                  ))}
                </select>
              ) : (
                <span className="flex gap-1">
                  {award.tally.length > 1 && <button className="btn !px-2 !py-0.5 text-[11px]" disabled={busy} onClick={() => setMerging(t.key)}>Merge</button>}
                  {tied && t.votes === top && (
                    <button className="btn !px-2 !py-0.5 text-[11px]" disabled={busy} onClick={() => void run(() => pickUnofficialWinner(award.id, t.key), `${t.name} will win`)}>Make winner</button>
                  )}
                  <button
                    className="btn-danger !px-2 !py-0.5 text-[11px]"
                    disabled={busy}
                    onClick={() => window.confirm(`Remove all ${t.votes} nomination(s) for “${t.name}” in this award?`) && void run(() => removeUnofficial(award.id, t.key), 'Removed')}
                  >
                    Remove
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/** Voting round: the four finalists with their vote totals (never who voted for whom). */
function VoteTally({ award, busy, run }: { award: UaAdminAward; busy: boolean; run: (fn: () => Promise<unknown>, ok?: string) => Promise<unknown> }) {
  const top = award.nominees[0]?.votes ?? 0;
  const tied = award.nominees.filter((t) => t.votes === top && top > 0).length > 1;
  const total = award.vote_total ?? 0;
  return (
    <li className={`rounded-sm border p-4 ${award.test ? 'border-dashed border-champagne/40 bg-charcoal/40' : 'border-ivory/10 bg-charcoal/70'}`}>
      <p className="font-display text-lg text-ivory">
        {award.title} {award.test && <span className="ml-1 rounded-sm bg-champagne/20 px-1.5 py-0.5 align-middle text-[10px] text-champagne">TEST</span>}
      </p>
      <p className="text-xs text-ivory/50">
        {total} vote{total === 1 ? '' : 's'} · {award.nominees.length} finalist{award.nominees.length === 1 ? '' : 's'} · {award.total} nominations before
      </p>
      {tied && <p className="mt-1 text-xs text-amber-300">Tie at the top: tap “Make winner” on the one who should win.</p>}
      {award.nominees.length === 0 ? (
        <p className="mt-3 text-sm text-ivory/40">No finalists: nobody was nominated.</p>
      ) : (
        <ol className="mt-3 divide-y divide-ivory/10 text-sm">
          {award.nominees.map((t, i) => (
            <li key={t.key} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="w-5 text-right text-ivory/40">{i + 1}</span>
              <span className={`min-w-0 flex-1 truncate ${t.winner ? 'font-semibold text-champagne' : 'text-ivory'}`}>
                {t.name}
                {t.winner && <span className="ml-1 text-[10px] text-champagne/80">(winner)</span>}
              </span>
              <span className="w-8 text-right font-semibold tabular-nums text-champagne">{t.votes}</span>
              {tied && t.votes === top && !t.winner && (
                <button className="btn !px-2 !py-0.5 text-[11px]" disabled={busy} onClick={() => void run(() => pickUnofficialWinner(award.id, t.key), `${t.name} will win`)}>Make winner</button>
              )}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}
