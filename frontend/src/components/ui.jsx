import { Link } from 'react-router-dom';
import {
  Wallet, Smartphone, Laptop, BookOpen, FileText, CreditCard,
  KeyRound, Banknote, PencilLine, Backpack, Watch, Package,
} from 'lucide-react';
import { CATEGORY_LABEL } from '../utils/constants';

export function Logo({ light = true, to = '/', compact = false }) {
  return (
    <Link to={to} className="flex shrink-0 items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400 rounded-xl" aria-label="University of Peshawar Lost & Found home">
      <span className={`grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl p-1 ${light ? 'bg-white shadow-sm ring-1 ring-white/40' : 'bg-white ring-1 ring-ink/10'}`}>
        <img
          src="/uop-logo.jpg"
          alt="University of Peshawar crest"
          className="h-full w-full object-contain"
        />
      </span>
      {!compact && (
        <span className="flex flex-col leading-tight">
          <span className={`text-[15px] font-semibold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>
            Lost &amp; Found
          </span>
          <span className={`text-[11px] font-medium ${light ? 'text-white/75' : 'text-slate-600'}`}>
            University of Peshawar
          </span>
        </span>
      )}
    </Link>
  );
}

const ICONS = {
  WALLET: Wallet, MOBILE_PHONE: Smartphone, LAPTOP: Laptop, BOOKS: BookOpen,
  DOCUMENTS: FileText, ID_CARD: CreditCard, KEYS: KeyRound, MONEY: Banknote,
  STATIONERY: PencilLine, BAGS: Backpack, ACCESSORIES: Watch, OTHER: Package,
};

export function ItemThumb({ category, url, className = 'h-20 w-20' }) {
  const Icon = ICONS[category] || Package;
  return url ? (
    <img src={url} alt="" className={`${className} shrink-0 rounded-xl object-cover ring-1 ring-ink/10`} />
  ) : (
    <div
      className={`${className} grid shrink-0 place-items-center rounded-xl bg-brand-100/70 text-brand-700 ring-1 ring-brand-700/10`}
      aria-label={CATEGORY_LABEL[category] || 'Item'}
    >
      <Icon className="h-1/2 w-1/2" strokeWidth={1.5} />
    </div>
  );
}

export const ScoreBadge = ({ score }) => {
  const p = Math.round(score * 100);
  const cls = p >= 80
    ? 'bg-emerald-50 text-emerald-800 ring-emerald-700/15'
    : p >= 55
      ? 'bg-accent-100 text-accent-700 ring-accent-600/20'
      : 'bg-brand-100 text-brand-800 ring-brand-700/15';
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ring-1 ${cls}`}>
      {p}% match
    </span>
  );
};

const STATUS = {
  ACTIVE: 'bg-emerald-50 text-emerald-800 ring-emerald-700/15',
  PENDING: 'bg-slate-100 text-slate-700 ring-slate-400/20',
  UNDER_REVIEW: 'bg-accent-100 text-accent-700 ring-accent-600/20',
  APPROVED: 'bg-emerald-50 text-emerald-800 ring-emerald-700/15',
  REJECTED: 'bg-red-50 text-red-700 ring-red-600/20',
  DISPUTED: 'bg-orange-50 text-orange-800 ring-orange-600/20',
  COMPLETED: 'bg-brand-100 text-brand-800 ring-brand-700/15',
  CLOSED: 'bg-slate-100 text-slate-700 ring-slate-400/20',
  RECOVERED: 'bg-brand-100 text-brand-800 ring-brand-700/15',
  TRANSFERRED_TO_ADMIN: 'bg-slate-100 text-brand-800 ring-brand-700/15',
};

export const StatusBadge = ({ s }) => (
  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${STATUS[s] || STATUS.PENDING}`}>
    {s.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}
  </span>
);

export const Skeleton = ({ className = 'h-24' }) => <div className={`skeleton ${className}`} aria-hidden />;

export const Empty = ({ icon: Icon = Package, title, text, action }) => (
  <div className="glass grid place-items-center gap-2 p-8 text-center">
    <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-100 text-brand-700">
      <Icon className="h-5 w-5" strokeWidth={1.5} />
    </span>
    <p className="mt-1 text-sm font-semibold text-ink">{title}</p>
    <p className="max-w-sm text-sm text-slate-600">{text}</p>
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const ErrorNote = ({ error }) =>
  error ? (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
      {error.message}
    </p>
  ) : null;

export const SuccessNote = ({ message }) =>
  message ? (
    <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
      {message}
    </p>
  ) : null;

export function Field({ label, error, children, hint }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="err" role="alert">{error.message || error}</p>}
    </div>
  );
}

export function StatCard({ icon: Icon, tone, value, label, to }) {
  const body = (
    <div className="glass flex h-full flex-col gap-3 p-5 transition-colors hover:border-brand-700/20">
      {Icon && (
        <span className={`grid h-9 w-9 place-items-center rounded-lg ${tone || 'bg-brand-100 text-brand-700'}`}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} />
        </span>
      )}
      <div>
        <p className="text-2xl font-semibold leading-none tabular-nums text-ink">{value ?? '–'}</p>
        <p className="mt-1.5 text-sm text-slate-600">{label}</p>
      </div>
    </div>
  );
  return to ? (
    <Link to={to} className="block rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
      {body}
    </Link>
  ) : body;
}
