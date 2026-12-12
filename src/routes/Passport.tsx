// The Paris Passport: stamps earned from things guests do on the site (and at the door on the night).
// Whispers, notes and award nominations never earn a stamp: they are anonymous and stay unrecorded.
// Newly earned stamps thunk onto the page once; a full passport earns the "Citizen of Paris" seal.
import { motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, friendly, guestToken, type Passport as PassportT, type PassportStamp } from '../lib/api';
import { openYearbook } from '../lib/gate';
import { Notice, Spinner } from '../components/ui';

type Meta = { fr: string; en: string; hint: string; to?: string; yearbook?: boolean; shape: 'round' | 'oval' | 'square'; ink: string };

const META: Record<string, Meta> = {
  bonjour: { fr: 'Bonjour', en: 'On the list', hint: 'Register to get your pass.', shape: 'round', ink: '#8a1f33' },
  portrait: { fr: 'Le Portrait', en: 'Yearbook page', hint: 'Fill in your yearbook page.', to: '/profile', shape: 'square', ink: '#1f3f7a' },
  mot: { fr: 'Le Mot', en: 'Farewell Wordle', hint: 'Solve a Wordle.', to: '/wordle', shape: 'oval', ink: '#2c6b4a' },
  cachette: { fr: 'La Cachette', en: 'Hidden in Paris', hint: 'Find something hidden in Paris.', to: '/hidden', shape: 'round', ink: '#7a3d8f' },
  chasse: { fr: 'La Chasse', en: 'Batchmate Hunt', hint: 'Find a batchmate.', to: '/batchmate-hunt', shape: 'square', ink: '#a2511c' },
  cliche: { fr: 'Le Cliché', en: 'Farewell Bingo', hint: 'Tick a Bingo square.', to: '/bingo', shape: 'oval', ink: '#8a1f33' },
  poste: { fr: 'La Poste', en: 'Time Capsule', hint: 'Write a letter to 2027.', to: '/time-capsule', shape: 'round', ink: '#1f3f7a' },
  secrets: { fr: 'Les Secrets', en: 'Little secrets', hint: 'Four little secrets hide in the street and the hall. Tap around.', to: '/entrance', shape: 'square', ink: '#2c6b4a' },
  arrivee: { fr: 'Arrivée', en: 'At the door', hint: 'Get scanned at the door on the night.', shape: 'oval', ink: '#7a3d8f' },
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }).toUpperCase();

