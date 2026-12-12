import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, downscale, friendly, guestToken, photoThumbnail, type Pass } from '../../lib/api';
import { Button, Field, inputCls, Notice, Panel, Spinner } from '../../components/ui';
import { RestorePass } from '../../components/RestorePass';
import type { Location } from '../../lib/store';
import { AFTERGLOW } from '../../lib/afterglow';

const DEPARTMENTS = ['Computer Science', 'Electronics', 'Mechanical', 'Civil', 'Electrical', 'Information Technology', 'Business Administration', 'Commerce', 'Arts', 'Science'];
const MAX_PHOTO = 8 * 1024 * 1024;

function defaultBatch() {
  const y = new Date().getFullYear();
  return `${y - 4}–${y}`;
}

type Values = { full_name: string; email: string; student_id: string; tagline: string; department: string; batch: string; dietary: string };
type Errors = Partial<Record<keyof Values | 'photo', string>>;

function validate(v: Values): Errors {
  const e: Errors = {};
  if (v.full_name.trim().length < 2) e.full_name = 'Please write your full name.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) e.email = 'Please use a valid email address.';
  if (!/^NNM?\d{2}[A-Z]{2,4}\d{2,3}$/.test(v.student_id.replace(/\s+/g, '').toUpperCase())) e.student_id = 'Please enter your full USN, e.g. NNM23IS001.';
  // the tagline is optional; if written, at least two characters
  if (v.tagline.trim().length === 1) e.tagline = 'A tagline needs at least two characters, or leave it empty.';
  return e;
}

