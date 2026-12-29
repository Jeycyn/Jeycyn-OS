import React, { useRef, useState } from 'react';
import { AlertCircle, Check, Copy, ExternalLink, Info, Mail, Send } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { sanitizeChannelHref, sanitizeHttpUrl, sanitizeMailtoHref } from '../../cms/validation';
import { useSystem } from '../../os/SystemContext';
import { ContentErrorState, ContentLoadingState } from './shared/ContentStateView';

interface ValidationErrors {
  senderName?: string;
  senderEmail?: string;
  message?: string;
}

interface SubmissionOutcome {
  ok: boolean;
  code?: string;
  persisted: boolean;
  enquiryId?: string;
  emailDispatched: boolean;
  emailStatus: 'not_configured' | 'sent' | 'failed';
  message: string;
  payload: {
    name: string;
    email: string;
    topic: string;
    message: string;
  };
}

function createDraftIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ContactApp: React.FC = () => {
  const { repository, status, error, retry } = useContent();
  const { notify } = useSystem();

  const contactInfo = repository.getContactInformation();
  const profile = repository.getProfile();

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [topic, setTopic] = useState(contactInfo.inquiryTopics[0] ?? 'Collaboration');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const formLoadedAtRef = useRef<number>(Date.now());
  const idempotencyKeyRef = useRef<string>(createDraftIdempotencyKey());

  const [fieldErrors, setFieldErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<SubmissionOutcome | null>(null);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading Contact channels…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Contact information could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const handleCopy = (id: string, value: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  const validateForm = (): ValidationErrors => {
    const errors: ValidationErrors = {};
    if (senderName.trim().length < 2) {
      errors.senderName = 'Enter your name (at least 2 characters).';
    }
    if (!EMAIL_PATTERN.test(senderEmail.trim())) {
      errors.senderEmail = 'Enter a valid email address (e.g. name@domain.com).';
    }
    if (message.trim().length < 15) {
      errors.message = 'Provide at least 15 characters describing your inquiry.';
    }
    return errors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const errors = validateForm();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const payloadSnapshot = {
      name: senderName.trim(),
      email: senderEmail.trim(),
      topic,
      message: message.trim(),
    };

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderName: payloadSnapshot.name,
          senderEmail: payloadSnapshot.email,
          topic: payloadSnapshot.topic,
          message: payloadSnapshot.message,
          website: honeypot,
          formLoadedAtMs: formLoadedAtRef.current,
          idempotencyKey: idempotencyKeyRef.current,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        message?: string;
        persisted?: boolean;
        enquiryId?: string;
        emailDispatched?: boolean;
        emailStatus?: 'not_configured' | 'sent' | 'failed';
        fieldErrors?: ValidationErrors;
      } | null;

      if (!data) {
        setSubmitError('Unexpected server response. Please try direct email below.');
        return;
      }

      if (data.fieldErrors && Object.keys(data.fieldErrors).length > 0) {
        setFieldErrors(data.fieldErrors);
      }

      if (res.status === 429 || data.code === 'SPAM_REJECTED' || data.code === 'VALIDATION_ERROR') {
        setSubmitError(data.message ?? 'Submission rejected by server validation.');
        return;
      }

      if (data.code === 'BACKEND_UNCONFIGURED' || data.code === 'DATABASE_ERROR') {
        setOutcome({
          ok: false,
          code: data.code,
          persisted: false,
          emailDispatched: Boolean(data.emailDispatched),
          emailStatus: data.emailStatus ?? 'not_configured',
          message:
            data.message ??
            (data.code === 'DATABASE_ERROR'
              ? 'The database could not save your enquiry right now. Please retry or use your mail app below.'
              : 'Backend database persistence is not configured yet. Use your mail app or copy the validated draft below.'),
          payload: payloadSnapshot,
        });
        notify({
          category: 'contact',
          type: data.code === 'DATABASE_ERROR' ? 'error' : 'info',
          title:
            data.code === 'DATABASE_ERROR'
              ? 'Enquiry Database Save Failed'
              : 'Enquiry Validated Locally',
          message:
            data.code === 'DATABASE_ERROR'
              ? 'Backend could not store the enquiry record. Direct email draft is ready.'
              : 'Remote DB persistence is unconnected. Your validated draft can be sent via mail app.',
        });
        return;
      }

      if (data.ok && data.persisted) {
        setOutcome({
          ok: true,
          persisted: true,
          enquiryId: data.enquiryId,
          emailDispatched: Boolean(data.emailDispatched),
          emailStatus: data.emailStatus ?? 'not_configured',
          message: data.message ?? 'Enquiry saved in CMS database.',
          payload: payloadSnapshot,
        });
        setMessage('');
        notify({
          category: 'contact',
          type: 'success',
          title: 'Enquiry Saved to CMS',
          message: data.emailDispatched
            ? 'Your message was stored and email relay delivery succeeded.'
            : 'Your enquiry was safely persisted to the CMS database.',
        });
      } else {
        setSubmitError(data.message ?? 'Unable to record enquiry.');
      }
    } catch {
      setSubmitError('Network error while contacting backend API. Please try again.');
      notify({
        category: 'contact',
        type: 'error',
        title: 'Enquiry Network Failure',
        message: 'Could not reach /api/contact backend endpoint.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const buildMailtoHref = (payload: SubmissionOutcome['payload']) =>
    sanitizeMailtoHref(contactInfo.primaryEmail, {
      subject: `[JEYCYN OS · ${payload.topic}] Inquiry from ${payload.name}`,
      body: `From: ${payload.name} (${payload.email})\nTopic: ${payload.topic}\n\n${payload.message}`,
    });

  const primaryMailtoHref = sanitizeMailtoHref(contactInfo.primaryEmail);
  const professionalLinks = profile.professionalLinks ?? [];

  return (
    <div className="flex flex-col h-full bg-white/75 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
      <div className="max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-7">
        {/* Left Column: Direct Channels & Links */}
        <div className="lg:col-span-5 space-y-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#0F172A]">
              Direct Correspondence
            </h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              {contactInfo.availabilityNote}
            </p>
          </div>

          {/* Primary Email Card */}
          <div className="p-4 rounded-xl border border-slate-200/90 bg-white space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Mail size={14} className="text-[#2563EB]" />
              <span>Primary Email</span>
            </div>
            <div className="text-sm font-medium text-[#0F172A] break-all">
              {contactInfo.primaryEmail}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleCopy('primary-email', contactInfo.primaryEmail)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
              >
                {copiedId === 'primary-email' ? <Check size={13} /> : <Copy size={13} />}
                {copiedId === 'primary-email' ? 'Copied' : 'Copy Email'}
              </button>
              {primaryMailtoHref && (
                <a
                  href={primaryMailtoHref}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0F172A] text-white hover:bg-slate-800 transition-colors"
                >
                  <span>Open Mail App</span>
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>

          {/* Channels & Social Links */}
          <div className="rounded-xl border border-slate-200/90 bg-white divide-y divide-slate-200/75 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50/75 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Configured Channels &amp; Links
            </div>
            {contactInfo.channels.map((ch) => (
              <div
                key={ch.id}
                className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#0F172A]">{ch.label}</div>
                  <div className="text-slate-500 truncate">{ch.value}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(ch.id, ch.value)}
                    aria-label={`Copy ${ch.label}`}
                    className="p-1.5 rounded-md text-slate-400 hover:text-[#2563EB] hover:bg-slate-100 transition-colors"
                  >
                    {copiedId === ch.id ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  {(() => {
                    const safeHref = sanitizeChannelHref(ch.href);
                    if (!safeHref) return null;
                    return (
                      <a
                        href={safeHref}
                        target={safeHref.startsWith('mailto:') ? undefined : '_blank'}
                        rel={safeHref.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                        className="text-xs font-medium text-[#2563EB] hover:underline"
                      >
                        Open
                      </a>
                    );
                  })()}
                </div>
              </div>
            ))}

            {professionalLinks.map((link) => {
              const safeUrl = sanitizeHttpUrl(link.url);
              if (!safeUrl) return null;
              return (
                <div
                  key={link.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0F172A]">{link.label}</div>
                    <div className="text-slate-500 truncate">{link.handleOrDomain}</div>
                  </div>
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline shrink-0"
                  >
                    <span>Visit</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              );
            })}

            {professionalLinks.length === 0 && (
              <div className="px-4 py-3 text-[11px] text-slate-500 leading-relaxed">
                Additional social and external profile links populate automatically when published
                in the CMS profile collection.
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Server-Validated Enquiry Composer */}
        <div className="lg:col-span-7">
          {outcome ? (
            <div
              className={`p-6 rounded-2xl border space-y-4 ${
                outcome.persisted
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : outcome.code === 'DATABASE_ERROR'
                    ? 'border-rose-200 bg-rose-50/50'
                    : 'border-[#2563EB]/25 bg-[#F8FAFF]'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                {outcome.persisted ? (
                  <Check size={16} className="text-emerald-600" />
                ) : outcome.code === 'DATABASE_ERROR' ? (
                  <AlertCircle size={16} className="text-rose-600" />
                ) : (
                  <Info size={16} className="text-[#2563EB]" />
                )}
                <span>
                  {outcome.persisted
                    ? 'Enquiry Recorded in Private CMS'
                    : outcome.code === 'DATABASE_ERROR'
                      ? 'Enquiry Could Not Be Saved (Database Error)'
                      : 'Validated Locally (Database Persistence Unconnected)'}
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{outcome.message}</p>

              {outcome.persisted && (
                <div className="text-[11px] font-mono-tabular text-slate-500 space-y-0.5">
                  {outcome.enquiryId && <div>Reference ID: {outcome.enquiryId}</div>}
                  <div>
                    Email Relay:{' '}
                    {outcome.emailDispatched
                      ? 'Confirmed by mail provider'
                      : outcome.emailStatus === 'not_configured'
                        ? 'Not configured (stored in CMS inbox)'
                        : 'Relay failed (stored safely in CMS inbox)'}
                  </div>
                </div>
              )}

              <div className="p-4 rounded-xl border border-slate-200 bg-white text-xs space-y-1.5 text-slate-700">
                <div>
                  <span className="font-semibold text-[#0F172A]">From:</span> {outcome.payload.name}{' '}
                  ({outcome.payload.email})
                </div>
                <div>
                  <span className="font-semibold text-[#0F172A]">Topic:</span>{' '}
                  {outcome.payload.topic}
                </div>
                <div className="pt-1 text-slate-600 whitespace-pre-line">
                  {outcome.payload.message}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {(() => {
                  const draftHref = buildMailtoHref(outcome.payload);
                  if (!draftHref) return null;
                  return (
                    <a
                      href={draftHref}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors"
                    >
                      <Mail size={13} />
                      <span>Send via Mail App</span>
                    </a>
                  );
                })()}
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'validated-draft',
                      `Topic: ${outcome.payload.topic}\nFrom: ${outcome.payload.name} <${outcome.payload.email}>\n\n${outcome.payload.message}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40"
                >
                  {copiedId === 'validated-draft' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedId === 'validated-draft' ? 'Draft Copied' : 'Copy Draft'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOutcome(null);
                    formLoadedAtRef.current = Date.now();
                    idempotencyKeyRef.current = createDraftIdempotencyKey();
                  }}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg text-slate-600 hover:text-[#0F172A]"
                >
                  {outcome.code === 'DATABASE_ERROR' ? 'Try Again' : 'Compose Another'}
                </button>
              </div>
            </div>
          ) : (
            <form
              noValidate
              onSubmit={(e) => void handleSubmit(e)}
              className="p-5 sm:p-6 rounded-2xl border border-slate-200/90 bg-white space-y-4"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#0F172A]">Enquiry Composer</h3>
                <p className="text-xs text-slate-500">
                  Validated server-side with spam &amp; rate-limit protection before saving to the
                  CMS inbox.
                </p>
              </div>

              {submitError && (
                <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/70 flex items-start gap-2 text-xs text-rose-700">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Honeypot anti-bot field (off-screen instead of display:none to trap naive bots safely) */}
              <div
                aria-hidden="true"
                className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden opacity-0 pointer-events-none"
              >
                <label htmlFor="contact-website">Website</label>
                <input
                  id="contact-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="contact-name"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Your Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    value={senderName}
                    onChange={(e) => {
                      setSenderName(e.target.value);
                      if (fieldErrors.senderName) {
                        setFieldErrors((p) => ({ ...p, senderName: undefined }));
                      }
                    }}
                    placeholder="Full name"
                    className={`w-full px-3.5 py-2 text-sm rounded-lg border bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                      fieldErrors.senderName
                        ? 'border-rose-400 focus:border-rose-500'
                        : 'border-slate-200 focus:border-[#2563EB]'
                    }`}
                  />
                  {fieldErrors.senderName && (
                    <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.senderName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="contact-email"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Email Address
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    value={senderEmail}
                    onChange={(e) => {
                      setSenderEmail(e.target.value);
                      if (fieldErrors.senderEmail) {
                        setFieldErrors((p) => ({ ...p, senderEmail: undefined }));
                      }
                    }}
                    placeholder="name@domain.com"
                    className={`w-full px-3.5 py-2 text-sm rounded-lg border bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                      fieldErrors.senderEmail
                        ? 'border-rose-400 focus:border-rose-500'
                        : 'border-slate-200 focus:border-[#2563EB]'
                    }`}
                  />
                  {fieldErrors.senderEmail && (
                    <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.senderEmail}</p>
                  )}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Inquiry Topic
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {contactInfo.inquiryTopics.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setTopic(item)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        topic === item
                          ? 'border-[#2563EB] bg-[#2563EB]/8 text-[#2563EB]'
                          : 'border-slate-200 bg-white text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="contact-message"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (fieldErrors.message) {
                      setFieldErrors((p) => ({ ...p, message: undefined }));
                    }
                  }}
                  placeholder="Share project scope, architecture inquiry, or collaboration timeline…"
                  className={`w-full px-3.5 py-2.5 text-sm rounded-lg border bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 resize-none ${
                    fieldErrors.message
                      ? 'border-rose-400 focus:border-rose-500'
                      : 'border-slate-200 focus:border-[#2563EB]'
                  }`}
                />
                {fieldErrors.message && (
                  <p className="text-[11px] text-rose-600 mt-1">{fieldErrors.message}</p>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-55 transition-colors shadow-sm"
                >
                  <Send size={14} />
                  <span>{submitting ? 'Submitting Enquiry…' : 'Submit Enquiry'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
