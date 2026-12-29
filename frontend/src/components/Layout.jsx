import { useState } from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, FileSearch, Gift, ClipboardList, Handshake, Star,
  Bell, User, Headphones, Search, Menu, X, LogOut, Package,
} from 'lucide-react';
import { Logo } from './ui';
import { useAuth } from '../hooks/useAuth';
import { useUnread } from '../hooks/useNotifications';
import { ADMIN_CONTACT } from '../utils/constants';

const STUDENT_NAV = [
  ['/dashboard', 'Dashboard', LayoutDashboard],
  ['/report/lost', 'Report lost', FileSearch],
  ['/report/found', 'Report found', Gift],
  ['/my-reports', 'My reports', ClipboardList],
  ['/claims', 'My claims', Handshake],
  ['/recommendations', 'Matches', Star],
  ['/notifications', 'Notifications', Bell],
  ['/profile', 'Profile', User],
];

const ADMIN_NAV = [
  ['/admin', 'Admin dashboard', LayoutDashboard],
  ['/browse', 'Browse items', Package],
  ['/notifications', 'Notifications', Bell],
  ['/profile', 'Profile', User],
];

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const unread = useUnread();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const items = isAdmin
    ? ADMIN_NAV
    : [
        ...STUDENT_NAV.slice(0, 1),
        ...(user.roles.includes('FINDER') ? [['/finder', 'My found items', Package]] : []),
        ...STUDENT_NAV.slice(1),
      ];
  const search = (e) => {
    e.preventDefault();
    nav(`/browse?q=${encodeURIComponent(q)}`);
  };

  const side = (
    <nav className="flex h-full flex-col rounded-2xl bg-brand-900 p-4 text-white shadow-xl" aria-label="Main">
      <div className="mb-6 flex items-center justify-between px-1">
        <Logo />
        <button className="rounded-lg p-1 text-white/80 hover:text-white lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="mb-3 h-px bg-white/10" />
      <ul className="flex-1 space-y-1">
        {items.map(([to, label, Icon]) => (
          <li key={to}>
            <NavLink
              to={to}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive ? 'bg-brand-700 text-white ring-1 ring-white/15' : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
              <span className="truncate">{label}</span>
              {to === '/notifications' && unread > 0 && (
                <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-accent-500 px-1.5 text-[11px] font-semibold tabular-nums text-white">
                  {unread}
                </span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <a
        href={`mailto:${ADMIN_CONTACT}`}
        className="mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3 text-left transition-colors hover:bg-white/10"
      >
        <Headphones className="h-5 w-5 shrink-0 text-accent-400" strokeWidth={1.5} />
        <span className="text-xs leading-tight">
          <span className="block font-semibold text-white">Need help?</span>
          <span className="text-white/70">Contact admin office</span>
        </span>
      </a>
    </nav>
  );

  return (
    <div className="campus-soft min-h-screen p-3 lg:p-4">
      <aside className="fixed inset-y-4 left-4 hidden w-60 lg:block">{side}</aside>
      {open && (
        <div className="fixed inset-0 z-40 bg-brand-950/50 backdrop-blur-xs lg:hidden" onClick={() => setOpen(false)}>
          <aside className="h-full w-72 max-w-[85%] p-3" onClick={(e) => e.stopPropagation()}>{side}</aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="mb-5 flex items-center gap-3">
          <button className="btn-ghost !px-3 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" strokeWidth={1.6} />
          </button>
          <form onSubmit={search} className="glass mx-auto flex max-w-xl flex-1 items-center gap-2 px-3.5 py-2" role="search">
            <Search className="h-4 w-4 shrink-0 text-slate-500" strokeWidth={1.6} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-slate-400"
              placeholder="Search items"
              aria-label="Search items"
            />
          </form>
          <Link
            to="/notifications"
            className="glass relative grid h-10 w-10 place-items-center text-ink transition-colors hover:bg-white"
            aria-label={`Notifications, ${unread} unread`}
          >
            <Bell className="h-[18px] w-[18px]" strokeWidth={1.5} />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent-600 px-1 text-[10px] font-semibold tabular-nums text-white">
                {unread}
              </span>
            )}
          </Link>
          <div className="group relative">
            <button
              className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-brand-700 text-sm font-semibold text-white ring-1 ring-ink/10"
              aria-label="Account menu"
            >
              {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full object-cover" /> : user.name[0]?.toUpperCase()}
            </button>
            <div className="glass invisible absolute right-0 z-30 mt-2 w-48 p-1.5 opacity-0 transition-[opacity,visibility] duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
              <div className="border-b border-ink/10 px-3 py-2">
                <p className="truncate text-xs font-semibold text-ink">{user.name}</p>
                <p className="truncate text-[11px] text-slate-500">{user.email}</p>
              </div>
              <Link to="/profile" className="mt-1 block rounded-lg px-3 py-2 text-sm text-ink hover:bg-brand-50">Profile</Link>
              <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-brand-50">
                <LogOut className="h-4 w-4 text-slate-500" strokeWidth={1.5} />
                Sign out
              </button>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1440px]">
          <Outlet />
        </main>
        <footer className="mt-10 pb-2 text-center text-xs text-slate-600">
          University of Peshawar · <Link to="/privacy" className="underline hover:text-brand-700">Privacy notice</Link>
        </footer>
      </div>
    </div>
  );
}
