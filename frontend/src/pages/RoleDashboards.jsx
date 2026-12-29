import { Link } from 'react-router-dom';
import {
  Users, Package, RotateCcw, Hourglass, Scale, Archive, Flag,
  ClipboardList, Handshake, TriangleAlert, Gift,
} from 'lucide-react';
import { StatCard, Skeleton, Empty, ErrorNote, ItemThumb, StatusBadge } from '../components/ui';
import ClaimReview from '../components/ClaimReview';
import { useDashboard } from '../hooks/useQueries';
import { daysLeft, fmtDate } from '../utils/format';

export function FinderDashboard() {
  const { data: d, isLoading, error } = useDashboard('finder');
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-3xl font-semibold text-ink">My found items</h1>
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {isLoading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />) : (
          <>
            <StatCard icon={Gift} tone="bg-emerald-50 text-emerald-700" value={d.items.length} label="Items reported" />
            <StatCard icon={Handshake} tone="bg-brand-100 text-brand-700" value={d.claimsOnMyItems} label="Claims under review" />
            <StatCard icon={TriangleAlert} tone="bg-accent-100 text-accent-700" value={d.deadlineAlerts} label="Deadline alerts (48h)" />
            <StatCard icon={RotateCcw} tone="bg-brand-100 text-brand-700" value={d.completedHandovers} label="Completed handovers" />
          </>
        )}
      </div>
      <section className="glass p-5">
        <h2 className="mb-4 text-base font-semibold text-ink">Countdown to admin office transfer</h2>
        {isLoading ? <Skeleton className="h-24" /> : !d.items.length ? (
          <Empty
            title="No found items"
            text="Items you report show a 7-day custody countdown here."
            action={<Link to="/report/found" className="btn-primary">Report found item</Link>}
          />
        ) : (
          <ul className="space-y-2.5">
            {d.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 rounded-xl border border-ink/10 bg-white p-3">
                <ItemThumb category={i.category} url={i.photo_url} className="h-12 w-12" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-semibold text-ink">{i.name}</span> <StatusBadge s={i.status} />
                  <br />
                  <span className="text-xs text-slate-600">Deadline {fmtDate(i.custody_deadline)}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-accent-700">
                  {daysLeft(i.custody_deadline)} days left
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function AdminDashboard() {
  const { data: d, isLoading, error } = useDashboard('admin');
  const stats = d && [
    [Users, 'bg-brand-100 text-brand-700', d.users, 'Registered users'],
    [Package, 'bg-emerald-50 text-emerald-700', `${d.lost} / ${d.found}`, 'Lost / found items'],
    [RotateCcw, 'bg-brand-100 text-brand-700', d.returnedThisMonth, 'Returned items'],
    [ClipboardList, 'bg-accent-100 text-accent-700', d.pendingClaims, 'Pending claims'],
    [Scale, 'bg-orange-50 text-orange-700', d.disputedClaims, 'Disputed claims'],
    [Hourglass, 'bg-slate-100 text-slate-700', d.awaitingTransfer, 'Awaiting transfer'],
    [Archive, 'bg-slate-100 text-slate-700', d.inCustody, 'Items in custody'],
    [Flag, 'bg-red-50 text-red-700', d.flagged, 'Flagged reports'],
  ];
  const max = d ? Math.max(...d.recovery, 1) : 1;
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(new Date().getFullYear(), new Date().getMonth() - 11 + i, 1).toLocaleString('en', { month: 'short' })
  );

  return (
    <div className="space-y-6">
      <h1 className="font-serif text-3xl font-semibold text-ink">Admin dashboard</h1>
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {isLoading ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />) :
          stats.map(([I, t, v, l]) => <StatCard key={l} icon={I} tone={t} value={v} label={l} />)}
      </div>
      <ClaimReview />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="glass p-5">
          <h2 className="text-base font-semibold text-ink">Monthly returned items</h2>
          {isLoading ? <Skeleton className="mt-3 h-40" /> : (
            <svg viewBox="0 0 360 160" className="mt-4 w-full" role="img" aria-label="Returned items per month for the last 12 months">
              <line x1="0" y1="130" x2="360" y2="130" stroke="#121a33" strokeOpacity="0.1" />
              {d.recovery.map((v, i) => (
                <g key={i}>
                  <rect
                    x={i * 30 + 6}
                    y={130 - (v / max) * 105}
                    width="18"
                    height={Math.max((v / max) * 105, v > 0 ? 4 : 0)}
                    rx="4"
                    className={i === 11 ? 'fill-accent-500' : 'fill-brand-700'}
                  />
                  {v > 0 && (
                    <text x={i * 30 + 15} y={124 - (v / max) * 105} textAnchor="middle" fontSize="9" className="fill-ink">
                      {v}
                    </text>
                  )}
                  <text x={i * 30 + 15} y="148" textAnchor="middle" fontSize="9" className="fill-slate-500">
                    {months[i]}
                  </text>
                </g>
              ))}
            </svg>
          )}
        </section>
        <section className="glass p-5">
          <h2 className="text-base font-semibold text-ink">Recent activity</h2>
          {isLoading ? <Skeleton className="mt-3 h-40" /> : !d.audit.length ? (
            <Empty title="No activity yet" text="New item reports and claim updates appear here." />
          ) : (
            <ul className="mt-3 divide-y divide-ink/10 text-sm">
              {d.audit.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                  <span className="truncate">
                    <span className="font-medium text-ink">{a.action}</span>{' '}
                    <span className="text-xs text-slate-500">{a.entity_type}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-500">{fmtDate(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
