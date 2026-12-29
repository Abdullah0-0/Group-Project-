import { Link } from 'react-router-dom';
import { Shield, BookOpen, Wallet, Smartphone, Laptop, FileText, CreditCard, KeyRound, Banknote, PencilLine, Backpack, Watch, Package } from 'lucide-react';
import { CATEGORY_LABEL } from '../utils/constants';

export function Logo({ light = true, to = '/' }) {
  return (
    <Link to={to} className="flex items-center gap-2.5" aria-label="Campus Lost & Found home">
      <span className="relative grid h-10 w-9 place-items-center">
        <Shield className={`absolute inset-0 h-full w-full ${light ? 'text-white' : 'text-brand-700'}`} strokeWidth={1.6} />
        <BookOpen className={`relative h-4 w-4 ${light ? 'text-white' : 'text-brand-700'}`} />
      </span>
      <span className={`text-[15px] font-bold leading-tight ${light ? 'text-white' : 'text-ink'}`}>Campus<br />Lost &amp; Found</span>
    </Link>
  );
}
const ICONS = { WALLET: Wallet, MOBILE_PHONE: Smartphone, LAPTOP: Laptop, BOOKS: BookOpen, DOCUMENTS: FileText, ID_CARD: CreditCard, KEYS: KeyRound, MONEY: Banknote, STATIONERY: PencilLine, BAGS: Backpack, ACCESSORIES: Watch, OTHER: Package };
// Real photos come from signed URLs (GET /files/:id/url); until one exists we show the category icon.
export function ItemThumb({ category, url, className = 'h-20 w-20' }) {
  const Icon = ICONS[category] || Package;
  return url ? <img src={url} alt="" className={`${className} rounded-xl object-cover`} /> :
    <div className={`${className} grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 text-brand-700`} aria-label={CATEGORY_LABEL[category]}><Icon className="h-1/2 w-1/2" strokeWidth={1.5} /></div>;
}
export const ScoreBadge = ({ score }) => {
  const p = Math.round(score * 100);
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${p >= 85 ? 'bg-emerald-100 text-emerald-800' : p >= 60 ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-700'}`}>{p}% Match</span>;
};
const STATUS = { ACTIVE: 'bg-emerald-100 text-emerald-800', PENDING: 'bg-slate-200 text-slate-700', UNDER_REVIEW: 'bg-amber-100 text-amber-800', APPROVED: 'bg-emerald-100 text-emerald-800', REJECTED: 'bg-red-100 text-red-700', DISPUTED: 'bg-orange-100 text-orange-800', COMPLETED: 'bg-sky-100 text-sky-800', CLOSED: 'bg-slate-200 text-slate-700', RECOVERED: 'bg-sky-100 text-sky-800', TRANSFERRED_TO_ADMIN: 'bg-violet-100 text-violet-800' };
export const StatusBadge = ({ s }) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[s] || STATUS.PENDING}`}>{s.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}</span>;
export const Skeleton = ({ className = 'h-24' }) => <div className={`skeleton ${className}`} aria-hidden />;
export const Empty = ({ icon: Icon = Package, title, text, action }) => (
  <div className="glass grid place-items-center gap-2 p-10 text-center"><Icon className="h-9 w-9 text-brand-500" /><p className="font-bold">{title}</p><p className="max-w-sm text-sm text-slate-600">{text}</p>{action}</div>
);
export const ErrorNote = ({ error }) => error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700">{error.message}</p> : null;
export function Field({ label, error, children, hint }) {
  return <div><label className="label">{label}</label>{children}{hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}{error && <p className="err" role="alert">{error.message || error}</p>}</div>;
}
export function StatCard({ icon: Icon, tone, value, label, to }) {
  const body = <div className="glass flex flex-col gap-3 p-4"><span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}><Icon className="h-5 w-5" /></span><div><p className="text-2xl font-extrabold leading-none">{value ?? '–'}</p><p className="mt-1 text-sm text-slate-600">{label}</p></div></div>;
  return to ? <Link to={to} className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 rounded-2xl">{body}</Link> : body;
}
