import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseClientConfigValidation {
  valid: boolean;
  normalizedUrl: string | null;
  reason?: string;
}

function isLocalhostHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '[::1]';
}

function looksLikePlaceholder(val?: string): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (trimmed.length < 12) return true;
  return /YOUR_PROJECT_REF|YOUR_SUPABASE_ANON_KEY|PLACEHOLDER/i.test(trimmed);
}

/**
 * Validates public Supabase client credentials using the URL constructor.
 * Requires HTTPS for all non-local hosts and rejects embedded credentials,
 * query strings, fragments, or placeholder values.
 */
export function validateSupabaseClientConfig(
  rawUrl: string | undefined,
  rawAnonKey: string | undefined,
  options?: { allowHttpLocalhost?: boolean }
): SupabaseClientConfigValidation {
  const trimmedUrl = rawUrl?.trim();
  const trimmedKey = rawAnonKey?.trim();

  if (looksLikePlaceholder(trimmedUrl) || looksLikePlaceholder(trimmedKey)) {
    return {
      valid: false,
      normalizedUrl: null,
      reason: 'Supabase credentials are missing or contain placeholders.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl!);
  } catch {
    return {
      valid: false,
      normalizedUrl: null,
      reason: 'Supabase URL is not a valid URL.',
    };
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return {
      valid: false,
      normalizedUrl: null,
      reason: 'Supabase URL must not contain credentials, query parameters, or fragments.',
    };
  }

  const allowHttpLocalhost = options?.allowHttpLocalhost ?? true;
  const isLocal = isLocalhostHostname(parsed.hostname);
  if (parsed.protocol === 'http:') {
    if (!allowHttpLocalhost || !isLocal) {
      return {
        valid: false,
        normalizedUrl: null,
        reason: 'Supabase URL must use HTTPS outside local development.',
      };
    }
  } else if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalizedUrl: null,
      reason: 'Supabase URL must use the HTTPS protocol.',
    };
  }

  const pathname = parsed.pathname.replace(/\/+$/, '');
  if (pathname !== '' && pathname !== '/') {
    return {
      valid: false,
      normalizedUrl: null,
      reason: 'Supabase URL must be an origin without a custom path.',
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.origin,
  };
}

const rawSupabaseUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_SUPABASE_URL as string | undefined)
    : undefined;

const rawSupabaseAnonKey =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
    : undefined;

const isLocalDevRuntime =
  typeof import.meta !== 'undefined' && import.meta.env ? Boolean(import.meta.env.DEV) : false;

const validatedConfig = validateSupabaseClientConfig(rawSupabaseUrl, rawSupabaseAnonKey, {
  allowHttpLocalhost: isLocalDevRuntime,
});

const supabaseUrl = validatedConfig.normalizedUrl ?? undefined;
const supabaseAnonKey = rawSupabaseAnonKey?.trim();

export const isSupabaseConfigured: boolean = validatedConfig.valid;

let cachedClient: SupabaseClient | null = null;

/**
 * Browser-safe Supabase client initialized ONLY with public anon credentials.
 * Uses PKCE flow so auth tokens are never placed in URL hash fragments.
 * Service-role keys are strictly forbidden in frontend code.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !supabaseUrl || !supabaseAnonKey) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
