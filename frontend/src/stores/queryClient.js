import { QueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } });
export const meQuery = { queryKey: ['me'], queryFn: async () => { try { return await api.get('/auth/me'); } catch (e) { if (e.status === 401 || e.status === 403) return null; throw e; } } };