/** One stamp, inked or empty. The ink is a rough edge (a displaced outline), slightly rotated like a real hand stamp. */
function StampArt({ meta, stamp, tilt }: { meta: Meta; stamp: PassportStamp; tilt: number }) {
  const earned = stamp.earned;
  const color = earned ? meta.ink : '#9d8f86';
  const w = meta.shape === 'oval' ? 168 : 140;
  const h = meta.shape === 'oval' ? 120 : 140;
  const id = `stamp-${stamp.key}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="mx-auto block max-w-full" role="img" aria-label={`${meta.fr}, ${earned ? 'earned' : 'not yet earned'}`} style={{ transform: `rotate(${tilt}deg)` }}>
      <defs>
        {/* rough ink edge */}
        <filter id={`${id}-ink`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={stamp.key.length * 7} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" />
        </filter>
        {meta.shape === 'round' && <path id={`${id}-arc`} d={`M ${w / 2 - 49} ${h / 2} a 49 49 0 1 1 98 0`} />}
      </defs>
      <g filter={earned ? `url(#${id}-ink)` : undefined} fill="none" stroke={color} strokeWidth={earned ? 3 : 2} strokeDasharray={earned ? undefined : '5 5'} opacity={earned ? 0.92 : 0.7}>
        {meta.shape === 'round' && (
          <>
            <circle cx={w / 2} cy={h / 2} r={62} />
            <circle cx={w / 2} cy={h / 2} r={54} strokeWidth={1.2} />
          </>
        )}
        {meta.shape === 'oval' && (
          <>
            <ellipse cx={w / 2} cy={h / 2} rx={78} ry={52} />
            <ellipse cx={w / 2} cy={h / 2} rx={70} ry={44} strokeWidth={1.2} />
          </>
        )}
        {meta.shape === 'square' && (
          <>
            <rect x={8} y={8} width={w - 16} height={h - 16} rx={10} />
            <rect x={15} y={15} width={w - 30} height={h - 30} rx={6} strokeWidth={1.2} />
          </>
        )}
      </g>
      <g filter={earned ? `url(#${id}-ink)` : undefined} fill={color} opacity={earned ? 0.92 : 0.75} textAnchor="middle">
        {meta.shape === 'round' && (
          <text fontFamily="Cinzel, Georgia, serif" fontSize="9" letterSpacing="2.5">
            <textPath href={`#${id}-arc`} startOffset="50%">THE LAST WALTZ</textPath>
          </text>
        )}
        {meta.shape !== 'round' && (
          <text x={w / 2} y={meta.shape === 'oval' ? 36 : 34} fontFamily="Cinzel, Georgia, serif" fontSize="8.5" letterSpacing="2.5">THE LAST WALTZ</text>
        )}
        <text x={w / 2} y={h / 2 + 5} fontFamily="'Cormorant Garamond', Georgia, serif" fontStyle="italic" fontWeight="600" fontSize={meta.fr.length > 9 ? 19 : 23}>
          {meta.fr}
        </text>
        <text x={w / 2} y={meta.shape === 'oval' ? h / 2 + 18 : h / 2 + 22} fontFamily="Cinzel, Georgia, serif" fontSize="7.5" letterSpacing="2">{meta.en.toUpperCase()}</text>
        <text x={w / 2} y={meta.shape === 'oval' ? h - 23 : h - 26} fontFamily="Cinzel, Georgia, serif" fontSize="8" letterSpacing="2">
          {earned ? (stamp.at ? day(stamp.at) : 'PARIS') : 'À GAGNER'}
        </text>
      </g>
    </svg>
  );
}

