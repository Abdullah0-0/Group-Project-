import { useQuery, useQueryClient } from '@tanstack/react-query';
import { meQuery } from '../stores/queryClient';
import { api } from '../services/api';
import { USE_MOCKS } from '../utils/constants';
import { setMockUser } from '../services/mock';
export function useAuth() {
  const qc = useQueryClient();
  const { data: user, isLoading } = useQuery(meQuery);
  return {
    user, isLoading, isAdmin: !!user?.roles?.includes('ADMIN'),
    mockSignIn: (email) => { setMockUser(email || 'zalandii@uop.edu.pk'); sessionStorage.setItem('clf-mock-in', '1'); return qc.invalidateQueries({ queryKey: ['me'] }); },
    logout: async () => { await api.post('/auth/logout'); sessionStorage.removeItem('clf-mock-in'); qc.clear(); window.location.assign('/'); },
  };
}
