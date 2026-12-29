import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Mail, Lock, User, KeyRound, Eye, EyeOff, ArrowRight,
  Search, Handshake, ShieldCheck, Home, GraduationCap, Headphones, Building2,
} from 'lucide-react';
import { Logo, ErrorNote, SuccessNote } from '../components/ui';
import { GoogleG } from '../components/PublicNav';
import { useAuth } from '../hooks/useAuth';
import { api, loginWithGoogle } from '../services/api';
import { USE_MOCKS, PASSWORD_LOGIN, GOOGLE_AUTH, ADMIN_CONTACT } from '../utils/constants';

const AUTH_ERRORS = {
  domain: 'Please sign in with your university account.',
  conflict: 'You are signed in with a different account. Sign out first, then try again.',
  revoked: 'Your Google account could not be verified. Try again or contact the admin.',
};

export default function Login() {
  const [sp] = useSearchParams();
  const qc = useQueryClient();
  const { mockSignIn } = useAuth();
  const nav = useNavigate();

  const [mode, setMode] = useState(sp.get('mode') === 'signup' ? 'signup' : 'signin');
  const [show, setShow] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [isAdminSignup, setIsAdminSignup] = useState(false);
  const [adminCode, setAdminCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const urlError = AUTH_ERRORS[sp.get('error')];

  const switchMode = (next) => {
    setMode(next);
    setError(null);
    setNotice('');
  };

  const google = async () => {
    if (USE_MOCKS) {
      await mockSignIn();
      nav('/dashboard');
    } else {
      loginWithGoogle();
    }
  };

  const completeAuth = async () => {
    const me = await api.get('/auth/me');
    qc.setQueryData(['me'], me);
    const next = sp.get('next');
    const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
    nav(safeNext || (me.roles.includes('ADMIN') ? '/admin' : '/dashboard'), { replace: true });
  };

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice('');
    setBusy(true);

    try {
      if (USE_MOCKS) {
        await mockSignIn(email);
        nav(email.includes('admin') || isAdminSignup ? '/admin' : '/dashboard');
        return;
      }

      if (mode === 'signin') {
        await api.post('/auth/login', { email, password, remember });
        await completeAuth();
      } else {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters');
        }
        if (isAdminSignup) {
          if (!adminCode.trim()) {
            throw new Error('Enter the admin invite code');
          }
          await api.post('/auth/register-admin', {
            name,
            email,
            password,
            adminCode: adminCode.trim(),
          });
        } else {
          await api.post('/auth/register', { name, email, password });
        }
        await completeAuth();
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="campus-bg flex min-h-screen flex-col">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo />
        <Link to="/" className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-white/90 hover:bg-white/10 hover:text-white">
          <Home className="h-4 w-4" strokeWidth={1.6} />
          Back to home
        </Link>
      </div>

      <div className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-10 px-4 pb-10 sm:px-6 lg:grid-cols-[1.15fr_1fr]">
        <section className="text-white">
          <p className="text-sm font-medium text-accent-400">University of Peshawar</p>
          <h1 className="mt-2 font-serif text-4xl font-semibold leading-[1.08] sm:text-6xl">
            Campus Lost &amp; Found
          </h1>
          <div className="mt-4 h-1 w-24 rounded-full bg-accent-400" />
          <p className="mt-5 max-w-md text-base leading-relaxed text-white/90">
            Sign in or create an account to report lost belongings, turn in found items, and track admin-verified claims.
          </p>
          <ul className="mt-8 grid max-w-md grid-cols-3 gap-4 text-xs font-medium text-white/90">
            {[
              [Search, 'Find lost items'],
              [Handshake, 'Report found items'],
              [ShieldCheck, 'Verified handover'],
            ].map(([I, t]) => (
              <li key={t} className="flex flex-col items-start gap-2 rounded-xl border border-white/15 bg-brand-950/40 p-3 backdrop-blur-sm">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-700/90 text-white">
                  <I className="h-4 w-4" strokeWidth={1.6} />
                </span>
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto w-full max-w-md rounded-2xl border border-white/70 bg-white/95 p-7 shadow-2xl backdrop-blur-md sm:p-8">
          <div className="flex justify-center">
            <Logo light={false} compact />
          </div>
          <h2 className="mt-3 text-center font-serif text-2xl font-semibold text-ink">
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </h2>
          <p className="mt-1 text-center text-sm text-slate-600">
            University of Peshawar Lost &amp; Found portal
          </p>

          {PASSWORD_LOGIN && (
            <div role="tablist" className="mt-5 grid grid-cols-2 rounded-xl bg-brand-50 p-1 ring-1 ring-ink/10">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`rounded-lg py-2 text-sm font-medium transition-colors ${mode === 'signin' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-ink'}`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`rounded-lg py-2 text-sm font-medium transition-colors ${mode === 'signup' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-ink'}`}
              >
                Create account
              </button>
            </div>
          )}

          <div className="mt-5 space-y-4">
            <ErrorNote error={error || (urlError ? { message: urlError } : null)} />
            <SuccessNote message={notice} />

            {GOOGLE_AUTH && (
              <>
                <button
                  type="button"
                  onClick={google}
                  className="btn w-full border border-ink/15 bg-white py-2.5 text-ink hover:bg-brand-50"
                >
                  <GoogleG />
                  Continue with Google
                </button>
                {PASSWORD_LOGIN && (
                  <div className="flex items-center gap-3 text-xs font-medium text-slate-500">
                    <hr className="flex-1 border-ink/10" />
                    or with email
                    <hr className="flex-1 border-ink/10" />
                  </div>
                )}
              </>
            )}

            {PASSWORD_LOGIN && (
              <form onSubmit={submit} className="space-y-3.5" noValidate>
                {mode === 'signup' && (
                  <div>
                    <label className="label" htmlFor="auth-name">Full name</label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" strokeWidth={1.6} />
                      <input
                        id="auth-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="input !pl-10"
                        placeholder="Muhammad Ali"
                        autoComplete="name"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="label" htmlFor="auth-email">University email</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" strokeWidth={1.6} />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="input !pl-10"
                      placeholder="name@uop.edu.pk"
                      autoComplete="username"
                    />
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor="auth-password">Password</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" strokeWidth={1.6} />
                    <input
                      id="auth-password"
                      type={show ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="input !pl-10 !pr-10"
                      placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShow(!show)}
                      className="absolute right-3 top-3 text-slate-500 hover:text-ink"
                      aria-label={show ? 'Hide password' : 'Show password'}
                    >
                      {show ? <EyeOff className="h-4 w-4" strokeWidth={1.6} /> : <Eye className="h-4 w-4" strokeWidth={1.6} />}
                    </button>
                  </div>
                </div>

                {mode === 'signin' ? (
                  <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="h-4 w-4 rounded accent-brand-700"
                      />
                      Remember me
                    </label>
                    <a href={`mailto:${ADMIN_CONTACT}?subject=Password help`} className="font-medium text-brand-700 hover:underline">
                      Need password help?
                    </a>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-ink/10 bg-brand-50/70 p-3">
                    <label className="flex items-center gap-2 text-xs font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={isAdminSignup}
                        onChange={(e) => setIsAdminSignup(e.target.checked)}
                        className="h-4 w-4 rounded accent-brand-700"
                      />
                      Register as campus admin (invite code required)
                    </label>
                    {isAdminSignup && (
                      <div className="relative">
                        <KeyRound className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" strokeWidth={1.6} />
                        <input
                          type="password"
                          required
                          value={adminCode}
                          onChange={(e) => setAdminCode(e.target.value)}
                          className="input !pl-10"
                          placeholder="Admin invite code"
                          autoComplete="off"
                        />
                      </div>
                    )}
                  </div>
                )}

                <button disabled={busy} className="btn-primary w-full py-2.5">
                  {busy
                    ? 'Please wait…'
                    : mode === 'signin'
                      ? 'Sign in'
                      : isAdminSignup
                        ? 'Create admin account'
                        : 'Create account'}
                  {!busy && <ArrowRight className="h-4 w-4" strokeWidth={1.6} />}
                </button>
              </form>
            )}

            {PASSWORD_LOGIN && (
              <p className="text-center text-xs text-slate-600">
                {mode === 'signin' ? (
                  <>New here? <button type="button" onClick={() => switchMode('signup')} className="font-semibold text-brand-700 hover:underline">Create an account</button></>
                ) : (
                  <>Already registered? <button type="button" onClick={() => switchMode('signin')} className="font-semibold text-brand-700 hover:underline">Sign in</button></>
                )}
              </p>
            )}
          </div>
        </section>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 bg-brand-950/85 px-6 py-3 text-xs text-white/85">
        <div className="flex flex-wrap gap-5">
          <span className="flex items-center gap-2"><GraduationCap className="h-4 w-4" strokeWidth={1.6} />University of Peshawar Portal</span>
          <a href={`mailto:${ADMIN_CONTACT}`} className="flex items-center gap-2 hover:text-white"><Headphones className="h-4 w-4" strokeWidth={1.6} />Contact Admin ({ADMIN_CONTACT})</a>
        </div>
        <span className="flex items-center gap-2"><Building2 className="h-4 w-4" strokeWidth={1.6} />Campus Lost &amp; Found</span>
      </footer>
    </div>
  );
}
