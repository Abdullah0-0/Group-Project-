import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { Home, Search, Star, Info, Mail, Bell, Menu, X } from 'lucide-react';
import { Logo } from './ui';
import { useAuth } from '../hooks/useAuth';
import { useUnread } from '../hooks/useNotifications';
const LINKS = [['/', 'Home', Home], ['/browse', 'Browse', Search], ['/recommendations', 'Recommendations', Star], ['/about', 'About', Info], ['/contact', 'Contact', Mail]];
export default function PublicNav({ dark = true }) {
  const { user } = useAuth();
  const unread = useUnread(!!user);
  const [open, setOpen] = useState(false);
  const text = dark ? 'text-white' : 'text-ink';
  return (
    <header className="relative z-20 mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4">
      <Logo light={dark} />
      <nav aria-label="Primary" className={`${open ? 'flex' : 'hidden'} absolute left-4 right-4 top-20 flex-col gap-1 rounded-2xl bg-brand-900/95 p-3 lg:static lg:flex lg:flex-row lg:bg-transparent lg:p-0`}>
        {LINKS.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => `flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white lg:${dark ? 'text-white' : 'text-ink'} ${isActive ? 'bg-white/15 lg:border-b-2 lg:border-brand-400 lg:rounded-b-none' : 'hover:bg-white/10'}`}><Icon className="h-4 w-4" />{label}</NavLink>))}
      </nav>
      <div className="flex items-center gap-3">
        {user && <Link to="/notifications" className={`relative ${text}`} aria-label={`Notifications, ${unread} unread`}><Bell className="h-5 w-5" />{unread > 0 && <span className="absolute -right-2 -top-2 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread}</span>}</Link>}
        <Link to={user ? (user.roles.includes('ADMIN') ? '/admin' : '/dashboard') : '/login'} className="btn bg-white text-ink shadow hover:bg-slate-100">{user ? 'Dashboard' : <><GoogleG /> Sign In</>}</Link>
        <button className={`lg:hidden ${text}`} onClick={() => setOpen(!open)} aria-label="Toggle menu">{open ? <X /> : <Menu />}</button>
      </div>
    </header>
  );
}
export const GoogleG = () => (<svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.5l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z" /><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>);
