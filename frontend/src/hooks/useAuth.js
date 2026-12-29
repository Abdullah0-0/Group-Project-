import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { meQuery } from '../stores/queryClient';
import { api } from '../services/api';
import { USE_MOCKS } from '../utils/constants';
import { setMockUser } from '../services/mock';
import { supabase } from '../lib/supabase';

export function useAuth() {
  const qc = useQueryClient();
  const { data: user, isLoading } = useQuery(meQuery);

  useEffect(() => {
    if (USE_MOCKS) return undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      qc.invalidateQueries({ queryKey: ['me'] });
    });
    return () => subscription.unsubscribe();
  }, [qc]);

  return {
    user,
    isLoading,
    isAdmin: !!user?.roles?.includes('ADMIN'),
    mockSignIn: (email) => {
      setMockUser(email || 'student@example.edu');
      sessionStorage.setItem('clf-mock-in', '1');
      return qc.invalidateQueries({ queryKey: ['me'] });
    },
    logout: async () => {
      if (USE_MOCKS) {
        await api.post('/auth/logout');
        sessionStorage.removeItem('clf-mock-in');
      } else {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      }
      qc.clear();
      window.location.assign('/');
    },
  };
}
