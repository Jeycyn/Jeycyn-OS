import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { validateSupabaseClientConfig } from '../src/lib/supabase/client.ts';
import {
  GENERIC_INVALID_CREDENTIALS_MESSAGE,
  NEUTRAL_MAGIC_LINK_MESSAGE,
  NEUTRAL_RECOVERY_MESSAGE,
  NETWORK_UNREACHABLE_MESSAGE,
  RATE_LIMITED_AUTH_MESSAGE,
  buildAdminRedirectUrl,
  createVerificationCoordinator,
  isValidEmailInput,
  mapMagicLinkResult,
  mapPasswordSignInError,
  mapRecoveryRequestResult,
  mapUpdatePasswordError,
  parseAuthCallbackFromUrl,
  validateNewPassword,
} from '../src/cms/admin/authHelpers.ts';

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

test('validateSupabaseClientConfig enforces URL constructor, HTTPS outside localhost, and rejects invalid/placeholder inputs', () => {
  // Missing / placeholder
  assert.equal(validateSupabaseClientConfig(undefined, 'valid-anon-key-12345').valid, false);
  assert.equal(
    validateSupabaseClientConfig('https://YOUR_PROJECT_REF.supabase.co', 'valid-anon-key-12345').valid,
    false
  );
  assert.equal(
    validateSupabaseClientConfig('https://proj.supabase.co', 'YOUR_SUPABASE_ANON_KEY').valid,
    false
  );
  assert.equal(validateSupabaseClientConfig('https://proj.supabase.co', 'short').valid, false);

  // Malformed URL
  assert.equal(validateSupabaseClientConfig('not-a-url', 'valid-anon-key-12345').valid, false);

  // Credentials, query string, fragment, or custom path
  assert.equal(
    validateSupabaseClientConfig('https://user:pass@proj.supabase.co', 'valid-anon-key-12345').valid,
    false
  );
  assert.equal(
    validateSupabaseClientConfig('https://proj.supabase.co?foo=bar', 'valid-anon-key-12345').valid,
    false
  );
  assert.equal(
    validateSupabaseClientConfig('https://proj.supabase.co#frag', 'valid-anon-key-12345').valid,
    false
  );
  assert.equal(
    validateSupabaseClientConfig('https://proj.supabase.co/rest/v1', 'valid-anon-key-12345').valid,
    false
  );

  // HTTP rejected for non-local hosts and rejected for localhost when disabled (production build)
  assert.equal(
    validateSupabaseClientConfig('http://proj.supabase.co', 'valid-anon-key-12345', {
      allowHttpLocalhost: true,
    }).valid,
    false
  );
  assert.equal(
    validateSupabaseClientConfig('http://localhost:54321', 'valid-anon-key-12345', {
      allowHttpLocalhost: false,
    }).valid,
    false
  );

  // HTTP localhost allowed only in local dev
  const localOk = validateSupabaseClientConfig('http://127.0.0.1:54321/', 'valid-anon-key-12345', {
    allowHttpLocalhost: true,
  });
  assert.equal(localOk.valid, true);
  assert.equal(localOk.normalizedUrl, 'http://127.0.0.1:54321');

  // Valid HTTPS production URL normalised to origin without trailing slash
  const prodOk = validateSupabaseClientConfig('https://proj.supabase.co/', 'valid-anon-key-12345', {
    allowHttpLocalhost: false,
  });
  assert.equal(prodOk.valid, true);
  assert.equal(prodOk.normalizedUrl, 'https://proj.supabase.co');
});

test('Supabase client enables PKCE flow and preserves session persistence/refresh', () => {
  const clientSource = readProjectFile('src/lib/supabase/client.ts');
  assert.match(clientSource, /flowType:\s*'pkce'/);
  assert.match(clientSource, /persistSession:\s*true/);
  assert.match(clientSource, /autoRefreshToken:\s*true/);
  assert.match(clientSource, /detectSessionInUrl:\s*true/);
  assert.match(clientSource, /allowHttpLocalhost:\s*isLocalDevRuntime/);
});

test('password authentication maps errors generically and handles network/rate-limit safely', () => {
  assert.equal(
    mapPasswordSignInError({ message: 'Invalid login credentials', status: 400 }),
    GENERIC_INVALID_CREDENTIALS_MESSAGE
  );
  assert.equal(
    mapPasswordSignInError({ message: 'Email not confirmed', status: 400 }),
    GENERIC_INVALID_CREDENTIALS_MESSAGE
  );
  assert.equal(
    mapPasswordSignInError({ message: 'Failed to fetch', name: 'AuthRetryableFetchError', status: 0 }),
    NETWORK_UNREACHABLE_MESSAGE
  );
  assert.equal(
    mapPasswordSignInError({ message: 'Too many requests', status: 429 }),
    RATE_LIMITED_AUTH_MESSAGE
  );
  assert.equal(isValidEmailInput('jeff@example.com'), true);
  assert.equal(isValidEmailInput('not-an-email'), false);
});

