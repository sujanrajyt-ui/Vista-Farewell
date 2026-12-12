// The Last Waltz photobooth: its own page (/farewell/photobooth), open to anyone with the link and
// in no menu. Pick a look, take a reel (three photos, a 3-2-1 countdown each), see the strip, take
// more, then type an email and the reels arrive attached. Every kept reel also goes into the
// organisers' album (Admin → Photobooth). Works on a laptop or a phone held upright.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { boothKeep, boothSend } from '../lib/api';
import { BoothFx, LOOKS, blobToBase64, makeStrip, type Look } from '../lib/boothFx';
import { asset } from '../lib/base';

export default function PhotoboothPage() {
  const nav = useNavigate();
  return <Booth onClose={() => nav('/')} />;
}

/* ───────────── the booth ───────────── */

type Stage = 'start' | 'shoot' | 'review' | 'email' | 'sent';
type Reel = { blob: Blob; url: string; look: Look };

let actx: AudioContext | null = null;
function tone(freq: number, dur: number, gain = 0.12, type: OscillatorType = 'sine') {
  try {
    actx ??= new AudioContext();
    const t = actx.currentTime;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {
    /* no sound */
  }
}
const beep = () => tone(880, 0.16);
const click = () => {
  tone(2200, 0.05, 0.2, 'square');
  window.setTimeout(() => tone(1400, 0.06, 0.15, 'square'), 60);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const LOOK_SWATCH: Record<Look, string> = {
  classic: 'linear-gradient(135deg, #f0c9a0 0%, #c98b5a 45%, #5b7fa6 100%)',
  vintage: 'linear-gradient(135deg, #efd9b4 0%, #b88a5a 50%, #5a3d22 100%)',
  reel: 'repeating-linear-gradient(90deg, #111 0 5px, #e8e2d6 5px 7px, #111 7px 12px), linear-gradient(#bbb, #222)',
  noir: 'linear-gradient(135deg, #ffffff 0%, #8a8a8a 45%, #0a0a0a 100%)',
  rose: 'linear-gradient(135deg, #fbe1e6 0%, #e7a3b5 45%, #7d3355 100%)',
  kodachrome: 'linear-gradient(135deg, #ffd28a 0%, #e0402a 45%, #1d3f7a 100%)',
  polaroid: 'linear-gradient(135deg, #f6f0de 0%, #c9d1b6 45%, #7f8f86 100%)',
  super8: 'radial-gradient(circle at 20% 40%, #ffb067 0%, transparent 45%), linear-gradient(135deg, #f0c27a 0%, #a8612a 55%, #3a1e0e 100%)',
  silent: 'radial-gradient(circle, #efe4cf 0%, #8f8576 55%, #111 78%)',
  daguerreo: 'radial-gradient(ellipse, #d9cfc0 0%, #8a7d6a 55%, #2b241c 85%)',
  cyanotype: 'linear-gradient(135deg, #e6eef6 0%, #4a79b3 45%, #0a2a5c 100%)',
  seventies: 'linear-gradient(135deg, #ffc27a 0%, #c98447 45%, #2f6b6a 100%)',
};
const DOMAINS = ['@gmail.com', '@yahoo.com', '@outlook.com', '@icloud.com'];

/** The camera frame's width: as large as fits the stage area at 4:3 (leaving room for the reel panel on wide screens). */
function stage1Frame(space: { w: number; h: number } | null, narrow: boolean) {
  if (!space || space.w < 50 || space.h < 50) return null;
  const w = narrow ? space.w : space.w - 180;
  return Math.max(180, Math.min(w, (space.h - 4) * (4 / 3)));
}

export function Booth({ onClose }: { onClose: () => void }) {
  const [stage, setStage] = useState<Stage>('start');
  const [look, setLook] = useState<Look>('vintage');
  const lookRef = useRef<Look>('vintage');
  lookRef.current = look;
  const [count, setCount] = useState<number | null>(null);
  const [shotNo, setShotNo] = useState(0);
  const [flash, setFlash] = useState(0);
  const [shots, setShots] = useState<string[]>([]);
  const [pending, setPending] = useState<Reel | null>(null);
  const [reels, setReels] = useState<Reel[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>('');
  const session = useRef<string>(crypto.randomUUID());
  const video = useRef<HTMLVideoElement>(null);
  const host = useRef<HTMLDivElement | null>(null);
  // the camera frame leaves the screen while a strip is shown; whenever it comes back (Retake,
  // Another reel), the live picture goes back into it
  const attachHost = (el: HTMLDivElement | null) => {
    host.current = el;
    const c = fx.current?.canvas;
    if (el && c && c.parentElement !== el) el.appendChild(c);
  };
  const fx = useRef<BoothFx | null>(null);
  const lastTouch = useRef(Date.now());
  // the room the stage area has, kept up to date as the window or the controls change
  const mainRef = useRef<HTMLElement | null>(null);
  const [space, setSpace] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = mainRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => e && setSpace({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // phones and upright tablets get a stacked layout
  const [narrow, setNarrow] = useState(() => window.innerWidth < 760 || window.innerWidth < window.innerHeight);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 760 || window.innerWidth < window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // the effect canvas lives for the whole visit to the booth
  useEffect(() => {
    try {
      fx.current = new BoothFx(1200, 900);
    } catch {
      setError('This device cannot run the booth effects (no WebGL).');
      return;
    }
    const c = fx.current.canvas;
    c.className = 'block h-full w-full object-cover';
    host.current?.appendChild(c);
    let raf = 0;
    const loop = (t: number) => {
      if (video.current && fx.current) fx.current.draw(video.current, lookRef.current, t / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      fx.current?.dispose();
      c.remove();
    };
  }, []);

  // the camera (the picked one, or the default)
  useEffect(() => {
    let stream: MediaStream | null = null;
    let alive = true;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: deviceId ? { exact: deviceId } : undefined, facingMode: deviceId ? undefined : 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (!alive) return stream.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        const all = await navigator.mediaDevices.enumerateDevices();
        if (alive) setDevices(all.filter((d) => d.kind === 'videoinput'));
        setError(null);
      } catch {
        if (alive) setError('No camera. Allow camera access for this site, or connect a webcam.');
      }
    })();
    return () => {
      alive = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [deviceId]);

  // a group that walks away: back to the start after 90 s without a touch (their reels are kept)
  useEffect(() => {
    const touch = () => (lastTouch.current = Date.now());
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    const t = window.setInterval(() => {
      if ((stage === 'review' || stage === 'email') && Date.now() - lastTouch.current > 90000) reset();
    }, 5000);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      clearInterval(t);
    };
  }, [stage]);

  // back to shooting (Retake, Another reel): the reel slots start empty again
  useEffect(() => {
    if (stage === 'shoot') setShots([]);
  }, [stage]);

  const reset = () => {
    reels.forEach((r) => URL.revokeObjectURL(r.url));
    if (pending) URL.revokeObjectURL(pending.url);
    session.current = crypto.randomUUID();
    setReels([]);
    setPending(null);
    setShots([]);
    setEmail('');
    setError(null);
    setStage('start');
  };

  const takeReel = async () => {
    if (!fx.current || busy) return;
    setBusy(true);
    setShots([]);
    const frames: HTMLCanvasElement[] = [];
    try {
      for (let i = 0; i < 3; i++) {
        setShotNo(i + 1);
        for (let n = 3; n >= 1; n--) {
          setCount(n);
          beep();
          await sleep(850);
        }
        setCount(null);
        click();
        const shot = fx.current.snapshot();
        frames.push(shot);
        setFlash((f) => f + 1);
        setShots((s) => [...s, shot.toDataURL('image/jpeg', 0.6)]);
        await sleep(i < 2 ? 1100 : 500);
      }
      const blob = await makeStrip(frames, lookRef.current);
      setPending({ blob, url: URL.createObjectURL(blob), look: lookRef.current });
      setStage('review');
    } catch {
      setError('Something went wrong making the reel. Try again.');
    } finally {
      setCount(null);
      setShotNo(0);
      setBusy(false);
    }
  };

  // keep the reel: into this visit's list, and into the organisers' album (in the background)
  const keep = (r: Reel) => {
    setReels((all) => [...all, r]);
    void boothKeep(session.current, r.blob, r.look).catch(() => {
      /* the email still goes; the album just misses this one */
    });
  };

  const send = async () => {
    if (!reels.length) return;
    setBusy(true);
    setError(null);
    try {
      const images = await Promise.all(reels.map((r) => blobToBase64(r.blob)));
      await boothSend(session.current, email.trim(), images);
      setSentTo(email.trim());
      setStage('sent');
      window.setTimeout(reset, 7000);
    } catch (e) {
      const m = String((e as Error)?.message ?? '');
      setError(m.includes('EMAIL_INVALID') ? 'That email doesn’t look right. Check it and try again.' : 'Couldn’t send just now. Check the internet and try again.');
    } finally {
      setBusy(false);
    }
  };

  const addDomain = (d: string) => setEmail((e) => (e.includes('@') ? e.slice(0, e.indexOf('@')) : e).trim() + d);

  const showCamera = stage === 'start' || stage === 'shoot';
  // the camera frame takes whatever room is left between the header and the controls, at 4:3
  const frameW = stage1Frame(space, narrow);
  const pill = 'inline-flex items-center justify-center rounded-full font-caps uppercase transition active:scale-[0.98] disabled:opacity-40';
  const size = narrow ? 'min-h-[54px] px-7 text-[14px] tracking-[0.2em]' : 'min-h-[60px] px-10 text-[16px] tracking-[0.24em]';
  const gold = `${pill} ${size} bg-[linear-gradient(180deg,#f6dea4_0%,#d9b26a_48%,#a97a34_100%)] text-[#2a0a18] font-semibold shadow-[0_10px_30px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.55)] hover:brightness-105`;
  const ghost = `${pill} ${size} border border-[#e2c27f]/60 bg-[#1a0611]/50 text-[#f6ead2] backdrop-blur-sm hover:border-[#e2c27f] hover:bg-[#1a0611]/70`;
  const all = pending ? [...reels, pending] : reels;
  const dots = (
    <div className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className={`h-2.5 w-2.5 rounded-full border border-[#f6ead2]/90 transition ${shots[i] ? 'scale-110 bg-[#f6dea4]' : 'bg-black/30'}`} />
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[200] flex flex-col overflow-hidden text-[#f6ead2]" style={{ background: '#1a0612' }}>
      <style>{`
        @keyframes lwRing{from{stroke-dashoffset:0}to{stroke-dashoffset:302}}
        @keyframes lwPop{0%{transform:scale(1.6);opacity:0}25%{opacity:1}100%{transform:scale(1);opacity:1}}
        @keyframes lwFlash{0%{opacity:.95}100%{opacity:0}}
        @keyframes lwIn{from{transform:translateY(18px) rotate(var(--r,0deg));opacity:0}to{transform:translateY(0) rotate(var(--r,0deg));opacity:1}}
        @keyframes lwFall{0%{transform:translateY(-10vh) rotate(0);opacity:0}10%{opacity:1}100%{transform:translateY(105vh) rotate(540deg);opacity:.9}}
        .lw-swipe{scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,transparent,#000 16px,#000 calc(100% - 16px),transparent);mask-image:linear-gradient(90deg,transparent,#000 16px,#000 calc(100% - 16px),transparent)}
        .lw-swipe::-webkit-scrollbar{display:none}
        @keyframes lwCheck{0%{transform:scale(.3);opacity:0}60%{transform:scale(1.12);opacity:1}100%{transform:scale(1)}}
      `}</style>
      <video ref={video} playsInline muted className="hidden" />

      {/* the room: a spotlight from above, velvet at the sides */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 70% 55% at 50% 38%, #5c1b40 0%, #34102a 45%, #1a0612 80%)' }} />
        <div className="absolute inset-x-0 top-0 h-[45vh]" style={{ background: 'radial-gradient(ellipse 40% 100% at 50% 0%, rgba(255,226,170,.16), transparent 70%)' }} />
        {!narrow && (
          <>
            <div className="absolute inset-y-0 left-0 w-[5vw] min-w-[36px]" style={{ background: 'repeating-linear-gradient(90deg,#4a0d1c 0 14px,#7a1a2e 22px,#5c1022 34px)', boxShadow: 'inset -18px 0 30px rgba(0,0,0,.55)' }} />
            <div className="absolute inset-y-0 right-0 w-[5vw] min-w-[36px]" style={{ background: 'repeating-linear-gradient(90deg,#5c1022 0 12px,#7a1a2e 20px,#4a0d1c 34px)', boxShadow: 'inset 18px 0 30px rgba(0,0,0,.55)' }} />
          </>
        )}
        <div className="absolute inset-x-0 top-0 h-[22px]" style={{ background: 'radial-gradient(circle at 18px -6px,#7a1a2e 20px,transparent 21px) 0 0/36px 22px repeat-x', filter: 'drop-shadow(0 3px 4px rgba(0,0,0,.5))' }} />
        <div className="absolute inset-x-0 top-[21px] h-px bg-[#e2c27f]/55" />
      </div>

      {/* header */}
      <header className={`relative z-10 flex items-start justify-center ${narrow ? 'px-4 pt-7' : 'pt-9'}`}>
        <div className="text-center">
          <img src={asset('email/last-waltz.png')} alt="The Last Waltz" className={`mx-auto w-auto drop-shadow-[0_6px_14px_rgba(0,0,0,.55)] ${narrow ? 'h-12' : 'h-[74px]'}`} />
          <div className={`mt-1 flex items-center justify-center gap-3 text-[#e2c27f] ${narrow ? 'text-[10px]' : 'text-[12px]'}`}>
            <span className="h-px w-8 bg-gradient-to-r from-transparent to-[#e2c27f]/80" />
            <span className="font-caps uppercase tracking-[0.5em]">✦ Photobooth ✦</span>
            <span className="h-px w-8 bg-gradient-to-l from-transparent to-[#e2c27f]/80" />
          </div>
        </div>
        <button
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
            onClose();
          }}
          aria-label="Exit the photobooth"
          className={`absolute grid place-items-center rounded-full border border-white/15 bg-black/20 text-white/55 hover:text-white ${narrow ? 'right-3 top-7 h-9 w-9' : 'right-[7vw] top-9 h-10 w-10'}`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      <main ref={mainRef} className={`relative z-10 flex min-h-0 flex-1 items-center justify-center ${narrow ? 'flex-col gap-3 px-4 py-3' : 'gap-8 px-[8vw] py-4'}`}>
        {/* the camera in a polished gold frame */}
        {showCamera && (
          <div className={`relative shrink-0 ${narrow ? 'p-[12px]' : 'p-[18px]'}`} style={{ width: frameW ?? (narrow ? 'min(92vw, calc(44vh * 4 / 3))' : 'min(56vw, calc(46vh * 4 / 3))'), aspectRatio: '4 / 3' }}>
            <div className="absolute inset-0 rounded-[8px]" style={{ background: 'linear-gradient(145deg,#f6e1a8,#b2843a 38%,#ecd08d 58%,#86591d)', boxShadow: '0 34px 80px rgba(0,0,0,.65), inset 0 0 0 2px rgba(0,0,0,.25), inset 0 0 0 6px rgba(255,240,200,.15)' }} />
            <div className="pointer-events-none absolute inset-[7px] rounded-[5px] border border-[#5a3a10]/50" aria-hidden />
            <div className="pointer-events-none absolute inset-[9px] rounded-[4px] border border-[#fff1c8]/45" aria-hidden />
            <div className="relative h-full w-full overflow-hidden rounded-[3px] bg-black shadow-[inset_0_0_0_2px_rgba(0,0,0,.6)]">
              <div ref={attachHost} className="h-full w-full" />
              {count !== null && (
                <div className="absolute inset-0 grid place-items-center bg-black/15">
                  <div className={`relative grid place-items-center ${narrow ? 'h-[120px] w-[120px]' : 'h-[180px] w-[180px]'}`}>
                    <svg viewBox="0 0 110 110" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
                      <circle cx="55" cy="55" r="48" fill="rgba(20,5,12,.5)" stroke="rgba(226,194,127,.25)" strokeWidth="4" />
                      <circle key={`${shotNo}-${count}`} cx="55" cy="55" r="48" fill="none" stroke="#f0d394" strokeWidth="4" strokeDasharray="302" style={{ animation: 'lwRing .85s linear forwards' }} />
                    </svg>
                    <span key={count} className={`font-caps font-semibold leading-none text-[#fbf3e4] drop-shadow-[0_4px_20px_rgba(0,0,0,.7)] ${narrow ? 'text-[64px]' : 'text-[100px]'}`} style={{ animation: 'lwPop .35s ease-out' }}>{count}</span>
                  </div>
                </div>
              )}
              {busy && shotNo > 0 && (
                <p className="absolute inset-x-0 top-3 text-center font-caps text-[13px] uppercase tracking-[0.4em] text-[#fbf3e4] drop-shadow-[0_2px_6px_rgba(0,0,0,.8)]">Photo {shotNo} of 3</p>
              )}
              {stage === 'shoot' && dots}
              {stage === 'start' && (
                <div className="absolute inset-0 grid place-items-center text-center" style={{ background: 'radial-gradient(ellipse at center, rgba(26,6,18,.25), rgba(26,6,18,.8))' }}>
                  <div className="px-4">
                    <p className={`font-script leading-none text-[#f0d394] drop-shadow-[0_3px_12px_rgba(0,0,0,.7)] ${narrow ? 'text-[40px]' : 'text-[60px]'}`}>Strike a pose</p>
                    <p className={`mt-3 font-caps uppercase text-[#fbf3e4]/85 ${narrow ? 'text-[10px] tracking-[0.4em]' : 'text-[13px] tracking-[0.55em]'}`}>Three photos · one reel · your email</p>
                    <button
                      className={`${gold} ${narrow ? 'mt-6' : 'mt-9'}`}
                      onClick={() => {
                        // full screen on the first tap, where the browser allows it (not on iPhones)
                        void document.documentElement.requestFullscreen?.().catch(() => {});
                        setStage('shoot');
                      }}
                      disabled={!!error && !fx.current}
                    >
                      Begin
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* on wide screens, the reel filling up beside the camera */}
        {stage === 'shoot' && !narrow && (
          <div className="flex h-full max-h-[58vh] w-[140px] shrink-0 flex-col gap-2 rounded-[6px] border border-[#e2c27f]/50 bg-[#1a0611]/60 p-2.5 shadow-[0_20px_50px_rgba(0,0,0,.5)] backdrop-blur-sm">
            <p className="text-center font-caps text-[10px] uppercase tracking-[0.35em] text-[#e2c27f]">Your reel</p>
            {[0, 1, 2].map((i) => (
              <div key={i} className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-[3px] border border-[#e2c27f]/25 bg-black/40">
                {shots[i] ? (
                  <img src={shots[i]} alt="" className="h-full w-full object-cover" style={{ animation: 'lwPop .4s ease-out' }} />
                ) : (
                  <span className="font-caps text-[20px] text-[#e2c27f]/35">{i + 1}</span>
                )}
              </div>
            ))}
            <p className="mt-auto text-center font-caps text-[9px] uppercase tracking-[0.3em] text-[#e2c27f]/70">{reels.length ? `${reels.length} kept` : 'Prom in Paris'}</p>
          </div>
        )}

        {/* the reels: the newest large, the earlier ones fanned behind it */}
        {(stage === 'review' || stage === 'email' || stage === 'sent') && (
          <div className={`flex items-center ${narrow ? (stage === 'email' ? 'h-[28vh]' : 'h-[56vh]') : stage === 'email' ? 'h-[44vh]' : 'h-[62vh]'}`}>
            {all.slice(narrow ? -1 : -4).map((r, i, arr) => {
              const last = i === arr.length - 1;
              const tilt = last ? -1.5 : [-6, 4, -3][i % 3]!;
              return (
                <img
                  key={r.url}
                  src={r.url}
                  alt="Your reel"
                  className={`w-auto rounded-[3px] shadow-[0_24px_60px_rgba(0,0,0,.65)] ${last ? 'relative z-10 h-full' : '-mr-10 h-[82%] opacity-85'}`}
                  style={{ ['--r' as string]: `${tilt}deg`, transform: `rotate(${tilt}deg)`, animation: last ? 'lwIn .5s ease-out both' : undefined }}
                />
              );
            })}
          </div>
        )}

        {stage === 'sent' && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
            {Array.from({ length: 36 }, (_, i) => (
              <span
                key={i}
                className="absolute top-0 block h-2 w-2 rounded-[1px]"
                style={{ left: `${(i * 37) % 100}%`, background: i % 3 ? '#e2c27f' : '#f3ebdd', animation: `lwFall ${3 + (i % 5) * 0.5}s linear ${(i % 9) * 0.25}s infinite` }}
              />
            ))}
          </div>
        )}
      </main>

      {/* controls */}
      <footer className={`relative z-10 ${narrow ? 'px-4 pb-6' : 'px-[8vw] pb-8'}`}>
        {error && <p className="mb-3 text-center text-[15px] text-[#f0b38a]">{error}</p>}

        {stage === 'shoot' && (
          <div className="mx-auto flex max-w-[680px] flex-col items-center gap-4">
            {/* twelve looks: two tidy rows on wide screens, a smooth sideways swipe on phones */}
            <div
              className={narrow ? 'lw-swipe -mx-4 flex w-[calc(100%+2rem)] snap-x gap-2 overflow-x-auto px-4 pb-1' : 'grid w-full grid-cols-6 gap-x-1.5 gap-y-3'}
              role="radiogroup"
              aria-label="Pick a look"
            >
              {LOOKS.map((l) => {
                const on = look === l.key;
                return (
                  <button key={l.key} role="radio" aria-checked={on} onClick={() => setLook(l.key)} disabled={busy} className={`group flex flex-col items-center gap-1.5 ${narrow ? 'w-[64px] shrink-0 snap-start' : ''}`}>
                    <span
                      className={`rounded-full transition ${narrow ? 'h-11 w-11' : 'h-14 w-14'} ${on ? 'scale-110 ring-2 ring-[#f0d394] ring-offset-2 ring-offset-[#1a0611] shadow-[0_0_18px_rgba(240,211,148,.5)]' : 'opacity-75 group-hover:opacity-100'}`}
                      style={{ background: LOOK_SWATCH[l.key], border: '2px solid rgba(226,194,127,.7)' }}
                      aria-hidden
                    />
                    <span className={`whitespace-nowrap font-caps uppercase leading-tight ${narrow ? 'text-[8.5px] tracking-[0.04em]' : 'text-[10px] tracking-[0.1em]'} ${on ? 'text-[#f0d394]' : 'text-[#f6ead2]/70'}`}>{l.name}</span>
                  </button>
                );
              })}
            </div>
            <div className={`flex items-center gap-3 ${narrow ? 'w-full flex-col' : ''}`}>
              <button className={`${gold} ${narrow ? 'w-full' : ''}`} onClick={() => void takeReel()} disabled={busy || !!error}>
                {busy ? 'Smile!' : reels.length ? 'Take another reel' : 'Take a reel'}
              </button>
              {reels.length > 0 && !busy && (
                <button className={`${ghost} ${narrow ? 'w-full' : ''}`} onClick={() => setStage('email')}>
                  Done · {reels.length} reel{reels.length === 1 ? '' : 's'}
                </button>
              )}
            </div>
            {devices.length > 1 && (
              <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)} className="rounded-full border border-white/15 bg-black/40 px-4 py-1.5 text-[12px] text-white/60">
                <option value="">Default camera</option>
                {devices.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>
                ))}
              </select>
            )}
          </div>
        )}

        {stage === 'review' && pending && (
          <div className={`mx-auto flex max-w-[720px] items-center justify-center gap-3 ${narrow ? 'flex-col [&>button]:w-full' : ''}`}>
            <button
              className={gold}
              onClick={() => {
                keep(pending);
                setPending(null);
                setStage('email');
              }}
            >
              Done · email it
            </button>
            <button
              className={ghost}
              onClick={() => {
                keep(pending);
                setPending(null);
                setStage('shoot');
              }}
            >
              Another reel
            </button>
            <button
              className={ghost}
              onClick={() => {
                URL.revokeObjectURL(pending.url);
                setPending(null);
                setStage('shoot');
              }}
            >
              Retake
            </button>
          </div>
        )}

        {stage === 'email' && (
          <form
            className="mx-auto flex max-w-[640px] flex-col items-center gap-3 rounded-[18px] border border-[#e2c27f]/35 bg-[#1a0611]/55 px-5 py-5 shadow-[0_20px_60px_rgba(0,0,0,.45)] backdrop-blur-md"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <p className={`text-center font-script leading-none text-[#f0d394] ${narrow ? 'text-[30px]' : 'text-[38px]'}`}>Where shall we send {reels.length === 1 ? 'it' : 'them'}?</p>
            <input
              type="email"
              inputMode="email"
              autoComplete="off"
              autoFocus
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your email"
              className={`w-full rounded-full border-2 border-[#e2c27f]/60 bg-black/35 px-6 text-center text-white placeholder:text-white/30 focus:border-[#f0d394] focus:outline-none ${narrow ? 'py-3 text-[18px]' : 'py-4 text-[22px]'}`}
            />
            <div className="flex flex-wrap justify-center gap-1.5">
              {DOMAINS.map((d) => (
                <button key={d} type="button" onClick={() => addDomain(d)} className="rounded-full border border-white/15 bg-black/20 px-3.5 py-1.5 text-[13px] text-white/70 hover:border-[#e2c27f] hover:text-white">
                  {d}
                </button>
              ))}
            </div>
            <div className={`mt-1 flex gap-3 ${narrow ? 'w-full flex-col [&>button]:w-full' : ''}`}>
              <button type="submit" className={gold} disabled={busy || !email.trim()}>
                {busy ? 'Sending…' : `Send ${reels.length === 1 ? 'my reel' : `my ${reels.length} reels`}`}
              </button>
              <button type="button" className={ghost} onClick={reset} disabled={busy}>
                No email · finish
              </button>
            </div>
            <p className={`rounded-full border border-[#e2c27f]/40 bg-[#e2c27f]/10 px-4 py-2 text-center text-[#f0d394] ${narrow ? 'text-[12px]' : 'text-[14px]'}`}>
              ✉ Can’t find it? Check your <b>Promotions</b> tab (or Spam).
            </p>
            <p className="text-center text-[11px] text-white/40">Your reels arrive attached to the email. A copy is kept for the farewell album.</p>
          </form>
        )}

        {stage === 'sent' && (
          <div className="text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[linear-gradient(180deg,#f6dea4,#a97a34)] shadow-[0_0_30px_rgba(240,211,148,.5)]" style={{ animation: 'lwCheck .6s ease-out both' }}>
              <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="#2a0a18" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </div>
            <p className="mt-3 font-script text-[44px] leading-none text-[#f0d394]">Merci!</p>
            <p className="mt-2 font-serif text-[18px] italic text-white/85">Your reels are on their way to {sentTo}. Not in your inbox? Look in the <b className="not-italic text-[#f0d394]">Promotions</b> tab.</p>
          </div>
        )}
      </footer>

      {/* the camera flash */}
      {flash > 0 && <div key={flash} className="pointer-events-none fixed inset-0 z-[210] bg-white" style={{ animation: 'lwFlash .45s ease-out forwards' }} />}
    </div>
  );
}
