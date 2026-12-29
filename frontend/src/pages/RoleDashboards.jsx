import { Link } from 'react-router-dom';
import { Users, Package, RotateCcw, Hourglass, Scale, Archive, Flag, ClipboardList, Handshake, TriangleAlert, Gift } from 'lucide-react';
import { StatCard, Skeleton, Empty, ErrorNote, ItemThumb, StatusBadge } from '../components/ui';
import { useDashboard } from '../hooks/useQueries';
import { daysLeft, fmtDate } from '../utils/format';

export function FinderDashboard() {
  const { data: d, isLoading, error } = useDashboard('finder');
  return (
    <div className="space-y-5"><h1 className="text-3xl font-extrabold">My Found Items</h1><ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{isLoading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />) : <>
        <StatCard icon={Gift} tone="bg-emerald-100 text-emerald-700" value={d.items.length} label="Items I found" />
        <StatCard icon={Handshake} tone="bg-violet-100 text-violet-700" value={d.claimsOnMyItems} label="Claims under review" />
        <StatCard icon={TriangleAlert} tone="bg-orange-100 text-orange-600" value={d.deadlineAlerts} label="Deadline alerts (48h)" />
        <StatCard icon={RotateCcw} tone="bg-sky-100 text-sky-700" value={d.completedHandovers} label="Completed handovers" /></>}</div>
      <section className="glass p-4"><h2 className="mb-3 font-extrabold">Countdown to admin transfer</h2>
        {isLoading ? <Skeleton className="h-24" /> : !d.items.length ? <Empty title="No found items" text="Items you report show a 7-day countdown here." action={<Link to="/report/found" className="btn-primary">Report found item</Link>} /> :
          <ul className="space-y-2">{d.items.map((i) => <li key={i.id} className="flex items-center gap-3 rounded-xl bg-white/80 p-2"><ItemThumb category={i.category} className="h-12 w-12" /><span className="flex-1 text-sm"><b>{i.name}</b> <StatusBadge s={i.status} /><br /><span className="text-xs text-slate-600">Deadline {fmtDate(i.custody_deadline)}</span></span><b className="text-sm text-orange-600">{daysLeft(i.custody_deadline)} days left</b></li>)}</ul>}</section>
    </div>
  );
}

export function AdminDashboard() {
  const { data: d, isLoading, error } = useDashboard('admin');
  const stats = d && [[Users, 'bg-sky-100 text-sky-700', d.users, 'Registered users'], [Package, 'bg-emerald-100 text-emerald-700', `${d.lost} / ${d.found}`, 'Lost / found items'], [RotateCcw, 'bg-teal-100 text-teal-700', d.returnedThisMonth, 'Returned this month'], [ClipboardList, 'bg-amber-100 text-amber-700', d.pendingClaims, 'Pending claims'], [Scale, 'bg-orange-100 text-orange-700', d.disputedClaims, 'Disputed claims'], [Hourglass, 'bg-violet-100 text-violet-700', d.awaitingTransfer, 'Awaiting transfer'], [Archive, 'bg-slate-200 text-slate-700', d.inCustody, 'Items in custody'], [Flag, 'bg-red-100 text-red-700', d.flagged, 'Flagged reports / messages']];
  const max = d ? Math.max(...d.recovery, 1) : 1;
  const months = Array.from({ length: 12 }, (_, i) => new Date(new Date().getFullYear(), new Date().getMonth() - 11 + i, 1).toLocaleString('en', { month: 'short' }));
  return (
    <div className="space-y-5"><h1 className="text-3xl font-extrabold">Admin Dashboard</h1><ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{isLoading ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />) : stats.map(([I, t, v, l]) => <StatCard key={l} icon={I} tone={t} value={v} label={l} />)}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="glass p-4"><h2 className="font-extrabold">Monthly recovery rate (%)</h2>{isLoading ? <Skeleton className="mt-3 h-40" /> :
          <svg viewBox="0 0 360 160" className="mt-3 w-full" role="img" aria-label="Recovery rate per month for the last 12 months">{d.recovery.map((v, i) => <g key={i}><rect x={i * 30 + 4} y={130 - (v / max) * 115} width="22" height={(v / max) * 115} rx="4" className="fill-brand-600" /><text x={i * 30 + 15} y={125 - (v / max) * 115} textAnchor="middle" fontSize="9" className="fill-ink">{v}</text><text x={i * 30 + 15} y="148" textAnchor="middle" fontSize="9" className="fill-slate-500">{months[i]}</text></g>)}</svg>}</section>
        <section className="glass p-4"><h2 className="font-extrabold">Recent audit log</h2>{isLoading ? <Skeleton className="mt-3 h-40" /> : !d.audit.length ? <Empty title="No activity yet" text="Every state change is recorded here." /> : <ul className="mt-2 divide-y text-sm">{d.audit.map((a) => <li key={a.id} className="flex justify-between py-2"><span><b>{a.action}</b> <span className="text-slate-500">{a.entity_type}</span></span><span className="text-xs text-slate-500">{fmtDate(a.created_at)}</span></li>)}</ul>}</section>
      </div>
    </div>
  );
}
