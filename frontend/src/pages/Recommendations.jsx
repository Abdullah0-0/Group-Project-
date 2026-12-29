import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, ChevronDown, CheckCircle2, ShieldCheck, Star } from 'lucide-react';
import { api } from '../services/api';
import { ItemThumb, ScoreBadge, Skeleton, Empty, ErrorNote } from '../components/ui';
import { CATEGORIES, SCORE_FACTORS } from '../utils/constants';
import { groupLocations } from '../utils/campusLocations';
import { useLocations } from '../hooks/useQueries';
import { timeAgo } from '../utils/format';

export default function Recommendations() {
  const { data = [], isLoading, error } = useQuery({
    queryKey: ['recommendations'],
    queryFn: () => api.get('/recommendations'),
    refetchInterval: 60_000,
  });
  const { data: locs = [] } = useLocations();
  const [f, setF] = useState({ category: '', location: '', sort: 'relevance' });
  const rows = useMemo(() =>
    data
      .filter((r) => (!f.category || r.category === f.category) && (!f.location || r.location === f.location))
      .sort((a, b) => (f.sort === 'recent' ? new Date(b.found_at) - new Date(a.found_at) : b.score - a.score)),
    [data, f]
  );

  const sel = (key, label, opts) => (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select
        value={f[key]}
        onChange={(e) => setF({ ...f, [key]: e.target.value })}
        className="glass appearance-none py-2 pl-3.5 pr-9 text-sm font-medium text-ink outline-none"
      >
        <option value="">{label}</option>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-500" strokeWidth={1.6} />
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-ink">Match suggestions</h1>
          <p className="mt-1 text-sm text-slate-600">Matches against your active lost reports scoring 30% or higher.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sel('category', 'All categories', CATEGORIES)}
          <label className="relative">
            <span className="sr-only">All locations</span>
            <select
              value={f.location}
              onChange={(e) => setF({ ...f, location: e.target.value })}
              className="glass max-w-[240px] appearance-none py-2 pl-3.5 pr-9 text-sm font-medium text-ink outline-none"
            >
              <option value="">All campus locations</option>
              {groupLocations(locs).map(([zone, items]) => (
                <optgroup key={zone} label={zone}>
                  {items.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                </optgroup>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-500" strokeWidth={1.6} />
          </label>
          <label className="relative">
            <span className="sr-only">Sort</span>
            <select
              value={f.sort}
              onChange={(e) => setF({ ...f, sort: e.target.value })}
              className="glass appearance-none py-2 pl-3.5 pr-9 text-sm font-medium text-ink outline-none"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="recent">Sort: Most recent</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-500" strokeWidth={1.6} />
          </label>
        </div>
      </div>

      <ErrorNote error={error} />

      <div className="grid gap-4 xl:grid-cols-[1fr_280px]">
        <div className="space-y-3">
          {isLoading ? [0, 1].map((i) => <Skeleton key={i} className="h-40" />) : !rows.length ? (
            <Empty
              icon={Star}
              title="No matches"
              text="Clear a filter or report a lost item so new found reports can be matched."
              action={<Link to="/report/lost" className="btn-primary">Report lost item</Link>}
            />
          ) : rows.map((r) => (
            <article key={r.id} className="glass flex flex-col gap-4 p-4 sm:flex-row">
              <ItemThumb category={r.category} url={r.photo_url} className="h-28 w-full sm:w-32" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-ink">{r.name}</h2>
                  <ScoreBadge score={r.score} />
                </div>
                <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
                  <MapPin className="h-4 w-4" strokeWidth={1.5} />Found at {r.location} · {timeAgo(r.found_at)}
                </p>
                <ul className="mt-2.5 flex flex-wrap gap-1.5">
                  {r.explanation.map((e) => (
                    <li key={e} className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-medium text-brand-800">{e}</li>
                  ))}
                </ul>
              </div>
              <div className="flex gap-2 sm:flex-col sm:justify-end">
                <Link to={`/browse?q=${encodeURIComponent(r.name)}`} className="btn-ghost text-xs">View details</Link>
                <Link to={`/claims/new/${r.foundItemId}`} className="btn-dark text-xs">Claim item</Link>
              </div>
            </article>
          ))}
        </div>

        <aside className="space-y-4">
          <div className="glass p-5">
            <h2 className="text-sm font-semibold text-ink">Score breakdown</h2>
            <ul className="mt-3 space-y-2">
              {SCORE_FACTORS.map(([n, w]) => (
                <li key={n} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 text-slate-700">
                    <CheckCircle2 className="h-4 w-4 text-brand-700" strokeWidth={1.5} />
                    {n}
                  </span>
                  <span className="text-xs font-medium tabular-nums text-slate-500">{w}%</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="glass p-5 text-center">
            <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-accent-100 text-accent-700">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.5} />
            </span>
            <p className="mt-2 text-sm font-semibold text-ink">Ownership checks</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">Only claim items that belong to you. Every claim is reviewed by a campus admin before handover.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
