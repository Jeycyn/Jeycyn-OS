import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
    : undefined;

const supabaseAnonKey =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()
    : undefined;

function looksLikePlaceholder(val?: string): boolean {
  if (!val) return true;
  return (
    val.includes('YOUR_PROJECT_REF') ||
    val.includes('YOUR_SUPABASE_ANON_KEY') ||
    val.length < 12
  );
}

export const isSupabaseConfigured: boolean =
  !looksLikePlaceholder(supabaseUrl) &&
  !looksLikePlaceholder(supabaseAnonKey) &&
  Boolean(supabaseUrl?.startsWith('https://') || supabaseUrl?.startsWith('http://'));

let cachedClient: SupabaseClient | null = null;

/**
 * Browser-safe Supabase client initialized ONLY with public anon credentials.
 * Service-role keys are strictly forbidden in frontend code.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !supabaseUrl || !supabaseAnonKey) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
