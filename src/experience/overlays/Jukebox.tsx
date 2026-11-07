import { useEffect, useMemo, useState } from 'react';
import { friendly, guestToken, type Song } from '../../lib/api';
import { jukebox, useJukebox } from '../../lib/jukebox';
import { Button, Empty, Field, inputCls, Notice, Panel, Spinner } from '../../components/ui';
import type { Location } from '../../lib/store';

const URL_RE = /^https:\/\/(www\.|music\.|m\.)?(youtube\.com|youtu\.be|open\.spotify\.com)\//i;
const platform = (url: string) => (/spotify/i.test(url) ? 'Spotify' : 'YouTube');
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />
    </svg>
  );
}

export default function Jukebox({ go }: { go: (l: Location) => void }) {
  const songs = useJukebox((s) => s.songs);
  const loading = useJukebox((s) => s.loading);
  const error = useJukebox((s) => s.error);
  const registered = !!guestToken.get();

  useEffect(() => {
    jukebox.load();
    if (registered) jukebox.loadVoted();
    return jukebox.watch();
  }, [registered]);

  const playing = useMemo(() => songs.find((x) => x.status === 'playing') ?? null, [songs]);
  const queue = useMemo(
    () => songs.filter((x) => x.status === 'queued').sort((a, b) => b.votes - a.votes || a.created_at.localeCompare(b.created_at)),
    [songs],
  );
  const played = useMemo(
    () =>
      songs
        .filter((x) => x.status === 'played')
        .sort((a, b) => (b.played_at ?? b.created_at).localeCompare(a.played_at ?? a.created_at))
        .slice(0, 5),
    [songs],
  );

  return (
    <Panel eyebrow="VIII · The Music Salon" title="The Parisian Jukebox" intro="Request a song, vote for the next one. The organizers control the actual playback.">
      {error ? (
        <Notice tone="error">{friendly(error)}</Notice>
      ) : loading && !songs.length ? (
        <div className="flex justify-center py-10 text-ink/50">
          <Spinner className="h-6 w-6" />
        </div>
      ) : (
        <div className="space-y-6">
          <NowPlaying song={playing} />
          <section aria-labelledby="queue-h">
            <h2 id="queue-h" className="mb-2 font-serif text-[22px] text-ink">
              Up next
            </h2>
            {!queue.length ? (
              <Empty title="The queue is quiet.">Be the first to request a song below.</Empty>
            ) : (
              <ol className="space-y-2">
                {queue.map((x, i) => (
                  <QueueRow key={x.id} song={x} rank={i + 1} registered={registered} go={go} />
                ))}
              </ol>
            )}
          </section>
          {played.length > 0 && (
            <details className="rounded-sm border border-ink/15">
              <summary className="flex min-h-[44px] cursor-pointer items-center px-4 font-serif text-[18px] text-ink">Recently played</summary>
              <ul className="space-y-2 border-t border-ink/10 px-4 py-3">
                {played.map((x) => (
                  <li key={x.id} className="text-[14px] text-ink/75">
                    <span className="font-serif text-[17px] text-ink">{x.title}</span>
                    {x.artist && <span> · {x.artist}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <RequestForm registered={registered} go={go} />
        </div>
      )}
    </Panel>
  );
}

function NowPlaying({ song }: { song: Song | null }) {
  return (
    <section aria-label="Now playing" className="rounded-sm bg-ink px-5 py-4 text-ivory">
      <p className="text-[10px] uppercase tracking-[0.28em] text-champagne">Now playing</p>
      {song ? (
        <>
          <p className="mt-1 font-display text-2xl italic leading-tight">{song.title}</p>
          {song.artist && <p className="text-[14px] text-ivory/75">{song.artist}</p>}
          {song.dedication && <p className="mt-1.5 font-hand text-[22px] leading-snug text-champagne">“{song.dedication}”</p>}
          {song.url && (
            <a
              href={song.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-champagne/60 px-4 text-[12px] uppercase tracking-[0.18em] text-champagne focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
            >
              <LinkIcon /> Listen on {platform(song.url)}
            </a>
          )}
        </>
      ) : (
        <p className="mt-1 font-serif text-xl italic text-ivory/70">The gramophone rests between songs…</p>
      )}
    </section>
  );
}

function QueueRow({ song, rank, registered, go }: { song: Song; rank: number; registered: boolean; go: (l: Location) => void }) {
  const voted = useJukebox((s) => s.voted.includes(song.id));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const vote = async () => {
    if (!registered) return go('guestlist');
    setBusy(true);
    setErr(null);
    try {
      await jukebox.vote(song.id);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-sm border border-ink/15 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <span className="w-8 shrink-0 text-center font-display text-lg italic text-burgundy" aria-label={`Rank ${rank}`}>
          {NUMERALS[rank - 1] ?? rank}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-[19px] leading-tight text-ink">{song.title}</p>
          {song.artist && <p className="truncate text-[13px] text-ink/60">{song.artist}</p>}
          {song.dedication && <p className="font-hand text-[19px] leading-snug text-ink/75">{song.dedication}</p>}
        </div>
        {song.url && (
          <a
            href={song.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${song.title} on ${platform(song.url)}`}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-sm text-ink/70 hover:text-burgundy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy"
          >
            <LinkIcon />
          </a>
        )}
        <button
          onClick={vote}
          disabled={voted || busy}
          aria-label={voted ? `Voted for ${song.title}, ${song.votes} votes` : `Vote for ${song.title}, ${song.votes} votes`}
          className={`flex min-h-[44px] min-w-[64px] shrink-0 flex-col items-center justify-center rounded-sm border px-2 text-[11px] uppercase tracking-[0.12em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy disabled:cursor-default ${
            voted ? 'border-ink/20 bg-ink/[0.05] text-ink/60' : 'border-burgundy bg-burgundy text-ivory'
          }`}
        >
          <span className="text-[16px] font-medium tabular-nums leading-none">{song.votes}</span>
          <span className="mt-0.5 leading-none">{voted ? 'Voted' : 'Vote'}</span>
        </button>
      </div>
      {err && (
        <div className="mt-2">
          <Notice tone="error">{err}</Notice>
        </div>
      )}
    </li>
  );
}

function RequestForm({ registered, go }: { registered: boolean; go: (l: Location) => void }) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [url, setUrl] = useState('');
  const [ded, setDed] = useState('');
  const [errs, setErrs] = useState<{ title?: string; url?: string }>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  if (!registered) {
    return (
      <section aria-labelledby="req-h">
        <h2 id="req-h" className="mb-2 font-serif text-[22px] text-ink">
          Request a song
        </h2>
        <Notice>Only registered guests can request and vote — it keeps the queue fair.</Notice>
        <Button className="mt-3 w-full" onClick={() => go('guestlist')}>
          Register in a minute
        </Button>
      </section>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: { title?: string; url?: string } = {};
    if (!title.trim()) next.title = 'Please give the song a title.';
    if (url.trim() && !URL_RE.test(url.trim())) next.url = 'Use an https link from YouTube or Spotify.';
    setErrs(next);
    if (next.title || next.url) return;
    setBusy(true);
    setMsg(null);
    try {
      await jukebox.request(title.trim(), artist.trim(), url.trim(), ded.trim());
      setTitle('');
      setArtist('');
      setUrl('');
      setDed('');
      setMsg({ tone: 'success', text: 'Your song is in the queue. Merci!' });
    } catch (er) {
      setMsg({ tone: 'error', text: friendly(er) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="req-h">
      <h2 id="req-h" className="mb-1 font-serif text-[22px] text-ink">
        Request a song
      </h2>
      <p className="mb-3 text-[13px] text-ink/60">We never play audio files from this site — the organizers play requests from the official links.</p>
      <form onSubmit={submit} noValidate className="space-y-3">
        <Field id="song-title" label="Title" error={errs.title}>
          <input id="song-title" className={inputCls} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} required aria-invalid={!!errs.title} />
        </Field>
        <Field id="song-artist" label="Artist" optional>
          <input id="song-artist" className={inputCls} value={artist} maxLength={120} onChange={(e) => setArtist(e.target.value)} />
        </Field>
        <Field id="song-url" label="Link" optional hint="YouTube or Spotify, starting with https://" error={errs.url}>
          <input id="song-url" type="url" inputMode="url" className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!errs.url} />
        </Field>
        <Field id="song-ded" label="Dedication" optional hint={`${ded.length}/140`}>
          <input id="song-ded" className={inputCls} value={ded} maxLength={140} onChange={(e) => setDed(e.target.value)} />
        </Field>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <Button type="submit" busy={busy} className="w-full">
          Add to the queue
        </Button>
      </form>
    </section>
  );
}
