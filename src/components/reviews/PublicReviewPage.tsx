import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Globe,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import {
  REVIEW_CONSENT_VERSION,
  REVIEW_COPY,
  type ReviewLanguage,
  mapReviewErrorCodeToMessage,
} from '../../cms/reviewTranslations';
import { OWNER_IDENTITY } from '../../os/registry';
import { JeycynOSMark } from '../os/AppIconGlyph';

interface PublicReviewPageProps {
  onExitToOS: () => void;
}

interface ReviewFormState {
  clientName: string;
  organisation: string;
  serviceOrProject: string;
  reviewText: string;
  rating: number | null;
  consentGiven: boolean;
  website: string;
}

const INITIAL_FORM_STATE: ReviewFormState = {
  clientName: '',
  organisation: '',
  serviceOrProject: '',
  reviewText: '',
  rating: null,
  consentGiven: false,
  website: '',
};

type FieldErrorKey =
  | 'clientName'
  | 'organisation'
  | 'serviceOrProject'
  | 'reviewText'
  | 'rating'
  | 'consentGiven';

type FieldErrorCodes = Partial<Record<FieldErrorKey, keyof typeof REVIEW_COPY.en.validation>>;

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `rev-${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `rev-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

export const PublicReviewPage: React.FC<PublicReviewPageProps> = ({ onExitToOS }) => {
  const [language, setLanguage] = useState<ReviewLanguage>('en');
  const [form, setForm] = useState<ReviewFormState>(INITIAL_FORM_STATE);
  const [fieldErrorCodes, setFieldErrorCodes] = useState<FieldErrorCodes>({});
  const [submitErrorCode, setSubmitErrorCode] = useState<{
    code: string;
    retryAfterSeconds?: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const formLoadedAtRef = useRef<number>(Date.now());
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());
  const privacyTriggerRef = useRef<HTMLButtonElement | null>(null);
  const privacyCloseRef = useRef<HTMLButtonElement | null>(null);

  const copy = REVIEW_COPY[language];

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title =
        language === 'sw' ? 'Shiriki Maoni Yako — JEYCYN OS' : 'Share a Client Review — JEYCYN OS';
    }
  }, [language]);

  useEffect(() => {
    if (!privacyOpen) return;
    privacyCloseRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPrivacyOpen(false);
        window.setTimeout(() => privacyTriggerRef.current?.focus(), 0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [privacyOpen]);

  const closePrivacyNotice = () => {
    setPrivacyOpen(false);
    window.setTimeout(() => privacyTriggerRef.current?.focus(), 0);
  };

  const clearFieldError = (key: FieldErrorKey) => {
    setFieldErrorCodes((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const validateLocally = (state: ReviewFormState): FieldErrorCodes => {
    const errors: FieldErrorCodes = {};
    const trimmedName = state.clientName.trim();
    const trimmedOrg = state.organisation.trim();
    const trimmedService = state.serviceOrProject.trim();
    const trimmedReview = state.reviewText.trim();

    if (!trimmedName) {
      errors.clientName = 'clientNameRequired';
    } else if (trimmedName.length < 2) {
      errors.clientName = 'clientNameMin';
    } else if (trimmedName.length > 120) {
      errors.clientName = 'clientNameMax';
    }

    if (trimmedOrg.length > 120) {
      errors.organisation = 'organisationMax';
    }

    if (!trimmedService) {
      errors.serviceOrProject = 'serviceRequired';
    } else if (trimmedService.length < 2) {
      errors.serviceOrProject = 'serviceMin';
    } else if (trimmedService.length > 120) {
      errors.serviceOrProject = 'serviceMax';
    }

    if (!trimmedReview) {
      errors.reviewText = 'reviewRequired';
    } else if (trimmedReview.length < 15) {
      errors.reviewText = 'reviewMin';
    } else if (trimmedReview.length > 2000) {
      errors.reviewText = 'reviewMax';
    }

    if (
      state.rating !== null &&
      (!Number.isInteger(state.rating) || state.rating < 1 || state.rating > 5)
    ) {
      errors.rating = 'ratingInvalid';
    }

    if (!state.consentGiven) {
      errors.consentGiven = 'consentRequired';
    }

    return errors;
  };

  const handleReset = () => {
    setForm(INITIAL_FORM_STATE);
    setFieldErrorCodes({});
    setSubmitErrorCode(null);
    setSubmitted(false);
    formLoadedAtRef.current = Date.now();
    idempotencyKeyRef.current = createIdempotencyKey();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitErrorCode(null);
    const localErrors = validateLocally(form);
    if (Object.keys(localErrors).length > 0) {
      setFieldErrorCodes(localErrors);
      setSubmitErrorCode({
        code: localErrors.consentGiven && Object.keys(localErrors).length === 1
          ? 'CONSENT_REQUIRED'
          : 'VALIDATION_ERROR',
      });
      return;
    }

    setFieldErrorCodes({});
    setSubmitting(true);

    try {
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          clientName: form.clientName.trim(),
          organisation: form.organisation.trim() || undefined,
          serviceOrProject: form.serviceOrProject.trim(),
          reviewText: form.reviewText.trim(),
          rating: form.rating,
          consentGiven: form.consentGiven,
          consentLanguage: language,
          consentVersion: REVIEW_CONSENT_VERSION,
          website: form.website,
          formLoadedAtMs: formLoadedAtRef.current,
          idempotencyKey: idempotencyKeyRef.current,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        retryAfterSeconds?: number;
      };

      if (!response.ok || !payload.ok) {
        setSubmitErrorCode({
          code: payload.code ?? 'DATABASE_ERROR',
          retryAfterSeconds: payload.retryAfterSeconds,
        });
        return;
      }

      setSubmitted(true);
    } catch {
      setSubmitErrorCode({ code: 'NETWORK_ERROR' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      lang={language}
      className="min-h-dvh bg-[#F6F8FB] text-[#0F172A] flex flex-col"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onExitToOS();
              }}
              className="inline-flex items-center gap-2 min-h-[40px] px-2.5 -ml-2 rounded-lg text-xs font-medium text-slate-600 hover:text-[#2563EB] hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 transition-colors"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span className="hidden sm:inline">{copy.backToPortfolio}</span>
            </a>
            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-slate-200/80">
              <JeycynOSMark size={16} className="text-[#2563EB]" />
              <span className="font-display text-xs font-semibold tracking-[0.14em] text-[#0F172A]">
                JEYCYN OS
              </span>
            </div>
          </div>

          {/* Language Switch: English | Kiswahili */}
          <div
            role="group"
            aria-label={copy.languageSwitchLabel}
            className="inline-flex items-center p-1 rounded-xl bg-slate-100/90 border border-slate-200/80 shrink-0"
          >
            <Globe size={14} className="text-slate-500 ml-2 mr-1.5" aria-hidden="true" />
            {(
              [
                { code: 'en', label: copy.englishLabel },
                { code: 'sw', label: copy.kiswahiliLabel },
              ] as const
            ).map((option) => {
              const active = language === option.code;
              return (
                <button
                  key={option.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLanguage(option.code)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35 ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 select-text">
        <div className="mb-6 sm:mb-8 space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A]">
            {copy.pageTitle}
          </h1>
          <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
            {copy.pageSubtitle}
          </p>
          <p className="text-xs text-slate-500 flex items-center gap-1.5 pt-1">
            <ShieldCheck size={14} className="text-[#2563EB] shrink-0" aria-hidden="true" />
            <span>{copy.moderationNote}</span>
          </p>
        </div>

        {submitted ? (
          <section
            aria-live="polite"
            className="bg-white rounded-2xl border border-emerald-200/90 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.12)] p-6 sm:p-8 text-center space-y-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 size={24} aria-hidden="true" />
            </div>
            <h2 className="font-display text-xl font-semibold text-[#0F172A]">
              {copy.success.heading}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
              {copy.success.message}
            </p>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onExitToOS}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 transition-colors"
              >
                {copy.backToPortfolio}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 transition-colors"
              >
                {copy.success.submitAnother}
              </button>
            </div>
          </section>
        ) : (
          <form
            noValidate
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-slate-200/85 shadow-[0_18px_42px_-22px_rgba(15,23,42,0.14)] p-5 sm:p-8 space-y-6"
          >
            {/* Hidden honeypot field */}
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="review-website-field">Website</label>
              <input
                id="review-website-field"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={form.website}
                onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
              />
            </div>

            {submitErrorCode && (
              <div
                role="alert"
                className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/80 text-xs sm:text-sm text-rose-800 leading-relaxed"
              >
                {mapReviewErrorCodeToMessage(
                  language,
                  submitErrorCode.code,
                  submitErrorCode.retryAfterSeconds
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Display Name */}
              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="review-client-name"
                    className="text-sm font-medium text-[#0F172A]"
                  >
                    {copy.fields.clientNameLabel}
                  </label>
                  <span className="text-[11px] font-medium text-[#2563EB]">
                    {copy.requiredBadge}
                  </span>
                </div>
                <input
                  id="review-client-name"
                  name="clientName"
                  type="text"
                  required
                  maxLength={120}
                  value={form.clientName}
                  onChange={(e) => {
                    clearFieldError('clientName');
                    setForm((f) => ({ ...f, clientName: e.target.value }));
                  }}
                  placeholder={copy.fields.clientNamePlaceholder}
                  aria-invalid={Boolean(fieldErrorCodes.clientName)}
                  aria-describedby={
                    fieldErrorCodes.clientName ? 'review-client-name-error' : undefined
                  }
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 transition-colors ${
                    fieldErrorCodes.clientName
                      ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-200'
                      : 'border-slate-200 focus:border-[#2563EB] focus:ring-[#2563EB]/20'
                  }`}
                />
                {fieldErrorCodes.clientName && (
                  <p id="review-client-name-error" className="text-xs text-rose-600">
                    {copy.validation[fieldErrorCodes.clientName]}
                  </p>
                )}
              </div>

              {/* Organisation (optional) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="review-organisation"
                    className="text-sm font-medium text-[#0F172A]"
                  >
                    {copy.fields.organisationLabel}
                  </label>
                  <span className="text-[11px] text-slate-500">{copy.optionalBadge}</span>
                </div>
                <input
                  id="review-organisation"
                  name="organisation"
                  type="text"
                  maxLength={120}
                  value={form.organisation}
                  onChange={(e) => {
                    clearFieldError('organisation');
                    setForm((f) => ({ ...f, organisation: e.target.value }));
                  }}
                  placeholder={copy.fields.organisationPlaceholder}
                  aria-invalid={Boolean(fieldErrorCodes.organisation)}
                  aria-describedby={
                    fieldErrorCodes.organisation ? 'review-organisation-error' : undefined
                  }
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 transition-colors ${
                    fieldErrorCodes.organisation
                      ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-200'
                      : 'border-slate-200 focus:border-[#2563EB] focus:ring-[#2563EB]/20'
                  }`}
                />
                {fieldErrorCodes.organisation && (
                  <p id="review-organisation-error" className="text-xs text-rose-600">
                    {copy.validation[fieldErrorCodes.organisation]}
                  </p>
                )}
              </div>

              {/* Service or Project Received */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="review-service"
                    className="text-sm font-medium text-[#0F172A]"
                  >
                    {copy.fields.serviceLabel}
                  </label>
                  <span className="text-[11px] font-medium text-[#2563EB]">
                    {copy.requiredBadge}
                  </span>
                </div>
                <input
                  id="review-service"
                  name="serviceOrProject"
                  type="text"
                  required
                  maxLength={120}
                  value={form.serviceOrProject}
                  onChange={(e) => {
                    clearFieldError('serviceOrProject');
                    setForm((f) => ({ ...f, serviceOrProject: e.target.value }));
                  }}
                  placeholder={copy.fields.servicePlaceholder}
                  aria-invalid={Boolean(fieldErrorCodes.serviceOrProject)}
                  aria-describedby={
                    fieldErrorCodes.serviceOrProject ? 'review-service-error' : undefined
                  }
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 transition-colors ${
                    fieldErrorCodes.serviceOrProject
                      ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-200'
                      : 'border-slate-200 focus:border-[#2563EB] focus:ring-[#2563EB]/20'
                  }`}
                />
                {fieldErrorCodes.serviceOrProject && (
                  <p id="review-service-error" className="text-xs text-rose-600">
                    {copy.validation[fieldErrorCodes.serviceOrProject]}
                  </p>
                )}
              </div>

              {/* Written Review */}
              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="review-text"
                    className="text-sm font-medium text-[#0F172A]"
                  >
                    {copy.fields.reviewTextLabel}
                  </label>
                  <span className="text-[11px] font-medium text-[#2563EB]">
                    {copy.requiredBadge}
                  </span>
                </div>
                <textarea
                  id="review-text"
                  name="reviewText"
                  required
                  rows={5}
                  maxLength={2000}
                  value={form.reviewText}
                  onChange={(e) => {
                    clearFieldError('reviewText');
                    setForm((f) => ({ ...f, reviewText: e.target.value }));
                  }}
                  placeholder={copy.fields.reviewTextPlaceholder}
                  aria-invalid={Boolean(fieldErrorCodes.reviewText)}
                  aria-describedby={
                    fieldErrorCodes.reviewText ? 'review-text-error' : 'review-text-helper'
                  }
                  className={`w-full px-3.5 py-3 rounded-xl border text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 transition-colors resize-y ${
                    fieldErrorCodes.reviewText
                      ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-200'
                      : 'border-slate-200 focus:border-[#2563EB] focus:ring-[#2563EB]/20'
                  }`}
                />
                <div className="flex items-center justify-between gap-2 text-xs">
                  {fieldErrorCodes.reviewText ? (
                    <p id="review-text-error" className="text-rose-600">
                      {copy.validation[fieldErrorCodes.reviewText]}
                    </p>
                  ) : (
                    <p id="review-text-helper" className="text-slate-500">
                      {copy.fields.reviewTextHelper}
                    </p>
                  )}
                  <span className="font-mono-tabular text-slate-500 shrink-0">
                    {form.reviewText.length}/2000
                  </span>
                </div>
              </div>

              {/* Optional 1–5 Rating */}
              <div className="space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#0F172A]">
                    {copy.fields.ratingLabel}
                  </span>
                  <span className="text-[11px] text-slate-500">{copy.optionalBadge}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label={copy.fields.ratingLabel}
                    className="inline-flex items-center gap-1"
                  >
                    {[1, 2, 3, 4, 5].map((value) => {
                      const active = form.rating !== null && value <= form.rating;
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-label={copy.fields.ratingAriaLabel(value)}
                          aria-pressed={form.rating === value}
                          onClick={() => {
                            clearFieldError('rating');
                            setForm((f) => ({
                              ...f,
                              rating: f.rating === value ? null : value,
                            }));
                          }}
                          className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white hover:border-[#2563EB]/40 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 transition-colors"
                        >
                          <Star
                            size={20}
                            aria-hidden="true"
                            className={
                              active
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }
                          />
                        </button>
                      );
                    })}
                  </div>
                  {form.rating !== null && (
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, rating: null }))}
                      className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-slate-600 hover:text-[#0F172A] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
                    >
                      {copy.fields.ratingClear}
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500">{copy.fields.ratingOptionalHint}</p>
                {fieldErrorCodes.rating && (
                  <p className="text-xs text-rose-600">
                    {copy.validation[fieldErrorCodes.rating]}
                  </p>
                )}
              </div>
            </div>

            {/* Publication Consent — prominently placed immediately above Submit */}
            <fieldset
              className={`rounded-2xl border p-4 sm:p-5 space-y-3 transition-colors ${
                fieldErrorCodes.consentGiven
                  ? 'border-rose-300 bg-rose-50/50'
                  : 'border-[#2563EB]/25 bg-[#F6F8FB]'
              }`}
              aria-describedby={
                fieldErrorCodes.consentGiven ? 'review-consent-error' : 'review-consent-body'
              }
            >
              <legend className="px-2 text-sm font-semibold text-[#0F172A]">
                {copy.consent.heading}
              </legend>

              <p
                id="review-consent-body"
                className="text-xs sm:text-sm text-slate-700 leading-relaxed"
              >
                {copy.consent.body}
              </p>

              <div className="flex items-start gap-3 pt-1">
                <input
                  id="review-consent-checkbox"
                  name="consentGiven"
                  type="checkbox"
                  required
                  checked={form.consentGiven}
                  onChange={(e) => {
                    clearFieldError('consentGiven');
                    setForm((f) => ({ ...f, consentGiven: e.target.checked }));
                  }}
                  aria-label={copy.consent.fullStatementLabel}
                  aria-invalid={Boolean(fieldErrorCodes.consentGiven)}
                  className="mt-0.5 h-5 w-5 rounded border-slate-300 text-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/30 cursor-pointer shrink-0"
                />
                <label
                  htmlFor="review-consent-checkbox"
                  className="text-xs sm:text-sm font-medium text-[#0F172A] leading-snug cursor-pointer"
                >
                  {copy.consent.checkboxPrefix}
                  <button
                    ref={privacyTriggerRef}
                    type="button"
                    onClick={() => setPrivacyOpen(true)}
                    className="text-[#2563EB] underline underline-offset-2 hover:text-[#1D4ED8] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 rounded"
                  >
                    {copy.consent.privacyNoticeLinkText}
                  </button>
                  {copy.consent.checkboxSuffix}
                </label>
              </div>

              {fieldErrorCodes.consentGiven && (
                <p id="review-consent-error" role="alert" className="text-xs font-medium text-rose-700">
                  {copy.validation[fieldErrorCodes.consentGiven]}
                </p>
              )}
            </fieldset>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-6 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 focus-visible:ring-offset-2 transition-colors shadow-[0_10px_24px_-12px_rgba(37,99,235,0.75)]"
            >
              {submitting ? copy.submittingButton : copy.submitButton}
            </button>
          </form>
        )}
      </main>

      {/* Accessible Privacy Notice Dialog */}
      {privacyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-privacy-title"
          onClick={closePrivacyNotice}
        >
          <div
            className="w-full max-w-lg max-h-[85vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
              <h2
                id="review-privacy-title"
                className="font-display text-base font-semibold text-[#0F172A]"
              >
                {copy.privacyNotice.title}
              </h2>
              <button
                ref={privacyCloseRef}
                type="button"
                onClick={closePrivacyNotice}
                aria-label={copy.privacyNotice.closeLabel}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 text-sm text-slate-700 leading-relaxed select-text">
              {copy.privacyNotice.paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
              <p>
                {copy.privacyNotice.removalContactPrefix}
                <a
                  href={`mailto:${OWNER_IDENTITY.email}`}
                  className="text-[#2563EB] font-medium underline underline-offset-2 hover:text-[#1D4ED8]"
                >
                  {OWNER_IDENTITY.email}
                </a>
                {copy.privacyNotice.removalContactSuffix}
              </p>
              <p className="pt-2 border-t border-slate-100 text-xs text-slate-500 font-mono-tabular">
                {copy.privacyNotice.updatedLabel}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicReviewPage;
