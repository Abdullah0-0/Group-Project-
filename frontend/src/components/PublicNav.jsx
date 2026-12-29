import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { Bell, Menu, X } from 'lucide-react';
import { Logo } from './ui';
import { useAuth } from '../hooks/useAuth';
import { useUnread } from '../hooks/useNotifications';

const LINKS = [
  ['/', 'Home'],
  ['/browse', 'Browse'],
  ['/recommendations', 'Matches'],
  ['/about', 'About'],
  ['/contact', 'Contact'],
];

export default function PublicNav({ dark = true }) {
  const { user } = useAuth();
  const unread = useUnread(!!user);
  const [open, setOpen] = useState(false);
  const text = dark ? 'text-white' : 'text-ink';

  return (
    <header className="relative z-20 mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
      <Logo light={dark} />
      <nav
        aria-label="Primary"
        className={`${open ? 'flex' : 'hidden'} absolute left-4 right-4 top-20 flex-col gap-1 rounded-2xl border border-white/15 bg-brand-900/95 p-3 shadow-xl backdrop-blur-md lg:static lg:flex lg:flex-row lg:items-center lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none`}
      >
        {LINKS.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={() => setOpen(false)}
            className={({ isActive }) => {
              const base = 'rounded-lg px-3.5 py-2 text-sm font-medium transition-colors';
              if (dark) {
                return `${base} ${isActive ? 'bg-white/15 text-white' : 'text-white/85 hover:bg-white/10 hover:text-white'}`;
              }
              return `${base} text-white lg:text-ink ${isActive ? 'bg-white/15 lg:bg-brand-100 lg:text-brand-800' : 'hover:bg-white/10 lg:hover:bg-brand-100/60'}`;
            }}
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="flex items-center gap-3">
        {user && (
          <Link to="/notifications" className={`relative p-1.5 ${text}`} aria-label={`Notifications, ${unread} unread`}>
            <Bell className="h-[18px] w-[18px]" strokeWidth={1.6} />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent-600 px-1 text-[10px] font-semibold text-white tabular-nums">
                {unread}
              </span>
            )}
          </Link>
        )}
        <Link
          to={user ? (user.roles.includes('ADMIN') ? '/admin' : '/dashboard') : '/login'}
          className={dark ? 'btn bg-white text-brand-900 shadow-sm hover:bg-brand-50' : 'btn-primary'}
        >
          {user ? 'Dashboard' : 'Sign in'}
        </Link>
        <button className={`rounded-lg p-1.5 lg:hidden ${text}`} onClick={() => setOpen(!open)} aria-label="Toggle menu">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
    </header>
  );
}

export const GoogleG = () => (
  <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.5l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z" />
    <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);
