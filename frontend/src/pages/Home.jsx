import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Plus, ArrowRight, LayoutGrid, MapPin, ChevronDown, ShoppingBag, ShieldCheck, ShieldHalf, PenLine, Handshake, Lock } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import { CATEGORIES } from '../utils/constants';
import { useLocations } from '../hooks/useQueries';

const QUICK = [
  ['/report/lost', ShoppingBag, 'Report Lost Item', 'Tell us what you lost.'], ['/report/found', Search, 'Report Found Item', 'Help others find their belongings.'],
  ['/recommendations', ShieldCheck, 'Smart Recommendations', 'Get relevant matches.'], ['/privacy', Lock, 'Safe & Secure', 'Your data is protected.'],
];
const STEPS = [[PenLine, 'Report', 'List your lost or found item.'], [Search, 'Find Matches', 'Discover relevant items.'], [ShieldCheck, 'Verify Ownership', 'Complete our verification process.'], [Handshake, 'Get It Back', 'Safely receive your item.']];

export default function Home() {
  const nav = useNavigate();
  const { data: locs = [] } = useLocations();
  const [f, setF] = useState({ q: '', category: '', location: '' });
  const go = (e) => { e.preventDefault(); nav(`/browse?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`); };
  return (
    <div className="campus-bg min-h-screen">
      <div className="border-b border-white/15 bg-slate-900/35 backdrop-blur-sm">
        <PublicNav />
      </div>
      <section className="mx-auto max-w-7xl px-4 pb-10 pt-8 lg:pt-14">
        <div className="border-l-4 border-brand-400 pl-5">
          <h1 className="text-5xl font-extrabold leading-[1.05] text-white drop-shadow sm:text-7xl">Campus<br />Lost &amp; <span className="text-brand-400">Found</span></h1>
          <p className="mt-4 max-w-md text-xl text-white/95 drop-shadow-sm">Find your lost items or help someone reclaim theirs.</p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/browse" className="btn-primary !rounded-full !bg-brand-600 px-6 py-3 shadow-lg hover:!bg-brand-500"><Search className="h-4 w-4" />Browse Items<ArrowRight className="h-4 w-4" /></Link>
          <Link to="/report/found" className="btn !rounded-full border border-white/80 bg-slate-900/25 px-6 py-3 text-white backdrop-blur-sm hover:bg-white/15"><Plus className="h-4 w-4" />Report Item</Link>
        </div>
        <form onSubmit={go} role="search" className="mt-10 flex flex-col gap-2 rounded-3xl bg-white/90 p-2 shadow-xl backdrop-blur md:flex-row md:items-center md:rounded-full">
          <label className="flex flex-1 items-center gap-3 px-4"><Search className="h-5 w-5 shrink-0" /><span className="sr-only">Search for items</span>
            <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Search for items... (e.g. wallet, laptop, keys)" className="w-full bg-transparent py-3 text-sm outline-none" /></label>
          <Sel icon={LayoutGrid} label="All Categories" value={f.category} onChange={(v) => setF({ ...f, category: v })} options={CATEGORIES} />
          <Sel icon={MapPin} label="All Locations" value={f.location} onChange={(v) => setF({ ...f, location: v })} options={locs.map((l) => [l.id, l.name])} />
          <button className="btn-primary !rounded-full !bg-brand-600 px-8 py-3"><Search className="h-4 w-4" />Search</button>
        </form>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK.map(([to, Icon, t, d]) => (
            <Link key={t} to={to} className="glass flex items-center gap-3 p-4 transition hover:bg-white">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700"><Icon className="h-6 w-6" /></span>
              <span className="flex-1"><b className="block text-sm">{t}</b><span className="text-xs text-slate-600">{d}</span></span>
              <ArrowRight className="h-5 w-5 rounded-full border border-slate-300 p-1" /></Link>))}
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 pb-8">
        <div className="rounded-3xl bg-white/95 p-6 shadow-xl">
          <div className="flex items-start justify-between gap-4">
            <div className="border-l-4 border-brand-400 pl-3"><h2 className="text-2xl font-extrabold">How It Works?</h2><p className="text-sm text-slate-600">A simple process to help you find or return lost items.</p></div>
            <Link to="/about" className="btn-ghost !rounded-full">Learn More<ArrowRight className="h-4 w-4" /></Link>
          </div>
          <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([Icon, t, d], i) => (
              <li key={t} className="relative flex flex-col items-center text-center">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-brand-100 text-brand-700"><Icon className="h-7 w-7" /></span>
                {i < STEPS.length - 1 && (
                  <ArrowRight aria-hidden className="absolute -right-5 top-6 hidden h-4 w-4 text-brand-400 lg:block" />
                )}
                <b className="mt-2">{i + 1}. {t}</b>
                <span className="text-sm text-slate-600">{d}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="mt-4 text-center text-xs text-white"><Link to="/privacy" className="underline">Privacy Notice</Link></p>
      </section>
    </div>
  );
}
function Sel({ icon: Icon, label, value, onChange, options }) {
  return (
    <label className="relative flex items-center gap-2 border-slate-200 px-4 md:border-l"><Icon className="h-4 w-4 shrink-0" /><span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full appearance-none bg-transparent py-3 pr-6 text-sm font-semibold outline-none"><option value="">{label}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4" /></label>
  );
}
