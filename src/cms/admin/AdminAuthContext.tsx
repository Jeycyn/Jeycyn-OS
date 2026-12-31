import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase/client';
import {
  TEMPORARY_VERIFICATION_ERROR_MESSAGE,
  UNAUTHORIZED_OWNER_MESSAGE,
  buildAdminRedirectUrl,
  createVerificationCoordinator,
  isValidEmailInput,
  mapMagicLinkResult,
  mapPasswordSignInError,
  mapRecoveryRequestResult,
  mapUpdatePasswordError,
  parseAuthCallbackFromUrl,
  validateNewPassword,
} from './authHelpers';

export type AdminAuthStatus =
  | 'unconfigured'
  | 'checking'
  | 'unauthenticated'
  | 'recovery'
  | 'verification_error'
  | 'unauthorized'
  | 'authenticated'
  | 'expired';

export interface AdminUserProfile {
  userId: string;
  email: string;
  role: 'owner';
}

export type SessionAal = 'aal1' | 'aal2' | null;

const RECOVERY_STORAGE_KEY = 'jeycyn:admin_recovery_pending';

function readStoredRecoveryFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(RECOVERY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredRecoveryFlag(pending: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (pending) {
      window.sessionStorage.setItem(RECOVERY_STORAGE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(RECOVERY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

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
  updatePassword: (
    newPassword: string,
    confirmPassword: string
  ) => Promise<{ ok: boolean; message?: string }>;
  cancelRecovery: () => Promise<void>;
  clearAuthError: () => void;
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

  const recoveryModeRef = useRef<boolean>(readStoredRecoveryFlag());
  const coordinatorRef = useRef(createVerificationCoordinator());
  const mountedRef = useRef<boolean>(true);
  const awaitingCallbackEventRef = useRef<boolean>(false);
  const callbackFallbackTimerRef = useRef<number | null>(null);
  const scheduledTimersRef = useRef<Set<number>>(new Set());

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

  const setRecoveryActive = useCallback((active: boolean) => {
    recoveryModeRef.current = active;
    writeStoredRecoveryFlag(active);
  }, []);

  const clearScheduledTimers = useCallback(() => {
    if (callbackFallbackTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(callbackFallbackTimerRef.current);
      callbackFallbackTimerRef.current = null;
    }
    if (typeof window !== 'undefined') {
      for (const timerId of scheduledTimersRef.current) {
        window.clearTimeout(timerId);
      }
    }
    scheduledTimersRef.current.clear();
  }, []);

  const clearLocalSessionState = useCallback(
    (nextStatus: AdminAuthStatus, nextError: string | null = null) => {
      coordinatorRef.current.reset();
      setRecoveryActive(false);
      setSession(null);
      setAdminProfile(null);
      setSessionAal(null);
      setAuthError(nextError);
      setStatus(nextStatus);
    },
    [setRecoveryActive]
  );

  const verifyAdminRow = useCallback(
    async (
      activeSession: Session | null,
      options?: { preserveAuthError?: boolean }
    ): Promise<{ authorized: boolean; transientError?: boolean; message?: string }> => {
      const client = getSupabaseClient();
      if (!client) {
        if (mountedRef.current) {
          setStatus('unconfigured');
        }
        return { authorized: false, message: 'Supabase credentials are not configured.' };
      }

      if (!activeSession?.user) {
        if (mountedRef.current) {
          setRecoveryActive(false);
          setSession(null);
          setAdminProfile(null);
          setSessionAal(null);
          if (!options?.preserveAuthError) {
            setAuthError(null);
          }
          setStatus('unauthenticated');
        }
        return { authorized: false, message: 'No active authenticated session.' };
      }

      // Check token expiry defensively
      if (activeSession.expires_at && activeSession.expires_at * 1000 <= Date.now()) {
        const message = 'Your admin session expired. Please sign in again.';
        if (mountedRef.current) {
          clearLocalSessionState('expired', message);
        }
        return { authorized: false, message };
      }

      // Strict recovery isolation: never grant CMS workspace access while a
      // password recovery session has not completed updatePassword().
      if (recoveryModeRef.current) {
        if (mountedRef.current) {
          setSession(activeSession);
          setSessionAal(readJwtAal(activeSession.access_token));
          setAdminProfile(null);
          if (!options?.preserveAuthError) {
            setAuthError(null);
          }
          setStatus('recovery');
        }
        return {
          authorized: false,
          message: 'Please set a new password before accessing the CMS.',
        };
      }

      const dedupeKey = `${activeSession.user.id}:${activeSession.access_token ?? 'no-token'}`;
      const seqId = coordinatorRef.current.nextSequence();

      return coordinatorRef.current.runDeduplicated(dedupeKey, async () => {
        if (mountedRef.current) {
          setSession(activeSession);
          setSessionAal(readJwtAal(activeSession.access_token));
        }

        let data: unknown = null;
        let error: { message?: string } | null = null;
        try {
          const result = await client
            .from('admin_users')
            .select('user_id, email, role, active')
            .eq('user_id', activeSession.user.id)
            .eq('active', true)
            .eq('role', 'owner')
            .limit(2);
          data = result.data;
          error = result.error;
        } catch (err) {
          error = { message: err instanceof Error ? err.message : 'Network error' };
        }

        if (!mountedRef.current || !coordinatorRef.current.isLatest(seqId)) {
          return { authorized: false, message: 'Verification superseded by a newer session state.' };
        }

        // Guard again in case PASSWORD_RECOVERY arrived while the query was in flight.
        if (recoveryModeRef.current) {
          setAdminProfile(null);
          setStatus('recovery');
          return {
            authorized: false,
            message: 'Please set a new password before accessing the CMS.',
          };
        }

        if (error) {
          setAdminProfile(null);
          setStatus('verification_error');
          setAuthError(TEMPORARY_VERIFICATION_ERROR_MESSAGE);
          return {
            authorized: false,
            transientError: true,
            message: TEMPORARY_VERIFICATION_ERROR_MESSAGE,
          };
        }

        const rows = Array.isArray(data) ? data : [];
        if (rows.length !== 1) {
          setAdminProfile(null);
          setStatus('unauthorized');
          setAuthError(UNAUTHORIZED_OWNER_MESSAGE);
          return { authorized: false, message: UNAUTHORIZED_OWNER_MESSAGE };
        }

        const row = rows[0] as {
          user_id?: unknown;
          email?: unknown;
          role?: unknown;
          active?: unknown;
        };
        if (row.user_id !== activeSession.user.id || row.active !== true || row.role !== 'owner') {
          const message = 'Owner authorisation check failed for this account.';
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
      });
    },
    [clearLocalSessionState, setRecoveryActive]
  );

  useEffect(() => {
    mountedRef.current = true;
    const client = getSupabaseClient();
    if (!client) {
      setStatus('unconfigured');
      return;
    }

    let callbackErrorMessage: string | null = null;
    if (typeof window !== 'undefined') {
      const parsed = parseAuthCallbackFromUrl(window.location);
      if (parsed.hasRecoveryHint) {
        setRecoveryActive(true);
      }
      if (parsed.hasPkceCode || parsed.hasImplicitTokens) {
        awaitingCallbackEventRef.current = true;
      }
      if (parsed.hasAuthError) {
        callbackErrorMessage = parsed.errorMessage;
        setAuthError(callbackErrorMessage);
        if (parsed.cleanedPath) {
          window.history.replaceState(window.history.state, '', parsed.cleanedPath);
        }
      }
    }

    const scheduleVerify = (
      nextSession: Session | null,
      options?: { preserveAuthError?: boolean }
    ) => {
      if (typeof window === 'undefined') {
        void verifyAdminRow(nextSession, options);
        return;
      }
      const timerId = window.setTimeout(() => {
        scheduledTimersRef.current.delete(timerId);
        if (!mountedRef.current) return;
        void verifyAdminRow(nextSession, options);
      }, 0);
      scheduledTimersRef.current.add(timerId);
    };

    const { data: subscription } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!mountedRef.current) return;

      if (callbackFallbackTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(callbackFallbackTimerRef.current);
        callbackFallbackTimerRef.current = null;
      }
      awaitingCallbackEventRef.current = false;

      if (event === 'SIGNED_OUT') {
        clearLocalSessionState('unauthenticated', null);
        return;
      }

      if (event === 'TOKEN_REFRESHED' && !nextSession) {
        clearLocalSessionState('expired', 'Your admin session expired. Please sign in again.');
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        coordinatorRef.current.reset();
        setRecoveryActive(true);
        setSession(nextSession);
        setSessionAal(readJwtAal(nextSession?.access_token));
        setAdminProfile(null);
        setAuthError(null);
        setStatus(nextSession ? 'recovery' : 'unauthenticated');
        return;
      }

      if (event === 'INITIAL_SESSION' && !nextSession && callbackErrorMessage) {
        setSession(null);
        setAdminProfile(null);
        setSessionAal(null);
        setStatus('unauthenticated');
        return;
      }

      // Never await Supabase client calls directly inside onAuthStateChange.
      scheduleVerify(nextSession, {
        preserveAuthError: !nextSession && Boolean(callbackErrorMessage),
      });
    });

    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mountedRef.current) return;
        if (error) {
          setSession(null);
          setAdminProfile(null);
          setSessionAal(null);
          setAuthError(
            callbackErrorMessage ??
              'Unable to restore your admin session. Please sign in again.'
          );
          setStatus('unauthenticated');
          return;
        }

        if (!data.session) {
          if (recoveryModeRef.current) {
            setRecoveryActive(false);
          }
          setSession(null);
          setAdminProfile(null);
          setSessionAal(null);
          setStatus('unauthenticated');
          return;
        }

        // Wait briefly for onAuthStateChange to deliver PASSWORD_RECOVERY vs SIGNED_IN
        // when exchanging a URL callback token/code so recovery never flashes CMS access.
        if (awaitingCallbackEventRef.current && typeof window !== 'undefined') {
          if (callbackFallbackTimerRef.current !== null) {
            window.clearTimeout(callbackFallbackTimerRef.current);
          }
          callbackFallbackTimerRef.current = window.setTimeout(() => {
            callbackFallbackTimerRef.current = null;
            if (!mountedRef.current) return;
            awaitingCallbackEventRef.current = false;
            void verifyAdminRow(data.session);
          }, 250);
          return;
        }

        void verifyAdminRow(data.session);
      })
      .catch(() => {
        if (!mountedRef.current) return;
        setSession(null);
        setAdminProfile(null);
        setSessionAal(null);
        setAuthError(
          callbackErrorMessage ??
            'Unable to reach the authentication service. Please try again.'
        );
        setStatus('unauthenticated');
      });

    return () => {
      mountedRef.current = false;
      clearScheduledTimers();
      subscription.subscription.unsubscribe();
    };
  }, [clearLocalSessionState, clearScheduledTimers, setRecoveryActive, verifyAdminRow]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithPassword = useCallback(
    async (email: string, password: string) => {
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, message: 'Supabase credentials are not configured.' };
      }
      if (!isValidEmailInput(email) || !password) {
        const message = 'Please enter a valid email address and password.';
        setAuthError(message);
        return { ok: false, message };
      }
      setAuthError(null);
      setRecoveryActive(false);
      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          const message = mapPasswordSignInError(error);
          setAuthError(message);
          return { ok: false, message };
        }
        const authCheck = await verifyAdminRow(data.session);
        if (!authCheck.authorized) {
          return {
            ok: false,
            message: authCheck.message ?? 'This account is not authorised to access the CMS.',
          };
        }
        return { ok: true };
      } catch (err) {
        const message = mapPasswordSignInError(
          err instanceof Error ? { message: err.message } : { message: 'Failed to fetch' }
        );
        setAuthError(message);
        return { ok: false, message };
      }
    },
    [setRecoveryActive, verifyAdminRow]
  );

  const signInWithMagicLink = useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, message: 'Supabase credentials are not configured.' };
    }
    if (!isValidEmailInput(email)) {
      const message = 'Please enter a valid email address.';
      setAuthError(message);
      return { ok: false, message };
    }
    setAuthError(null);
    const redirectTo =
      typeof window !== 'undefined' ? buildAdminRedirectUrl(window.location.origin) : undefined;
    try {
      const { error } = await client.auth.signInWithOtp({
        email: email.trim(),
        options: {
          shouldCreateUser: false, // Prevents public self-registration
          emailRedirectTo: redirectTo,
        },
      });
      const result = mapMagicLinkResult(error);
      if (!result.ok) {
        setAuthError(result.message);
      }
      return result;
    } catch (err) {
      const result = mapMagicLinkResult(
        err instanceof Error ? { message: err.message } : { message: 'Failed to fetch' }
      );
      setAuthError(result.message);
      return result;
    }
  }, []);

  const requestPasswordRecovery = useCallback(async (email: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, message: 'Supabase credentials are not configured.' };
    }
    if (!isValidEmailInput(email)) {
      const message = 'Please enter a valid email address.';
      setAuthError(message);
      return { ok: false, message };
    }
    setAuthError(null);
    const redirectTo =
      typeof window !== 'undefined' ? buildAdminRedirectUrl(window.location.origin) : undefined;
    try {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      const result = mapRecoveryRequestResult(error);
      if (!result.ok) {
        setAuthError(result.message);
      }
      return result;
    } catch (err) {
      const result = mapRecoveryRequestResult(
        err instanceof Error ? { message: err.message } : { message: 'Failed to fetch' }
      );
      setAuthError(result.message);
      return result;
    }
  }, []);

  const updatePassword = useCallback(
    async (newPassword: string, confirmPassword: string) => {
      const client = getSupabaseClient();
      if (!client) {
        return { ok: false, message: 'Supabase credentials are not configured.' };
      }
      if (!recoveryModeRef.current) {
        return {
          ok: false,
          message: 'No active password recovery session was found. Please request a new link.',
        };
      }
      const strength = validateNewPassword(newPassword, confirmPassword);
      if (!strength.valid) {
        setAuthError(strength.message ?? 'Please choose a stronger password.');
        return { ok: false, message: strength.message };
      }
      setAuthError(null);
      try {
        const { error } = await client.auth.updateUser({ password: newPassword });
        if (error) {
          const message = mapUpdatePasswordError(error);
          setAuthError(message);
          return { ok: false, message };
        }

        // Only exit recovery mode after Supabase confirms the password update.
        setRecoveryActive(false);

        const { data: refreshed } = await client.auth.getSession();
        const activeSession = refreshed.session ?? session;
        const authCheck = await verifyAdminRow(activeSession);
        if (!authCheck.authorized) {
          return {
            ok: false,
            message:
              authCheck.message ??
              'Your password was updated, but this account is not authorised to access the CMS.',
          };
        }

        return { ok: true, message: 'Your password has been updated.' };
      } catch (err) {
        const message = mapUpdatePasswordError(
          err instanceof Error ? { message: err.message } : { message: 'Failed to fetch' }
        );
        setAuthError(message);
        return { ok: false, message };
      }
    },
    [session, setRecoveryActive, verifyAdminRow]
  );

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    clearScheduledTimers();
    if (client) {
      try {
        await client.auth.signOut();
      } catch {
        // Proceed with local state cleanup even if network sign-out fails.
      }
    }
    clearLocalSessionState(isSupabaseConfigured ? 'unauthenticated' : 'unconfigured', null);
  }, [clearLocalSessionState, clearScheduledTimers]);

  const cancelRecovery = useCallback(async () => {
    await signOut();
  }, [signOut]);

  const recheckAuthorization = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setStatus('checking');
    setAuthError(null);
    try {
      const { data, error } = await client.auth.getSession();
      if (error || !data.session) {
        clearLocalSessionState('unauthenticated', null);
        return;
      }
      await verifyAdminRow(data.session);
    } catch {
      setStatus('verification_error');
      setAuthError(TEMPORARY_VERIFICATION_ERROR_MESSAGE);
    }
  }, [clearLocalSessionState, verifyAdminRow]);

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
      updatePassword,
      cancelRecovery,
      clearAuthError,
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
      updatePassword,
      cancelRecovery,
      clearAuthError,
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
