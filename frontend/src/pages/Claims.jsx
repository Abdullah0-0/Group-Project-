import { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MessageSquare, Flag, Lock, Send, Upload, CheckCircle2,
  ClipboardList, Handshake, MapPin, Calendar, ArrowLeft, ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge, Skeleton, Empty, ErrorNote, ItemThumb, Field } from '../components/ui';
import { RECOVERY_METHODS, CATEGORY_LABEL } from '../utils/constants';
import { fmtDate, daysLeft } from '../utils/format';

export function MyReports() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('lost');
  const [rec, setRec] = useState(null);
  const { data = [], isLoading, error } = useQuery({ queryKey: ['mine', tab], queryFn: () => api.get(`/items/${tab}/mine`) });
  const act = useMutation({
    mutationFn: ({ id, ...b }) => api.patch(`/items/lost/${id}`, b),
    onSuccess: () => { setRec(null); qc.invalidateQueries({ queryKey: ['mine'] }); },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl font-semibold text-ink">My reports</h1>
        <Link to={`/report/${tab}`} className="btn-primary text-xs">Report {tab} item</Link>
      </div>
      <div role="tablist" className="glass inline-flex p-1">
        {[['lost', 'Lost reports'], ['found', 'Found reports']].map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === k ? 'bg-brand-700 text-white' : 'text-slate-600 hover:text-ink'}`}
          >
            {l}
          </button>
        ))}
      </div>
      <ErrorNote error={error || act.error} />
      {isLoading ? <Skeleton className="h-32" /> : !data.length ? (
        <Empty
          icon={ClipboardList}
          title="No reports yet"
          text={tab === 'lost' ? 'Report something you lost to start getting matches.' : 'Report an item you found so its owner can claim it.'}
          action={<Link to={`/report/${tab}`} className="btn-primary">Report {tab} item</Link>}
        />
      ) : (
        <ul className="space-y-3">
          {data.map((i) => (
            <li key={i.id} className="glass flex flex-wrap items-center gap-3.5 p-4">
              <ItemThumb category={i.category} url={i.photo_url} className="h-14 w-14" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-sm font-semibold text-ink">{i.name}</b>
                  <StatusBadge s={i.status} />
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {CATEGORY_LABEL[i.category]} · {i.location} · Reported {fmtDate(i.created_at)}
                  {i.custody_deadline && ` · ${daysLeft(i.custody_deadline)}d left`}
                  {i.reference_code && ` · Ref ${i.reference_code}`}
                </p>
              </div>
              {tab === 'lost' && i.status === 'ACTIVE' && (
                <div className="flex gap-2">
                  <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => act.mutate({ id: i.id, status: 'CLOSED' })}>Close</button>
                  <button className="btn-dark !px-3 !py-1.5 text-xs" onClick={() => setRec(i.id)}>Mark recovered</button>
                </div>
              )}
              {tab === 'found' && i.status === 'ACTIVE' && (
                <button
                  className="btn-ghost !px-3 !py-1.5 text-xs"
                  onClick={() => api.post(`/items/found/${i.id}/extension`).then(() => qc.invalidateQueries({ queryKey: ['mine'] }))}
                >
                  Request 48h extension
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {rec && (
        <div role="dialog" aria-modal="true" aria-label="How did you recover it?" className="fixed inset-0 z-50 grid place-items-center bg-brand-950/50 p-4">
          <div className="glass w-full max-w-sm bg-white p-5">
            <h2 className="text-base font-semibold text-ink">How did you recover it?</h2>
            <p className="mb-3 mt-1 text-xs text-slate-600">Used only for campus recovery statistics.</p>
            {RECOVERY_METHODS.map(([v, l]) => (
              <button key={v} className="btn-ghost mb-2 w-full" onClick={() => act.mutate({ id: rec, status: 'RECOVERED', recovery_method: v })}>{l}</button>
            ))}
            <button className="btn w-full text-slate-600" onClick={() => setRec(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function MyClaims() {
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({ queryKey: ['claims'], queryFn: () => api.get('/claims/mine') });
  const confirm = useMutation({ mutationFn: (id) => api.post(`/claims/${id}/confirm-handover`), onSuccess: () => qc.invalidateQueries({ queryKey: ['claims'] }) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl font-semibold text-ink">My claims</h1>
        <Link to="/browse" className="btn-ghost text-xs">Browse found items</Link>
      </div>
      <ErrorNote error={error || confirm.error} />
      {isLoading ? <Skeleton className="h-32" /> : !data.length ? (
        <Empty
          icon={Handshake}
          title="No claims yet"
          text="Find your item in Browse or Matches, then click Claim to verify ownership."
          action={<Link to="/recommendations" className="btn-primary">See match suggestions</Link>}
        />
      ) : (
        <ul className="space-y-3">
          {data.map((c) => (
            <li key={c.id} className="glass p-4">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-base font-semibold text-ink">{c.item}</b>
                <StatusBadge s={c.status} />
                <span className="text-xs text-slate-500">Claimed {fmtDate(c.created_at)}</span>
              </div>
              {c.status === 'UNDER_REVIEW' && (
                <p className="mt-1.5 text-sm text-slate-600">
                  A campus admin is reviewing your ownership answers. You will be notified as soon as a decision is made.
                </p>
              )}
              {c.status === 'APPROVED' && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm">
                  <p className="text-emerald-900">Handover code: <b className="text-lg tracking-wider tabular-nums">{c.handover_code}</b></p>
                  <p className="mt-0.5 text-xs text-emerald-800">Show this code when collecting your item, then confirm handover below.</p>
                  <button className="btn-primary mt-2.5 !px-4 !py-2 text-xs" onClick={() => confirm.mutate(c.id)}>Confirm handover</button>
                </div>
              )}
              {['UNDER_REVIEW', 'APPROVED', 'DISPUTED'].includes(c.status) && (
                <Link to={`/claims/${c.id}/messages`} className="btn-ghost mt-3 !px-3 !py-1.5 text-xs">
                  <MessageSquare className="h-4 w-4" strokeWidth={1.6} />Messages
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ClaimThread() {
  const { claimId } = useParams();
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const end = useRef();
  const { data, isLoading, error } = useQuery({
    queryKey: ['thread', claimId],
    queryFn: () => api.get(`/claims/${claimId}/messages`),
    refetchInterval: 15_000,
  });
  const send = useMutation({
    mutationFn: () => api.post(`/claims/${claimId}/messages`, { body }),
    onSuccess: () => { setBody(''); qc.invalidateQueries({ queryKey: ['thread', claimId] }); },
  });
  const report = useMutation({ mutationFn: (id) => api.post(`/claims/${claimId}/messages/report`, { message_id: id }) });
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [data]);

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <h1 className="font-serif text-2xl font-semibold text-ink">Claim messages</h1>
      <p className="text-sm text-slate-600">Only you, the other party, and admins can read this thread. Do not share CNIC or card numbers.</p>
      <ErrorNote error={error || send.error || report.error} />
      <div className="glass h-[55vh] space-y-2 overflow-y-auto p-3.5">
        {isLoading ? <Skeleton className="h-20" /> : !data?.messages.length ? (
          <p className="grid h-full place-items-center text-sm text-slate-500">No messages yet.</p>
        ) : data.messages.map((m) => {
          const mine = m.sender_id === data.me;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : ''}`}>
              <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${mine ? 'bg-brand-700 text-white' : 'border border-ink/10 bg-white text-ink'}`}>
                {m.body}
                {!mine && (
                  <button onClick={() => report.mutate(m.id)} className="ml-2 inline align-middle opacity-60 hover:opacity-100" aria-label="Report message">
                    <Flag className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {data?.locked ? (
        <p className="flex items-center gap-2 rounded-xl border border-ink/10 bg-white p-3 text-sm text-slate-700">
          <Lock className="h-4 w-4 text-slate-500" />This message thread is currently locked.
        </p>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); body.trim() && send.mutate(); }} className="flex gap-2">
          <label className="flex-1">
            <span className="sr-only">Message</span>
            <input className="input" maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a message (max 500 characters)" />
          </label>
          <button className="btn-primary" disabled={send.isPending}><Send className="h-4 w-4" />Send</button>
        </form>
      )}
    </div>
  );
}

const QUESTION_HINTS = [
  'Describe contents, keychain, case, or anything attached.',
  'Mention a scratch, sticker, dent, engraving, or unique mark.',
  'State the approximate building, room, or time you misplaced it.',
];

export function ClaimWizard() {
  const { itemId } = useParams();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [claimId, setClaimId] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [files, setFiles] = useState([]);

  const { data: item, isLoading: itemLoading } = useQuery({
    queryKey: ['item', itemId],
    queryFn: () => api.get(`/items/${itemId}`),
    retry: false,
  });

  const start = useMutation({
    mutationFn: () => api.post('/claims', { found_item_id: itemId }),
    onSuccess: (c) => { setClaimId(c.id); setStep(1); },
  });
  const { data: qs = [] } = useQuery({
    queryKey: ['questions', claimId],
    queryFn: () => api.get(`/claims/${claimId}/questions`),
    enabled: !!claimId,
  });
  const submit = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append('answers', JSON.stringify(answers));
      files.forEach((f) => fd.append('evidence', f));
      return api.post(`/claims/${claimId}/submit`, fd);
    },
    onSuccess: () => setStep(3),
  });

  const steps = ['Confirm item', 'Verify ownership', 'Proof (optional)', 'Submitted'];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Link to="/browse" className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" />Back to browse
          </Link>
          <h1 className="font-serif text-3xl font-semibold text-ink">Claim this item</h1>
        </div>
      </div>

      {/* Selected item preview card so the user always knows what they are claiming */}
      {itemLoading ? <Skeleton className="h-24" /> : item && (
        <article className="glass flex items-start gap-4 p-4">
          <ItemThumb category={item.category} url={item.photo_url} className="h-20 w-20" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-ink">{item.name}</h2>
              <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-medium text-brand-800">
                {CATEGORY_LABEL[item.category] || item.category}
              </span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />{item.location}</span>
              <span className="inline-flex items-center gap-1"><Calendar className="h-3.5 w-3.5" strokeWidth={1.5} />Found {fmtDate(item.found_at)}</span>
            </p>
            {item.public_description && (
              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">{item.public_description}</p>
            )}
          </div>
        </article>
      )}

      <ol className="flex gap-2 text-xs font-medium">
        {steps.map((s, i) => (
          <li
            key={s}
            className={`flex-1 rounded-full px-2.5 py-1.5 text-center transition-colors ${
              i < step
                ? 'bg-emerald-100 text-emerald-800'
                : i === step
                  ? 'bg-brand-700 text-white'
                  : 'border border-ink/10 bg-white/80 text-slate-500'
            }`}
          >
            <span className="hidden sm:inline">{i + 1}. </span>{s}
          </li>
        ))}
      </ol>

      <ErrorNote error={start.error || submit.error} />

      <div className="glass space-y-4 p-5 sm:p-6">
        {step === 0 && (
          <>
            <div className="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3.5 text-sm text-brand-900">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" strokeWidth={1.6} />
              <div className="space-y-1">
                <p className="font-semibold">How ownership verification works</p>
                <p className="text-xs leading-relaxed text-slate-700">
                  You will answer 3 short questions about details only the real owner would know. A campus administrator reviews your answers and sends a handover code once approved.
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <button className="btn-primary px-6" onClick={() => (claimId ? setStep(1) : start.mutate())} disabled={start.isPending}>
                {start.isPending ? 'Starting…' : 'Start verification'}
              </button>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <p className="rounded-xl border border-accent-500/20 bg-accent-50 p-3 text-xs font-medium text-accent-700">
              Take your time — accurate, specific answers help the admin approve your claim faster.
            </p>
            <div className="space-y-3.5">
              {qs.map((q, i) => (
                <Field key={q} label={`${i + 1}. ${q}`} hint={QUESTION_HINTS[i]}>
                  <textarea
                    className="input"
                    rows={2}
                    value={answers[i] || ''}
                    placeholder="Write your answer here…"
                    onChange={(e) => setAnswers(Object.assign([...answers], { [i]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2">
              <button type="button" className="btn-ghost" onClick={() => setStep(0)}>
                <ArrowLeft className="h-4 w-4" />Back
              </button>
              <button
                className="btn-primary px-6"
                disabled={!qs.length || answers.filter((a) => a?.trim()).length < qs.length}
                onClick={() => setStep(2)}
              >
                Continue
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-ink/15 bg-white p-6 text-center text-sm hover:border-brand-500">
              <Upload className="h-6 w-6 text-brand-700" strokeWidth={1.6} />
              <span className="font-medium text-ink">Add proof of ownership (optional)</span>
              <span className="text-xs text-slate-500">Receipt, photo of the item, or box · JPEG, PNG, WebP, PDF · up to 3 files</span>
              <input
                type="file"
                className="sr-only"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => setFiles([...e.target.files].slice(0, 3).filter((f) => f.size <= 10 * 1048576))}
              />
            </label>
            {files.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-700">
                {files.map((f) => <li key={f.name} className="rounded-lg bg-brand-50 px-3 py-1.5 font-medium">{f.name}</li>)}
              </ul>
            )}
            <div className="flex items-center justify-between pt-2">
              <button type="button" className="btn-ghost" onClick={() => setStep(1)}>
                <ArrowLeft className="h-4 w-4" />Back
              </button>
              <button className="btn-primary px-6" onClick={() => submit.mutate()} disabled={submit.isPending}>
                {submit.isPending ? 'Submitting…' : 'Submit claim'}
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <div className="grid place-items-center gap-2.5 py-4 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-semibold text-ink">Claim submitted</h2>
            <p className="max-w-sm text-sm text-slate-600">
              A campus admin will review your ownership answers. Once approved, you will receive a handover code in your claims and notifications.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <button className="btn-primary" onClick={() => nav('/claims')}>View my claims</button>
              <button className="btn-ghost" onClick={() => nav('/browse')}>Browse more items</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
