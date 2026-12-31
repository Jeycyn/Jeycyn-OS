import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAdminAuth } from '../../cms/admin/AdminAuthContext';
import { MIN_NEW_PASSWORD_LENGTH } from '../../cms/admin/authHelpers';
import { JeycynOSMark } from '../os/AppIconGlyph';

interface AdminLoginScreenProps {
  onExitToOS: () => void;
}

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({ onExitToOS }) => {
  const {
    status,
    user,
    authError,
    signInWithPassword,
    signInWithMagicLink,
    requestPasswordRecovery,
    updatePassword,
    cancelRecovery,
    clearAuthError,
    recheckAuthorization,
    signOut,
  } = useAdminAuth();

  const [mode, setMode] = useState<'password' | 'magic-link' | 'recovery'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    clearAuthError();
    setSubmitting(true);
    try {
      if (mode === 'password') {
        const res = await signInWithPassword(email, password);
        if (!res.ok) {
          setFeedback({ kind: 'error', text: res.message ?? 'Sign-in failed.' });
        }
      } else if (mode === 'magic-link') {
        const res = await signInWithMagicLink(email);
        setFeedback({
          kind: res.ok ? 'success' : 'error',
          text: res.message ?? (res.ok ? 'Magic link sent.' : 'Unable to send link.'),
        });
      } else {
        const res = await requestPasswordRecovery(email);
        setFeedback({
          kind: res.ok ? 'success' : 'error',
          text: res.message ?? (res.ok ? 'Recovery email sent.' : 'Unable to send recovery.'),
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    clearAuthError();
    setSubmitting(true);
    try {
      const res = await updatePassword(newPassword, confirmPassword);
      if (!res.ok) {
        setFeedback({
          kind: 'error',
          text: res.message ?? 'Unable to update password.',
        });
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  const submitLabel = submitting
    ? mode === 'password'
      ? 'Authenticating…'
      : mode === 'magic-link'
      ? 'Sending Link…'
      : 'Sending Instructions…'
    : mode === 'password'
    ? 'Sign In to CMS'
    : mode === 'magic-link'
    ? 'Send Magic Link'
    : 'Send Recovery Instructions';

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-[#0F172A] flex flex-col justify-between p-6 sm:p-10 pt-[max(1.5rem,env(safe-area-inset-top,0px))] pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] overflow-y-auto">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <JeycynOSMark size={20} className="text-[#0F172A]" />
          <span className="font-display text-sm font-semibold tracking-[0.14em]">
            JEYCYN OS · PRIVATE CMS
          </span>
        </div>
        <button
          type="button"
          onClick={onExitToOS}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
        >
          <ArrowLeft size={14} />
          <span>Return to JEYCYN OS</span>
        </button>
      </div>

      <main className="my-10 w-full max-w-lg mx-auto">
        {status === 'unconfigured' && (
          <div className="p-7 rounded-2xl border border-slate-200 bg-white shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <Database size={18} />
              </div>
              <div>
                <h1 className="font-display text-xl font-semibold text-[#0F172A]">
                  Supabase CMS Not Connected
                </h1>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  No valid HTTPS <span className="font-mono-tabular text-xs">VITE_SUPABASE_URL</span>{' '}
                  or <span className="font-mono-tabular text-xs">VITE_SUPABASE_ANON_KEY</span>{' '}
                  credentials are configured in this environment.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-2.5 text-xs text-slate-700 leading-relaxed">
              <div className="font-semibold text-[#0F172A]">Required Provisioning Steps:</div>
              <ol className="list-decimal pl-4 space-y-1.5">
                <li>
                  Run <span className="font-mono-tabular">supabase/migrations/0001_initial_cms_schema.sql</span>,{' '}
                  <span className="font-mono-tabular">0002_storage_and_media_security.sql</span>,
                  and <span className="font-mono-tabular">0005_single_owner_security_hardening.sql</span>{' '}
                  in your Supabase SQL editor.
                </li>
                <li>
                  Optionally run <span className="font-mono-tabular">supabase/seed.sql</span> for
                  baseline identity and specialties.
                </li>
                <li>
                  Create your owner user in Supabase Auth (disable public signups) and insert their
                  UUID into <span className="font-mono-tabular">public.admin_users</span>.
                </li>
                <li>
                  Set <span className="font-mono-tabular">VITE_SUPABASE_URL</span> and{' '}
                  <span className="font-mono-tabular">VITE_SUPABASE_ANON_KEY</span> in environment
                  configuration (never expose service-role keys).
                </li>
              </ol>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-slate-500">
                See <span className="font-mono-tabular">docs/SUPABASE_CMS_SETUP.md</span>
              </span>
              <button
                type="button"
                onClick={onExitToOS}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F172A] text-white hover:bg-slate-800 transition-colors"
              >
                Back to Public OS
              </button>
            </div>
          </div>
        )}

        {status === 'checking' && (
          <div className="p-8 rounded-2xl border border-slate-200 bg-white text-center space-y-3">
            <div className="w-8 h-8 rounded-full border-2 border-[#2563EB] border-t-transparent animate-spin mx-auto" />
            <p className="text-sm font-medium text-[#0F172A]">Verifying admin session &amp; RLS grant…</p>
          </div>
        )}

        {status === 'verification_error' && (
          <div className="p-7 rounded-2xl border border-amber-200 bg-white shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <AlertCircle size={18} />
              </div>
              <div>
                <h1 className="font-display text-xl font-semibold text-[#0F172A]">
                  Verification Temporarily Unavailable
                </h1>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  We could not verify owner authorisation for{' '}
                  <span className="font-medium text-[#0F172A]">{user?.email ?? 'your session'}</span>{' '}
                  due to a temporary service error. CMS access remains locked until verification succeeds.
                </p>
              </div>
            </div>

            {authError && (
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-800 leading-relaxed">
                {authError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void signOut()}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:border-slate-300 transition-colors"
              >
                Sign Out
              </button>
              <button
                type="button"
                onClick={() => void recheckAuthorization()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors"
              >
                <RefreshCw size={13} />
                <span>Retry Verification</span>
              </button>
            </div>
          </div>
        )}

        {status === 'unauthorized' && (
          <div className="p-7 rounded-2xl border border-rose-200 bg-white shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                <ShieldAlert size={18} />
              </div>
              <div>
                <h1 className="font-display text-xl font-semibold text-[#0F172A]">
                  Unauthorized Account
                </h1>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Signed in as <span className="font-medium text-[#0F172A]">{user?.email}</span>,
                  but this identity is not provisioned in{' '}
                  <span className="font-mono-tabular text-xs">public.admin_users</span>.
                </p>
              </div>
            </div>

            {authError && (
              <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200/80 text-xs text-rose-700 leading-relaxed">
                {authError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void signOut()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F172A] text-white hover:bg-slate-800 transition-colors"
              >
                Sign Out
              </button>
            </div>
          </div>
        )}

        {status === 'recovery' && (
          <div className="p-7 sm:p-8 rounded-2xl border border-slate-200/90 bg-white shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] space-y-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#2563EB]">
                <KeyRound size={12} />
                <span>Password Recovery Session</span>
              </div>
              <h1 className="font-display text-2xl font-semibold text-[#0F172A] tracking-tight">
                Set New Password
              </h1>
              <p className="text-xs text-slate-500 leading-relaxed">
                CMS access remains blocked until you set a new password for{' '}
                <span className="font-medium text-[#0F172A]">{user?.email ?? 'this account'}</span>{' '}
                and owner verification completes.
              </p>
            </div>

            {(authError || feedback) && (
              <div
                role="alert"
                className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 ${
                  feedback?.kind === 'success'
                    ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
                    : 'border-rose-200 bg-rose-50/70 text-rose-700'
                }`}
              >
                {feedback?.kind === 'success' ? (
                  <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                )}
                <span>{feedback?.text ?? authError}</span>
              </div>
            )}

            <form onSubmit={handleRecoverySubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-new-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  New Password
                </label>
                <div className="relative">
                  <KeyRound
                    size={14}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="admin-new-password"
                    type="password"
                    required
                    minLength={MIN_NEW_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (feedback) setFeedback(null);
                      if (authError) clearAuthError();
                    }}
                    placeholder="At least 12 characters"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-200 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Use at least {MIN_NEW_PASSWORD_LENGTH} characters with three of: lowercase,
                  uppercase, numbers, and symbols.
                </p>
              </div>

              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock
                    size={14}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="admin-confirm-password"
                    type="password"
                    required
                    minLength={MIN_NEW_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (feedback) setFeedback(null);
                      if (authError) clearAuthError();
                    }}
                    placeholder="Re-enter your new password"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-200 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors shadow-sm"
              >
                {submitting ? 'Updating Password…' : 'Update Password'}
              </button>

              <div className="flex items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setNewPassword('');
                    setConfirmPassword('');
                    setFeedback(null);
                    clearAuthError();
                    void cancelRecovery();
                  }}
                  className="flex-1 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 disabled:opacity-60 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setNewPassword('');
                    setConfirmPassword('');
                    setFeedback(null);
                    clearAuthError();
                    void signOut();
                  }}
                  className="flex-1 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-rose-600 hover:border-rose-200 disabled:opacity-60 transition-colors"
                >
                  Sign Out
                </button>
              </div>
            </form>
          </div>
        )}

        {(status === 'unauthenticated' || status === 'expired') && (
          <div className="p-7 sm:p-8 rounded-2xl border border-slate-200/90 bg-white shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] space-y-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#2563EB]">
                <Lock size={12} />
                <span>Restricted CMS Access</span>
              </div>
              <h1 className="font-display text-2xl font-semibold text-[#0F172A] tracking-tight">
                {mode === 'password'
                  ? 'Administrator Sign In'
                  : mode === 'magic-link'
                  ? 'One-Time Magic Link'
                  : 'Password Recovery'}
              </h1>
              <p className="text-xs text-slate-500 leading-relaxed">
                Protected by Supabase Auth and PostgreSQL Row-Level Security. No public signup is
                available.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100">
              {(
                [
                  { id: 'password', label: 'Password' },
                  { id: 'magic-link', label: 'Magic Link' },
                  { id: 'recovery', label: 'Recovery' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setFeedback(null);
                    clearAuthError();
                  }}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    mode === tab.id
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(status === 'expired' || authError || feedback) && (
              <div
                role="alert"
                className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 ${
                  feedback?.kind === 'success'
                    ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
                    : 'border-rose-200 bg-rose-50/70 text-rose-700'
                }`}
              >
                {feedback?.kind === 'success' ? (
                  <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                )}
                <span>
                  {feedback?.text ??
                    authError ??
                    'Session expired. Please authenticate again.'}
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Provisioned Admin Email
                </label>
                <div className="relative">
                  <Mail
                    size={14}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@domain.com"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-200 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
              </div>

              {mode === 'password' && (
                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={14}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="admin-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-200 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors shadow-sm"
              >
                {submitLabel}
              </button>
            </form>
          </div>
        )}
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-[11px] text-slate-500">
        JEYCYN OS Private Content Management System · Anon key only · Server-enforced RLS
      </footer>
    </div>
  );
};
