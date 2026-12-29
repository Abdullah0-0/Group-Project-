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
    <div className="mx-auto max-w-xl space-y-4"><h1 className="text-3xl font-extrabold">Profile</h1>
      <section className="glass flex items-center gap-4 p-5"><span className="grid h-16 w-16 place-items-center overflow-hidden rounded-full bg-brand-700 text-2xl font-bold text-white">{user.avatar_url ? <img src={user.avatar_url} alt="" /> : user.name[0]}</span><div><b className="text-lg">{user.name}</b><p className="text-sm text-slate-600">{user.email}</p><p className="mt-1 flex flex-wrap gap-1">{user.roles.map((r) => <span key={r} className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-800">{r.replace('_', '/').toLowerCase()}</span>)}</p></div></section>
      <button className="btn-ghost" onClick={logout}><LogOut className="h-4 w-4" />Sign out</button>
      <section className="glass border-red-200 p-5"><h2 className="font-extrabold text-red-700">Delete account</h2><p className="text-sm text-slate-600">Your personal details and private item information are anonymized within 30 days. This can't be undone.</p><ErrorNote error={del.error} />
        {!ask ? <button className="btn mt-3 border border-red-300 text-red-700" onClick={() => setAsk(true)}><Trash2 className="h-4 w-4" />Delete my account</button> : <div className="mt-3 flex gap-2"><button className="btn bg-red-600 text-white" onClick={() => del.mutate()} disabled={del.isPending}>Yes, delete</button><button className="btn-ghost" onClick={() => setAsk(false)}>Keep account</button></div>}</section>
    </div>
  );
}
