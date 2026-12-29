import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { ErrorNote } from './ui';

export default function ClaimReview() {
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({ queryKey: ['admin-claims'], queryFn: () => api.get('/admin/claims'), refetchInterval: 15_000 });
  const decide = useMutation({
    mutationFn: ({ id, decision }) => api.post(`/admin/claims/${id}`, { decision }),
    onSuccess: () => qc.invalidateQueries(),
  });
  return (
    <section className="glass p-5">
      <h2 className="mb-3 text-base font-semibold text-ink">Claims waiting for review</h2>
      <ErrorNote error={error || decide.error} />
      {isLoading ? <p className="text-sm text-slate-600">Loading…</p> : !data.length ? <p className="text-sm text-slate-600">No claims are waiting.</p> :
        <ul className="space-y-3">{data.map((c) => (
          <li key={c.id} className="rounded-xl border border-ink/10 bg-white p-4 text-sm">
            <p><b className="text-ink">{c.item}</b> claimed by {c.claimant} ({c.email})</p>
            <p className="mt-2 rounded-lg border border-accent-500/20 bg-accent-50 p-2.5 text-xs"><b className="text-accent-700">Finder private details:</b> {c.private_details || 'None given — check the answers carefully.'}</p>
            <ul className="mt-2.5 space-y-1.5 text-xs">{c.answers.map((a, i) => <li key={i}><span className="text-slate-500">{c.questions[i]}</span><br /><span className="font-medium text-ink">{a}</span></li>)}</ul>
            <div className="mt-3.5 flex gap-2">
              <button className="btn-primary !px-3.5 !py-2 text-xs" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, decision: 'APPROVED' })}>Approve</button>
              <button className="btn border border-red-200 bg-white !px-3.5 !py-2 text-xs text-red-700 hover:bg-red-50" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, decision: 'REJECTED' })}>Reject</button>
            </div>
          </li>))}</ul>}
    </section>
  );
}
