// The Last Waltz photobooth, organisers only. "Open the booth" turns this laptop into a full-screen
// booth: pick a look, take a reel (three photos, a 3-2-1 countdown each), see the strip, take more
// reels, then the guest types an email and every reel goes to them at once. Every kept reel is
// saved privately for the organisers' album below.
import { useState } from 'react';
import { boothAlbum, boothDelete } from '../../lib/adminApi';
import { LOOKS } from '../../lib/boothFx';
import { asset } from '../../lib/base';
import { ErrorBox, PageHeader, Spinner, useLoad, useToast } from './ui';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function Photobooth() {
  const album = useLoad(() => boothAlbum(), []);
  const toast = useToast();
  const [deleting, setDeleting] = useState<string | null>(null);
  const link = window.location.origin + asset('photobooth');
  return (
    <>
      <PageHeader title="Photobooth" sub={`The booth lives at ${link}: anyone with the link can use it (it is in no menu). Every reel taken there is kept here.`}>
        <a className="btn btn-solid" href={link} target="_blank" rel="noreferrer">Open the booth</a>
        <button
          className="btn"
          onClick={() => {
            void navigator.clipboard?.writeText(link).then(() => toast.ok('Booth link copied'), () => toast.err(new Error(link)));
          }}
        >
          Copy link
        </button>
        <button className="btn" onClick={() => void album.reload()}>Refresh</button>
      </PageHeader>
      {album.error && <ErrorBox message={album.error} onRetry={album.reload} />}
      {!album.data && !album.error && <Spinner />}
      {album.data && (
        <>
          <section className="mb-6 grid grid-cols-2 gap-3 text-center sm:max-w-md">
            {[
              ['Reels kept', album.data.count],
              ['Emailed', album.data.emailed],
            ].map(([label, n]) => (
              <div key={label} className="rounded-sm border border-ivory/10 bg-charcoal/70 px-3 py-3">
                <p className="font-display text-2xl text-champagne">{n}</p>
                <p className="text-[11px] uppercase tracking-[0.2em] text-ivory/50">{label}</p>
              </div>
            ))}
          </section>
          {album.data.reels.length === 0 ? (
            <p className="text-ivory/50">No reels yet. Open the booth to take the first.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {album.data.reels.map((r) => (
                <li key={r.id} className="rounded-sm border border-ivory/10 bg-charcoal/60 p-2">
                  {r.url ? <img src={r.url} alt={`Reel, ${r.look}`} className="w-full rounded-[2px]" loading="lazy" /> : <div className="aspect-[3/8] bg-black/30" />}
                  <p className="mt-2 text-[12px] text-ivory/80">{LOOKS.find((l) => l.key === r.look)?.name ?? r.look} · {when(r.created_at)}</p>
                  <p className="truncate text-[11px] text-ivory/50">{r.sent_to ? `emailed to ${r.sent_to}` : 'not emailed'}</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    {r.url ? (
                      <a href={r.url} download={`last-waltz-reel-${r.id.slice(0, 8)}.jpg`} className="text-[12px] text-champagne underline underline-offset-4">
                        Download
                      </a>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={deleting === r.id}
                      onClick={async () => {
                        if (!window.confirm('Delete this reel from the album? The picture is removed for good (anything already emailed stays in that inbox).')) return;
                        setDeleting(r.id);
                        try {
                          await boothDelete(r.id);
                          toast.ok('Reel deleted');
                          await album.reload();
                        } catch (e) {
                          toast.err(e);
                        } finally {
                          setDeleting(null);
                        }
                      }}
                      className="text-[12px] text-red-300 underline underline-offset-4 hover:text-red-200 disabled:opacity-40"
                    >
                      {deleting === r.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
