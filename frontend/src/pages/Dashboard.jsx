import { Link } from 'react-router-dom';
import { MapPin, Clock, TriangleAlert } from 'lucide-react';
import { Skeleton, ErrorNote, ScoreBadge } from '../components/ui';
import { useDashboard } from '../hooks/useQueries';
import { useAuth } from '../hooks/useAuth';
import { timeAgo, daysLeft } from '../utils/format';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data: d, isLoading, error } = useDashboard('student');
  const firstName = (user?.name || 'there').trim().split(/\s+/)[0];

  return (
    <div className="space-y-4">
      <ErrorNote error={error} />

      {/* Hero welcome banner with campus photo fade */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-full bg-cover bg-center sm:block sm:w-[62%]"
          style={{ backgroundImage: "url('/campus.jpg')" }}
        >
          <div
            className="h-full w-full"
            style={{
              background:
                'linear-gradient(to right, #ffffff 0%, rgba(255,255,255,0.88) 18%, rgba(255,255,255,0.18) 52%, rgba(255,255,255,0) 100%)',
            }}
          />
        </div>
        <div className="relative z-10 max-w-lg px-6 py-8 sm:px-8 sm:py-10">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {greeting()}, {firstName}!
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Here's what's happening with your campus Lost &amp; Found.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/report/lost"
              className="btn rounded-xl bg-brand-800 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-900"
            >
              Report lost item
            </Link>
            <Link
              to="/report/found"
              className="btn rounded-xl border border-brand-800 bg-white/95 px-5 py-2.5 text-sm font-semibold text-brand-900 hover:bg-brand-50"
            >
              Report found item
            </Link>
          </div>
        </div>
      </section>

      {/* Stat summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {isLoading ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-2xl" />)
        ) : (
          <>
            <Link
              to="/my-reports"
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition hover:border-brand-300"
            >
              <span className="text-3xl font-extrabold leading-none text-brand-700">{d.lostReports}</span>
              <span className="text-sm font-semibold text-slate-800">Lost reports</span>
            </Link>
            <Link
              to="/my-reports"
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition hover:border-brand-300"
            >
              <span className="text-3xl font-extrabold leading-none text-brand-700">{d.foundReports}</span>
              <span className="text-sm font-semibold text-slate-800">Found reports</span>
            </Link>
            <Link
              to="/claims"
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition hover:border-brand-300"
            >
              <span className="text-3xl font-extrabold leading-none text-brand-700">{d.activeClaims}</span>
              <span className="text-sm font-semibold text-slate-800">Active claims</span>
            </Link>
          </>
        )}
      </div>

      {/* Recent listings */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="text-base font-extrabold text-slate-900">Recent listings</h2>
          <Link to="/browse" className="text-xs font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-900">
            View all
          </Link>
        </div>
        {isLoading ? (
          <div className="px-5 pb-5">
            <Skeleton className="h-24" />
          </div>
        ) : !d.recentListings.length ? (
          <p className="px-5 pb-5 text-sm text-slate-500">No recent listings yet. New found items appear here.</p>
        ) : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {d.recentListings.map((i) => {
              const isLost = i.kind === 'LOST';
              return (
                <li key={i.id}>
                  <Link
                    to={`/browse?q=${encodeURIComponent(i.name)}`}
                    className="flex items-center justify-between gap-4 px-5 py-3.5 transition hover:bg-slate-50/80"
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <span
                        className={`inline-flex w-16 shrink-0 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-bold ${
                          isLost ? 'bg-orange-50 text-orange-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {isLost ? 'Lost' : 'Found'}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{i.name}</p>
                        <p className="truncate text-xs text-slate-500">{i.location || 'Campus'}</p>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs text-slate-500">{timeAgo(i.found_at)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Bottom 2-column row: Recommended matches & Upcoming deadlines */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900">Recommended matches</h2>
            {!isLoading && d.recommendations.length > 0 && (
              <Link to="/recommendations" className="text-xs font-semibold text-brand-700 underline underline-offset-2">
                View all
              </Link>
            )}
          </div>
          {isLoading ? (
            <Skeleton className="mt-3 h-12" />
          ) : !d.recommendations.length ? (
            <p className="mt-1 text-xs text-slate-500">
              No matches yet. They appear after you report a lost item.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {d.recommendations.slice(0, 3).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{r.name}</p>
                    <p className="flex items-center gap-1 text-xs text-slate-500">
                      <MapPin className="h-3 w-3" />
                      {r.location || 'Campus'} · {timeAgo(r.found_at)}
                    </p>
                  </div>
                  <ScoreBadge score={r.score} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900">Upcoming deadlines</h2>
            {!isLoading && d.deadlines.length > 0 && (
              <Link to="/finder" className="text-xs font-semibold text-brand-700 underline underline-offset-2">
                View all
              </Link>
            )}
          </div>
          {isLoading ? (
            <Skeleton className="mt-3 h-12" />
          ) : !d.deadlines.length ? (
            <p className="mt-1 text-xs text-slate-500">
              No deadlines. Items you found get a 7-day countdown.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {d.deadlines.slice(0, 3).map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-bold text-slate-900">
                      <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-orange-500" />
                      {x.name}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-orange-600">
                    <Clock className="h-3.5 w-3.5" />
                    {daysLeft(x.custody_deadline)} days left
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
