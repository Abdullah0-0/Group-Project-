import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Search, Handshake, ShieldCheck, Home, GraduationCap, Headphones, Building2, Mail, Lock, User } from 'lucide-react';
import { Logo, ErrorNote } from '../components/ui';
import { GoogleG } from '../components/PublicNav';
import { useAuth } from '../hooks/useAuth';
import { loginWithGoogle, loginWithEmail, signupWithEmail, requestPasswordReset, api } from '../services/api';
import { supabase } from '../lib/supabase';
import { USE_MOCKS, ADMIN_CONTACT } from '../utils/constants';

const AUTH_ERRORS = {
  domain: 'This email domain is not allowed to sign in.',
  conflict: 'You are signed in with a different account. Sign out first, then try again.',
  revoked: 'Your account could not be verified. Try again or contact the admin.',
};

export default function Login() {
  const [sp] = useSearchParams();
  const { mockSignIn } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup' | 'reset'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [notice, setNotice] = useState('');

  const urlError = AUTH_ERRORS[sp.get('error')];

  useEffect(() => {
    if (USE_MOCKS) return;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      try {
        await api.get('/auth/me');
      } catch (error) {
        if (error.status === 403) {
          setLoginError(error.message || 'This account is not permitted to access this platform.');
          await supabase.auth.signOut();
        }
      }
    });
  }, []);

  const switchMode = (next) => {
    setMode(next);
    setLoginError('');
    setNotice('');
  };

  const google = async () => {
    setBusy(true);
    setLoginError('');
    setNotice('');
    try {
      if (USE_MOCKS) {
        await mockSignIn();
        nav('/dashboard');
      } else {
        await loginWithGoogle();
      }
    } catch (error) {
      setLoginError(error.message || 'Could not start Google sign-in. Please try again.');
      setBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    setNotice('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLoginError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      try {
        if (USE_MOCKS) {
          setNotice('Password reset instructions have been sent (mock mode).');
        } else {
          await requestPasswordReset(cleanEmail);
          setNotice('If an account exists for that email, a password reset link has been sent.');
        }
      } catch (error) {
        setLoginError(error.message || 'Could not send reset email. Please try again.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'signup' && name.trim().length < 2) {
      setLoginError('Please enter your full name.');
      return;
    }

    if (password.length < 6) {
      setLoginError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (USE_MOCKS) {
        await mockSignIn(cleanEmail);
        nav('/dashboard');
        return;
      }

      if (mode === 'signin') {
        await loginWithEmail(cleanEmail, password);
        await api.get('/auth/me');
        await qc.invalidateQueries({ queryKey: ['me'] });
        nav('/dashboard');
      } else {
        const data = await signupWithEmail({ name, email: cleanEmail, password });
        if (data?.session) {
          await api.get('/auth/me');
          await qc.invalidateQueries({ queryKey: ['me'] });
          nav('/dashboard');
        } else {
          setNotice('Account created! Please check your email inbox to verify your account, then sign in.');
          setMode('signin');
          setPassword('');
        }
      }
    } catch (error) {
      setLoginError(error.message || 'Authentication failed. Please try again.');
      if (error.status === 403) {
        await supabase.auth.signOut().catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="campus-bg flex min-h-screen flex-col">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-4">
        <Logo />
        <Link to="/" className="flex items-center gap-2 text-sm font-semibold text-white">
          <Home className="h-4 w-4" />
          Back to Home
        </Link>
      </div>
      <div className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 px-4 pb-8 lg:grid-cols-[1.2fr_1fr]">
        <section className="text-white">
          <h1 className="text-5xl font-extrabold leading-[1.05] drop-shadow sm:text-7xl">
            Campus
            <br />
            Lost &amp; <span className="text-brand-400">Found</span>
          </h1>
          <div className="mt-3 h-1 w-64 rounded-full bg-gradient-to-r from-brand-400 to-transparent" />
          <p className="mt-4 text-2xl font-bold">Find. Reclaim. Together.</p>
          <p className="mt-2 max-w-md text-white/90">
            A smart and secure platform to report lost items, find belongings and get them back on campus.
          </p>
          <ul className="mt-6 flex flex-wrap gap-6 text-sm font-semibold">
            {[
              [Search, 'Find Lost Items'],
              [Handshake, 'Report Found Items'],
              [ShieldCheck, 'Verify Ownership'],
            ].map(([I, t]) => (
              <li key={t} className="flex flex-col items-center gap-2">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-brand-700/90">
                  <I className="h-6 w-6" />
                </span>
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-8 hidden font-serif text-2xl italic sm:block">Our Campus. Our Community.</p>
        </section>

        <section className="glass mx-auto w-full max-w-md p-8">
          <div className="grid place-items-center">
            <Logo light={false} />
          </div>
          <h2 className="mt-3 text-center text-3xl font-extrabold">
            {mode === 'signin' ? 'Welcome Back!' : mode === 'signup' ? 'Create Account' : 'Reset Password'}
          </h2>
          <p className="text-center text-sm text-slate-600">
            {mode === 'signin'
              ? 'Sign in to continue to Campus Lost & Found'
              : mode === 'signup'
                ? 'Sign up with Google or your email and password'
                : 'Enter your email to receive a password reset link'}
          </p>

          <div className="mt-5 space-y-4">
            <ErrorNote error={(urlError || loginError) && { message: urlError || loginError }} />
            {notice && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
                {notice}
              </div>
            )}

            {mode !== 'reset' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={google}
                  className="btn w-full rounded-xl border border-slate-200 bg-white py-3 text-base text-ink shadow-sm hover:bg-slate-50 disabled:opacity-60"
                >
                  <GoogleG />
                  {busy ? 'Connecting…' : 'Continue with Google'}
                </button>

                <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <span className="h-px flex-1 bg-slate-300/80" />
                  <span>or with email</span>
                  <span className="h-px flex-1 bg-slate-300/80" />
                </div>

                <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className={`rounded-lg py-1.5 transition ${mode === 'signin' ? 'bg-white text-ink shadow-sm' : 'text-slate-600 hover:text-ink'}`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className={`rounded-lg py-1.5 transition ${mode === 'signup' ? 'bg-white text-ink shadow-sm' : 'text-slate-600 hover:text-ink'}`}
                  >
                    Create Account
                  </button>
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-3" noValidate>
              {mode === 'signup' && (
                <div>
                  <label htmlFor="login-name" className="label">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="login-name"
                      type="text"
                      autoComplete="name"
                      placeholder="Your name"
                      className="input pl-9"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="label">
                  Email (Gmail or any email)
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@gmail.com"
                    className="input pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label htmlFor="login-password" className="text-sm font-semibold text-ink">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs font-semibold text-brand-700 hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="login-password"
                      type="password"
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                      className="input pl-9"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                    />
                  </div>
                </div>
              )}

              <button type="submit" disabled={busy} className="btn-primary w-full py-3 text-base">
                {busy
                  ? 'Please wait…'
                  : mode === 'signin'
                    ? 'Sign In'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Send Reset Link'}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="btn-ghost w-full"
                >
                  Back to Sign In
                </button>
              )}
            </form>

            <p className="text-center text-xs text-slate-600">
              Sign in using any Google account or email and password. Account details are stored securely in Supabase Auth.
            </p>
          </div>
        </section>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 bg-brand-950/80 px-6 py-3 text-sm text-white">
        <div className="flex flex-wrap gap-5">
          <span className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4" />
            University Portal
          </span>
          <a href={`mailto:${ADMIN_CONTACT}`} className="flex items-center gap-2">
            <Headphones className="h-4 w-4" />
            Need Help? Contact Admin
          </a>
        </div>
        <span className="flex items-center gap-2">
          <Building2 className="h-4 w-4" />
          Campus Lost &amp; Found
        </span>
      </footer>
    </div>
  );
}
