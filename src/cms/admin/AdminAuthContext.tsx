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
  role: 'owner';
}

export type SessionAal = 'aal1' | 'aal2' | null;

interface AdminAuthContextValue {
  status: AdminAuthStatus;
  session: Session | null;
  user: User | null;
  adminProfile: AdminUserProfile | null;
  sessionAal: SessionAal;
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
  const [sessionAal, setSessionAal] = useState<SessionAal>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const readJwtAal = (accessToken?: string): SessionAal => {
    if (!accessToken) return null;
    try {
      const parts = accessToken.split('.');
      if (parts.length < 2) return null;
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const payload = JSON.parse(atob(padded)) as { aal?: string };
      return payload.aal === 'aal2' ? 'aal2' : payload.aal === 'aal1' ? 'aal1' : null;
    } catch {
      return null;
    }
  };

  const verifyAdminRow = useCallback(
    async (activeSession: Session | null): Promise<{ authorized: boolean; message?: string }> => {
      const client = getSupabaseClient();
      if (!client) {
        setStatus('unconfigured');
        return { authorized: false, message: 'Supabase credentials are not configured.' };
      }

      if (!activeSession?.user) {
        setSession(null);
        setAdminProfile(null);
        setSessionAal(null);
        setStatus('unauthenticated');
        return { authorized: false, message: 'No active authenticated session.' };
      }

      // Check token expiry defensively
      if (activeSession.expires_at && activeSession.expires_at * 1000 <= Date.now()) {
        const message = 'Your admin session expired. Please sign in again.';
        setSession(null);
        setAdminProfile(null);
        setSessionAal(null);
        setStatus('expired');
        setAuthError(message);
        return { authorized: false, message };
      }

      setSession(activeSession);
      setSessionAal(readJwtAal(activeSession.access_token));

      const { data, error } = await client
        .from('admin_users')
        .select('user_id, email, role, active')
        .eq('user_id', activeSession.user.id)
        .eq('active', true)
        .eq('role', 'owner')
        .limit(2);

      if (error) {
        const message = 'Unable to verify owner authorization right now. Please try again.';
        setAdminProfile(null);
        setStatus('unauthorized');
        setAuthError(message);
        return { authorized: false, message };
      }

      const rows = Array.isArray(data) ? data : [];
      if (rows.length !== 1) {
        const message =
          'This account is authenticated but has not been provisioned as the sole active owner in public.admin_users. Public sign-ups and legacy roles cannot access the CMS.';
        setAdminProfile(null);
        setStatus('unauthorized');
        setAuthError(message);
        return { authorized: false, message };
      }

      const row = rows[0] as { user_id?: unknown; email?: unknown; role?: unknown; active?: unknown };
      if (row.user_id !== activeSession.user.id || row.active !== true || row.role !== 'owner') {
        const message = 'Owner authorization check failed for this account.';
        setAdminProfile(null);
        setStatus('unauthorized');
        setAuthError(message);
        return { authorized: false, message };
      }

      setAdminProfile({
        userId: String(row.user_id),
        email: String(row.email ?? ''),
        role: 'owner',
      });
      setAuthError(null);
      setStatus('authenticated');
      return { authorized: true };
    },
    []
  );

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
      const authCheck = await verifyAdminRow(data.session);
      if (!authCheck.authorized) {
        return {
          ok: false,
          message: authCheck.message ?? 'This account is not authorized to access the CMS.',
        };
      }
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
    setSessionAal(null);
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
      sessionAal,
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
      sessionAal,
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
