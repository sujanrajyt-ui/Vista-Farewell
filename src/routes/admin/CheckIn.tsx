import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { friendly } from '../../lib/api';
import { checkInManual, checkInQr, findGuestByCode, signedUrls, type CheckInResult } from '../../lib/adminApi';
import { Card, PageHeader, fmtClock, fmtTime } from './ui';

const READER_ID = 'lw-qr-reader';
const DEBOUNCE_MS = 3000;

interface Scan extends CheckInResult {
  at: number;
  portrait?: string;
}

function cameraMessage(e: unknown): string {
  const raw = String((e as { message?: string })?.message ?? e);
  if (/NotAllowed|Permission|denied/i.test(raw)) return 'Camera permission was denied. Allow camera access in the browser, then retry.';
  if (/NotFound|no camera|Requested device not found/i.test(raw)) return 'No camera was found on this device. Use manual entry below.';
  if (/NotReadable|in use/i.test(raw)) return 'The camera is busy in another app or tab.';
  if (/secure|https/i.test(raw)) return 'Camera access needs HTTPS (or localhost).';
  return 'The camera could not be started. Use manual entry below.';
}

export function CheckIn() {
  const [cam, setCam] = useState<'off' | 'starting' | 'on' | 'error'>('off');
  const [camError, setCamError] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [history, setHistory] = useState<Scan[]>([]);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const mounted = useRef(true);
  const last = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const inflight = useRef(false);

  const present = useCallback(async (res: CheckInResult) => {
    const entry: Scan = { ...res, at: Date.now() };
    setScan(entry);
    setHistory((h) => [entry, ...h].slice(0, 8));
    try {
      navigator.vibrate?.(res.status === 'ok' || res.status === 'food_ok' ? 80 : [60, 60, 60]);
    } catch {
      /* ignore */
    }
    if (res.photo_path) {
      try {
        const urls = await signedUrls('portraits', [res.photo_path], 300);
        const u = urls[res.photo_path];
        if (u) setScan((cur) => (cur && cur.at === entry.at ? { ...cur, portrait: u } : cur));
      } catch {
        /* portrait is optional */
      }
    }
  }, []);

  const submitPayload = useCallback(
    async (raw: string, source: 'camera' | 'manual') => {
      const text = raw.trim();
      if (!text) return;
      const now = Date.now();
      if (source === 'camera') {
        if (inflight.current) return;
        if (last.current.text === text && now - last.current.at < DEBOUNCE_MS) return;
      }
      last.current = { text, at: now };
      inflight.current = true;
      setBusy(true);
      try {
        let res: CheckInResult;
        if (text.includes(':')) {
          res = await checkInQr(text);
        } else {
          // Bare guest code typed at the door: resolve it, then check in manually.
          const id = await findGuestByCode(text);
          res = id ? await checkInManual(id) : { status: 'invalid', reason: 'No guest with that code' };
        }
        if (mounted.current) await present(res);
      } catch (e) {
        if (mounted.current) await present({ status: 'invalid', reason: friendly(e) });
      } finally {
        inflight.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [present],
  );

  const handlerRef = useRef(submitPayload);
  handlerRef.current = submitPayload;

  const stopScanner = useCallback(async () => {
    const s = scannerRef.current;
    scannerRef.current = null;
    if (!s) return;
    try {
      if (s.isScanning) await s.stop();
      s.clear();
    } catch {
      /* already stopped */
    }
    if (mounted.current) setCam('off');
  }, []);

  const startScanner = useCallback(async () => {
    if (scannerRef.current) return;
    setCam('starting');
    setCamError(null);
    const s = new Html5Qrcode(READER_ID, { verbose: false, formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE] });
    scannerRef.current = s;
    try {
      await s.start(
        { facingMode: 'environment' },
        { fps: 12, qrbox: (w, h) => ({ width: Math.floor(Math.min(w, h) * 0.75), height: Math.floor(Math.min(w, h) * 0.75) }), aspectRatio: 1 },
        (text) => void handlerRef.current(text, 'camera'),
        () => {},
      );
      if (!mounted.current || scannerRef.current !== s) {
        // Unmounted (or stopped) while the camera was starting.
        try {
          await s.stop();
          s.clear();
        } catch {
          /* ignore */
        }
        return;
      }
      setCam('on');
    } catch (e) {
      if (scannerRef.current === s) scannerRef.current = null;
      try {
        s.clear();
      } catch {
        /* ignore */
      }
      if (mounted.current) {
        setCamError(cameraMessage(e));
        setCam('error');
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const t = window.setTimeout(() => void startScanner(), 50);
    return () => {
      mounted.current = false;
      window.clearTimeout(t);
      void stopScanner();
    };
  }, [startScanner, stopScanner]);

  function onManual(e: FormEvent) {
    e.preventDefault();
    void submitPayload(manual, 'manual').then(() => setManual(''));
  }

  return (
    <>
      <PageHeader title="Check-in" sub="Guest check-in">
        {cam === 'on' ? (
          <button className="btn" onClick={() => void stopScanner()}>
            Stop camera
          </button>
        ) : (
          <button className="btn" onClick={() => void startScanner()} disabled={cam === 'starting'}>
            {cam === 'starting' ? 'Starting…' : 'Start camera'}
          </button>
        )}
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <div className="relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-sm border border-champagne/40 bg-black">
            <div id={READER_ID} className="h-full w-full" />
            {cam !== 'on' && (
              <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-ivory/60">
                {cam === 'starting' && 'Opening camera…'}
                {cam === 'off' && 'Camera is off.'}
                {cam === 'error' && <span className="text-red-300">{camError}</span>}
              </div>
            )}
          </div>

          <form onSubmit={onManual} className="mx-auto mt-4 flex max-w-md gap-2">
            <label htmlFor="manual-code" className="sr-only">
              Pass payload or guest code
            </label>
            <input
              id="manual-code"
              className="input flex-1"
              placeholder="Entry pass, food coupon or guest code"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
            />
            <button className="btn-solid" disabled={busy || !manual.trim()}>
              Check in
            </button>
          </form>
        </div>

        <div className="space-y-4">
          <div className="min-h-[300px]" aria-live="assertive">
            <AnimatePresence mode="wait">
              {scan ? <ResultCard key={scan.at} scan={scan} /> : <IdleCard key="idle" busy={busy} />}
            </AnimatePresence>
          </div>

          {history.length > 0 && (
            <Card>
              <h2 className="mb-2 text-xs uppercase tracking-[0.2em] text-ivory/50">This session</h2>
              <ul className="divide-y divide-ivory/10 text-sm">
                {history.map((h) => (
                  <li key={h.at} className="flex items-center justify-between gap-3 py-2">
                    <span className="truncate">{h.full_name ?? h.reason ?? 'Unknown'}</span>
                    <span className={`whitespace-nowrap text-xs ${h.status === 'ok' ? 'text-champagne' : h.status === 'food_ok' ? 'text-emerald-300' : h.status === 'duplicate' || h.status === 'food_duplicate' ? 'text-amber-300' : 'text-red-300'}`}>
                      {STATUS_LABEL[h.status]} · {fmtClock(new Date(h.at).toISOString())}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function IdleCard({ busy }: { busy: boolean }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex min-h-[300px] items-center justify-center rounded-sm border border-dashed border-ivory/20 p-6 text-center">
      <div>
        <p className="font-serif text-2xl italic text-ivory/50">{busy ? 'Verifying…' : 'Hold a pass up to the camera'}</p>
        {!busy && <p className="mt-2 text-xs text-ivory/40">Entry passes check guests in; food coupons mark dinner served.</p>}
      </div>
    </motion.div>
  );
}

const STATUS_LABEL: Record<CheckInResult['status'], string> = {
  ok: 'checked in',
  duplicate: 'already in',
  invalid: 'invalid',
  food_ok: 'food served',
  food_duplicate: 'food already served',
};

function ResultCard({ scan }: { scan: Scan }) {
  const food = scan.kind === 'food' || scan.status === 'food_ok' || scan.status === 'food_duplicate';
  const tone =
    scan.status === 'food_ok'
      ? { border: 'border-emerald-400', bg: 'bg-emerald-900/30', text: 'text-emerald-300' }
      : scan.status === 'ok'
      ? { border: 'border-champagne', bg: 'bg-champagne/10', text: 'text-champagne' }
      : scan.status === 'duplicate' || scan.status === 'food_duplicate'
        ? { border: 'border-amber-400', bg: 'bg-amber-500/10', text: 'text-amber-300' }
        : { border: 'border-red-400', bg: 'bg-red-900/30', text: 'text-red-300' };

  return (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className={`relative overflow-hidden rounded-sm border-2 p-6 ${tone.border} ${tone.bg}`}>
      {scan.status === 'ok' && (
        <motion.div
          initial={{ scale: 2.6, rotate: -28, opacity: 0 }}
          animate={{ scale: 1, rotate: -9, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 16 }}
          className="mb-4 inline-block rounded-sm border-[3px] border-double border-champagne px-5 py-1 font-script text-5xl text-champagne"
          style={{ textShadow: '0 0 18px rgba(201,166,107,0.5)' }}
        >
          Welcome
        </motion.div>
      )}
      {food && <p className="mb-2 inline-block rounded-sm bg-ivory/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.3em] text-ivory/80">Food coupon</p>}
      {scan.status === 'food_ok' && (
        <motion.div
          initial={{ scale: 2.6, rotate: -28, opacity: 0 }}
          animate={{ scale: 1, rotate: -9, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 16 }}
          className="mb-4 block w-fit rounded-sm border-[3px] border-double border-emerald-300 px-5 py-1 font-script text-5xl text-emerald-300"
        >
          Bon appétit
        </motion.div>
      )}
      {scan.status === 'duplicate' && <p className={`mb-3 text-sm font-semibold uppercase tracking-[0.25em] ${tone.text}`}>Already checked in</p>}
      {scan.status === 'food_duplicate' && <p className={`mb-3 text-sm font-semibold uppercase tracking-[0.25em] ${tone.text}`}>Food already served</p>}
      {scan.status === 'invalid' && <p className={`mb-3 text-sm font-semibold uppercase tracking-[0.25em] ${tone.text}`}>{food ? 'Invalid food coupon' : 'Invalid pass'}</p>}

      <div className="flex items-center gap-4">
        {scan.portrait && <img src={scan.portrait} alt="" className="h-20 w-20 rounded-full border border-champagne/50 object-cover" />}
        <div className="min-w-0">
          {scan.full_name ? (
            <>
              <p className="break-words font-display text-3xl text-ivory sm:text-4xl">{scan.full_name}</p>
              {(scan.department || scan.batch) && (
                <p className="mt-1 text-ivory/70">
                  {[scan.department, scan.batch].filter(Boolean).join(' · ')}
                </p>
              )}
              {scan.guest_code && <p className="mt-1 font-mono text-xs text-ivory/50">{scan.guest_code}</p>}
            </>
          ) : (
            <p className="font-display text-2xl text-ivory">{scan.reason ?? 'Pass not recognised'}</p>
          )}
        </div>
      </div>

      {scan.status === 'duplicate' && (
        <p className="mt-4 text-lg text-amber-200">
          First arrived at <strong>{fmtTime(scan.checked_in_at)}</strong>
        </p>
      )}
      {scan.status === 'ok' && <p className="mt-4 text-sm text-ivory/60">Arrived {fmtClock(scan.checked_in_at)}</p>}
      {scan.status === 'food_duplicate' && (
        <p className="mt-4 text-lg text-amber-200">
          Dinner was served at <strong>{fmtTime(scan.food_served_at ?? null)}</strong>
        </p>
      )}
      {scan.status === 'food_ok' && <p className="mt-4 text-sm text-ivory/60">Served {fmtClock(scan.food_served_at ?? null)}</p>}
      {(scan.status === 'food_ok' || scan.status === 'food_duplicate') && !scan.checked_in_at && (
        <p className="mt-2 text-sm text-amber-300">Note: this guest hasn’t been checked in at the door.</p>
      )}
      {scan.status === 'invalid' && scan.full_name && scan.reason && <p className="mt-3 text-red-200">{scan.reason}</p>}
    </motion.div>
  );
}
