import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { backendConfigured, supabase } from '../../lib/supabase';
import { friendly } from '../../lib/api';
import { isOrganizer, loadStats } from '../../lib/adminApi';
import { ToastProvider, useLoad, Spinner } from './ui';
import { Login } from './Login';
import { Overview } from './Overview';
import { CheckIn } from './CheckIn';
import { Guests } from './Guests';
import { Whispers } from './Whispers';
import { Yearbook } from './Yearbook';
import { ReelPhotos } from './ReelPhotos';
import { Unofficial } from './Unofficial';
import { Bingo } from './Bingo';
import { Capsules } from './Capsules';
import { Photobooth } from './Photobooth';
import { Games } from './Games';
import { Announcements } from './Announcements';
import { Projector } from './Projector';
import { BackgroundMusic } from './BackgroundMusic';
import { Photos } from './Photos';
import './admin.css';
import { liveMode } from '../../lib/api';

// Organizer screens get true live updates over websockets.
liveMode.realtime = true;

type AuthState =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'denied'; email: string }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; session: Session };

function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ kind: 'loading' });

  useEffect(() => {
    let alive = true;
    const evaluate = async (session: Session | null) => {
      if (!session) return alive && setState({ kind: 'signedOut' });
      try {
        const ok = await isOrganizer();
        if (!alive) return;
        setState(ok ? { kind: 'ready', session } : { kind: 'denied', email: session.user.email ?? '' });
      } catch (e) {
        if (alive) setState({ kind: 'error', message: friendly(e) });
      }
    };
    supabase.auth.getSession().then(({ data }) => evaluate(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // Defer to avoid calling supabase inside the auth callback lock.
      if (event === 'TOKEN_REFRESHED') return;
      setTimeout(() => void evaluate(session), 0);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return state;
}

const signOut = () => void supabase.auth.signOut();

function Shell({ session }: { session: Session }) {
  const stats = useLoad(loadStats, [], ['guests', 'whispers', 'photos', 'yearbook_entries']);
  const s = stats.data;

  const nav: { to: string; label: string; fr: string; badge?: number }[] = [
    { to: 'overview', label: 'Overview', fr: 'Overview' },
    { to: 'checkin', label: 'Check-in', fr: 'Check-in' },
    { to: 'guests', label: 'Guests', fr: 'Guests' },
    { to: 'whispers', label: 'Whispers', fr: 'Whispers', badge: s?.pendingWhispers },
    { to: 'yearbook', label: 'Yearbook', fr: 'The Last Rewind approvals', badge: s?.pendingYearbook },
    { to: 'reel', label: 'Reel photos', fr: 'The Last Rewind reel' },
    { to: 'unofficial', label: 'Awards', fr: 'Write-in awards & the show' },
    { to: 'games', label: 'Games', fr: 'Players, leaderboards, stats' },
    { to: 'bingo', label: 'Bingo', fr: 'Farewell Bingo, live' },
    { to: 'capsule', label: 'Time capsule', fr: 'Letters for 28 Nov 2027' },
    { to: 'photobooth', label: 'Photobooth', fr: 'The booth and its reels' },
    { to: 'photos', label: 'Gallery photos', fr: 'Vestibule frames' },
    { to: 'music', label: 'Site music', fr: 'Music' },
    { to: 'announcements', label: 'Announcements', fr: 'Announcements' },
    { to: 'projector', label: 'Projector', fr: 'Projector' },
  ];

  const link = (isActive: boolean) =>
    `flex min-h-[44px] items-center justify-between gap-3 whitespace-nowrap rounded-sm border px-3 py-2 text-sm transition-colors ${
      isActive ? 'border-champagne/70 bg-champagne/10 text-champagne' : 'border-transparent text-ivory/75 hover:bg-white/5 hover:text-ivory'
    }`;

  const badge = (n?: number) =>
    n ? <span className="rounded-full bg-burgundy px-2 py-0.5 text-[11px] text-ivory" aria-label={`${n} pending`}>{n}</span> : null;

  return (
    <div className="flex min-h-screen flex-col bg-midnight text-ivory md:flex-row">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-champagne/20 bg-black/20 md:flex">
        <div className="border-b border-champagne/20 px-5 py-5">
          <p className="font-script text-xl text-champagne">The Last Waltz</p>
          <p className="font-display text-lg">Control Room</p>
        </div>
        <nav className="flex-1 space-y-1 p-3" aria-label="Sections">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => link(isActive)}>
              <span>
                {n.label}
                <span className="block text-[11px] italic text-ivory/40">{n.fr}</span>
              </span>
              {badge(n.badge)}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-champagne/20 p-4 text-xs text-ivory/50">
          <p className="mb-2 truncate" title={session.user.email ?? ''}>
            {session.user.email}
          </p>
          <button className="btn w-full" onClick={signOut}>
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 border-b border-champagne/20 bg-midnight/95 backdrop-blur md:hidden">
        <div className="flex items-center justify-between px-4 pt-2">
          <p className="font-display text-base">Control Room</p>
          <button className="btn !min-h-[44px]" onClick={signOut}>
            Sign out
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 pt-1" aria-label="Sections">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => link(isActive)}>
              {n.label}
              {badge(n.badge)}
            </NavLink>
          ))}
        </nav>
      </div>

      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 md:px-8 md:py-8">
        <Routes>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<Overview stats={stats} />} />
          <Route path="checkin" element={<CheckIn />} />
          <Route path="guests" element={<Guests />} />
          <Route path="whispers" element={<Whispers />} />
          <Route path="yearbook" element={<Yearbook />} />
          <Route path="reel" element={<ReelPhotos />} />
          <Route path="awards" element={<Navigate to="../unofficial" replace />} />
          <Route path="unofficial" element={<Unofficial />} />
          <Route path="games" element={<Games />} />
          <Route path="bingo" element={<Bingo />} />
          <Route path="capsule" element={<Capsules />} />
          <Route path="photobooth" element={<Photobooth />} />
          <Route path="photos" element={<Photos />} />
          <Route path="music" element={<BackgroundMusic />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="projector" element={<Projector />} />
          <Route path="*" element={<Navigate to="overview" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-midnight px-4 text-ivory">
      <div className="w-full max-w-sm border border-champagne/50 p-8 text-center">
        <h1 className="font-display text-2xl">{title}</h1>
        <div className="mt-4 space-y-4 text-sm text-ivory/70">{children}</div>
      </div>
    </main>
  );
}

