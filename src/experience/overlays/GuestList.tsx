import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, friendly, guestToken, type Pass } from '../../lib/api';
import { Button, Field, inputCls, Notice, Panel, Spinner } from '../../components/ui';
import type { Location } from '../../lib/store';

const DEPARTMENTS = ['Computer Science', 'Electronics', 'Mechanical', 'Civil', 'Electrical', 'Information Technology', 'Business Administration', 'Commerce', 'Arts', 'Science'];
const MAX_PHOTO = 8 * 1024 * 1024;

function defaultBatch() {
  const y = new Date().getFullYear();
  return `${y - 4}–${y}`;
}

type Values = { full_name: string; email: string; student_id: string; department: string; batch: string; dietary: string };
type Errors = Partial<Record<keyof Values | 'photo', string>>;

function validate(v: Values): Errors {
  const e: Errors = {};
  if (v.full_name.trim().length < 2) e.full_name = 'Please write your full name.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) e.email = 'Please use a valid email address.';
  if (v.student_id.trim().length < 2) e.student_id = 'Your student ID is required.';
  if (!v.department.trim()) e.department = 'Please tell us your department.';
  if (!v.batch.trim()) e.batch = 'Please add your batch, e.g. 2022–2026.';
  if (v.dietary.length > 200) e.dietary = 'Please keep this under 200 characters.';
  return e;
}

export default function GuestList({ go }: { go: (l: Location) => void }) {
  const [state, setState] = useState<'checking' | 'form' | 'listed'>(guestToken.get() ? 'checking' : 'form');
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
        setState('form');
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <Panel
      eyebrow="III · Register"
      title="Register"
      intro={state === 'listed' ? undefined : 'Write your name in the guestbook and receive your invitation, a pass to show at the door.'}
    >
      {state === 'checking' ? (
        <div className="flex justify-center py-10 text-ink/50" role="status" aria-label="Checking the list">
          <Spinner className="h-6 w-6" />
        </div>
      ) : state === 'listed' && pass ? (
        <Listed pass={pass} go={go} />
      ) : (
        <Form />
      )}
    </Panel>
  );
}

function Listed({ pass, go }: { pass: Pass; go: (l: Location) => void }) {
  const nav = useNavigate();
  return (
    <div className="py-2 text-center">
      <Seal />
      <p className="mt-4 font-display text-2xl italic text-ink">You’re on the list.</p>
      <p className="mt-2 font-serif text-[20px] text-ink">{pass.full_name}</p>
      <p className="mt-1 font-sans text-[12px] uppercase tracking-[0.28em] text-ink/60">{pass.guest_code}</p>
      <div className="mt-6 flex flex-col gap-2.5">
        <Button onClick={() => nav('/pass')}>Open my invitation</Button>
        <Button variant="secondary" onClick={() => go('entrance')}>
          Enter the ballroom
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
  const [v, setV] = useState<Values>({ full_name: '', email: '', student_id: '', department: '', batch: defaultBatch(), dietary: '' });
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
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const errs = validate(v);
  const show = (k: keyof Values) => (touched[k] ? errs[k] : undefined);
  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const blur = (k: keyof Values) => () => setTouched((t) => ({ ...t, [k]: true }));
  const aria = (k: keyof Values, hint = false) => ({
    'aria-invalid': !!show(k),
    'aria-describedby': show(k) ? `gl-${k}-err` : hint ? `gl-${k}-hint` : undefined,
  });

  const onPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setPhotoErr(null);
    if (!f) return;
    if (!f.type.startsWith('image/')) return setPhotoErr('Please choose an image file.');
    if (f.size > MAX_PHOTO) return setPhotoErr('That photo is larger than 8 MB. Please choose a smaller one.');
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTouched({ full_name: true, email: true, student_id: true, department: true, batch: true, dietary: true });
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api.register({ ...v, full_name: v.full_name.trim(), email: v.email.trim(), student_id: v.student_id.trim(), department: v.department.trim(), batch: v.batch.trim(), dietary: v.dietary.trim(), photo });
      setDone(true);
      // straight on into the ballroom; the QR pass lives under My Invitation
      window.setTimeout(() => nav('/entrance'), 1800);
    } catch (err) {
      setError(friendly(err));
      setBusy(false);
    }
  };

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
      <Field id="gl-email" label="College email" error={show('email')}>
        <input id="gl-email" type="email" inputMode="email" className={inputCls} value={v.email} onChange={set('email')} onBlur={blur('email')} autoComplete="email" required {...aria('email')} />
      </Field>
      <Field id="gl-student_id" label="Student ID" error={show('student_id')}>
        <input id="gl-student_id" className={inputCls} value={v.student_id} onChange={set('student_id')} onBlur={blur('student_id')} autoComplete="off" required {...aria('student_id')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="gl-department" label="Department" error={show('department')}>
          <input id="gl-department" list="gl-departments" className={inputCls} value={v.department} onChange={set('department')} onBlur={blur('department')} autoComplete="off" required {...aria('department')} />
          <datalist id="gl-departments">
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </Field>
        <Field id="gl-batch" label="Batch" error={show('batch')}>
          <input id="gl-batch" className={inputCls} value={v.batch} onChange={set('batch')} onBlur={blur('batch')} autoComplete="off" required {...aria('batch')} />
        </Field>
      </div>
      <Field id="gl-dietary" label="Dietary note" optional error={show('dietary')} hint="Allergies or preferences for the evening.">
        <input id="gl-dietary" className={inputCls} value={v.dietary} onChange={set('dietary')} onBlur={blur('dietary')} maxLength={200} {...aria('dietary', true)} />
      </Field>
      <Field id="gl-photo" label="Profile photo" optional error={photoErr} hint="A portrait for the yearbook. Max 8 MB.">
        <div className="flex items-center gap-3">
          {preview && <img src={preview} alt="Your chosen portrait" className="h-14 w-14 shrink-0 rounded-sm border border-ink/20 object-cover" />}
          <input
            id="gl-photo"
            type="file"
            accept="image/*"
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
        <p className="flex gap-2 text-[12px] leading-snug text-ink/60">
          <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />
          </svg>
          Your details are only visible to organizers. Your anonymous whispers are never linked to this registration.
        </p>
      </div>
    </form>
  );
}
