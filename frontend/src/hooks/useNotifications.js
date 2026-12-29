import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { API_URL, USE_MOCKS } from '../utils/constants';
// Unread count + live updates through SSE (GET /api/v1/notifications/stream).
export function useUnread(enabled = true) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['unread'], queryFn: async () => (await api.get('/notifications?unread=true')).unread ?? 0, enabled, refetchInterval: 60_000 });
  useEffect(() => {
    if (!enabled || USE_MOCKS) return;
    const es = new EventSource(`${API_URL}/api/v1/notifications/stream`, { withCredentials: true });
    es.onmessage = () => { qc.invalidateQueries({ queryKey: ['unread'] }); qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
    return () => es.close();
  }, [enabled, qc]);
  return q.data ?? 0;
}
