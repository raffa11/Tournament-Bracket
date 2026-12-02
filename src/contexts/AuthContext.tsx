import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { resolveAdminAccessStatus } from '../lib/auth';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AdminAccessStatus, AdminProfile } from '../types/tournament';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: AdminProfile | null;
  accessStatus: AdminAccessStatus;
  authError: string | null;
  submitting: boolean;
  signIn: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface DbProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  role: AdminProfile['role'];
  is_active: boolean;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return null;
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, role, is_active')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    const row = data as DbProfileRow;
    return {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      isActive: row.is_active,
    } satisfies AdminProfile;
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setLoading(false);
      return;
    }

    let mounted = true;

    const bootstrapSession = async () => {
      try {
        const {
          data: { session: currentSession },
        } = await client.auth.getSession();

        if (!mounted) return;
        setSession(currentSession);

        if (currentSession?.user) {
          const loaded = await loadProfile(currentSession.user.id);
          if (mounted) setProfile(loaded);
        } else {
          setProfile(null);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    bootstrapSession();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        const loaded = await loadProfile(nextSession.user.id);
        if (mounted) setProfile(loaded);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      if (!supabase) {
        setAuthError(
          'Konfigurasi Supabase belum tersedia. Tambahkan VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY terlebih dahulu.'
        );
        return false;
      }

      const trimmedEmail = email.trim().toLowerCase();
      if (!trimmedEmail || !password) {
        setAuthError('Email dan kata sandi wajib diisi.');
        return false;
      }

      setSubmitting(true);
      setAuthError(null);

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error) {
          setAuthError('Email atau kata sandi admin tidak valid.');
          return false;
        }

        if (data.user) {
          const loaded = await loadProfile(data.user.id);
          setProfile(loaded);
        }
        return true;
      } catch {
        setAuthError('Terjadi kendala koneksi ke layanan autentikasi Supabase.');
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [loadProfile]
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    setSubmitting(true);
    try {
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
      setAuthError(null);
    } finally {
      setSubmitting(false);
    }
  }, []);

  const accessStatus = useMemo(
    () =>
      resolveAdminAccessStatus({
        loading,
        configured: isSupabaseConfigured,
        hasSession: Boolean(session?.user),
        profile,
      }),
    [loading, session, profile]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      accessStatus,
      authError,
      submitting,
      signIn,
      signOut,
      clearAuthError: () => setAuthError(null),
    }),
    [session, profile, accessStatus, authError, submitting, signIn, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
