import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../utils/constants';

// The version-pinned Supabase JS browser bundle is loaded in index.html.
const createClient = window.supabase?.createClient;
const unavailableError = () => new Error('Supabase Auth could not load. Check your internet connection and the Supabase JS CDN script.');

export const supabase = createClient
  ? createClient(
      SUPABASE_URL || 'https://example.supabase.co',
      SUPABASE_PUBLISHABLE_KEY || 'missing-publishable-key',
      {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
        },
      },
    )
  : {
      auth: {
        getSession: async () => ({ data: { session: null }, error: unavailableError() }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signInWithOAuth: async () => ({ error: unavailableError() }),
        signInWithPassword: async () => ({ data: null, error: unavailableError() }),
        signUp: async () => ({ data: null, error: unavailableError() }),
        resetPasswordForEmail: async () => ({ error: unavailableError() }),
        signOut: async () => ({ error: null }),
      },
    };
