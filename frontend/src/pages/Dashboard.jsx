import { Link } from 'react-router-dom';
import { ClipboardList, Gift, Handshake, Star, MapPin, TriangleAlert, ArrowRight, Clock } from 'lucide-react';
import { StatCard, Skeleton, Empty, ErrorNote, ItemThumb, ScoreBadge } from '../components/ui';
import { useDashboard } from '../hooks/useQueries';
import { useAuth } from '../hooks/useAuth';
import { timeAgo, daysLeft, fmtDate } from '../utils/format';

export default function Dashboard() {
  const { user } = useAuth();
  const { data: d, isLoading, error } = useDashboard('student');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold text-ink">Overview</h1>
        <p className="mt-1 text-sm text-slate-600">Signed in as {user.name}</p>
      </div>
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {isLoading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />) : (
          <>
            <StatCard to="/my-reports" icon={ClipboardList} tone="bg-brand-100 text-brand-700" value={d.lostReports} label="Lost reports" />
            <StatCard to="/my-reports" icon={Gift} tone="bg-emerald-50 text-emerald-700" value={d.foundReports} label="Found reports" />
            <StatCard to="/claims" icon={Handshake} tone="bg-accent-100 text-accent-700" value={d.activeClaims} label="Active claims" />
            <StatCard to="/recommendations" icon={Star} tone="bg-brand-100 text-brand-700" value={d.recommendationsCount} label="Match suggestions" />
          </>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
        <section className="glass p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Recommended matches</h2>
            <Link to="/recommendations" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
              View all <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
            </Link>
          </div>
          {isLoading ? <Skeleton className="h-40" /> : !d.recommendations.length ? (
            <Empty
              icon={Star}
              title="No matches yet"
              text="Report a lost item and new found reports are compared automatically."
              action={<Link to="/report/lost" className="btn-primary">Report lost item</Link>}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {d.recommendations.map((r) => (
                <article key={r.id} className="rounded-xl border border-ink/10 bg-white p-3.5">
                  <div className="flex gap-3">
                    <ItemThumb category={r.category} url={r.photo_url} className="h-16 w-16" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{r.name}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600"><MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />{r.location}</p>
                      <p className="mt-0.5 text-xs text-slate-500">Found {timeAgo(r.found_at)}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <ScoreBadge score={r.score} />
                    <Link to="/recommendations" className="btn-dark !px-3 !py-1.5 text-xs">View details</Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="glass p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Custody deadlines</h2>
            <Link to="/finder" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
              View all <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
            </Link>
          </div>
          {isLoading ? <Skeleton className="h-40" /> : !d.deadlines.length ? (
            <Empty icon={Clock} title="No deadlines" text="Items you report as found show a 7-day transfer countdown here." />
          ) : (
            <div className="space-y-2.5">
              <p className="flex items-center gap-2 text-xs font-medium text-accent-700">
                <TriangleAlert className="h-4 w-4" strokeWidth={1.6} />
                {d.deadlines.length} {d.deadlines.length === 1 ? 'item awaiting' : 'items awaiting'} custody transfer
              </p>
              {d.deadlines.map((x) => (
                <div key={x.id} className="flex items-center gap-3 rounded-xl border border-accent-500/20 bg-accent-50 p-3">
                  <ItemThumb category={x.category} url={x.photo_url} className="h-12 w-12" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{x.name}</p>
                    <p className="text-xs text-slate-600">Found {fmtDate(x.found_on)}</p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-accent-700">
                    {daysLeft(x.custody_deadline)}d left
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="glass p-5">
        <h2 className="mb-4 text-base font-semibold text-ink">Recent found listings</h2>
        {isLoading ? <Skeleton className="h-24" /> : !d.recentListings.length ? (
          <Empty title="No recent listings" text="Newly submitted found items appear here." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {d.recentListings.map((i) => (
              <li key={i.id}>
                <Link to={`/browse?q=${encodeURIComponent(i.name)}`} className="flex items-center gap-3 rounded-xl border border-ink/10 bg-white p-2.5 transition-colors hover:border-brand-700/25">
                  <ItemThumb category={i.category} url={i.photo_url} className="h-12 w-12" />
                  <span className="min-w-0 text-sm">
                    <span className="block truncate font-semibold text-ink">{i.name}</span>
                    <span className="block truncate text-xs text-slate-600">{i.location} · {timeAgo(i.found_at)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