export default function Passport() {
  const registered = !!guestToken.get();
  const [pp, setPp] = useState<PassportT | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!registered) return;
    api.passport().then(setPp).catch((e) => setError(friendly(e)));
  }, [registered]);

  // stamps seen on an earlier visit lie still; the new ones thunk down once
  const code = pp?.guest_code;
  const fresh = useMemo(() => {
    if (!pp || !code) return new Set<string>();
    const key = 'lw:passport-seen:' + code;
    let seen: string[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(key) || '[]');
    } catch {
      /* storage blocked: everything counts as new */
    }
    const earned = pp.stamps.filter((s) => s.earned).map((s) => s.key);
    try {
      localStorage.setItem(key, JSON.stringify(earned));
    } catch {
      /* ignore */
    }
    return new Set(earned.filter((k) => !seen.includes(k)));
  }, [pp, code]);

  const pct = pp ? Math.round((pp.count / pp.total) * 100) : 0;

  return (
    <div className="grain relative min-h-dvh bg-midnight bg-[radial-gradient(ellipse_at_50%_0%,rgba(139,35,50,0.28),transparent_60%)] px-3 pb-16 pt-6 text-ivory sm:px-4">
      <main className="mx-auto w-full max-w-[640px]">
        <div className="flex items-center justify-between px-1">
          <Link to="/entrance" className="plate-ghost">← Back to the hall</Link>
          <span className="font-sans text-[10px] uppercase tracking-[0.3em] text-champagne/70">The Last Waltz</span>
        </div>

        {!registered && (
          <div className="paper mx-auto mt-10 max-w-[460px] px-6 py-6 text-center text-ink">
            <p className="font-serif text-[19px] leading-snug">The Paris Passport is for guests on the list.</p>
            <Link to="/guest-list" className="plate mt-4">Register</Link>
          </div>
        )}
        {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
        {registered && !pp && !error && <div className="flex justify-center py-16 text-champagne"><Spinner className="h-6 w-6" /></div>}

        {pp && (
          <>
            {/* the cover */}
            <header className="relative mx-auto mt-6 overflow-hidden rounded-md border border-champagne/50 px-6 py-7 text-center shadow-[0_24px_40px_rgba(0,0,0,0.5)]" style={{ background: 'linear-gradient(160deg, #5a1424 0%, #3b0f1d 60%, #2a0a15 100%)' }}>
              <div className="pointer-events-none absolute inset-2 rounded-sm border border-champagne/35" aria-hidden />
              <p className="font-caps text-[11px] uppercase tracking-[0.4em] text-champagne/80">République de la Nuit</p>
              <h1 className="mt-2 font-caps text-[32px] font-semibold uppercase leading-none tracking-[0.18em] text-champagne sm:text-[40px]">Passeport</h1>
              <p className="mt-1 font-script text-[26px] leading-none text-ivory/90">Paris · 28 November 2026</p>
              <p className="mt-5 font-serif text-[22px] text-ivory">{pp.name}</p>
              <p className="font-sans text-[12px] tracking-[0.3em] text-champagne/80">{pp.guest_code}</p>
              <div className="mx-auto mt-5 max-w-[320px]">
                <div className="flex items-baseline justify-between text-[11px] uppercase tracking-[0.22em] text-champagne/85">
                  <span>Stamps</span>
                  <span className="tabular-nums">{pp.count} of {pp.total}</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/40" role="progressbar" aria-valuenow={pp.count} aria-valuemin={0} aria-valuemax={pp.total}>
                  <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} className="h-full rounded-full bg-[linear-gradient(90deg,#c9a66b,#f0d9a8)]" />
                </div>
              </div>
            </header>

            {pp.complete && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 140, damping: 14, delay: 0.5 }}
                className="mx-auto mt-5 max-w-[420px] rounded-md border border-champagne bg-[linear-gradient(135deg,#6b4a12,#d9b878_45%,#8a6420)] px-6 py-5 text-center text-[#2a1a06] shadow-[0_0_40px_rgba(217,184,120,0.35)]"
                role="status"
              >
                <p className="font-caps text-[11px] uppercase tracking-[0.34em]">Passport complete</p>
                <p className="mt-1 font-script text-[34px] leading-none">Citizen of Paris</p>
                <p className="mt-2 font-serif text-[15px]">Every stamp collected. Welcome to the Last Waltz.</p>
              </motion.div>
            )}

            {/* the page of stamps */}
            <section className="paper mt-5 rounded-md px-3 py-6 sm:px-6" aria-label="Your stamps">
              <ul className="grid grid-cols-2 gap-x-2 gap-y-6 sm:grid-cols-3">
                {pp.stamps.map((s, i) => {
                  const meta = META[s.key];
                  if (!meta) return null;
                  const tilt = [-7, 5, -3, 8, -6, 4, -9, 6, -4][i % 9]!;
                  const art = <StampArt meta={meta} stamp={s} tilt={s.earned ? tilt : 0} />;
                  const isNew = fresh.has(s.key);
                  const body = (
                    <>
                      {isNew ? (
                        <motion.div
                          initial={{ scale: 2.1, opacity: 0, rotate: tilt + 16 }}
                          animate={{ scale: 1, opacity: 1, rotate: 0 }}
                          transition={{ type: 'spring', stiffness: 260, damping: 15, delay: 0.5 + i * 0.22 }}
                        >
                          {art}
                        </motion.div>
                      ) : (
                        art
                      )}
                      <p className={`mt-1 px-1 text-center font-sans text-[11px] leading-snug ${s.earned ? 'text-ink/70' : 'text-ink/55'}`}>
                        {s.earned ? s.progress ?? 'Earned' : s.progress && !s.progress.startsWith('0') ? `${s.progress} · ${meta.hint}` : meta.hint}
                      </p>
                    </>
                  );
                  const open = !s.earned && (meta.to || meta.yearbook);
                  return (
                    <li key={s.key} className="min-w-0">
                      {open && meta.yearbook ? (
                        <button type="button" onClick={() => void openYearbook()} className="block w-full rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy">
                          {body}
                        </button>
                      ) : open && meta.to ? (
                        <Link to={meta.to} className="block rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy">
                          {body}
                        </Link>
                      ) : (
                        <div>{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            <p className="mx-auto mt-4 max-w-[460px] text-center text-[12px] leading-relaxed text-ivory/50">
              Stamps come from the games, your yearbook page, your time capsule and being at the door. Whispers, notes and award nominations are anonymous, so they never earn a stamp.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
