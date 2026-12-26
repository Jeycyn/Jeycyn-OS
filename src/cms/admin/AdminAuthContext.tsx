import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase/client';

export type AdminAuthStatus =
  | 'unconfigured'
  | 'checking'
  | 'unauthenticated'
  | 'unauthorized'
  | 'authenticated'
  | 'expired';

export interface AdminUserProfile {
  userId: string;
  email: string;
  role: 'admin' | 'super_admin';
}

interface AdminAuthContextValue {
  status: AdminAuthStatus;
  session: Session | null;
  user: User | null;
  adminProfile: AdminUserProfile | null;
  authError: string | null;
  signInWithPassword: (email: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  signInWithMagicLink: (email: string) => Promise<{ ok: boolean; message?: string }>;
  requestPasswordRecovery: (email: string) => Promise<{ ok: boolean; message?: string }>;
  signOut: () => Promise<void>;
  recheckAuthorization: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<AdminAuthStatus>(() =>
    isSupabaseConfigured ? 'checking' : 'unconfigured'
  );
  const [session, setSession] = useState<Session | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminUserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const verifyAdminRow = useCallback(async (activeSession: Session | null) => {
    const client = getSupabaseClient();
    if (!client) {
      setStatus('unconfigured');
      return;
    }

    if (!activeSession?.user) {
      setSession(null);
      setAdminProfile(null);
      setStatus('unauthenticated');
      return;
    }

    // Check token expiry defensively
    if (activeSession.expires_at && activeSession.expires_at * 1000 <= Date.now()) {
      setSession(null);
      setAdminProfile(null);
      setStatus('expired');
      setAuthError('Your admin session expired. Please sign in again.');
      return;
    }

    setSession(activeSession);

    const { data, error } = await client
      .from('admin_users')
      .select('user_id, email, role, active')
      .eq('user_id', activeSession.user.id)
      .eq('active', true)
      .maybeSingle();

    if (error) {
      setAdminProfile(null);
      setStatus('unauthorized');
      setAuthError(`Authorization check failed: ${error.message}`);
      return;
    }

    if (!data) {
      setAdminProfile(null);
      setStatus('unauthorized');
      setAuthError(
        'This account is authenticated but has not been provisioned in public.admin_users. Public sign-ups cannot access the CMS.'
      );
      return;
    }

    setAdminProfile({
      userId: String(data.user_id),
      email: String(data.email),
      role: data.role === 'super_admin' ? 'super_admin' : 'admin',
    });
    setAuthError(null);
    setStatus('authenticated');
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setStatus('unconfigured');
      return;
    }

    let active = true;

    client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setAuthError(error.message);
        setStatus('unauthenticated');
        return;
      }
      void verifyAdminRow(data.session);
    });

    const { data: subscription } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setSession(null);
        setAdminProfile(null);
        setAuthError(null);
        setStatus('unauthenticated');
        return;
      }
      if (event === 'TOKEN_REFRESHED' && !nextSession) {
        setSession(null);
        setAdminProfile(null);
        setStatus('expired');
        return;
      }
      void verifyAdminRow(nextSession);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [verifyAdminRow]);

  const signInWithPassword = useCallback(
    async (email: string, password: string) => {
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, message: 'Supabase credentials are not configured.' };
      }
      setAuthError(null);
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setAuthError(error.message);
        return { ok: false, message: error.message };
      }
      await verifyAdminRow(data.session);
      return { ok: true };
    },
    [verifyAdminRow]
  );

  const signInWithMagicLink = useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, message: 'Supabase credentials are not configured.' };
    }
    setAuthError(null);
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/admin` : undefined;
    const { error } = await client.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false, // Prevents public self-registration
        emailRedirectTo: redirectTo,
      },
    });
    if (error) {
      setAuthError(error.message);
      return { ok: false, message: error.message };
    }
    return {
      ok: true,
      message: 'If this email is provisioned as an admin, a one-time sign-in link has been sent.',
    };
  }, []);

  const requestPasswordRecovery = useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, message: 'Supabase credentials are not configured.' };
    }
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/admin` : undefined;
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) {
      return { ok: false, message: error.message };
    }
    return {
      ok: true,
      message: 'Password recovery instructions dispatched if the email exists in Supabase Auth.',
    };
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    setSession(null);
    setAdminProfile(null);
    setAuthError(null);
    setStatus(isSupabaseConfigured ? 'unauthenticated' : 'unconfigured');
  }, []);

  const recheckAuthorization = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data } = await client.auth.getSession();
    await verifyAdminRow(data.session);
  }, [verifyAdminRow]);

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      status,
      session,
      user: session?.user ?? null,
      adminProfile,
      authError,
      signInWithPassword,
      signInWithMagicLink,
      requestPasswordRecovery,
      signOut,
      recheckAuthorization,
    }),
    [
      status,
      session,
      adminProfile,
      authError,
      signInWithPassword,
      signInWithMagicLink,
      requestPasswordRecovery,
      signOut,
      recheckAuthorization,
    ]
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
};

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used within AdminAuthProvider');
  }
  return ctx;
}
