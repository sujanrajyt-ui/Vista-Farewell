import { Link } from 'react-router-dom';
import { guestToken } from '../lib/api';
import { MyProfile } from '../components/MyProfile';

/** My Profile: the guest's photo and yearbook tagline, and a way to change them. */
export default function Profile() {
  const registered = !!guestToken.get();
  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-4 pb-16 pt-8 text-ivory">
      <main className="mx-auto w-full max-w-[440px]">
        <Link to="/entrance" className="inline-flex min-h-[44px] items-center gap-2 text-[12px] uppercase tracking-[0.2em] text-ivory/70 hover:text-ivory">
          <span aria-hidden>←</span> Back to Paris
        </Link>
        {registered ? (
          <>
            <MyProfile heading="My profile" />
            <Link to="/pass" className="plate-ghost mt-10 inline-flex min-h-[44px] items-center">Open my invitation & QR pass</Link>
          </>
        ) : (
          <div className="paper mt-12 rounded-md px-6 py-10 text-center">
            <h1 className="font-display text-2xl italic text-ink">No invitation on this phone</h1>
            <p className="mx-auto mt-3 max-w-xs font-serif text-[18px] text-ink/70">Your profile belongs to your invitation. Get it back with a code sent to your email, or register.</p>
            <div className="mt-6 flex flex-col items-center gap-3">
              <Link to="/pass" className="plate min-h-[46px]">Get my pass back</Link>
              <Link to="/guest-list" className="text-[13px] text-ink/70 underline underline-offset-4">Not registered yet? Register</Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