test('magic link suppresses account-enumeration errors and surfaces network/rate-limit failures cleanly', () => {
  assert.deepEqual(mapMagicLinkResult(null), { ok: true, message: NEUTRAL_MAGIC_LINK_MESSAGE });
  assert.deepEqual(
    mapMagicLinkResult({ message: 'Signups not allowed for otp', status: 422, code: 'otp_disabled' }),
    { ok: true, message: NEUTRAL_MAGIC_LINK_MESSAGE }
  );
  assert.deepEqual(
    mapMagicLinkResult({ message: 'User not found', status: 400 }),
    { ok: true, message: NEUTRAL_MAGIC_LINK_MESSAGE }
  );
  assert.deepEqual(
    mapMagicLinkResult({ message: 'Failed to fetch', name: 'AuthRetryableFetchError', status: 0 }),
    { ok: false, message: NETWORK_UNREACHABLE_MESSAGE }
  );
  assert.deepEqual(
    mapMagicLinkResult({ message: 'For security purposes, you can only request this once every 60 seconds', status: 429 }),
    { ok: false, message: RATE_LIMITED_AUTH_MESSAGE }
  );

  // Redirect builder enforces origin + /admin
  assert.equal(buildAdminRedirectUrl('https://jeffbyron.vercel.app'), 'https://jeffbyron.vercel.app/admin');
  assert.equal(buildAdminRedirectUrl('https://preview-abc.vercel.app'), 'https://preview-abc.vercel.app/admin');
  assert.equal(buildAdminRedirectUrl('javascript:alert(1)'), undefined);
  assert.equal(buildAdminRedirectUrl('not-a-url'), undefined);
});

test('recovery request and update password error mapping + password strength validation', () => {
  assert.deepEqual(mapRecoveryRequestResult(null), { ok: true, message: NEUTRAL_RECOVERY_MESSAGE });
  assert.deepEqual(
    mapRecoveryRequestResult({ message: 'User not found', code: 'user_not_found' }),
    { ok: true, message: NEUTRAL_RECOVERY_MESSAGE }
  );
  assert.deepEqual(
    mapRecoveryRequestResult({ message: 'Failed to fetch', status: 0 }),
    { ok: false, message: NETWORK_UNREACHABLE_MESSAGE }
  );

  assert.equal(validateNewPassword('short', 'short').valid, false);
  assert.equal(validateNewPassword('alllowercasepassword', 'alllowercasepassword').valid, false);
  assert.equal(validateNewPassword('StrongPassw0rd!', 'DifferentPass0rd!').valid, false);
  assert.equal(validateNewPassword('StrongPassw0rd!', 'StrongPassw0rd!').valid, true);
  assert.equal(validateNewPassword('StrongPassw0rd', 'StrongPassw0rd').valid, true);
  assert.equal(validateNewPassword('a'.repeat(129), 'a'.repeat(129)).valid, false);

  assert.match(
    mapUpdatePasswordError({ code: 'same_password', message: 'New password should be different from the old password.' }),
    /different from your current password/i
  );
  assert.match(
    mapUpdatePasswordError({ code: 'session_expired', message: 'Session expired' }),
    /recovery session has expired/i
  );
  assert.equal(
    mapUpdatePasswordError({ message: 'Failed to fetch', status: 0 }),
    NETWORK_UNREACHABLE_MESSAGE
  );
});

test('parseAuthCallbackFromUrl handles expired, invalid, PKCE code-verifier, and recovery callback URLs', () => {
  const expiredHash = parseAuthCallbackFromUrl({
    pathname: '/admin',
    hash: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
  });
  assert.equal(expiredHash.hasAuthError, true);
  assert.equal(expiredHash.errorCode, 'otp_expired');
  assert.match(expiredHash.errorMessage ?? '', /expired or has already been used/i);
  assert.equal(expiredHash.cleanedPath, '/admin');

  const expiredQuery = parseAuthCallbackFromUrl({
    pathname: '/admin',
    search: '?error=access_denied&error_code=otp_expired&error_description=Link+expired',
  });
  assert.equal(expiredQuery.hasAuthError, true);
  assert.equal(expiredQuery.cleanedPath, '/admin');

  const badVerifier = parseAuthCallbackFromUrl({
    pathname: '/admin',
    search: '?error=invalid_request&error_code=bad_code_verifier&error_description=missing+code+verifier',
  });
  assert.equal(badVerifier.hasAuthError, true);
  assert.match(badVerifier.errorMessage ?? '', /same browser/i);

  const pkceRecovery = parseAuthCallbackFromUrl({
    pathname: '/admin',
    search: '?code=abc123&type=recovery',
  });
  assert.equal(pkceRecovery.hasAuthError, false);
  assert.equal(pkceRecovery.hasPkceCode, true);
  assert.equal(pkceRecovery.hasRecoveryHint, true);

  const pkceLogin = parseAuthCallbackFromUrl({
    pathname: '/admin',
    search: '?code=xyz789',
  });
  assert.equal(pkceLogin.hasAuthError, false);
  assert.equal(pkceLogin.hasPkceCode, true);
  assert.equal(pkceLogin.hasRecoveryHint, false);

  const clean = parseAuthCallbackFromUrl({ pathname: '/admin' });
  assert.equal(clean.hasAuthError, false);
  assert.equal(clean.hasPkceCode, false);
  assert.equal(clean.cleanedPath, null);
});

