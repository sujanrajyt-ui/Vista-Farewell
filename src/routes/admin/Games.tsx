// All the games at a glance, for organisers: how many play, today's activity and the last 7 days,
// then each game's numbers and leaderboard. Refreshes every 20 s.
import { useEffect } from 'react';
import { listGames, listGamesLive, listPassports, type GamesStats } from '../../lib/adminApi';
import { ErrorBox, PageHeader, Spinner, useLoad } from './ui';

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const day = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });

function Tile({ label, value, sub }: { label: string; value: number | string | null; sub?: string }) {
  return (
    <div className="rounded-sm border border-ivory/10 bg-charcoal/70 px-3 py-3 text-center">
      <p className="font-display text-2xl text-champagne">{value ?? '—'}</p>
      <p className="text-[11px] uppercase tracking-[0.2em] text-ivory/50">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] text-ivory/40">{sub}</p>}
    </div>
  );
}

function Board({ title, rows, cols }: { title: string; rows: (string | number)[][]; cols: string[] }) {
  return (
    <div>
      <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-ivory/50">{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-ivory/40">Nobody yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-[11px] uppercase tracking-[0.12em] text-ivory/40">
            <tr>
              <th className="w-7 py-1">#</th>
              {cols.map((c) => <th key={c} className="py-1 pr-2">{c}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory/10">
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="py-1 text-champagne">{i + 1}</td>
                {r.map((c, j) => <td key={j} className={`py-1 pr-2 ${j === 0 ? 'text-ivory' : 'tabular-nums text-ivory/75'}`}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Bars({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-1">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2 text-[12px]">
          <span className="w-40 shrink-0 truncate text-ivory/70">{i.label}</span>
          <span className="h-3 rounded-sm bg-champagne/70" style={{ width: `${(i.value / max) * 100}%`, minWidth: i.value ? 4 : 0 }} />
          <span className="tabular-nums text-ivory/60">{i.value}</span>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6 rounded-sm border border-ivory/10 bg-charcoal/50 p-4">
      <h2 className="mb-3 font-display text-xl text-ivory">{title}</h2>
      {children}
    </section>
  );
}

export function Games() {
  const data = useLoad(listGames, []);
  const live = useLoad(listGamesLive, []);
  const pass = useLoad(listPassports, []);
  useEffect(() => {
    const t = window.setInterval(() => {
      void data.reload();
      void live.reload();
      void pass.reload();
    }, 20000);
    return () => clearInterval(t);
  }, []);
  const ago = (iso: string) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    return m < 1 ? 'just now' : `${m} min ago`;
  };
  const g: GamesStats | null = data.data;
  const weekMax = Math.max(1, ...(g?.week ?? []).map((d) => d.players));

  return (
    <>
      <PageHeader title="Games" sub="Who is playing, today and this week, and every leaderboard. Refreshes every 20 seconds.">
        <button className="btn" onClick={() => { void data.reload(); void live.reload(); }}>Refresh</button>
      </PageHeader>
      {data.error && <ErrorBox message={data.error} onRetry={data.reload} />}
      {!g && !data.error && <Spinner />}

      {g && (
        <>
          <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label="Have played" value={g.players} sub={`of ${g.registered} registered`} />
            <Tile label="Playing today" value={g.playing_today} />
            <Tile label="Wordle today" value={g.wordle.today_players} sub={`${g.wordle.today_solved} solved`} />
            <Tile label="Bingo cards filled" value={g.bingo.full} sub={`${g.bingo.players} playing`} />
          </section>

          <Section title={`Playing now${live.data ? ` · ${live.data.now.length}` : ''}`}>
            {!live.data ? (
              <Spinner />
            ) : live.data.now.length === 0 ? (
              <p className="text-sm text-ivory/50">Nobody has played in the last 10 minutes.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {live.data.now.map((p, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 rounded-sm border border-ivory/10 bg-charcoal/70 px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="mr-2 inline-block h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
                      <span className="text-ivory">{p.name}</span>
                      <span className="block truncate pl-4 text-[11px] text-ivory/50">{p.games}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-ivory/45">{ago(p.at)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-ivory/40">Anyone who played in the last 10 minutes. Wordle shows a game once it is finished.</p>
          </Section>

          <Section title="Overall leaderboard">
            {!live.data ? (
              <Spinner />
            ) : (
              <Board
                title="Points from all four games, top 25 (each game out of 100, so out of 400)"
                cols={['Name', 'Total', 'Wordle', 'Hidden', 'Hunt', 'Bingo']}
                rows={live.data.overall.map((o) => [o.name, o.total, o.wordle, o.hidden, o.hunt, o.bingo])}
              />
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-ivory/45">
              Every game is worth the same, up to 100 points: Wordle is the share of all the words solved, Hidden in Paris the share of the ten found, Batchmate Hunt the share of the batch found
              (each name counted once, however many rounds), and Bingo the share of the card ticked. Finishing a game gives its full 100, so no game can outweigh another.
            </p>
          </Section>

          <Section title="Paris Passport">
            {!pass.data ? (
              <Spinner />
            ) : (
              <>
                <div className="mb-4 grid grid-cols-3 gap-3">
                  <Tile label="Complete passports" value={pass.data.complete} sub="every stamp, incl. checked in" />
                  <Tile label="Average stamps" value={pass.data.avg ?? 0} sub={`of ${pass.data.total}`} />
                  <Tile label="Guests" value={pass.data.guests} />
                </div>
                <Board
                  title="Most stamps, top 25"
                  cols={['Name', 'Stamps', 'Complete']}
                  rows={pass.data.top.map((r) => [r.name, `${r.stamps} of ${pass.data!.total}`, r.complete ? 'Citizen of Paris' : ''])}
                />
              </>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-ivory/45">
              Stamps: registered, yearbook page, a Wordle solved, something hidden found, a batchmate found, a Bingo square, a time-capsule letter, all four little secrets, and checked in at the door.
              Whispers, notes and award nominations never earn a stamp (they are anonymous). Only the number of stamps shows here, never which ones.
            </p>
          </Section>

          <Section title="The last 7 days">
            <div className="flex h-32 items-end gap-2">
              {g.week.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[11px] tabular-nums text-ivory/70">{d.players}</span>
                  <span className="w-full rounded-t-sm bg-champagne/70" style={{ height: `${(d.players / weekMax) * 80}%`, minHeight: d.players ? 3 : 0 }} />
                  <span className="text-[10px] text-ivory/50">{day(d.day)}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ivory/40">Guests who played any game that day.</p>
          </Section>

          <Section title="Farewell Wordle">
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile label="Players" value={g.wordle.players} />
              <Tile label="Solved" value={g.wordle.solved} sub={`of ${g.wordle.plays} games`} />
              <Tile label="Avg guesses" value={g.wordle.avg_guesses} />
              <Tile label="Today's word" value={g.wordle.today_word} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-ivory/50">Solved in</p>
                <Bars items={g.wordle.spread.map((s) => ({ label: `${s.guesses} ${s.guesses === 1 ? 'guess' : 'guesses'}`, value: s.count }))} />
              </div>
              <Board title="Leaderboard" cols={['Name', 'Solved', 'Guesses']} rows={g.wordle.leaders.map((l) => [l.name, l.solved, l.guesses])} />
            </div>
          </Section>

          <Section title="Hidden in Paris">
            <div className="mb-4 grid grid-cols-3 gap-3">
              <Tile label="Players" value={g.hidden.players} />
              <Tile label="Found all" value={g.hidden.finished} sub={`all ${g.hidden.items}`} />
              <Tile label="Avg found" value={g.hidden.avg_found} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-ivory/50">Found how often (the short bars are the hard ones)</p>
                <Bars items={g.hidden.per_item.map((i) => ({ label: i.item, value: i.found }))} />
              </div>
              <Board title="Leaderboard" cols={['Name', 'Found', 'All found at']} rows={g.hidden.leaders.map((l) => [l.name, l.found, when(l.done_at)])} />
            </div>
          </Section>

          <Section title="Batchmate Hunt">
            <div className="mb-4 grid grid-cols-3 gap-3">
              <Tile label="Players" value={g.hunt.players} />
              <Tile label="Rounds played" value={g.hunt.rounds} />
              <Tile label="Batchmates" value={g.hunt.batch} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <Board title="Best scores" cols={['Name', 'Score', 'Found', 'Secs', 'Rounds']} rows={g.hunt.leaders.map((l) => [l.name, l.score, l.found, l.seconds, l.rounds])} />
              <Board title="Top collectors" cols={['Name', 'Collected']} rows={g.hunt.collectors.map((c) => [c.name, `${c.collected}/${g.hunt.batch}`])} />
            </div>
          </Section>

          <Section title="Farewell Bingo">
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile label="Players" value={g.bingo.players} />
              <Tile label="Photos" value={g.bingo.ticks} />
              <Tile label="Cards filled" value={g.bingo.full} />
              <Tile label="Squares per player" value={g.bingo.players ? Math.round((g.bingo.ticks / g.bingo.players) * 10) / 10 : 0} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-ivory/50">Squares ticked</p>
                <Bars items={g.bingo.per_square.map((s) => ({ label: s.label, value: s.ticked }))} />
              </div>
              <Board title="First to fill the card" cols={['Name', 'Filled at']} rows={g.bingo.leaders.map((l) => [l.name, when(l.at)])} />
            </div>
            <p className="mt-3 text-[11px] text-ivory/40">Photos and removing ticks: the Bingo page.</p>
          </Section>
        </>
      )}
    </>
  );
}
