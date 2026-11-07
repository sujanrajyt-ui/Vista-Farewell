import type { Song } from '../../lib/api';
import { listSongs, setSongStatus } from '../../lib/adminApi';
import { Empty, ErrorBox, PageHeader, Spinner, useLoad, useToast } from './ui';

const GROUPS: { status: Song['status']; label: string }[] = [
  { status: 'playing', label: 'Now playing' },
  { status: 'queued', label: 'Queue' },
  { status: 'played', label: 'Played' },
  { status: 'rejected', label: 'Rejected' },
];

export function Jukebox() {
  const list = useLoad(listSongs, [], ['songs']);
  const toast = useToast();

  async function set(s: Song, status: Song['status']) {
    try {
      await setSongStatus(s.id, status);
      toast.ok(`${s.title}: ${status}`);
      await list.reload();
    } catch (e) {
      toast.err(e);
    }
  }

  return (
    <>
      <PageHeader title="Jukebox" sub="La musique des invités" />
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Spinner />}
      {list.data && list.data.length === 0 && <Empty>No songs requested yet.</Empty>}
      <div className="space-y-6">
        {GROUPS.map((g) => {
          const songs = (list.data ?? []).filter((s) => s.status === g.status);
          if (!songs.length) return null;
          return (
            <section key={g.status}>
              <h2 className="mb-2 text-xs uppercase tracking-[0.2em] text-champagne">
                {g.label} <span className="text-ivory/40">({songs.length})</span>
              </h2>
              <ul className="space-y-2">
                {songs.map((s) => (
                  <li key={s.id} className={`flex flex-wrap items-center gap-3 rounded-sm border p-3 ${s.status === 'playing' ? 'border-champagne bg-champagne/10' : 'border-ivory/10 bg-charcoal/70'}`}>
                    <div className="w-12 text-center">
                      <p className="font-display text-2xl tabular-nums text-ivory">{s.votes}</p>
                      <p className="text-[10px] uppercase tracking-wider text-ivory/40">votes</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-ivory">
                        {s.title}
                        {s.artist && <span className="text-ivory/60"> — {s.artist}</span>}
                      </p>
                      {s.dedication && <p className="truncate font-serif italic text-ivory/60">“{s.dedication}”</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {s.url && (
                        <a className="btn" href={s.url} target="_blank" rel="noopener noreferrer">
                          Open link
                        </a>
                      )}
                      {s.status !== 'playing' && (
                        <button className="btn-solid" onClick={() => void set(s, 'playing')}>
                          Play
                        </button>
                      )}
                      {s.status === 'playing' && (
                        <button className="btn" onClick={() => void set(s, 'played')}>
                          Mark played
                        </button>
                      )}
                      {s.status !== 'queued' && (
                        <button className="btn" onClick={() => void set(s, 'queued')}>
                          Re-queue
                        </button>
                      )}
                      {s.status !== 'rejected' && (
                        <button className="btn-danger" onClick={() => void set(s, 'rejected')}>
                          Reject
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
