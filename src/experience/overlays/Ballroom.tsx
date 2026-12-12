// The Grand Ballroom's awards panel. The awards are write-in now (one system for everything: the
// Unofficial Awards page, its admin tally and the projector show), so the ballroom points there and
// to the big screen, instead of the old nominee voting deck (retired 21 Nov, still in git history).
// Phones (upright): a compact bar under the 3D stage. Desktop: the side panel.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type UaAward } from '../../lib/api';
import type { Location } from '../../lib/store';
import { POSES, rigTo } from '../../world/rig';

function useMedia(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const h = () => setOn(m.matches);
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, [query]);
  return on;
}

export default function Ballroom(_props: { go: (l: Location) => void }) {
  const nav = useNavigate();
  const upright = useMedia('(orientation: portrait) and (max-width: 639px)');
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<{ open: boolean; awards: UaAward[] } | null>(null);

  useEffect(() => {
    api.unofficialAwards().then(setInfo).catch(() => setInfo(null));
  }, []);

  // re-frame the camera when the phone turns (not on arrival: the travel director frames that)
  const firstFrame = useRef(true);
  useEffect(() => {
    if (firstFrame.current) {
      firstFrame.current = false;
      return;
    }
    rigTo(POSES.ballroom.rest, 0.9, 'power2.inOut');
  }, [upright]);

  const mine = info?.awards.filter((a) => a.mine && !a.test).length ?? 0;
  const total = info?.awards.filter((a) => !a.test).length || 11;

  return (
    <section
      aria-label="The Awards"
      className="paper pointer-events-auto fixed inset-x-0 bottom-14 z-40 flex flex-col rounded-t-2xl shadow-[0_-10px_40px_rgba(0,0,0,.45)] sm:bottom-6 sm:left-auto sm:right-6 sm:top-24 sm:h-auto sm:w-[380px] sm:rounded-sm"
    >
      <button className="flex w-full shrink-0 items-center gap-3 px-5 pb-3 pt-2 text-left sm:pointer-events-none sm:px-6 sm:pt-5" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="min-w-0 flex-1">
          <span className="mx-auto mb-1.5 block h-1 w-10 rounded-full bg-ink/20 sm:hidden" aria-hidden />
          <span className="block font-sans text-[10px] uppercase tracking-[0.3em] text-burgundy">The Awards</span>
          {!open && <span className="mt-0.5 block truncate font-display text-[19px] italic text-ink sm:hidden">{total} cheeky awards tonight</span>}
        </span>
        <span className="rounded-full bg-burgundy px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-ivory sm:hidden">{open ? 'Close' : 'Open'}</span>
      </button>
      <div className={`${open ? 'flex' : 'hidden'} flex-col gap-3 px-5 pb-5 sm:flex sm:px-6 sm:pb-6`}>
        <p className="font-script text-[34px] leading-tight text-burgundy">And the award goes to…</p>
        <p className="font-serif text-[17px] leading-snug text-ink/70">
          {info?.open === false
            ? 'Nominations are closed. Watch the big screen: the nominees are revealed one by one, then the winner.'
            : 'Name a batchmate for each award. The most-named are revealed live on the big screen tonight.'}
        </p>
        {info?.open !== false && info && <p className="text-[13px] text-ink/55">You’ve nominated for {mine} of {total}.</p>}
        <button className="plate min-h-[46px]" onClick={() => nav('/unofficial-awards')}>
          {info?.open === false ? 'See the awards' : 'Nominate now'}
        </button>
      </div>
    </section>
  );
}