export default function Admin() {
  const auth = useAuth();
  let body;
  if (!backendConfigured) {
    body = (
      <Notice title="Backend not connected">
        <p>Supabase URL and anon key are missing from the environment.</p>
      </Notice>
    );
  } else if (auth.kind === 'loading') {
    body = (
      <main className="flex min-h-screen items-center justify-center bg-midnight">
        <Spinner label="Opening the ballroom" />
      </main>
    );
  } else if (auth.kind === 'signedOut') {
    body = <Login />;
  } else if (auth.kind === 'denied') {
    body = (
      <Notice title="This account is not an organizer">
        <p>{auth.email} does not have access to the control room.</p>
        <button className="btn-solid w-full" onClick={signOut}>
          Sign out
        </button>
      </Notice>
    );
  } else if (auth.kind === 'error') {
    body = (
      <Notice title="Could not verify access">
        <p>{auth.message}</p>
        <button className="btn w-full" onClick={() => window.location.reload()}>
          Retry
        </button>
        <button className="btn w-full" onClick={signOut}>
          Sign out
        </button>
      </Notice>
    );
  } else {
    body = <Shell session={auth.session} />;
  }
  return (
    <div className="adm font-sans">
      <ToastProvider>{body}</ToastProvider>
    </div>
  );
}
