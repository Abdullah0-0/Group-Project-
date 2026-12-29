import { useState } from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileSearch, Gift, ClipboardList, Handshake, Star, Bell, User, Headphones, Search, Menu, X, LogOut, Users, Package } from 'lucide-react';
import { Logo } from './ui';
import { useAuth } from '../hooks/useAuth';
import { useUnread } from '../hooks/useNotifications';
import { ADMIN_CONTACT } from '../utils/constants';

const STUDENT_NAV = [
  ['/dashboard', 'Dashboard', LayoutDashboard], ['/report/lost', 'Report Lost Item', FileSearch], ['/report/found', 'Report Found Item', Gift],
  ['/my-reports', 'My Reports', ClipboardList], ['/claims', 'My Claims', Handshake], ['/recommendations', 'Recommendations', Star],
  ['/notifications', 'Notifications', Bell], ['/profile', 'Profile', User],
];
const ADMIN_NAV = [['/admin', 'Admin Dashboard', LayoutDashboard], ['/browse', 'Browse Items', Package], ['/notifications', 'Notifications', Bell], ['/profile', 'Profile', User]];

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const unread = useUnread();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const items = isAdmin ? ADMIN_NAV : [...STUDENT_NAV.slice(0, 1), ...(user.roles.includes('FINDER') ? [['/finder', 'My Found Items', Package]] : []), ...STUDENT_NAV.slice(1)];
  const search = (e) => { e.preventDefault(); nav(`/browse?q=${encodeURIComponent(q)}`); };
  const side = (
    <nav className="flex h-full flex-col rounded-3xl bg-[#0d3b36] p-4 text-white shadow-lg" aria-label="Main">
      <div className="mb-6 flex items-center justify-between px-1"><Logo />
        <button className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X /></button></div>
      <ul className="flex-1 space-y-1">
        {items.map(([to, label, Icon]) => (
          <li key={to}><NavLink to={to} onClick={() => setOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${isActive ? 'bg-[#177e6c] text-white' : 'text-white/85 hover:bg-white/10'}`}>
            <Icon className="h-[18px] w-[18px]" />{label}
            {to === '/notifications' && unread > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold">{unread}</span>}
          </NavLink></li>))}
      </ul>
      <a href={`mailto:${ADMIN_CONTACT}`} className="mt-4 flex items-center gap-3 rounded-2xl bg-white/10 p-3 text-left hover:bg-white/15"><Headphones className="h-6 w-6 text-brand-400" /><span className="text-sm font-bold leading-tight">Need Help?<br /><span className="text-xs font-medium text-white/70">Contact Admin</span></span></a>
    </nav>
  );
  return (
    <div className="campus-soft min-h-screen p-3 lg:p-4">
      <aside className="fixed inset-y-3 left-3 hidden w-60 lg:block">{side}</aside>
      {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)}><aside className="h-full w-72 max-w-[85%] p-3" onClick={(e) => e.stopPropagation()}>{side}</aside></div>}
      <div className="lg:pl-64">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div className="flex flex-1 items-center gap-3">
            <button className="btn-ghost lg:hidden !px-3" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
            <form onSubmit={search} className="flex w-full max-w-md items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm" role="search">
              <input value={q} onChange={(e) => setQ(e.target.value)} className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none" placeholder="Search items, locations..." aria-label="Search items" />
              <button type="submit" className="text-slate-400 hover:text-brand-700" aria-label="Search"><Search className="h-4 w-4" /></button>
            </form>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/notifications" className="relative grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50" aria-label={`Notifications, ${unread} unread`}><Bell className="h-4 w-4" />{unread > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread}</span>}</Link>
            <div className="group relative">
              <button className="flex items-center gap-2 rounded-full px-2 py-1 text-sm font-bold text-slate-900 hover:bg-slate-100" aria-label="Account menu">
                <span className="hidden sm:inline">{user.name}</span>
                <span className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-brand-800 text-xs font-bold text-white">{user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full object-cover" /> : user.name[0]}</span>
              </button>
              <div className="glass invisible absolute right-0 z-30 mt-2 w-44 p-1 group-focus-within:visible group-hover:visible">
                <Link to="/profile" className="block rounded-lg px-3 py-2 text-sm hover:bg-brand-50">Profile</Link>
                <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-brand-50"><LogOut className="h-4 w-4" />Sign out</button>
              </div>
            </div>
          </div>
        </header>
        <main><Outlet /></main>
        <footer className="mt-8 pb-2 text-center text-xs text-slate-600"><Link to="/privacy" className="underline">Privacy Notice</Link> · Admins can read claim message threads.</footer>
      </div>
    </div>
  );
}
