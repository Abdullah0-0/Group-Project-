import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '../services/api';
import { Skeleton, Empty, ErrorNote } from '../components/ui';
import { timeAgo } from '../utils/format';

export default function Notifications() {
  const qc = useQueryClient(); const nav = useNavigate(); const sentinel = useRef();
  const q = useInfiniteQuery({ queryKey: ['notifications'], queryFn: ({ pageParam }) => api.get(`/notifications${pageParam ? `?cursor=${pageParam}` : ''}`), initialPageParam: null, getNextPageParam: (p) => p.nextCursor });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['unread'] }); };
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: refresh });
  const open = useMutation({ mutationFn: (n) => api.patch(`/notifications/${n.id}`, { is_read: true }), onSuccess: (_, n) => { refresh(); n.link && nav(n.link); } });
  useEffect(() => { const el = sentinel.current; if (!el) return; const io = new IntersectionObserver(([e]) => e.isIntersecting && q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()); io.observe(el); return () => io.disconnect(); }, [q]);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="mx-auto max-w-2xl space-y-4"><div className="flex items-center justify-between"><h1 className="font-serif text-3xl font-semibold text-ink">Notifications</h1><button className="btn-ghost" onClick={() => readAll.mutate()}><CheckCheck className="h-4 w-4" strokeWidth={1.6} />Mark all read</button></div>
      <ErrorNote error={q.error} />
      {q.isLoading ? <Skeleton className="h-40" /> : !items.length ? <Empty icon={Bell} title="All caught up" text="Matches, claim updates, and deadline notices appear here." /> :
        <ul className="space-y-2">{items.map((n) => <li key={n.id}><button onClick={() => open.mutate(n)} className={`glass flex w-full items-start gap-3 p-3.5 text-left transition-colors hover:bg-white ${n.is_read ? '' : 'border-l-4 !border-l-brand-600'}`}><Bell className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" strokeWidth={1.6} /><span className="flex-1"><b className="block text-sm font-semibold text-ink">{n.title}</b><span className="text-sm text-slate-600">{n.body}</span></span><span className="shrink-0 text-xs tabular-nums text-slate-500">{timeAgo(n.created_at)}</span></button></li>)}</ul>}
      <div ref={sentinel} className="h-4" />
    </div>
  );
}
