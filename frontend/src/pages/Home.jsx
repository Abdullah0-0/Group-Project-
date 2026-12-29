import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Plus, ArrowRight, LayoutGrid, MapPin, ChevronDown,
  FileSearch, ShieldCheck, PenLine, Handshake, Lock,
} from 'lucide-react';
import PublicNav from '../components/PublicNav';
import { CATEGORIES } from '../utils/constants';
import { groupLocations } from '../utils/campusLocations';
import { useLocations } from '../hooks/useQueries';

const QUICK = [
  ['/report/lost', FileSearch, 'Report lost item', 'List what went missing and get match alerts.'],
  ['/report/found', Plus, 'Report found item', 'Help a fellow student reclaim their belonging.'],
  ['/recommendations', ShieldCheck, 'Match suggestions', 'Compare active lost and found reports.'],
  ['/privacy', Lock, 'Verified handover', 'Admin-reviewed claims keep returns safe.'],
];

const STEPS = [
  [PenLine, 'Report', 'Submit details and a photo of the lost or found item.'],
  [Search, 'Match', 'Our matcher checks category, location, date, and color.'],
  [ShieldCheck, 'Verify', 'An admin reviews ownership answers before approval.'],
  [Handshake, 'Handover', 'Collect your item using the issued handover code.'],
];

export default function Home() {
  const nav = useNavigate();
  const { data: locs = [] } = useLocations();
  const [f, setF] = useState({ q: '', category: '', location: '' });
  const go = (e) => {
    e.preventDefault();
    nav(`/browse?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`);
  };

  return (
    <div className="campus-bg min-h-screen">
      <PublicNav />
      <main>
        <section className="mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 lg:pt-16">
          <div className="max-w-2xl border-l-4 border-accent-400 pl-5">
            <p className="text-sm font-medium text-accent-400">University of Peshawar</p>
            <h1 className="mt-2 font-serif text-4xl font-semibold leading-[1.08] text-white sm:text-6xl">
              Campus Lost &amp; Found
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-white/90 sm:text-lg">
              Report missing belongings, browse items turned in across campus, and verify ownership safely through the admin office.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/browse" className="btn-accent px-5 py-3 shadow-sm">
              <Search className="h-4 w-4" strokeWidth={1.6} />
              Browse found items
              <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
            </Link>
            <Link to="/report/found" className="btn border border-white/50 bg-brand-950/35 px-5 py-3 text-white backdrop-blur-sm hover:bg-brand-950/55">
              <Plus className="h-4 w-4" strokeWidth={1.6} />
              Report an item
            </Link>
          </div>

          <form
            onSubmit={go}
            role="search"
            className="mt-10 flex flex-col gap-2 rounded-2xl border border-white/40 bg-white/95 p-2 shadow-xl backdrop-blur md:flex-row md:items-center"
          >
            <label className="flex flex-1 items-center gap-3 px-3.5">
              <Search className="h-[18px] w-[18px] shrink-0 text-slate-500" strokeWidth={1.6} />
              <span className="sr-only">Search for items</span>
              <input
                value={f.q}
                onChange={(e) => setF({ ...f, q: e.target.value })}
                placeholder="Search by item name (wallet, laptop, keys)"
                className="w-full bg-transparent py-2.5 text-sm text-ink outline-none placeholder:text-slate-400"
              />
            </label>
            <Sel icon={LayoutGrid} label="All categories" value={f.category} onChange={(v) => setF({ ...f, category: v })} options={CATEGORIES} />
            <GroupedLocSel icon={MapPin} label="All campus locations" value={f.location} onChange={(v) => setF({ ...f, location: v })} groups={groupLocations(locs)} />
            <button className="btn-primary px-6 py-2.5">Search</button>
          </form>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {QUICK.map(([to, Icon, t, d]) => (
              <Link
                key={t}
                to={to}
                className="flex items-start gap-3 rounded-2xl border border-white/60 bg-white/90 p-4 shadow-sm backdrop-blur-md transition-colors hover:bg-white"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700">
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{t}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">{d}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-10 sm:px-6">
          <div className="rounded-2xl border border-white/70 bg-white/95 p-6 shadow-xl sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="border-l-4 border-accent-500 pl-3.5">
                <h2 className="font-serif text-2xl font-semibold text-ink">How it works</h2>
                <p className="mt-1 text-sm text-slate-600">Four straightforward steps from report to safe return.</p>
              </div>
              <Link to="/about" className="btn-ghost">
                Learn more
                <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
              </Link>
            </div>
            <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([Icon, t, d], i) => (
                <li key={t} className="flex flex-col gap-2 rounded-xl border border-ink/10 bg-brand-50/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="grid h-10 w-10 place-items-center rounded-lg bg-brand-700 text-white">
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
                    </span>
                    <span className="text-xs font-medium tabular-nums text-slate-500">0{i + 1}</span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-ink">{t}</h3>
                  <p className="text-xs leading-relaxed text-slate-600">{d}</p>
                </li>
              ))}
            </ol>
          </div>
          <p className="mt-5 text-center text-xs text-white/85">
            University of Peshawar · <Link to="/privacy" className="underline hover:text-white">Privacy notice</Link>
          </p>
        </section>
      </main>
    </div>
  );
}

function Sel({ icon: Icon, label, value, onChange, options }) {
  return (
    <label className="relative flex items-center gap-2 border-ink/10 px-3.5 md:border-l">
      <Icon className="h-4 w-4 shrink-0 text-slate-500" strokeWidth={1.6} />
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full appearance-none bg-transparent py-2.5 pr-6 text-sm font-medium text-ink outline-none md:min-w-[140px]"
      >
        <option value="">{label}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-slate-500" strokeWidth={1.6} />
    </label>
  );
}

function GroupedLocSel({ icon: Icon, label, value, onChange, groups }) {
  return (
    <label className="relative flex items-center gap-2 border-ink/10 px-3.5 md:border-l">
      <Icon className="h-4 w-4 shrink-0 text-slate-500" strokeWidth={1.6} />
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full max-w-[240px] appearance-none bg-transparent py-2.5 pr-6 text-sm font-medium text-ink outline-none md:min-w-[180px]"
      >
        <option value="">{label}</option>
        {groups.map(([zone, items]) => (
          <optgroup key={zone} label={zone}>
            {items.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
          </optgroup>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-slate-500" strokeWidth={1.6} />
    </label>
  );
}
