import { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Flag, Lock, Send, Upload, CheckCircle2, ClipboardList, Handshake } from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge, Skeleton, Empty, ErrorNote, ItemThumb, Field } from '../components/ui';
import { RECOVERY_METHODS, CATEGORY_LABEL } from '../utils/constants';
import { fmtDate, daysLeft } from '../utils/format';

export function MyReports() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('lost');
  const [rec, setRec] = useState(null);
  const { data = [], isLoading, error } = useQuery({ queryKey: ['mine', tab], queryFn: () => api.get(`/items/${tab}/mine`) });
  const act = useMutation({ mutationFn: ({ id, ...b }) => api.patch(`/items/lost/${id}`, b), onSuccess: () => { setRec(null); qc.invalidateQueries({ queryKey: ['mine'] }); } });
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-extrabold">My Reports</h1>
      <div role="tablist" className="glass inline-flex p-1">{[['lost', 'Lost reports'], ['found', 'Found reports']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === k ? 'bg-brand-700 text-white' : ''}`}>{l}</button>)}</div>
      <ErrorNote error={error || act.error} />
      {isLoading ? <Skeleton className="h-32" /> : !data.length ? <Empty icon={ClipboardList} title="No reports yet" text={tab === 'lost' ? 'Report something you lost to start getting matches.' : 'Report an item you found so its owner can claim it.'} action={<Link to={`/report/${tab}`} className="btn-primary">Report {tab} item</Link>} /> :
        <ul className="space-y-3">{data.map((i) => (
          <li key={i.id} className="glass flex flex-wrap items-center gap-3 p-3"><ItemThumb category={i.category} className="h-14 w-14" />
            <div className="min-w-0 flex-1"><b>{i.name}</b> <StatusBadge s={i.status} /><p className="text-xs text-slate-600">{CATEGORY_LABEL[i.category]} · Reported {fmtDate(i.created_at)}{i.expires_at && ` · Expires ${fmtDate(i.expires_at)}`}{i.custody_deadline && ` · ${daysLeft(i.custody_deadline)} days to deadline`}{i.reference_code && ` · Ref ${i.reference_code}`}</p></div>
            {tab === 'lost' && i.status === 'ACTIVE' && <div className="flex gap-2"><button className="btn-ghost" onClick={() => act.mutate({ id: i.id, status: 'CLOSED' })}>Close</button><button className="btn-dark" onClick={() => setRec(i.id)}>Mark recovered</button></div>}
            {tab === 'found' && i.status === 'ACTIVE' && <button className="btn-ghost" onClick={() => api.post(`/items/found/${i.id}/extension`).then(() => qc.invalidateQueries({ queryKey: ['mine'] }))}>Request 48h extension</button>}
          </li>))}</ul>}
      {rec && <div role="dialog" aria-modal="true" aria-label="How did you recover it?" className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"><div className="glass w-full max-w-sm bg-white p-5"><h2 className="font-extrabold">How did you recover it?</h2><p className="mb-3 text-sm text-slate-600">Used only for statistics.</p>
        {RECOVERY_METHODS.map(([v, l]) => <button key={v} className="btn-ghost mb-2 w-full" onClick={() => act.mutate({ id: rec, status: 'RECOVERED', recovery_method: v })}>{l}</button>)}<button className="btn w-full text-slate-600" onClick={() => setRec(null)}>Cancel</button></div></div>}
    </div>
  );
}

export function MyClaims() {
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({ queryKey: ['claims'], queryFn: () => api.get('/claims/mine') });
  const confirm = useMutation({ mutationFn: (id) => api.post(`/claims/${id}/confirm-handover`), onSuccess: () => qc.invalidateQueries({ queryKey: ['claims'] }) });
  return (
    <div className="space-y-4"><h1 className="text-3xl font-extrabold">My Claims</h1><ErrorNote error={error || confirm.error} />
      {isLoading ? <Skeleton className="h-32" /> : !data.length ? <Empty icon={Handshake} title="No claims yet" text="Find your item in Recommendations or Browse, then choose Claim Item." action={<Link to="/recommendations" className="btn-primary">See recommendations</Link>} /> :
        <ul className="space-y-3">{data.map((c) => (
          <li key={c.id} className="glass p-4"><div className="flex flex-wrap items-center gap-2"><b className="text-lg">{c.item}</b><StatusBadge s={c.status} /><span className="text-xs text-slate-500">Claimed {fmtDate(c.created_at)}</span></div>
            {c.status === 'UNDER_REVIEW' && <p className="mt-1 text-sm text-slate-600">An admin is reviewing your answers. You'll be notified of the decision.</p>}
            {c.status === 'APPROVED' && <div className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm"><p>Handover code: <b className="text-lg tracking-wider">{c.handover_code}</b></p><p className="text-slate-600">Show this code at handover. Both of you confirm in the app.</p><button className="btn-primary mt-2" onClick={() => confirm.mutate(c.id)}>Confirm handover</button></div>}
            {['UNDER_REVIEW', 'APPROVED', 'DISPUTED'].includes(c.status) && <Link to={`/claims/${c.id}/messages`} className="btn-ghost mt-3"><MessageSquare className="h-4 w-4" />Messages</Link>}
          </li>))}</ul>}
    </div>
  );
}

export function ClaimThread() {
  const { claimId } = useParams(); const qc = useQueryClient(); const [body, setBody] = useState(''); const end = useRef();
  const { data, isLoading, error } = useQuery({ queryKey: ['thread', claimId], queryFn: () => api.get(`/claims/${claimId}/messages`), refetchInterval: 15_000 });
  const send = useMutation({ mutationFn: () => api.post(`/claims/${claimId}/messages`, { body }), onSuccess: () => { setBody(''); qc.invalidateQueries({ queryKey: ['thread', claimId] }); } });
  const report = useMutation({ mutationFn: (id) => api.post(`/claims/${claimId}/messages/report`, { message_id: id }) });
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [data]);
  return (
    <div className="mx-auto max-w-2xl space-y-3"><h1 className="text-2xl font-extrabold">Claim messages</h1>
      <p className="text-sm text-slate-600">Only you, the other party and admins can read this thread. Don't share ID or card numbers.</p>
      <ErrorNote error={error || send.error || report.error} />
      <div className="glass h-[55vh] space-y-2 overflow-y-auto p-3">{isLoading ? <Skeleton className="h-20" /> : !data?.messages.length ? <p className="grid h-full place-items-center text-sm text-slate-500">No messages yet. Say hello to arrange the handover.</p> : data.messages.map((m) => { const mine = m.sender_id === data.me; return (
        <div key={m.id} className={`flex ${mine ? 'justify-end' : ''}`}><div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? 'bg-brand-700 text-white' : 'bg-white'}`}>{m.body}{!mine && <button onClick={() => report.mutate(m.id)} className="ml-2 inline align-middle opacity-60 hover:opacity-100" aria-label="Report message"><Flag className="h-3 w-3" /></button>}</div></div>); })}<div ref={end} /></div>
      {data?.locked ? <p className="flex items-center gap-2 rounded-xl bg-slate-100 p-3 text-sm"><Lock className="h-4 w-4" />This thread is closed because the claim is resolved.</p> :
        <form onSubmit={(e) => { e.preventDefault(); body.trim() && send.mutate(); }} className="flex gap-2"><label className="flex-1"><span className="sr-only">Message</span><input className="input" maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a message (max 500 characters)" /></label><button className="btn-primary" disabled={send.isPending}><Send className="h-4 w-4" />Send</button></form>}
    </div>
  );
}

