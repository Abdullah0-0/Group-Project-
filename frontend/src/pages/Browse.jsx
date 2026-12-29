import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Fuse from 'fuse.js';
import { Search, MapPin } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import { api } from '../services/api';
import { ItemThumb, Skeleton, Empty, ErrorNote } from '../components/ui';
import { CATEGORIES, CATEGORY_LABEL } from '../utils/constants';
import { useLocations } from '../hooks/useQueries';
import { timeAgo } from '../utils/format';

// Public fields only. private_details never reaches the client (enforced by the API).
export default function Browse() {
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const category = sp.get('category') || '', location = sp.get('location') || '';
  const { data: locs = [] } = useLocations();
  const { data = [], isLoading, error } = useQuery({ queryKey: ['search', category, location], queryFn: () => api.get(`/search?${new URLSearchParams({ category, location })}`) });
  const fuse = useMemo(() => new Fuse(data, { keys: ['name', 'public_description', 'category', 'location'], threshold: 0.38 }), [data]);
  const rows = q.trim() ? fuse.search(q).map((r) => r.item) : data;
  const set = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };
  return (
    <div className="campus-soft min-h-screen">
      <PublicNav dark={false} />
      <main className="mx-auto max-w-7xl px-4 pb-10">
        <h1 className="text-3xl font-extrabold">Browse found items</h1>
        <form role="search" onSubmit={(e) => e.preventDefault()} className="glass mt-4 flex flex-col gap-2 p-2 md:flex-row">
          <label className="flex flex-1 items-center gap-2 px-3"><Search className="h-5 w-5" /><span className="sr-only">Search</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, color or description" className="w-full bg-transparent py-2 text-sm outline-none" /></label>
          <select aria-label="Category" value={category} onChange={(e) => set('category', e.target.value)} className="input md:w-48"><option value="">All categories</option>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select aria-label="Location" value={location} onChange={(e) => set('location', e.target.value)} className="input md:w-48"><option value="">All locations</option>{locs.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}</select>
        </form>
        <ErrorNote error={error} />
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-32" />) : !rows.length ? <div className="sm:col-span-2 lg:col-span-3"><Empty title="No items found" text="Try a different word or remove a filter. You can also report what you lost and get matches automatically." action={<Link to="/report/lost" className="btn-primary">Report lost item</Link>} /></div> :
            rows.map((i) => (
              <article key={i.id} className="glass flex gap-3 p-3"><ItemThumb category={i.category} url={i.photo_url} className="h-24 w-24" />
                <div className="flex min-w-0 flex-1 flex-col"><b>{i.name}</b><p className="text-xs font-semibold text-brand-700">{CATEGORY_LABEL[i.category]}</p><p className="mt-1 line-clamp-2 text-sm text-slate-600">{i.public_description}</p>
                  <p className="mt-auto flex items-center gap-1 pt-2 text-xs text-slate-500"><MapPin className="h-3 w-3" />{i.location} · {timeAgo(i.found_at)}</p></div>
                <Link to={`/claims/new/${i.id}`} className="btn-dark self-end !px-3 !py-1.5">Claim</Link></article>))}
        </div>
      </main>
    </div>
  );
}
