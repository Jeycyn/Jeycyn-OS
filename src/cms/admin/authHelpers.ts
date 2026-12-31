export const NEUTRAL_MAGIC_LINK_MESSAGE =
  'If this email belongs to a provisioned administrator, a one-time sign-in link has been sent.';

export const NEUTRAL_RECOVERY_MESSAGE =
  'If this email belongs to a provisioned administrator, password recovery instructions have been sent.';

export const GENERIC_INVALID_CREDENTIALS_MESSAGE =
  'Invalid email or password. Please check your credentials and try again.';

export const NETWORK_UNREACHABLE_MESSAGE =
  'Unable to reach the authentication service. Please check your internet connection, browser blockers, or Supabase configuration and try again.';

export const RATE_LIMITED_AUTH_MESSAGE =
  'Too many authentication requests were made recently. Please wait a moment and try again.';

export const TEMPORARY_VERIFICATION_ERROR_MESSAGE =
  'Unable to verify owner authorisation right now due to a temporary service error. Please retry in a moment.';

export const UNAUTHORIZED_OWNER_MESSAGE =
  'This account is authenticated but has not been provisioned as the sole active owner in public.admin_users. Public sign-ups and legacy roles cannot access the CMS.';

export const MIN_NEW_PASSWORD_LENGTH = 12;
export const MAX_NEW_PASSWORD_LENGTH = 128;

export interface AuthErrorLike {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
}

export interface ParsedAuthCallback {
  hasAuthError: boolean;
  errorMessage: string | null;
  errorCode: string | null;
  hasPkceCode: boolean;
  hasRecoveryHint: boolean;
  hasImplicitTokens: boolean;
  cleanedPath: string | null;
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '));
  } catch {
    return raw;
  }
}

function parseParamString(raw: string): URLSearchParams {
  const trimmed = raw.replace(/^[?#]/, '');
  return new URLSearchParams(trimmed);
}

/**
 * Inspects query and hash parameters on /admin after Supabase redirects back.
 * Extracts user-safe callback error messages and detects PKCE/recovery callbacks.
 */
export function parseAuthCallbackFromUrl(locationLike: {
  pathname: string;
  search?: string;
  hash?: string;
}): ParsedAuthCallback {
  const searchParams = parseParamString(locationLike.search ?? '');
  const hashParams = parseParamString(locationLike.hash ?? '');

  const rawError = searchParams.get('error') ?? hashParams.get('error');
  const rawErrorCode = searchParams.get('error_code') ?? hashParams.get('error_code');
  const rawErrorDescription =
    searchParams.get('error_description') ?? hashParams.get('error_description');
  const rawType = (searchParams.get('type') ?? hashParams.get('type') ?? '').toLowerCase();

  const hasPkceCode = searchParams.has('code');
  const hasImplicitTokens =
    hashParams.has('access_token') || hashParams.has('refresh_token');
  const hasRecoveryHint = rawType === 'recovery';

  const hasAuthError = Boolean(rawError || rawErrorCode || rawErrorDescription);
  let errorMessage: string | null = null;
  let errorCode: string | null = null;

  if (hasAuthError) {
    errorCode = (rawErrorCode || rawError || 'auth_callback_error').toLowerCase();
    errorMessage = mapCallbackErrorMessage(errorCode, rawErrorDescription);
  }

  let cleanedPath: string | null = null;
  if (hasAuthError) {
    const cleanSearch = new URLSearchParams(searchParams);
    for (const key of ['error', 'error_code', 'error_description']) {
      cleanSearch.delete(key);
    }
    const cleanHash = new URLSearchParams(hashParams);
    for (const key of ['error', 'error_code', 'error_description']) {
      cleanHash.delete(key);
    }
    const nextSearch = cleanSearch.toString();
    const nextHash = cleanHash.toString();
    cleanedPath =
      `${locationLike.pathname}` +
      `${nextSearch ? `?${nextSearch}` : ''}` +
      `${nextHash ? `#${nextHash}` : ''}`;
  }

  return {
    hasAuthError,
    errorMessage,
    errorCode,
    hasPkceCode,
    hasRecoveryHint,
    hasImplicitTokens,
    cleanedPath,
  };
}

export function mapCallbackErrorMessage(
  errorCode: string | null | undefined,
  rawDescription?: string | null
): string {
  const code = (errorCode ?? '').toLowerCase();
  const desc = safeDecode(rawDescription ?? '').toLowerCase();

  if (
    code === 'otp_expired' ||
    desc.includes('expired') ||
    desc.includes('invalid or has expired')
  ) {
    return 'This authentication link has expired or has already been used. Please request a new link.';
  }

  if (desc.includes('code verifier') || code === 'flow_state_not_found' || code === 'bad_code_verifier') {
    return 'This sign-in link must be opened in the same browser used to request it, or it has expired. Please request a new link.';
  }

  if (code === 'flow_state_expired') {
    return 'This sign-in session expired before completion. Please request a new link.';
  }

  if (code === 'access_denied' || desc.includes('invalid')) {
    return 'This authentication link is invalid or could not be verified. Please request a new link.';
  }

  return 'We could not complete sign-in from that link. Please request a new link and try again.';
}

export function isRetryableAuthNetworkError(error: AuthErrorLike | null | undefined): boolean {
  if (!error) return false;
  if (error.status === 0) return true;
  if (error.name === 'AuthRetryableFetchError' && (!error.status || error.status === 0)) {
    return true;
  }
  const msg = (error.message ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed') ||
    msg.includes('err_network')
  );
}

export function isRateLimitAuthError(error: AuthErrorLike | null | undefined): boolean {
  if (!error) return false;
  if (error.status === 429) return true;
  const code = (error.code ?? '').toLowerCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('security purposes') ||
    msg.includes('too many requests')
  );
}

export function isAccountEnumerationAuthError(error: AuthErrorLike | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toLowerCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === 'otp_disabled' ||
    code === 'signup_disabled' ||
    code === 'user_not_found' ||
    msg.includes('signups not allowed for otp') ||
    msg.includes('signups not allowed') ||
    msg.includes('user not found') ||
    msg.includes('email not found')
  );
}

