import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Lightbulb, MapPin, ChevronDown, CheckCircle2, ShieldCheck, Star } from 'lucide-react';
import { api } from '../services/api';
import { ItemThumb, ScoreBadge, Skeleton, Empty, ErrorNote } from '../components/ui';
import { CATEGORIES, SCORE_FACTORS } from '../utils/constants';
import { useLocations } from '../hooks/useQueries';
import { timeAgo } from '../utils/format';

export default function Recommendations() {
  const { data = [], isLoading, error } = useQuery({ queryKey: ['recommendations'], queryFn: () => api.get('/recommendations'), refetchInterval: 60_000 });
  const { data: locs = [] } = useLocations();
  const [f, setF] = useState({ category: '', location: '', sort: 'relevance' });
  const rows = useMemo(() => data.filter((r) => (!f.category || r.category === f.category) && (!f.location || r.location === f.location))
    .sort((a, b) => f.sort === 'recent' ? new Date(b.found_at) - new Date(a.found_at) : b.score - a.score), [data, f]);
  const sel = (key, label, opts) => (
    <label className="relative"><span className="sr-only">{label}</span>
      <select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} className="glass appearance-none py-2.5 pl-4 pr-9 text-sm font-semibold outline-none"><option value="">{label}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4" /></label>);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">{sel('category', 'All Categories', CATEGORIES)}{sel('location', 'All Locations', locs.map((l) => [l.name, l.name]))}
        <label className="relative"><span className="sr-only">Sort</span><select value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })} className="glass appearance-none py-2.5 pl-4 pr-9 text-sm font-semibold outline-none"><option value="relevance">Sort by: Relevance</option><option value="recent">Sort by: Most recent</option></select><ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4" /></label></div>
      <h1 className="flex items-center gap-2 text-3xl font-extrabold"><Lightbulb className="h-8 w-8 text-amber-400" />Smart Recommendations</h1>
      <p className="-mt-2 text-sm text-slate-600">Matches against your active lost reports (score 30% or higher).</p>
      <ErrorNote error={error} />
      <div className="grid gap-4 xl:grid-cols-[1fr_260px]">
        <div className="space-y-3">
          {isLoading ? [0, 1].map((i) => <Skeleton key={i} className="h-40" />) : !rows.length ? <Empty icon={Star} title="No matches" text="Nothing matches your filters. Clear a filter, or report what you lost so we can search." action={<Link to="/report/lost" className="btn-primary">Report lost item</Link>} /> :
            rows.map((r) => (
              <article key={r.id} className="glass flex flex-col gap-4 p-4 sm:flex-row">
                <ItemThumb category={r.category} className="h-32 w-full sm:w-36" />
                <div className="flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-extrabold">{r.name}</h2><ScoreBadge score={r.score} /></div>
                  <p className="mt-1 flex items-center gap-1 text-sm text-slate-600"><MapPin className="h-4 w-4" />Found in: {r.location}</p><p className="text-sm text-slate-500">Found {timeAgo(r.found_at)}</p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">{r.explanation.map((e) => <li key={e} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-800">{e}</li>)}</ul></div>
                <div className="flex gap-2 sm:flex-col sm:justify-end"><Link to={`/browse?q=${encodeURIComponent(r.name)}`} className="btn-ghost">View Details</Link><Link to={`/claims/new/${r.foundItemId}`} className="btn-dark">Claim Item</Link></div>
              </article>))}
        </div>
        <aside className="space-y-3">
          <div className="glass p-4"><h2 className="font-extrabold">Match Score Factors</h2><ul className="mt-2 space-y-2">{SCORE_FACTORS.map(([n, w]) => <li key={n} className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-600" />{n} ({w}%)</li>)}</ul></div>
          <div className="glass grid place-items-center gap-1 p-4 text-center"><ShieldCheck className="h-9 w-9 text-emerald-700" /><b className="text-emerald-800">Stay Safe!</b><p className="text-sm">Only claim items that truly belong to you. Claims are reviewed by an admin.</p></div>
        </aside>
      </div>
    </div>
  );
}
