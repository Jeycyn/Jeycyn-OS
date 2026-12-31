import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle, Check, Copy, ExternalLink, Mail, Send } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { sanitizeChannelHref, sanitizeHttpUrl, sanitizeMailtoHref } from '../../cms/urlSanitizers';
import { useSystem } from '../../os/SystemContext';
import { ContentErrorState, ContentLoadingState } from './shared/ContentStateView';
import { ArcReactorStage, ContactStagePhase } from './contact/ArcReactorStage';
import { BeamProjection } from './contact/BeamProjection';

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
const DEFAULT_TOPICS = ['Collaboration', 'Systems Architecture', 'Speaking', 'Research'];
const SUCKING_DURATION_MS = 750;
const MORPHING_DURATION_MS = 600;

export const ContactApp: React.FC = () => {
  const { repository, status, error, retry } = useContent();
  const { notify } = useSystem();
  const osReducedMotion = useReducedMotion();

  const contactInfo = repository.getContactInformation();
  const profile = repository.getProfile();
  const topicOptions =
    contactInfo.inquiryTopics.length > 0 ? contactInfo.inquiryTopics : DEFAULT_TOPICS;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );
  const [appReducedMotion, setAppReducedMotion] = useState(false);

  const [phase, setPhase] = useState<ContactStagePhase>('idle');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [topic, setTopic] = useState(topicOptions[0] ?? 'Collaboration');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const formLoadedAtRef = useRef<number>(Date.now());
  const idempotencyKeyRef = useRef<string>(createDraftIdempotencyKey());
  const submitInFlightRef = useRef(false);
  const sequenceTimersRef = useRef<number[]>([]);

  const [fieldErrors, setFieldErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<SubmissionOutcome | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const reducedMotion = Boolean(osReducedMotion) || appReducedMotion;
  const isWide = containerWidth >= 900;
  const isMobile = containerWidth < 640;

  const clearSequenceTimers = useCallback(() => {
    for (const timer of sequenceTimersRef.current) {
      window.clearTimeout(timer);
    }
    sequenceTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearSequenceTimers();
  }, [clearSequenceTimers]);

  // Honor both OS prefers-reduced-motion and JEYCYN OS accessibility reduced-motion setting
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const readSetting = () => {
      const root = document.querySelector('[data-reduced-motion="true"]');
      setAppReducedMotion(Boolean(root));
    };
    readSetting();
    const observer = new MutationObserver(readSetting);
    observer.observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ['data-reduced-motion'],
    });
    return () => observer.disconnect();
  }, []);

  // Measure the actual window/container width so animations match resizable OS frames
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    setContainerWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === 'number' && width > 0) {
        setContainerWidth(width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const triggerSuccessSequence = useCallback(() => {
    clearSequenceTimers();
    if (reducedMotion) {
      setPhase('projected');
      return;
    }
    setPhase('sucking');
    const morphTimer = window.setTimeout(() => {
      setPhase('morphing');
    }, SUCKING_DURATION_MS);
    const projectTimer = window.setTimeout(() => {
      setPhase('projected');
    }, SUCKING_DURATION_MS + MORPHING_DURATION_MS);
    sequenceTimersRef.current = [morphTimer, projectTimer];
  }, [clearSequenceTimers, reducedMotion]);

  const handleSkipAnimation = useCallback(() => {
    clearSequenceTimers();
    setPhase('projected');
  }, [clearSequenceTimers]);

  const handleResetToIdle = useCallback(() => {
    clearSequenceTimers();
    setPhase('idle');
    setOutcome(null);
    setSubmitError(null);
    setFieldErrors({});
    setMessage('');
    formLoadedAtRef.current = Date.now();
    idempotencyKeyRef.current = createDraftIdempotencyKey();
  }, [clearSequenceTimers]);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-[#F6F8FB]">
        <ContentLoadingState label="Loading Contact channels…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-[#F6F8FB]">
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
    setLiveAnnouncement(
      id === 'validated-draft' ? 'Draft copied to clipboard.' : 'Email address copied to clipboard.'
    );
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
      errors.message = 'Provide at least 15 characters describing your enquiry.';
    }
    return errors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitInFlightRef.current) return;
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

    submitInFlightRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: payloadSnapshot.name,
          email: payloadSnapshot.email,
          topic: payloadSnapshot.topic,
          message: payloadSnapshot.message,
          website: honeypot,
          formLoadedAtMs: formLoadedAtRef.current,
          idempotencyKey: idempotencyKeyRef.current,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        id?: string;
        code?: string;
        message?: string;
        error?: string;
        persisted?: boolean;
        enquiryId?: string;
        emailDispatched?: boolean;
        emailStatus?: 'not_configured' | 'sent' | 'failed';
        fieldErrors?: ValidationErrors;
      } | null;

      if (!data) {
        const msg = "Your enquiry couldn't be submitted right now. Please try again.";
        setSubmitError(msg);
        setLiveAnnouncement(msg);
        notify({
          dedupeKey: 'contact-enquiry-error',
          category: 'contact',
          type: 'error',
          title: 'Enquiry Could Not Be Submitted',
          message: msg,
        });
        return;
      }

      if (data.fieldErrors && Object.keys(data.fieldErrors).length > 0) {
        setFieldErrors(data.fieldErrors);
      }

      if (!res.ok || !data.ok || data.persisted !== true) {
        const errorText =
          data.code === 'BACKEND_UNCONFIGURED'
            ? 'The enquiry form is temporarily unavailable. Please try again later or use direct email below.'
            : data.code === 'RATE_LIMITED'
              ? 'Too many enquiries were sent recently. Please wait a moment and try again.'
              : data.code === 'DATABASE_ERROR'
                ? "Your enquiry couldn't be submitted right now. Please try again later or use direct email below."
                : data.error ||
                  data.message ||
                  "Your enquiry couldn't be submitted right now. Please try again.";
        setSubmitError(errorText);
        setLiveAnnouncement(errorText);
        notify({
          dedupeKey: 'contact-enquiry-error',
          category: 'contact',
          type: 'error',
          title: 'Enquiry Could Not Be Submitted',
          message: errorText,
        });
        return;
      }

      const resolvedEmailStatus: 'not_configured' | 'sent' | 'failed' =
        data.emailStatus ?? (data.emailDispatched ? 'sent' : 'not_configured');
      const emailFailed = resolvedEmailStatus === 'failed';
      const emailSkipped = resolvedEmailStatus === 'not_configured';

      const statusText = emailFailed
        ? 'Your enquiry was received, but email notification could not be completed.'
        : emailSkipped
          ? 'Thank you. Your enquiry has been received for review.'
          : 'Thank you. Your enquiry has been received.';

      setOutcome({
        ok: true,
        persisted: true,
        enquiryId: data.id ?? data.enquiryId,
        emailDispatched: Boolean(data.emailDispatched) && !emailFailed,
        emailStatus: resolvedEmailStatus,
        message: statusText,
        payload: payloadSnapshot,
      });
      setMessage('');
      setLiveAnnouncement(statusText);
      notify({
        dedupeKey: emailFailed
          ? 'contact-enquiry-partial'
          : emailSkipped
            ? 'contact-enquiry-received'
            : 'contact-enquiry-success',
        category: 'contact',
        type: emailFailed ? 'warning' : emailSkipped ? 'info' : 'success',
        title: 'Enquiry Received',
        message: statusText,
      });
      triggerSuccessSequence();
    } catch {
      const errorText =
        "Your enquiry couldn't be submitted right now. Please check your connection and try again.";
      setSubmitError(errorText);
      setLiveAnnouncement(errorText);
      notify({
        dedupeKey: 'contact-enquiry-network-error',
        category: 'contact',
        type: 'error',
        title: 'Connection Error',
        message: errorText,
      });
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const primaryMailtoHref = sanitizeMailtoHref(contactInfo.primaryEmail);
  const professionalLinks = profile.professionalLinks ?? [];
  const isAnimating = phase === 'sucking' || phase === 'morphing';
  const trimmedMessageLength = message.trim().length;
  const responseWindowNote = contactInfo.preferences?.responseWindowNote?.trim() || '';
  const availabilityNote = contactInfo.availabilityNote?.trim() || '';
  const showSeparateResponseWindow =
    Boolean(responseWindowNote) &&
    responseWindowNote.toLowerCase() !== availabilityNote.toLowerCase();

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col h-full bg-[#F6F8FB] overflow-y-auto overflow-x-hidden os-scroll select-text"
    >
      <div className="sr-only" aria-live="polite" role="status">
        {liveAnnouncement}
      </div>
      <div
        className={`relative flex-1 min-h-full ${
          isWide ? 'grid grid-cols-12 items-stretch' : 'flex flex-col'
        }`}
      >
        {/* Left / Top Chevron Stage Panel */}
        <div
          className={
            isWide
              ? 'col-span-5 relative z-10'
              : isMobile
                ? phase === 'idle'
                  ? 'relative z-10 h-20 w-full shrink-0'
                  : 'relative z-10 h-32 w-full shrink-0'
                : 'relative z-10 h-40 w-full shrink-0'
          }
        >
          <ArcReactorStage
            phase={phase}
            isWide={isWide}
            isMobile={isMobile}
            reducedMotion={reducedMotion}
            availabilityNote={contactInfo.availabilityNote}
          />
        </div>

        {/* Right / Bottom Form & Beam Projection Zone */}
        <div
          className={`relative flex-1 min-w-0 flex flex-col justify-center ${
            isWide
              ? 'col-span-7 px-6 xl:px-10 py-6 xl:py-8'
              : isMobile
                ? 'px-4 py-5'
                : 'px-6 py-6'
          }`}
        >
          {/* Skip animation affordance during sucking / morphing */}
          <AnimatePresence>
            {isAnimating && (
              <motion.div
                key="skip-anim"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="flex justify-center mb-4"
              >
                <button
                  type="button"
                  onClick={handleSkipAnimation}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-slate-600 shadow-xs hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
                >
                  <span>Skip animation</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {phase === 'projected' && outcome?.ok ? (
              <BeamProjection
                key="beam-projection"
                isWide={isWide}
                reducedMotion={reducedMotion}
                senderName={outcome.payload.name}
                senderEmail={outcome.payload.email}
                topic={outcome.payload.topic}
                enquiryId={outcome.enquiryId}
                emailStatus={outcome.emailStatus}
                contactInfo={contactInfo}
                professionalLinks={professionalLinks}
                primaryMailtoHref={primaryMailtoHref}
                copiedId={copiedId}
                onCopy={handleCopy}
                onSendAnother={handleResetToIdle}
              />
            ) : (phase === 'idle' || phase === 'sucking') ? (
              <motion.div
                key="contact-form-shell"
                initial={false}
                animate={
                  phase === 'sucking'
                    ? reducedMotion
                      ? { opacity: 0 }
                      : isWide
                        ? { x: '-42%', scale: 0.12, skewY: -4, opacity: 0 }
                        : { y: '-55%', scale: 0.18, opacity: 0 }
                    : { x: 0, y: 0, scale: 1, skewY: 0, opacity: 1 }
                }
                exit={
                  reducedMotion
                    ? { opacity: 0 }
                    : isWide
                      ? { x: '-42%', scale: 0.12, skewY: -4, opacity: 0 }
                      : { y: '-55%', scale: 0.18, opacity: 0 }
                }
                transition={{
                  duration: phase === 'sucking' ? 0.75 : 0.35,
                  ease: [0.65, 0, 0.35, 1],
                }}
                style={{ transformOrigin: isWide ? 'left center' : 'top center' }}
                className="w-full max-w-xl mx-auto space-y-4"
              >
                <form
                  noValidate
                  onSubmit={(e) => void handleSubmit(e)}
                  className="p-5 sm:p-6 rounded-2xl border border-slate-200/80 bg-white/95 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.14)] space-y-4"
                >
                  <div className="space-y-1">
                    <h2 className="font-display text-xl font-semibold tracking-tight text-[#0F172A]">
                      Start a Conversation
                    </h2>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Share what you&apos;re building or thinking through — I read every message
                      personally. Fields marked <span className="text-rose-600 font-medium">*</span>{' '}
                      are required.
                    </p>
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl border border-rose-200 bg-rose-50/70 flex items-start gap-2 text-xs text-rose-700"
                    >
                      <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="contact-name"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Your Name{' '}
                        <span className="text-rose-600" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        aria-required="true"
                        aria-invalid={Boolean(fieldErrors.senderName)}
                        aria-describedby={
                          fieldErrors.senderName ? 'contact-name-error' : undefined
                        }
                        value={senderName}
                        onChange={(e) => {
                          setSenderName(e.target.value);
                          if (fieldErrors.senderName) {
                            setFieldErrors((p) => ({ ...p, senderName: undefined }));
                          }
                        }}
                        placeholder="Full name"
                        className={`w-full px-3.5 py-2 text-sm rounded-xl border bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                          fieldErrors.senderName
                            ? 'border-rose-400 focus:border-rose-500'
                            : 'border-slate-200 focus:border-[#2563EB]'
                        }`}
                      />
                      {fieldErrors.senderName && (
                        <p
                          id="contact-name-error"
                          role="alert"
                          className="text-[11px] text-rose-600 mt-1"
                        >
                          {fieldErrors.senderName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="contact-email"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Email Address{' '}
                        <span className="text-rose-600" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        aria-required="true"
                        aria-invalid={Boolean(fieldErrors.senderEmail)}
                        aria-describedby={
                          fieldErrors.senderEmail ? 'contact-email-error' : undefined
                        }
                        value={senderEmail}
                        onChange={(e) => {
                          setSenderEmail(e.target.value);
                          if (fieldErrors.senderEmail) {
                            setFieldErrors((p) => ({ ...p, senderEmail: undefined }));
                          }
                        }}
                        placeholder="name@domain.com"
                        className={`w-full px-3.5 py-2 text-sm rounded-xl border bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 ${
                          fieldErrors.senderEmail
                            ? 'border-rose-400 focus:border-rose-500'
                            : 'border-slate-200 focus:border-[#2563EB]'
                        }`}
                      />
                      {fieldErrors.senderEmail && (
                        <p
                          id="contact-email-error"
                          role="alert"
                          className="text-[11px] text-rose-600 mt-1"
                        >
                          {fieldErrors.senderEmail}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-700 mb-1.5">
                      Enquiry Topic
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {topicOptions.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setTopic(item)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            topic === item
                              ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB]'
                              : 'border-slate-200 bg-white text-slate-600 hover:text-[#0F172A] hover:border-slate-300'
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
                      Message{' '}
                      <span className="text-rose-600" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <textarea
                      id="contact-message"
                      rows={4}
                      required
                      aria-required="true"
                      minLength={15}
                      aria-invalid={Boolean(fieldErrors.message)}
                      aria-describedby={
                        fieldErrors.message
                          ? 'contact-message-hint contact-message-error'
                          : 'contact-message-hint'
                      }
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (fieldErrors.message) {
                          setFieldErrors((p) => ({ ...p, message: undefined }));
                        }
                      }}
                      placeholder="Share project scope, architecture enquiry, or collaboration timeline…"
                      className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 resize-none ${
                        fieldErrors.message
                          ? 'border-rose-400 focus:border-rose-500'
                          : 'border-slate-200 focus:border-[#2563EB]'
                      }`}
                    />
                    <div
                      id="contact-message-hint"
                      className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500"
                    >
                      <span>
                        {trimmedMessageLength < 15
                          ? 'Minimum 15 characters.'
                          : 'Minimum length met.'}
                      </span>
                      <span className="font-mono-tabular shrink-0">
                        {trimmedMessageLength < 15
                          ? `${trimmedMessageLength}/15`
                          : `${trimmedMessageLength} chars`}
                      </span>
                    </div>
                    {fieldErrors.message && (
                      <p
                        id="contact-message-error"
                        role="alert"
                        className="text-[11px] text-rose-600 mt-1"
                      >
                        {fieldErrors.message}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    {availabilityNote || responseWindowNote ? (
                      <div className="text-[11px] text-slate-500 leading-snug max-w-[38ch] space-y-0.5">
                        {availabilityNote && <p>{availabilityNote}</p>}
                        {showSeparateResponseWindow && (
                          <p className="font-medium text-slate-600">{responseWindowNote}</p>
                        )}
                      </div>
                    ) : (
                      <span />
                    )}
                    <button
                      type="submit"
                      disabled={submitting || phase === 'sucking'}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2.5 text-sm font-medium rounded-xl bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-55 transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45 focus-visible:ring-offset-1"
                    >
                      <Send size={14} />
                      <span>{submitting ? 'Sending…' : 'Send Enquiry'}</span>
                    </button>
                  </div>
                </form>

                {/* Compact row of direct email & social actions underneath the form */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <Mail size={13} className="text-[#2563EB]" />
                      <span className="truncate max-w-[200px] sm:max-w-none">
                        {contactInfo.primaryEmail}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('primary-email', contactInfo.primaryEmail)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-3.5 py-2 sm:px-2.5 sm:py-1 text-xs sm:text-[11px] font-medium rounded-lg border border-slate-200/90 bg-white text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                    >
                      {copiedId === 'primary-email' ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedId === 'primary-email' ? 'Copied' : 'Copy Email'}</span>
                    </button>
                    {primaryMailtoHref && (
                      <a
                        href={primaryMailtoHref}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-3.5 py-2 sm:px-2.5 sm:py-1 text-xs sm:text-[11px] font-medium rounded-lg bg-[#0F172A] text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                      >
                        <span>Open Mail App</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>

                  {(contactInfo.channels.length > 0 || professionalLinks.length > 0) && (
                    <div className="flex flex-wrap items-center gap-2 sm:gap-1.5">
                      {contactInfo.channels.map((ch) => {
                        const safeHref = sanitizeChannelHref(ch.href);
                        if (!safeHref || ch.value === contactInfo.primaryEmail) return null;
                        return (
                          <a
                            key={ch.id}
                            href={safeHref}
                            target={safeHref.startsWith('mailto:') ? undefined : '_blank'}
                            rel={safeHref.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-3.5 py-2 sm:px-2.5 sm:py-1 text-xs sm:text-[11px] font-medium rounded-lg border border-slate-200/90 bg-white text-slate-600 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                          >
                            <span>{ch.label}</span>
                            <ExternalLink size={10} />
                          </a>
                        );
                      })}
                      {professionalLinks.map((link) => {
                        const safeUrl = sanitizeHttpUrl(link.url);
                        if (!safeUrl) return null;
                        return (
                          <a
                            key={link.id}
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-3.5 py-2 sm:px-2.5 sm:py-1 text-xs sm:text-[11px] font-medium rounded-lg border border-slate-200/90 bg-white text-slate-600 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                          >
                            <span>{link.label}</span>
                            <ExternalLink size={10} />
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};
