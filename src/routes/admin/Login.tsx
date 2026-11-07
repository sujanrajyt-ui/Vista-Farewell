import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { supabase } from '../../lib/supabase';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) setError(/invalid/i.test(err.message) ? 'Those credentials were not recognised.' : 'Could not sign in. Please try again.');
    setBusy(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-midnight px-4 py-10">
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm border border-champagne/50 bg-charcoal/60 p-8"
        style={{ boxShadow: 'inset 0 0 0 6px #111522, inset 0 0 0 7px rgba(201,166,107,0.35)' }}
      >
        <p className="text-center font-script text-2xl text-champagne">The Last Waltz</p>
        <h1 className="mt-1 text-center font-display text-3xl text-ivory">Salle de Contrôle</h1>
        <div className="mx-auto my-5 h-px w-24 bg-champagne/50" />
        <p className="mb-6 text-center font-serif text-lg italic text-ivory/60">Organizers only</p>

        <label className="label" htmlFor="adm-email">
          Email
        </label>
        <input id="adm-email" className="input mb-4" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label" htmlFor="adm-pass">
          Password
        </label>
        <input id="adm-pass" className="input mb-5" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />

        {error && (
          <p className="mb-4 text-sm text-red-300" role="alert">
            {error}
          </p>
        )}
        <button className="btn-solid w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Enter'}
        </button>
      </motion.form>
    </main>
  );
}