export function mapPasswordSignInError(error: AuthErrorLike): string {
  if (isRetryableAuthNetworkError(error)) {
    return NETWORK_UNREACHABLE_MESSAGE;
  }
  if (isRateLimitAuthError(error)) {
    return RATE_LIMITED_AUTH_MESSAGE;
  }
  return GENERIC_INVALID_CREDENTIALS_MESSAGE;
}

export function mapMagicLinkResult(error: AuthErrorLike | null): {
  ok: boolean;
  message: string;
} {
  if (!error) {
    return { ok: true, message: NEUTRAL_MAGIC_LINK_MESSAGE };
  }
  if (isAccountEnumerationAuthError(error)) {
    return { ok: true, message: NEUTRAL_MAGIC_LINK_MESSAGE };
  }
  if (isRetryableAuthNetworkError(error)) {
    return { ok: false, message: NETWORK_UNREACHABLE_MESSAGE };
  }
  if (isRateLimitAuthError(error)) {
    return { ok: false, message: RATE_LIMITED_AUTH_MESSAGE };
  }
  return {
    ok: false,
    message: 'Unable to send a sign-in link right now. Please try again shortly.',
  };
}

export function mapRecoveryRequestResult(error: AuthErrorLike | null): {
  ok: boolean;
  message: string;
} {
  if (!error) {
    return { ok: true, message: NEUTRAL_RECOVERY_MESSAGE };
  }
  if (isAccountEnumerationAuthError(error)) {
    return { ok: true, message: NEUTRAL_RECOVERY_MESSAGE };
  }
  if (isRetryableAuthNetworkError(error)) {
    return { ok: false, message: NETWORK_UNREACHABLE_MESSAGE };
  }
  if (isRateLimitAuthError(error)) {
    return { ok: false, message: RATE_LIMITED_AUTH_MESSAGE };
  }
  return {
    ok: false,
    message: 'Unable to send recovery instructions right now. Please try again shortly.',
  };
}

export function mapUpdatePasswordError(error: AuthErrorLike): string {
  if (isRetryableAuthNetworkError(error)) {
    return NETWORK_UNREACHABLE_MESSAGE;
  }
  if (isRateLimitAuthError(error)) {
    return RATE_LIMITED_AUTH_MESSAGE;
  }
  const code = (error.code ?? '').toLowerCase();
  const msg = (error.message ?? '').toLowerCase();
  if (code === 'same_password' || msg.includes('different from the old password')) {
    return 'Your new password must be different from your current password.';
  }
  if (code === 'weak_password' || msg.includes('weak')) {
    return 'Please choose a stronger password that meets the security requirements.';
  }
  if (code === 'session_expired' || msg.includes('expired') || msg.includes('reauthentication')) {
    return 'Your recovery session has expired. Please request a new password recovery link.';
  }
  return 'Unable to update your password right now. Please try again or request a new recovery link.';
}

export function validateNewPassword(
  password: string,
  confirmPassword: string
): { valid: boolean; message?: string } {
  if (!password || password.length < MIN_NEW_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Password must be at least ${MIN_NEW_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password.length > MAX_NEW_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Password cannot exceed ${MAX_NEW_PASSWORD_LENGTH} characters.`,
    };
  }
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(password);
  const categories = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;

  if (categories < 3) {
    return {
      valid: false,
      message:
        'Use at least three of: lowercase letters, uppercase letters, numbers, and symbols.',
    };
  }
  if (password !== confirmPassword) {
    return {
      valid: false,
      message: 'Password confirmation does not match.',
    };
  }
  return { valid: true };
}

export function buildAdminRedirectUrl(origin: string | undefined): string | undefined {
  if (!origin) return undefined;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return `${parsed.origin}/admin`;
  } catch {
    return undefined;
  }
}

export function isValidEmailInput(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

/**
 * Coordinates owner verification calls so concurrent triggers for the same
 * user/token reuse a single in-flight promise, and stale results cannot
 * overwrite newer state.
 */
export interface VerificationCoordinatorResult {
  authorized: boolean;
  transientError?: boolean;
  message?: string;
}

export function createVerificationCoordinator() {
  let seq = 0;
  let inFlightKey: string | null = null;
  let inFlightPromise: Promise<VerificationCoordinatorResult> | null = null;

  return {
    nextSequence(): number {
      seq += 1;
      return seq;
    },
    isLatest(id: number): boolean {
      return id === seq;
    },
    runDeduplicated(
      key: string,
      task: () => Promise<VerificationCoordinatorResult>
    ): Promise<VerificationCoordinatorResult> {
      if (inFlightKey === key && inFlightPromise) {
        return inFlightPromise;
      }
      inFlightKey = key;
      const promise = task().finally(() => {
        if (inFlightKey === key && inFlightPromise === promise) {
          inFlightKey = null;
          inFlightPromise = null;
        }
      });
      inFlightPromise = promise;
      return promise;
    },
    reset(): void {
      seq += 1;
      inFlightKey = null;
      inFlightPromise = null;
    },
  };
}