export default function GuestList({ go }: { go: (l: Location) => void }) {
  const [state, setState] = useState<'checking' | 'form' | 'restore' | 'listed'>(guestToken.get() ? 'checking' : AFTERGLOW ? 'restore' : 'form');
  const [pass, setPass] = useState<Pass | null>(null);

  useEffect(() => {
    if (!guestToken.get()) return;
    let live = true;
    api
      .myPass()
      .then((p) => {
        if (!live) return;
        setPass(p);
        setState('listed');
      })
      .catch((e) => {
        if (!live) return;
        if (String((e as Error)?.message).includes('INVALID_TOKEN')) guestToken.clear();
        setState(AFTERGLOW ? 'restore' : 'form');
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <Panel
      eyebrow={AFTERGLOW ? 'III · Guestbook' : 'III · Register'}
      title={state === 'restore' ? (AFTERGLOW ? 'Sign in' : 'Welcome back') : AFTERGLOW ? 'Sign the guestbook' : 'Register'}
      intro={
        state === 'listed' || state === 'restore'
          ? undefined
          : AFTERGLOW
            ? 'The night is over. Sign in with the email you registered with and we’ll email you a code.'
            : 'Write your name in the guestbook and receive your invitation, a pass to show at the door.'
      }
    >
      {state === 'checking' ? (
        <div className="flex justify-center py-10 text-ink/50" role="status" aria-label="Checking the list">
          <Spinner className="h-6 w-6" />
        </div>
      ) : state === 'listed' && pass ? (
        <Listed pass={pass} go={go} />
      ) : state === 'restore' ? (
        <RestorePass
          onDone={(p) => {
            setPass(p);
            setState('listed');
          }}
          onCancel={AFTERGLOW ? undefined : () => setState('form')}
          signIn={AFTERGLOW}
        />
      ) : (
        <>
          <button
            type="button"
            onClick={() => setState('restore')}
            className="mb-5 flex w-full min-h-[48px] items-center justify-between gap-3 rounded-sm border border-ink/20 bg-ink/[0.03] px-4 text-left text-[14px] text-ink/80 hover:border-ink/40"
          >
            <span>
              <b className="font-medium text-ink">Already registered?</b> Get your pass back on this phone
            </span>
            <span aria-hidden className="text-ink/50">→</span>
          </button>
          <Form />
        </>
      )}
    </Panel>
  );
}

function Listed({ pass, go }: { pass: Pass; go: (l: Location) => void }) {
  const nav = useNavigate();
  return (
    <div className="py-2 text-center">
      <Seal />
      <p className="mt-4 font-display text-2xl italic text-ink">{AFTERGLOW ? 'Welcome back.' : 'You’re on the list.'}</p>
      <p className="mt-2 font-serif text-[20px] text-ink">{pass.full_name}</p>
      <p className="mt-1 font-sans text-[12px] uppercase tracking-[0.28em] text-ink/60">{pass.guest_code}</p>
      <div className="mt-6 flex flex-col gap-2.5">
        <Button onClick={() => nav('/pass')}>{AFTERGLOW ? 'Open my keepsake' : 'Open my invitation'}</Button>
        <Button variant="secondary" onClick={() => go('entrance')}>
          {AFTERGLOW ? 'Walk back in' : 'Enter the ballroom'}
        </Button>
      </div>
    </div>
  );
}

function Seal() {
  return (
    <motion.svg initial={{ scale: 1.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 14 }} viewBox="0 0 64 64" className="mx-auto h-16 w-16" role="img" aria-label="Seal">
      <circle cx="32" cy="32" r="28" fill="#8B2332" />
      <circle cx="32" cy="32" r="22" fill="none" stroke="#C9A66B" strokeWidth="1.5" />
      <path d="M21 33l8 8 14-17" fill="none" stroke="#C9A66B" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </motion.svg>
  );
}

function Form() {
  const nav = useNavigate();
  const [v, setV] = useState<Values>({ full_name: '', email: '', student_id: '', tagline: '', department: '', batch: defaultBatch(), dietary: '' });
  const [touched, setTouched] = useState<Partial<Record<keyof Values, boolean>>>({});
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (window.matchMedia('(min-width: 640px) and (pointer: fine)').matches) first.current?.focus();
  }, []);

  const errs = validate(v);
  const show = (k: keyof Values) => (touched[k] ? errs[k] : undefined);
  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const blur = (k: keyof Values) => () => setTouched((t) => ({ ...t, [k]: true }));
  const aria = (k: keyof Values, hint = false) => ({
    'aria-invalid': !!show(k),
    'aria-describedby': show(k) ? `gl-${k}-err` : hint ? `gl-${k}-hint` : undefined,
  });

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setPhotoErr(null);
    setPhoto(null);
    setPreview(null);
    if (!f) return;
    if (!f.type.startsWith('image/') && !/\.(hei[cf]|jpe?g|png|webp)$/i.test(f.name)) return setPhotoErr('Please choose an image file.');
    if (f.size > MAX_PHOTO) return setPhotoErr('That photo is larger than 8 MB. Please choose a smaller one.');
    try {
      setPreview(await photoThumbnail(f));
      // Keep our own small copy now: Android stops letting the page read a picked file once the
      // form gives way to the code step, and the upload happens after the code.
      const small = await downscale(f, 800);
      setPhoto(new File([small], 'portrait.jpg', { type: 'image/jpeg' }));
    } catch (err) {
      e.target.value = ''; // so choosing the same file again still fires
      setPhotoErr(friendly(err));
    }
  };

  // step 1: the form; step 2: the 6-digit code emailed to them (registering needs a proven email)
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const sendCode = async () => {
    setError(null);
    setBusy(true);
    try {
      await api.requestSignupCode(v.email, v.student_id);
      setCodeSentTo(v.email.trim());
      setCode('');
      setWait(45);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTouched({ full_name: true, email: true, student_id: true, tagline: true }); // tagline only errors if 1 character
    if (!photo) setPhotoErr('Please add your profile photo.');
    if (Object.keys(errs).length || !photo) return;
    await sendCode();
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!photo || !codeSentTo) return;
    if (code.length !== 6) return setError('The code has 6 digits.');
    setBusy(true);
    try {
      await api.checkSignupCode(codeSentTo, code);
      await api.register({ full_name: v.full_name.trim(), email: codeSentTo, student_id: v.student_id.trim(), photo, tagline: v.tagline.trim(), code });
      setDone(true);
      // straight on into the ballroom; the QR pass lives under My Invitation
      window.setTimeout(() => nav('/entrance'), 1800);
    } catch (err) {
      const raw = String((err as Error)?.message);
      const left = raw.match(/CODE_WRONG:(\d+)/)?.[1];
      setError(left ? `That code isn’t right. ${left} ${left === '1' ? 'try' : 'tries'} left.` : friendly(err));
      if (raw.includes('CODE_EXPIRED')) setCode('');
      setBusy(false);
    }
  };

  if (codeSentTo && !done)
    return (
      <form onSubmit={confirm} noValidate className="space-y-4">
        <p className="font-serif text-[17px] leading-snug text-ink/75">
          We sent a 6-digit code to <b className="font-medium text-ink">{codeSentTo}</b>. Type it here to finish registering. It works for 10 minutes. Check spam too.
        </p>
        <Field id="gl-code" label="6-digit code">
          <input
            id="gl-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            autoFocus
            className={`${inputCls} text-center text-[22px] tracking-[0.5em]`}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            required
          />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy} className="w-full">
          Confirm and register
        </Button>
        <div className="flex justify-between gap-3 text-[12px] uppercase tracking-[0.16em] text-ink/60">
          <button type="button" className="min-h-[44px] underline underline-offset-4" onClick={() => { setCodeSentTo(null); setError(null); }}>
            Edit my details
          </button>
          <button type="button" className="min-h-[44px] underline underline-offset-4 disabled:no-underline disabled:opacity-50" disabled={wait > 0 || busy} onClick={() => void sendCode()}>
            {wait > 0 ? `Send again in ${wait}s` : 'Send again'}
          </button>
        </div>
      </form>
    );

  if (done)
    return (
      <div className="py-6 text-center" role="status">
        <Seal />
        <p className="mt-4 font-display text-2xl italic text-ink">Welcome. You’re on the list.</p>
        <p className="mt-2 font-serif text-[17px] text-ink/70">The ballroom doors are opening…</p>
        <p className="mt-1 text-[13px] text-ink/55">Your QR pass is saved under My Invitation in the menu.</p>
      </div>
    );

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field id="gl-full_name" label="Full name" error={show('full_name')}>
        <input ref={first} id="gl-full_name" className={inputCls} value={v.full_name} onChange={set('full_name')} onBlur={blur('full_name')} autoComplete="name" required {...aria('full_name')} />
      </Field>
      <Field id="gl-email" label="Email" hint="Use one you check: it’s how you get your pass back on a new phone." error={show('email')}>
        <input id="gl-email" type="email" inputMode="email" className={inputCls} value={v.email} onChange={set('email')} onBlur={blur('email')} autoComplete="email" required {...aria('email', true)} />
      </Field>
      <Field id="gl-student_id" label="USN" hint="Your University Seat Number, e.g. NNM23IS001" error={show('student_id')}>
        <input id="gl-student_id" className={inputCls} value={v.student_id} onChange={set('student_id')} onBlur={blur('student_id')} autoComplete="off" autoCapitalize="characters" placeholder="NNM23IS001" required {...aria('student_id')} />
      </Field>
      <Field id="gl-tagline" label="Yearbook tagline (optional)" hint="The line you want to be remembered by. Up to 120 characters. You can add it later in My Profile." error={show('tagline')}>
        {/* two visible lines; the text wraps, and Enter doesn't add a third */}
        <textarea
          id="gl-tagline"
          rows={2}
          className={`${inputCls} resize-none`}
          value={v.tagline}
          onChange={set('tagline')}
          onBlur={blur('tagline')}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          maxLength={120}
          autoComplete="off"
          {...aria('tagline', true)}
        />
      </Field>
      <Field id="gl-photo" label="Profile photo" error={photoErr} hint="Max 8 MB.">
        <p className="-mt-0.5 text-[13px] font-semibold leading-snug text-ink">This same photo will be used for your page in The Last Rewind yearbook, so pick one you love.</p>
        <div className="flex items-center gap-3">
          {preview && <img src={preview} alt="Your chosen portrait" className="h-14 w-14 shrink-0 rounded-sm border border-ink/20 object-cover" />}
          <input
            id="gl-photo"
            type="file"
            accept="image/*"
            required
            onChange={onPhoto}
            aria-invalid={!!photoErr}
            aria-describedby={photoErr ? 'gl-photo-err' : 'gl-photo-hint'}
            className="block w-full min-h-[46px] text-[14px] text-ink/80 file:mr-3 file:min-h-[40px] file:rounded-sm file:border file:border-ink/30 file:bg-transparent file:px-3 file:text-[12px] file:uppercase file:tracking-[0.14em] file:text-ink"
          />
        </div>
      </Field>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="space-y-3 pt-1">
        <Button type="submit" busy={busy} className="w-full">
          Register
        </Button>
        <p className="text-center text-[12px] text-ink/55">Next, we email you a 6-digit code to confirm it’s you.</p>
        <p className="flex gap-2 text-[12px] leading-snug text-ink/60">
          <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />
          </svg>
          Your email stays with the organizers. Once an organizer approves them, your photo and tagline appear in The Last Rewind yearbook under your USN. Your anonymous whispers are never linked to this registration.
        </p>
      </div>
    </form>
  );
}
