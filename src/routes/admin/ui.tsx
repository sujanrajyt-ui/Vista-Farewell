import { createContext, useCallback, useContext, useEffect, useRef, useState, type DependencyList, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { friendly, live } from '../../lib/api';

// ─── Data loading hook with silent realtime refresh ──────────────────────────
export function useLoad<T>(fn: () => Promise<T>, deps: DependencyList = [], liveTables: string[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const seq = useRef(0);

  const run = useCallback(async (silent: boolean) => {
    const my = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const d = await fnRef.current();
      if (my !== seq.current) return;
      setData(d);
      setError(null);
    } catch (e) {
      if (my !== seq.current) return;
      setError(friendly(e));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void run(false);
    return () => {
      seq.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const tablesKey = liveTables.join(',');
  useEffect(() => {
    let t: number | undefined;
    const bump = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => void run(true), 250);
    };
    const offs = tablesKey ? tablesKey.split(',').map((tb) => live(tb, bump)) : [];
    return () => {
      window.clearTimeout(t);
      offs.forEach((o) => o());
    };
  }, [tablesKey, run]);

  return { data, error, loading, reload: () => run(true), setData };
}

// ─── Toasts ──────────────────────────────────────────────────────────────────
type Toast = { id: number; kind: 'ok' | 'err'; text: string };
const ToastCtx = createContext<{ ok: (t: string) => void; err: (e: unknown) => void }>({ ok: () => {}, err: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-3), { id, kind, text }]);
    window.setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3000);
  }, []);
  const api = useRef({ ok: (t: string) => push('ok', t), err: (e: unknown) => push('err', friendly(e)) });
  return (
    <ToastCtx.Provider value={api.current}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`pointer-events-auto max-w-md rounded-sm border px-4 py-2.5 text-sm shadow-xl ${
                t.kind === 'ok' ? 'border-champagne/60 bg-charcoal text-ivory' : 'border-red-400/60 bg-red-950 text-red-100'
              }`}
            >
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

// ─── Small building blocks ───────────────────────────────────────────────────
export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-8 text-sm text-ivory/60" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-champagne/30 border-t-champagne" />
      {label}…
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-sm border border-red-400/40 bg-red-950/40 px-4 py-3 text-sm text-red-100" role="alert">
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-sm border border-dashed border-ivory/15 px-4 py-10 text-center text-sm text-ivory/50">{children}</div>;
}

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-champagne/20 pb-4">
      <div>
        <h1 className="font-display text-2xl text-ivory sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 font-serif text-lg italic text-champagne/80">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-sm border border-ivory/10 bg-charcoal/70 p-4 ${className}`}>{children}</section>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="tablist">
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={`btn ${value === it.id ? 'border-champagne bg-champagne/15 text-champagne' : ''}`}
        >
          {it.label}
          {it.count !== undefined && <span className="ml-1 rounded-full bg-black/40 px-2 text-[11px] text-ivory/70">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`btn ${checked ? 'border-champagne bg-champagne/15 text-champagne' : ''}`}
    >
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${checked ? 'bg-champagne' : 'bg-ivory/25'}`} />
      {label}
    </button>
  );
}

export function Modal({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-sm border border-champagne/50 bg-midnight p-5 shadow-2xl outline-none">
            <h2 className="mb-3 font-display text-xl text-ivory">{title}</h2>
            {children}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export interface ConfirmState {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

export function ConfirmDialog({ state, onClose }: { state: ConfirmState | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const last = useRef<ConfirmState | null>(null);
  if (state) last.current = state;
  const s = state ?? last.current;
  return (
    <Modal open={!!state} title={s?.title ?? ''} onClose={onClose}>
      <div className="text-sm text-ivory/80">{s?.body}</div>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          className={s?.danger ? 'btn border-red-400 bg-red-900/70 hover:bg-red-800' : 'btn-solid'}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await s?.onConfirm();
              onClose();
            } catch (e) {
              toast.err(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Working…' : s?.confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtClock = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
