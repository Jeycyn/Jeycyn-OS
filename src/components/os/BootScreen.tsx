import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useContent } from '../../cms/ContentContext';
import { JeycynOSMark } from './AppIconGlyph';

interface BootScreenProps {
  onComplete: () => void;
}

export const BootScreen: React.FC<BootScreenProps> = ({ onComplete }) => {
  const { repository } = useContent();
  const profile = repository.getProfile();
  const prefersReducedMotion = useReducedMotion();

  const [stage, setStage] = useState<'initializing' | 'welcoming' | 'exiting'>(
    prefersReducedMotion ? 'welcoming' : 'initializing'
  );

  useEffect(() => {
    if (prefersReducedMotion) {
      const quickExit = window.setTimeout(() => onComplete(), 300);
      return () => window.clearTimeout(quickExit);
    }

    const t1 = window.setTimeout(() => setStage('welcoming'), 350);
    const t2 = window.setTimeout(() => setStage('exiting'), 900);
    const t3 = window.setTimeout(() => onComplete(), 1150);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [onComplete, prefersReducedMotion]);

  useEffect(() => {
    const handleKeySkip = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener('keydown', handleKeySkip);
    return () => window.removeEventListener('keydown', handleKeySkip);
  }, [onComplete]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: stage === 'exiting' ? 0 : 1 }}
      transition={{ duration: prefersReducedMotion ? 0.15 : 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F6F8FB] text-[#0F172A] px-6"
      role="status"
      aria-live="polite"
      aria-label="Starting JEYCYN OS"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(37, 99, 235, 0.06) 0%, rgba(226, 232, 240, 0.25) 36%, rgba(246, 248, 251, 1) 70%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-md w-full">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="mb-7 flex items-center justify-center w-16 h-16 rounded-[20px] bg-white border border-slate-200/90 shadow-[0_18px_40px_-14px_rgba(15,23,42,0.12)]"
        >
          <JeycynOSMark size={32} className="text-[#0F172A]" />
        </motion.div>

        <motion.h1
          initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.14em] text-[#0F172A]"
        >
          JEYCYN OS
        </motion.h1>

        <motion.p
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28, delay: 0.1 }}
          className="mt-2.5 text-xs tracking-[0.22em] font-medium text-slate-500"
        >
          {profile.philosophy}
        </motion.p>

        {/* Startup rail indicator */}
        <div className="mt-8 w-52 h-[2px] rounded-full bg-slate-200/90 overflow-hidden">
          <motion.div
            initial={{ scaleX: prefersReducedMotion ? 1 : 0 }}
            animate={{ scaleX: stage === 'initializing' ? 0.55 : 1 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.45, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'left center' }}
            className="h-full w-full bg-[#2563EB]"
          />
        </div>

        <div className="mt-4 min-h-6 flex items-center justify-center">
          <motion.span
            key={stage === 'initializing' ? 'init' : 'welcome'}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="text-sm text-slate-600 font-normal"
          >
            {stage === 'initializing'
              ? 'Loading portfolio…'
              : `Welcome to ${profile.fullName}'s portfolio`}
          </motion.span>
        </div>

        <button
          type="button"
          onClick={onComplete}
          className="mt-7 px-4 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-[#2563EB] hover:bg-white/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          Skip to Desktop
        </button>
      </div>
    </motion.div>
  );
};
