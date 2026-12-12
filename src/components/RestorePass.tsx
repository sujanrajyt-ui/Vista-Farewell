import { useEffect, useRef, useState } from 'react';
import { api, friendly, type Pass } from '../lib/api';
import { Button, Field, inputCls, Notice } from './ui';

/**
 * "Already registered?" — get your pass back on this phone with a 6-digit code sent to the
 * email you registered with. Other phones you used stay signed in.
 * In the afterglow the same flow is simply the sign-in: email in, code out, keepsake open.
 */
export function RestorePass({ onDone, onCancel, signIn = false }: { onDone: (pass: Pass) => void; onCancel?: () => void; signIn?: boolean }) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0); // seconds until "send again" is allowed
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError('Please use the email you registered with.');
    setBusy(true);
    try {
      await api.requestPassCode(email);
      setStep('code');
      setCode('');
      setWait(45);
      window.setTimeout(() => codeRef.current?.focus(), 50);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  const redeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (code.replace(/\D/g, '').length !== 6) return setError('The code has 6 digits.');
    setBusy(true);
    try {
      onDone(await api.redeemPassCode(email, code));
    } catch (err) {
      const raw = String((err as Error)?.message);
      const left = raw.match(/CODE_WRONG:(\d+)/)?.[1];
      setError(left ? `That code isn’t right. ${left} ${left === '1' ? 'try' : 'tries'} left.` : friendly(err));
      if (raw.includes('CODE_EXPIRED')) setCode('');
      setBusy(false);
    }
  };

  if (step === 'email')
    return (
      <form onSubmit={send} noValidate className="space-y-4 text-left">
        <p className="font-serif text-[17px] leading-snug text-ink/75">
          {signIn
            ? 'Enter the email you registered with — we’ll send you a 6-digit code to sign you in.'
            : 'Registered on another phone? We’ll email you a 6-digit code to open your invitation here.'}
        </p>
        <Field id="rp-email" label="The email you registered with">
          <input id="rp-email" type="email" inputMode="email" autoComplete="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy} className="w-full">Email me a code</Button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="block w-full min-h-[44px] text-[12px] uppercase tracking-[0.2em] text-ink/60 underline underline-offset-4">
            Back to registration
          </button>
        )}
      </form>
    );

  return (
    <form onSubmit={redeem} noValidate className="space-y-4 text-left">
      <p className="font-serif text-[17px] leading-snug text-ink/75">
        A code is on its way to <b className="font-medium text-ink">{email.trim()}</b>. It works for 10 minutes. Check spam too.
      </p>
      <Field id="rp-code" label="6-digit code">
        <input
          ref={codeRef}
          id="rp-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          className={`${inputCls} text-center text-[22px] tracking-[0.5em]`}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          required
        />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" busy={busy} className="w-full">{signIn ? 'Sign in' : 'Open my invitation'}</Button>
      <div className="flex justify-between gap-3 text-[12px] uppercase tracking-[0.16em] text-ink/60">
        <button type="button" className="min-h-[44px] underline underline-offset-4" onClick={() => { setStep('email'); setError(null); }}>
          Change email
        </button>
        <button type="button" className="min-h-[44px] underline underline-offset-4 disabled:no-underline disabled:opacity-50" disabled={wait > 0 || busy} onClick={() => send()}>
          {wait > 0 ? `Send again in ${wait}s` : 'Send again'}
        </button>
      </div>
      <p className="text-[12px] leading-snug text-ink/55">No email after a minute? Check spam, then tap Send again. An organizer can also re-issue your pass at the door.</p>
    </form>
  );
}
