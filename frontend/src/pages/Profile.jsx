import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { LogOut, Trash2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { ErrorNote } from '../components/ui';

export default function Profile() {
  const { user, logout } = useAuth(); const [ask, setAsk] = useState(false);
  const del = useMutation({ mutationFn: () => api.del('/account'), onSuccess: logout });
  return (
    <div className="mx-auto max-w-xl space-y-4"><h1 className="font-serif text-3xl font-semibold text-ink">Profile</h1>
      <section className="glass flex items-center gap-4 p-5"><span className="grid h-14 w-14 place-items-center overflow-hidden rounded-full bg-brand-700 text-xl font-semibold text-white">{user.avatar_url ? <img src={user.avatar_url} alt="" /> : user.name[0]?.toUpperCase()}</span><div><b className="text-base font-semibold text-ink">{user.name}</b><p className="text-sm text-slate-600">{user.email}</p><p className="mt-1.5 flex flex-wrap gap-1.5">{user.roles.map((r) => <span key={r} className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-medium text-brand-800">{r.replace('_', '/').toLowerCase()}</span>)}</p></div></section>
      <button className="btn-ghost" onClick={logout}><LogOut className="h-4 w-4" strokeWidth={1.6} />Sign out</button>
      <section className="glass border-red-200 p-5"><h2 className="text-base font-semibold text-red-700">Delete account</h2><p className="mt-1 text-sm text-slate-600">Your account and personal records will be removed. This cannot be undone.</p><div className="mt-2"><ErrorNote error={del.error} /></div>
        {!ask ? <button className="btn mt-3 border border-red-200 bg-white text-red-700 hover:bg-red-50" onClick={() => setAsk(true)}><Trash2 className="h-4 w-4" strokeWidth={1.6} />Delete my account</button> : <div className="mt-3 flex gap-2"><button className="btn bg-red-600 text-white hover:bg-red-700" onClick={() => del.mutate()} disabled={del.isPending}>Yes, delete</button><button className="btn-ghost" onClick={() => setAsk(false)}>Keep account</button></div>}</section>
    </div>
  );
}