test('verification coordinator deduplicates concurrent owner checks and rejects stale results', async () => {
  const coordinator = createVerificationCoordinator();
  let calls = 0;
  let resolveTask!: (val: { authorized: boolean }) => void;

  const p1 = coordinator.runDeduplicated('user-1:token-a', () => {
    calls += 1;
    return new Promise((resolve) => {
      resolveTask = resolve;
    });
  });
  const p2 = coordinator.runDeduplicated('user-1:token-a', () => {
    calls += 1;
    return Promise.resolve({ authorized: true });
  });

  assert.equal(calls, 1);
  assert.equal(p1, p2);
  resolveTask({ authorized: true });
  const r = await p1;
  assert.equal(r.authorized, true);

  const seq1 = coordinator.nextSequence();
  const seq2 = coordinator.nextSequence();
  assert.equal(coordinator.isLatest(seq1), false);
  assert.equal(coordinator.isLatest(seq2), true);

  coordinator.reset();
  assert.equal(coordinator.isLatest(seq2), false);
});

test('AdminAuthContext enforces recovery isolation, owner checks, async listener deferral, and logout cleanup', () => {
  const authSource = readProjectFile('src/cms/admin/AdminAuthContext.tsx');
  const loginSource = readProjectFile('src/components/admin/AdminLoginScreen.tsx');
  const portalSource = readProjectFile('src/components/admin/AdminPortal.tsx');

  // Explicit recovery state isolation + updateUser
  assert.match(authSource, /event === 'PASSWORD_RECOVERY'/);
  assert.match(authSource, /RECOVERY_STORAGE_KEY/);
  assert.match(authSource, /if \(recoveryModeRef\.current\)/);
  assert.match(authSource, /client\.auth\.updateUser\(\{ password: newPassword \}\)/);
  assert.match(authSource, /cancelRecovery/);
  assert.match(authSource, /setRecoveryActive\(false\)/);

  // Magic link preserves anti-signup and dynamic /admin redirect
  assert.match(authSource, /shouldCreateUser:\s*false/);
  assert.match(authSource, /buildAdminRedirectUrl\(window\.location\.origin\)/);

  // Distinguishes temporary verification failures from definite non-owner denials
  assert.match(authSource, /setStatus\('verification_error'\)/);
  assert.match(authSource, /setStatus\('unauthorized'\)/);

  // Clears sessionAal on SIGNED_OUT via shared cleanup helper
  assert.match(authSource, /if \(event === 'SIGNED_OUT'\)\s*\{\s*clearLocalSessionState\('unauthenticated', null\);/);
  assert.match(authSource, /setSessionAal\(null\);/);

  // Defers verifyAdminRow outside synchronous onAuthStateChange callback
  assert.match(authSource, /scheduleVerify\(nextSession/);
  assert.match(authSource, /window\.setTimeout\(/);

  // Preserves single-owner query and AdminPortal gating
  assert.match(authSource, /\.eq\('role', 'owner'\)/);
  assert.match(authSource, /rows\.length !== 1/);
  assert.match(portalSource, /if \(status !== 'authenticated' \|\| !adminProfile\)/);
  assert.match(portalSource, /if \(status === 'authenticated'\)/);

  // Login screen keeps three-tab design, clears authError on tab switch, shows recovery UI and accurate loading labels
  assert.match(loginSource, /\{ id: 'password', label: 'Password' \}/);
  assert.match(loginSource, /\{ id: 'magic-link', label: 'Magic Link' \}/);
  assert.match(loginSource, /\{ id: 'recovery', label: 'Recovery' \}/);
  assert.match(loginSource, /Sending Link…/);
  assert.match(loginSource, /Sending Instructions…/);
  assert.match(loginSource, /status === 'recovery'/);
  assert.match(loginSource, /Set New Password/);
  assert.match(loginSource, /Cancel/);
  assert.match(loginSource, /Retry Verification/);
  assert.match(loginSource, /clearAuthError\(\)/);
});
