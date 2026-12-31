import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Copy, ExternalLink, Mail, RotateCcw } from 'lucide-react';
import { ContactInformationRecord, ProfessionalLink } from '../../../cms/schema';
import { sanitizeChannelHref, sanitizeHttpUrl } from '../../../cms/urlSanitizers';

export interface BeamProjectionProps {
  isWide: boolean;
  reducedMotion: boolean;
  senderName: string;
  senderEmail: string;
  topic: string;
  enquiryId?: string;
  emailStatus?: 'not_configured' | 'sent' | 'failed';
  contactInfo: ContactInformationRecord;
  professionalLinks: ProfessionalLink[];
  primaryMailtoHref?: string;
  copiedId: string | null;
  onCopy: (id: string, value: string) => void;
  onSendAnother: () => void;
}

export const BeamProjection: React.FC<BeamProjectionProps> = ({
  isWide,
  reducedMotion,
  senderName,
  senderEmail,
  topic,
  enquiryId,
  emailStatus = 'sent',
  contactInfo,
  professionalLinks,
  primaryMailtoHref,
  copiedId,
  onCopy,
  onSendAnother,
}) => {
  const emailFailed = emailStatus === 'failed';
  const emailSkipped = emailStatus === 'not_configured';

  const responseWindowNote = contactInfo.preferences?.responseWindowNote?.trim() || '';

  const fullBodyMessage = useMemo(() => {
    const trimmed = senderName.trim();
    if (emailFailed) {
      return trimmed
        ? `Thank you, ${trimmed}. Your enquiry was received, but email notification could not be completed. Please use direct email below if your enquiry is urgent.`
        : 'Your enquiry was received, but email notification could not be completed. Please use direct email below if your enquiry is urgent.';
    }
    if (emailSkipped) {
      return trimmed
        ? `Thank you, ${trimmed}. Your enquiry has been received for review. Karibu sana!`
        : 'Thank you. Your enquiry has been received for review. Karibu sana!';
    }
    if (trimmed) {
      return `Thank you, ${trimmed}. Your enquiry has been received and I'll get back to you shortly. Karibu sana!`;
    }
    return "Thank you. Your enquiry has been received and I'll get back to you shortly. Karibu sana!";
  }, [senderName, emailFailed, emailSkipped]);

  const [typedLength, setTypedLength] = useState(() =>
    reducedMotion ? fullBodyMessage.length : 0
  );
  const [showDirectDetails, setShowDirectDetails] = useState(false);

  useEffect(() => {
    if (reducedMotion) {
      setTypedLength(fullBodyMessage.length);
      return;
    }
    setTypedLength(0);
    const interval = window.setInterval(() => {
      setTypedLength((prev) => {
        const next = prev + 2;
        if (next >= fullBodyMessage.length) {
          window.clearInterval(interval);
          return fullBodyMessage.length;
        }
        return next;
      });
    }, 20);
    return () => window.clearInterval(interval);
  }, [fullBodyMessage, reducedMotion]);

  const isTyping = typedLength < fullBodyMessage.length;
  const visibleText = fullBodyMessage.slice(0, typedLength);

  const beamClipPath = isWide
    ? 'polygon(0 38%, 100% 0, 100% 100%, 0 62%)'
    : 'polygon(30% 0, 70% 0, 100% 100%, 0 100%)';

  const beamGradient = isWide
    ? 'linear-gradient(90deg, rgba(56,189,248,0.28) 0%, rgba(37,99,235,0.14) 38%, rgba(56,189,248,0.05) 75%, rgba(255,255,255,0) 100%)'
    : 'linear-gradient(180deg, rgba(56,189,248,0.28) 0%, rgba(37,99,235,0.13) 40%, rgba(56,189,248,0.04) 78%, rgba(255,255,255,0) 100%)';

  return (
    <motion.div
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: reducedMotion ? 0.25 : 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="relative w-full min-h-[320px] flex items-center justify-center overflow-hidden"
    >
      {/* Volumetric electric-blue light beam */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        initial={reducedMotion ? { opacity: 0.85 } : { opacity: 0, scaleX: isWide ? 0.2 : 1, scaleY: isWide ? 1 : 0.2 }}
        animate={{ opacity: 1, scaleX: 1, scaleY: 1 }}
        transition={{ duration: reducedMotion ? 0.2 : 0.52, ease: [0.22, 1, 0.36, 1] }}
        style={{
          clipPath: beamClipPath,
          background: beamGradient,
          transformOrigin: isWide ? 'left center' : 'top center',
        }}
      >
        {!reducedMotion && (
          <motion.div
            className="absolute inset-0"
            style={{
              background: isWide
                ? 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.34) 50%, transparent 100%)'
                : 'linear-gradient(180deg, transparent 0%, rgba(255,255,255,0.34) 50%, transparent 100%)',
            }}
            animate={
              isWide
                ? { x: ['-100%', '120%'] }
                : { y: ['-100%', '120%'] }
            }
            transition={{
              duration: 3.4,
              repeat: Infinity,
              ease: 'easeInOut',
              repeatDelay: 1.4,
            }}
          />
        )}
      </motion.div>

      {/* Projected frosted confirmation card */}
      <motion.div
        initial={
          reducedMotion
            ? { opacity: 0 }
            : { opacity: 0, x: isWide ? -18 : 0, y: isWide ? 0 : -14 }
        }
        animate={{ opacity: 1, x: 0, y: 0 }}
        transition={{ duration: reducedMotion ? 0.2 : 0.48, delay: reducedMotion ? 0 : 0.14, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-lg rounded-2xl border border-white/90 bg-white/88 backdrop-blur-md shadow-[0_22px_52px_-22px_rgba(37,99,235,0.28)] p-6 sm:p-7 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className={`inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] ${emailFailed ? 'text-amber-700' : 'text-[#2563EB]'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${emailFailed ? 'bg-amber-500' : 'bg-[#2563EB]'}`} aria-hidden="true" />
              <span>
                {emailFailed
                  ? 'Enquiry Received · Email Notice Failed'
                  : 'Jeffbyron Onyango · Enquiry Received'}
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight leading-tight text-[#0F172A]">
              Thank you for reaching out
            </h2>
          </div>
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              emailFailed
                ? 'bg-amber-50 border-amber-200 text-amber-700'
                : 'bg-[#2563EB]/10 border-[#2563EB]/20 text-[#2563EB]'
            }`}
          >
            {emailFailed ? <AlertTriangle size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
          </div>
        </div>

        {/* Typewriter message reveal */}
        <div className="space-y-2">
          <p className="text-[15px] leading-relaxed text-slate-700 min-h-[3.25rem]">
            {visibleText}
            {isTyping && !reducedMotion && (
              <span
                aria-hidden="true"
                className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-[#2563EB] rounded-xs animate-pulse"
              />
            )}
          </p>
          {isTyping && (
            <button
              type="button"
              onClick={() => setTypedLength(fullBodyMessage.length)}
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline underline-offset-4 transition-colors"
            >
              Skip typing
            </button>
          )}
        </div>

        {/* Compact receipt metadata */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-slate-200/80 text-xs text-slate-500">
          <span>
            Topic: <span className="font-medium text-[#0F172A]">{topic}</span>
          </span>
          {senderEmail && (
            <span className="truncate max-w-full">
              Reply to: <span className="font-medium text-[#0F172A]">{senderEmail}</span>
            </span>
          )}
          {enquiryId && (
            <span className="font-mono-tabular text-[11px] text-slate-400">
              Ref: {enquiryId.slice(0, 8)}
            </span>
          )}
        </div>

        {!emailFailed && responseWindowNote && (
          <p className="text-xs text-slate-600 leading-relaxed">
            <span className="font-medium text-[#0F172A]">Response window:</span>{' '}
            {responseWindowNote}
          </p>
        )}

        {/* Primary & Secondary Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onSendAnother}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-2.5 text-xs sm:text-sm font-medium text-white shadow-sm transition-colors"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Send Another Enquiry</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDirectDetails((prev) => !prev)}
            aria-expanded={showDirectDetails}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-800 transition-colors"
          >
            <Mail size={14} className="text-[#2563EB]" aria-hidden="true" />
            <span>Direct Email &amp; Socials</span>
            {showDirectDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {/* Expandable Direct Email & Socials Panel */}
        <AnimatePresence initial={false}>
          {showDirectDetails && (
            <motion.div
              key="direct-details"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.25, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className="pt-3 border-t border-slate-200/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-[#F8FAFD] px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500">Primary Email</div>
                    <div className="text-xs font-semibold text-[#0F172A] break-all">
                      {contactInfo.primaryEmail}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCopy('beam-primary-email', contactInfo.primaryEmail)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] rounded-lg border border-slate-200 bg-white px-3 py-2 sm:px-2.5 sm:py-1.5 text-xs font-medium text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                    >
                      {copiedId === 'beam-primary-email' ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedId === 'beam-primary-email' ? 'Copied' : 'Copy Email'}</span>
                    </button>
                    {primaryMailtoHref && (
                      <a
                        href={primaryMailtoHref}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] rounded-lg bg-[#0F172A] hover:bg-slate-800 px-3 py-2 sm:px-2.5 sm:py-1.5 text-xs font-medium text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                      >
                        <span>Open Mail App</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                </div>

                {(contactInfo.channels.length > 0 || professionalLinks.length > 0) && (
                  <div className="flex flex-wrap gap-2">
                    {contactInfo.channels.map((ch) => {
                      const safeHref = sanitizeChannelHref(ch.href);
                      if (!safeHref) return null;
                      return (
                        <a
                          key={ch.id}
                          href={safeHref}
                          target={safeHref.startsWith('mailto:') ? undefined : '_blank'}
                          rel={safeHref.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                        >
                          <span>{ch.label}</span>
                          <ExternalLink size={11} />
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
                          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                        >
                          <span>{link.label}</span>
                          <ExternalLink size={11} />
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
};