export function ClaimWizard() {
  const { itemId } = useParams(); const nav = useNavigate();
  const [step, setStep] = useState(0); const [claimId, setClaimId] = useState(null); const [answers, setAnswers] = useState([]); const [files, setFiles] = useState([]);
  const start = useMutation({ mutationFn: () => api.post('/claims', { found_item_id: itemId }), onSuccess: (c) => { setClaimId(c.id); setStep(1); } });
  const { data: qs = [] } = useQuery({ queryKey: ['questions', claimId], queryFn: () => api.get(`/claims/${claimId}/questions`), enabled: !!claimId });
  const submit = useMutation({ mutationFn: () => { const fd = new FormData(); fd.append('answers', JSON.stringify(answers)); files.forEach((f) => fd.append('evidence', f)); return api.post(`/claims/${claimId}/submit`, fd); }, onSuccess: () => setStep(3) });
  const steps = ['Start', 'Questions', 'Evidence', 'Done'];
  return (
    <div className="mx-auto max-w-2xl space-y-4"><h1 className="text-3xl font-extrabold">Claim this item</h1>
      <ol className="flex gap-2 text-xs font-semibold">{steps.map((s, i) => <li key={s} className={`flex-1 rounded-full px-3 py-1 text-center ${i <= step ? 'bg-brand-700 text-white' : 'bg-white/80'}`}>{s}</li>)}</ol>
      <ErrorNote error={start.error || submit.error} />
      <div className="glass space-y-4 p-5">
        {step === 0 && <><p>You can have up to 3 active claims. An admin reviews every claim before anything is handed over.</p><button className="btn-primary" onClick={() => start.mutate()} disabled={start.isPending}>Start claim</button></>}
        {step === 1 && <><p className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">You get one attempt at these questions. Answer carefully.</p>
          {qs.map((q, i) => <Field key={q} label={q}><textarea className="input" rows={2} value={answers[i] || ''} onChange={(e) => setAnswers(Object.assign([...answers], { [i]: e.target.value }))} /></Field>)}
          <button className="btn-primary" disabled={!qs.length || answers.filter(Boolean).length < qs.length} onClick={() => setStep(2)}>Continue</button></>}
        {step === 2 && <><label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-white p-5 text-sm"><Upload className="h-6 w-6 text-brand-600" />Add proof of ownership (optional): receipt or photo · JPEG, PNG, WebP, PDF · up to 3 files, 10 MB each
          <input type="file" className="sr-only" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFiles([...e.target.files].slice(0, 3).filter((f) => f.size <= 10 * 1048576))} /></label>
          <ul className="text-sm">{files.map((f) => <li key={f.name}>{f.name}</li>)}</ul><button className="btn-primary" onClick={() => submit.mutate()} disabled={submit.isPending}>Submit claim</button></>}
        {step === 3 && <div className="grid place-items-center gap-2 text-center"><CheckCircle2 className="h-10 w-10 text-emerald-600" /><b>Claim submitted</b><p className="text-sm text-slate-600">An admin will review it. We'll notify you of the decision.</p><button className="btn-dark" onClick={() => nav('/claims')}>View my claims</button></div>}
      </div>
    </div>
  );
}
