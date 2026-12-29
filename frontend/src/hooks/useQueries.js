import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
export const useLocations = () => useQuery({ queryKey: ['locations'], queryFn: () => api.get('/locations'), staleTime: 3600_000 });
// Dashboards poll every 60 s (spec) and also refresh on SSE push.
export const useDashboard = (kind) => useQuery({ queryKey: ['dashboard', kind], queryFn: () => api.get(`/dashboard/${kind}`), refetchInterval: 60_000, refetchOnWindowFocus: false });
