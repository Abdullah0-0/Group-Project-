import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Fuse from 'fuse.js';
import { Search, MapPin } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import LocationPicker from '../components/LocationPicker';
import { api } from '../services/api';
import { ItemThumb, Skeleton, Empty, ErrorNote } from '../components/ui';
import { CATEGORIES, CATEGORY_LABEL } from '../utils/constants';
import { CAMPUS_ZONES, ZONE_SHORT_LABEL } from '../utils/campusLocations';
import { useLocations } from '../hooks/useQueries';
import { timeAgo } from '../utils/format';

export default function Browse() {
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const category = sp.get('category') || '';
  const location = sp.get('location') || '';
  const zone = sp.get('zone') || '';
  const { data: locs = [] } = useLocations();

  const queryParams = new URLSearchParams(
    Object.entries({ category, location, zone }).filter(([, v]) => v)
  ).toString();

  const { data = [], isLoading, error } = useQuery({
    queryKey: ['search', category, location, zone],
    queryFn: () => api.get(`/search${queryParams ? `?${queryParams}` : ''}`),
  });

  const fuse = useMemo(
    () => new Fuse(data, { keys: ['name', 'public_description', 'category', 'location', 'zone'], threshold: 0.38 }),
    [data]
  );
  const rows = q.trim() ? fuse.search(q).map((r) => r.item) : data;

  const set = (k, v) => {
    const n = new URLSearchParams(sp);
    v ? n.set(k, v) : n.delete(k);
    if (k === 'zone') n.delete('location');
    if (k === 'location' && v) n.delete('zone');
    setSp(n, { replace: true });
  };

  return (
    <div className="campus-soft min-h-screen">
      <PublicNav dark={false} />
      <main className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-ink">Browse found items</h1>
            <p className="mt-1 text-sm text-slate-600">
              Search items turned in across UoP, KMC, KCD, Islamia College, UET, Agriculture University, and BRT stations.
            </p>
          </div>
          <Link to="/report/found" className="btn-primary text-xs">Report found item</Link>
        </div>

        {/* Quick campus zone chips */}
        <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => set('zone', '')}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              !zone && !location ? 'bg-brand-700 text-white' : 'border border-ink/10 bg-white text-slate-700 hover:bg-brand-50'
            }`}
          >
            All campus
          </button>
          {CAMPUS_ZONES.map((z) => (
            <button
              type="button"
              key={z}
              onClick={() => set('zone', zone === z ? '' : z)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                zone === z ? 'bg-brand-700 text-white' : 'border border-ink/10 bg-white text-slate-700 hover:bg-brand-50'
              }`}
            >
              {ZONE_SHORT_LABEL[z]}
            </button>
          ))}
        </div>

        <form role="search" onSubmit={(e) => e.preventDefault()} className="glass mt-3 grid gap-2 p-2.5 md:grid-cols-[1.2fr_190px_1.1fr]">
          <label className="flex items-center gap-2.5 rounded-xl border border-ink/15 bg-white px-3">
            <Search className="h-4 w-4 shrink-0 text-slate-500" strokeWidth={1.6} />
            <span className="sr-only">Search</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by item name, color, or spot"
              className="w-full bg-transparent py-2.5 text-sm text-ink outline-none placeholder:text-slate-400"
            />
          </label>
          <select aria-label="Category" value={category} onChange={(e) => set('category', e.target.value)} className="input">
            <option value="">All categories</option>
            {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <LocationPicker
            locations={locs}
            value={location}
            valueKey="name"
            onChange={(v) => set('location', v)}
            placeholder="All campus locations"
            showPopular={false}
          />
        </form>

        <div className="mt-4"><ErrorNote error={error} /></div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-32" />) : !rows.length ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <Empty
                title="No items found"
                text="Try another search term or switch campus zone. You can also report what you lost for automatic matching."
                action={<Link to="/report/lost" className="btn-primary">Report lost item</Link>}
              />
            </div>
          ) : rows.map((i) => (
            <article key={i.id} className="glass flex gap-3.5 p-4">
              <ItemThumb category={i.category} url={i.photo_url} className="h-24 w-24" />
              <div className="flex min-w-0 flex-1 flex-col">
                <h2 className="truncate text-sm font-semibold text-ink">{i.name}</h2>
                <p className="text-xs font-medium text-brand-700">{CATEGORY_LABEL[i.category]}</p>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">{i.public_description}</p>
                <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                  <p className="flex min-w-0 items-center gap-1 truncate text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                    <span className="truncate">{i.location} · {timeAgo(i.found_at)}</span>
                  </p>
                  <Link to={`/claims/new/${i.id}`} className="btn-dark !px-3 !py-1.5 text-xs">Claim</Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
