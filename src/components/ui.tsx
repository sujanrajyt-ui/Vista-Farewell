// The 2D layer of the hybrid experience: ivory paper panels that sit in front of
// the 3D world. Desktop: a sheet docked right. Phone: a bottom sheet above the tab bar.
import { AnimatePresence, motion } from 'framer-motion';
import { Component, useEffect, type ReactNode } from 'react';
import { store } from '../lib/store';
import { isStaleChunkError, reloadForNewVersion } from '../lib/staleBuild';

export function Panel({
  eyebrow,
  title,
  intro,
  children,
  footer,
  wide = false,
  side = 'right',
}: {
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  side?: 'right' | 'left';
}) {
  useEffect(() => {
    store.set({ panelOpen: true });
    return () => store.set({ panelOpen: false });
  }, []);
  return (
    <motion.section
      aria-label={title}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.5, delay: 0.25, ease: [0.22, 1, 0.36, 1] } }}
      className={`paper pointer-events-auto fixed inset-x-0 bottom-14 z-40 flex max-h-[78dvh] flex-col rounded-t-xl sm:bottom-6 sm:top-24 sm:max-h-none sm:rounded-sm ${
        side === 'right' ? 'sm:left-auto sm:right-6' : 'sm:left-6 sm:right-auto'
      } ${wide ? 'sm:w-[560px]' : 'sm:w-[460px]'}`}
    >
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-ink/20 sm:hidden" aria-hidden />
      <header className="border-b border-ink/12 px-5 pb-3 pt-3 sm:px-7 sm:pt-6">
        <p className="font-sans text-[10px] uppercase tracking-[0.3em] text-burgundy">{eyebrow}</p>
        <h1 className="mt-1 font-display text-[26px] leading-tight text-ink sm:text-[30px]">{title}</h1>
        {intro && <div className="mt-1.5 font-serif text-[17px] leading-snug text-ink/70">{intro}</div>}
      </header>
      <div className="scroll-thin flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-7 sm:py-5">{children}</div>
      {footer && <div className="border-t border-ink/12 px-5 py-3 sm:px-7">{footer}</div>}
    </motion.section>
  );
}

/** Primary action: burgundy, ≥44 px tall, clear disabled and busy states. */
export function Button({
  children,
  busy,
  variant = 'primary',
  className = '',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; variant?: 'primary' | 'secondary' | 'quiet' }) {
  const base = 'inline-flex min-h-[46px] items-center justify-center gap-2 rounded-sm px-5 text-[12px] font-medium uppercase tracking-[0.2em] transition-[background,transform,box-shadow] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-burgundy focus-visible:ring-offset-ivory';
  const v = {
    primary: 'bg-burgundy text-ivory shadow-[inset_0_0_0_1px_rgba(201,166,107,.6)] hover:bg-[#9e2a3b]',
    secondary: 'border border-ink/30 text-ink hover:border-ink/60 hover:bg-ink/[0.04]',
    quiet: 'text-ink/70 underline decoration-ink/25 underline-offset-4 hover:text-ink !px-1 !tracking-[0.14em]',
  }[variant];
  return (
    <button className={`${base} ${v} ${className}`} disabled={busy || rest.disabled} aria-busy={busy} {...rest}>
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`animate-spin ${className}`} aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 00-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Labelled field with inline error/hint. Label is always visible (no placeholder-only labels). */
export function Field({
  label,
  hint,
  error,
  optional,
  children,
  id,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  optional?: boolean;
  children: ReactNode;
  id: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-baseline justify-between text-[13px] font-medium text-ink/85">
        {label}
        {optional && <span className="text-[11px] font-normal text-ink/45">Optional</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-[13px] text-[#a3172b]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[12px] text-ink/55">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export const inputCls =
  'block w-full min-h-[46px] rounded-sm border border-ink/25 bg-white/60 px-3 py-2 font-sans text-[16px] text-ink placeholder:text-ink/35 transition-colors focus:border-burgundy focus:bg-white focus:outline-none focus:ring-2 focus:ring-burgundy/20 aria-[invalid=true]:border-[#a3172b]';

/** Inline status message for success / error / info. */
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error' | 'success'; children: ReactNode }) {
  const c = {
    info: 'border-ink/20 bg-ink/[0.04] text-ink/80',
    error: 'border-[#a3172b]/40 bg-[#a3172b]/[0.06] text-[#7d1121]',
    success: 'border-[#2f6b43]/40 bg-[#2f6b43]/[0.07] text-[#1f4a2e]',
  }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-sm border px-3.5 py-2.5 text-[14px] leading-snug ${c}`}>
      {children}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-10 text-center">
      <p className="font-serif text-xl italic text-ink/70">{title}</p>
      {children && <div className="mt-2 text-[14px] text-ink/55">{children}</div>}
    </div>
  );
}

/** Segmented chip row used for categories and filters. Scrolls horizontally on phones. */
export function Chips<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T | null; onChange: (v: T | null) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(on ? null : o.id)}
            className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-[13px] transition-colors ${on ? 'border-burgundy bg-burgundy text-ivory' : 'border-ink/25 text-ink/80 hover:border-ink/50'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Small transient confirmation toast. */
export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return (
    <AnimatePresence>
      {message && (
        <motion.div role="status" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} className="fixed bottom-20 left-1/2 z-[70] -translate-x-1/2 rounded-sm border border-champagne/60 bg-midnight px-4 py-2.5 font-serif text-[16px] text-ivory shadow-xl sm:bottom-8">
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Keeps one failing panel from taking down the whole world. */
export class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('[LastWaltz]', this.props.label ?? 'panel', error);
    // a file from an older version of the site: reloading brings the current one
    if (isStaleChunkError(error)) reloadForNewVersion();
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="pointer-events-auto fixed inset-x-4 bottom-20 z-40 mx-auto max-w-md sm:bottom-8">
        <div className="paper rounded-sm px-5 py-4">
          <p className="font-serif text-xl text-ink">This room stumbled.</p>
          <p className="mt-1 text-[14px] text-ink/70">Something went wrong loading this part of the evening. The rest of Paris still works.</p>
          <p className="mt-1 break-words font-mono text-[10px] text-ink/45">{this.props.label ?? 'panel'}: {String(this.state.error?.message ?? this.state.error).slice(0, 160)}</p>
          <button onClick={() => this.setState({ error: null })} className="mt-3 min-h-[44px] rounded-sm bg-burgundy px-4 text-[12px] uppercase tracking-[0.18em] text-ivory">
            Try again
          </button>
        </div>
      </div>
    );
  }
}
