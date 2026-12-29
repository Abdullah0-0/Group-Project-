import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { API_URL, USE_MOCKS } from '../utils/constants';
import { supabase } from '../lib/supabase';

export function useUnread(enabled = true) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['unread'],
    queryFn: async () => (await api.get('/notifications?unread=true')).unread ?? 0,
    enabled,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!enabled || USE_MOCKS) return undefined;
    const controller = new AbortController();
    let lastEventId = '';

    const connect = async () => {
      while (!controller.signal.aborted) {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session?.access_token) return;
          const headers = { Authorization: `Bearer ${session.access_token}` };
          if (lastEventId) headers['Last-Event-ID'] = lastEventId;
          const response = await fetch(`${API_URL}/api/v1/notifications/stream`, {
            headers,
            signal: controller.signal,
          });
          if (!response.ok || !response.body) throw new Error(`Notification stream failed (${response.status})`);
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (!controller.signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split('\n\n');
            buffer = events.pop() || '';
            for (const event of events) {
              const id = event.match(/^id:\s*(.+)$/m)?.[1];
              if (id) lastEventId = id;
              if (/^data:/m.test(event)) {
                qc.invalidateQueries({ queryKey: ['unread'] });
                qc.invalidateQueries({ queryKey: ['notifications'] });
                qc.invalidateQueries({ queryKey: ['dashboard'] });
              }
            }
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          console.warn('[notifications] stream disconnected:', error.message);
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    };

    connect();
    return () => controller.abort();
  }, [enabled, qc]);

  return q.data ?? 0;
}
