import React from 'react';
import { AnimatePresence, motion } from 'motion/react';

export type ContactStagePhase = 'idle' | 'sucking' | 'morphing' | 'projected';

export interface ArcReactorStageProps {
  phase: ContactStagePhase;
  isWide: boolean;
  isMobile: boolean;
  reducedMotion: boolean;
  availabilityNote?: string;
}

const COIL_ANGLES = Array.from({ length: 10 }, (_, idx) => idx * 36);

const PHASE_META: Record<
  ContactStagePhase,
  { code: string; caption: string }
> = {
  idle: {
    code: 'STANDBY',
    caption: 'Ready to receive your message',
  },
  sucking: {
    code: 'RECEIVING',
    caption: 'Capturing your enquiry…',
  },
  morphing: {
    code: 'ROUTING',
    caption: 'Preparing your confirmation…',
  },
  projected: {
    code: 'CONFIRMED',
    caption: 'Transmission received',
  },
};

export const ArcReactorStage: React.FC<ArcReactorStageProps> = ({
  phase,
  isWide,
  isMobile,
  reducedMotion,
  availabilityNote,
}) => {
  const showReactor = phase === 'idle' || phase === 'sucking';
  const showRobot = phase === 'morphing' || phase === 'projected';
  const isSucking = phase === 'sucking';
  const isProjected = phase === 'projected';
  const meta = PHASE_META[phase];

  const chevronClipPath = isWide
    ? 'polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%)'
    : 'polygon(0 0, 100% 0, 100% 78%, 50% 100%, 0 78%)';

  const visualSizeClass = isWide
    ? 'w-48 h-48 xl:w-56 xl:h-56'
    : isMobile
      ? 'w-20 h-20'
      : 'w-28 h-28';

  const accentSoftGlow = 'color-mix(in srgb, var(--os-accent) 62%, #FFFFFF)';
  const accentPaleTint = 'color-mix(in srgb, var(--os-accent) 14%, #FFFFFF)';

  return (
    <div
      className={`relative w-full h-full ${isWide ? 'min-h-[420px]' : ''}`}
      style={{
        filter: isWide
          ? 'drop-shadow(10px 0 24px color-mix(in srgb, var(--os-accent) 8%, transparent))'
          : 'drop-shadow(0 10px 22px color-mix(in srgb, var(--os-accent) 9%, transparent))',
      }}
    >
      {/* Chevron-clipped frosted stage */}
      <div
        className={`relative w-full h-full overflow-hidden bg-[#EEF4FC]/85 backdrop-blur-md flex ${
          isWide
            ? 'flex-col items-center justify-center pl-6 pr-12 py-8 gap-6'
            : isMobile
              ? 'flex-row items-center justify-center gap-4 px-5 pb-5 pt-2'
              : 'flex-row items-center justify-center gap-6 px-6 pb-6 pt-3'
        }`}
        style={{ clipPath: chevronClipPath }}
      >
        {/* Subtle architectural blueprint wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 46% 48%, color-mix(in srgb, var(--os-accent) 16%, transparent) 0%, color-mix(in srgb, var(--os-accent) 6%, transparent) 38%, rgba(238,244,252,0) 70%), linear-gradient(to right, color-mix(in srgb, var(--os-accent) 4.5%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--os-accent) 4.5%, transparent) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 28px 28px, 28px 28px',
          }}
        />

        {/* Delicate glowing accent line along the chevron tip */}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full"
        >
          {isWide ? (
            <polyline
              points="88,0 100,50 88,100"
              fill="none"
              style={{
                stroke:
                  isSucking || isProjected
                    ? 'color-mix(in srgb, var(--os-accent) 55%, transparent)'
                    : 'color-mix(in srgb, var(--os-accent) 22%, transparent)',
              }}
              strokeWidth="0.9"
              vectorEffect="non-scaling-stroke"
            />
          ) : (
            <polyline
              points="0,78 50,100 100,78"
              fill="none"
              style={{
                stroke:
                  isSucking || isProjected
                    ? 'color-mix(in srgb, var(--os-accent) 55%, transparent)'
                    : 'color-mix(in srgb, var(--os-accent) 22%, transparent)',
              }}
              strokeWidth="1.2"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {/* Central Animated Visual Slot (Arc Reactor <-> Minimalist Robot Head) */}
        <div className={`relative shrink-0 flex items-center justify-center ${visualSizeClass}`}>
          {/* Soft ambient halo */}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{
              background:
                'radial-gradient(circle, color-mix(in srgb, var(--os-accent) 30%, transparent) 0%, color-mix(in srgb, var(--os-accent) 14%, transparent) 45%, transparent 72%)',
            }}
            animate={
              reducedMotion
                ? { scale: 1, opacity: 0.7 }
                : isSucking
                  ? { scale: [1.05, 1.32, 1.2], opacity: [0.8, 1, 0.9] }
                  : isProjected
                    ? { scale: [1, 1.08, 1], opacity: [0.6, 0.85, 0.6] }
                    : { scale: [0.96, 1.06, 0.96], opacity: [0.55, 0.8, 0.55] }
            }
            transition={{
              duration: isSucking ? 0.75 : 3.2,
              repeat: isSucking ? 0 : Infinity,
              ease: 'easeInOut',
            }}
          />

          <AnimatePresence mode="wait">
            {showReactor && (
              <motion.div
                key="arc-reactor"
                className="relative w-full h-full flex items-center justify-center"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.82 }}
                animate={
                  reducedMotion
                    ? { opacity: 1, scale: 1 }
                    : isSucking
                      ? { opacity: 1, scale: 1.18 }
                      : { opacity: 1, scale: 1 }
                }
                exit={
                  reducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.28, rotate: 90 }
                }
                transition={{
                  duration: isSucking ? 0.5 : 0.42,
                  ease: [0.65, 0, 0.35, 1],
                }}
              >
                <svg
                  viewBox="0 0 220 220"
                  role="img"
                  aria-label="Jeffbyron Onyango contact emblem"
                  className="w-full h-full overflow-visible"
                >
                  <defs>
                    <radialGradient id="jr-core-glow" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
                      <stop offset="38%" style={{ stopColor: accentPaleTint }} stopOpacity="0.96" />
                      <stop offset="68%" style={{ stopColor: accentSoftGlow }} stopOpacity="0.6" />
                      <stop offset="100%" style={{ stopColor: 'var(--os-accent)' }} stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="jr-housing" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="55%" stopColor="#E2E8F0" />
                      <stop offset="100%" stopColor="#CBD5E1" />
                    </linearGradient>
                    <linearGradient id="jr-blue-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" style={{ stopColor: accentSoftGlow }} />
                      <stop offset="55%" style={{ stopColor: 'var(--os-accent)' }} />
                      <stop offset="100%" style={{ stopColor: 'var(--os-accent-hover)' }} />
                    </linearGradient>
                  </defs>

                  {/* Outer machined silver ring */}
                  <circle
                    cx="110"
                    cy="110"
                    r="98"
                    fill="#FFFFFF"
                    fillOpacity="0.62"
                    stroke="url(#jr-housing)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="110"
                    cy="110"
                    r="92"
                    fill="none"
                    stroke="#94A3B8"
                    strokeOpacity="0.32"
                    strokeWidth="1"
                  />

                  {/* Slow outer segmented tracking ring */}
                  <motion.g
                    style={{ originX: '110px', originY: '110px' }}
                    animate={reducedMotion ? undefined : { rotate: 360 }}
                    transition={
                      reducedMotion
                        ? undefined
                        : {
                            duration: isSucking ? 1.6 : 26,
                            repeat: Infinity,
                            ease: 'linear',
                          }
                    }
                  >
                    <circle
                      cx="110"
                      cy="110"
                      r="86"
                      fill="none"
                      style={{ stroke: 'var(--os-accent)' }}
                      strokeOpacity="0.28"
                      strokeWidth="2.5"
                      strokeDasharray="18 14 4 14"
                      strokeLinecap="round"
                    />
                  </motion.g>

                  {/* 10 radial copper/slate/blue coil segments */}
                  <motion.g
                    style={{ originX: '110px', originY: '110px' }}
                    animate={reducedMotion ? undefined : { rotate: -360 }}
                    transition={
                      reducedMotion
                        ? undefined
                        : {
                            duration: isSucking ? 1.15 : 18,
                            repeat: Infinity,
                            ease: 'linear',
                          }
                    }
                  >
                    {COIL_ANGLES.map((angle) => (
                      <g key={angle} transform={`rotate(${angle} 110 110)`}>
                        <rect
                          x="104"
                          y="31"
                          width="12"
                          height="16"
                          rx="3"
                          fill="#FFFFFF"
                          stroke="#94A3B8"
                          strokeOpacity="0.5"
                          strokeWidth="1.2"
                        />
                        <rect
                          x="107"
                          y="34"
                          width="6"
                          height="10"
                          rx="1.5"
                          style={{ fill: isSucking ? accentSoftGlow : 'var(--os-accent)' }}
                          fillOpacity={isSucking ? '0.95' : '0.78'}
                        />
                      </g>
                    ))}
                  </motion.g>

                  {/* Inner electric-blue aperture ring */}
                  <motion.g
                    style={{ originX: '110px', originY: '110px' }}
                    animate={reducedMotion ? undefined : { rotate: 360 }}
                    transition={
                      reducedMotion
                        ? undefined
                        : {
                            duration: isSucking ? 0.85 : 11,
                            repeat: Infinity,
                            ease: 'linear',
                          }
                    }
                  >
                    <circle
                      cx="110"
                      cy="110"
                      r="56"
                      fill="none"
                      stroke="url(#jr-blue-ring)"
                      strokeWidth="5"
                      strokeDasharray="34 12"
                      strokeLinecap="round"
                    />
                  </motion.g>

                  {/* Core recess */}
                  <circle
                    cx="110"
                    cy="110"
                    r="44"
                    fill="#F8FBFF"
                    stroke="#CBD5E1"
                    strokeWidth="2"
                  />

                  {/* Glowing energy core */}
                  <motion.circle
                    cx="110"
                    cy="110"
                    r="38"
                    fill="url(#jr-core-glow)"
                    style={{ originX: '110px', originY: '110px' }}
                    animate={
                      reducedMotion
                        ? { scale: 1, opacity: 0.9 }
                        : isSucking
                          ? { scale: [1, 1.22, 1.12], opacity: [0.9, 1, 1] }
                          : { scale: [0.94, 1.04, 0.94], opacity: [0.82, 1, 0.82] }
                    }
                    transition={{
                      duration: isSucking ? 0.45 : 2.6,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                  />

                  {/* Crisp architectural inner prism triangle */}
                  <motion.g
                    style={{ originX: '110px', originY: '110px' }}
                    animate={reducedMotion ? undefined : { rotate: -360 }}
                    transition={
                      reducedMotion
                        ? undefined
                        : {
                            duration: isSucking ? 0.9 : 22,
                            repeat: Infinity,
                            ease: 'linear',
                          }
                    }
                  >
                    <polygon
                      points="110,82 135,126 85,126"
                      fill="#FFFFFF"
                      fillOpacity="0.9"
                      style={{ stroke: 'var(--os-accent)' }}
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />
                    <polygon
                      points="110,94 123,119 97,119"
                      style={{ fill: accentSoftGlow }}
                      fillOpacity={isSucking ? '0.65' : '0.32'}
                    />
                  </motion.g>

                  {/* Precision center pupil */}
                  <circle cx="110" cy="110" r="6" fill="#FFFFFF" style={{ stroke: 'var(--os-accent)' }} strokeWidth="2.5" />

                  {/* Cardinal tick markers */}
                  {[0, 90, 180, 270].map((angle) => (
                    <line
                      key={angle}
                      x1="110"
                      y1="8"
                      x2="110"
                      y2="16"
                      stroke="#0F172A"
                      strokeOpacity="0.28"
                      strokeWidth="2"
                      strokeLinecap="round"
                      transform={`rotate(${angle} 110 110)`}
                    />
                  ))}
                </svg>
              </motion.div>
            )}

            {showRobot && (
              <motion.div
                key="robot-head"
                className="relative w-full h-full flex items-center justify-center"
                initial={
                  reducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.35, rotate: isWide ? -10 : 0 }
                }
                animate={
                  reducedMotion
                    ? { opacity: 1, scale: 1, rotate: 0 }
                    : {
                        opacity: 1,
                        scale: 1,
                        rotate: isProjected ? (isWide ? 3 : 0) : 0,
                      }
                }
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                transition={{
                  duration: reducedMotion ? 0.25 : 0.55,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <svg
                  viewBox="0 0 220 220"
                  role="img"
                  aria-label="Jeffbyron Onyango confirmation projection"
                  className="w-full h-full overflow-visible"
                >
                  <defs>
                    <linearGradient id="jr-head-shell" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="65%" stopColor="#F1F5F9" />
                      <stop offset="100%" stopColor="#DBE5F3" />
                    </linearGradient>
                    <linearGradient id="jr-visor-glass" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#0F172A" />
                      <stop offset="100%" stopColor="#1E293B" />
                    </linearGradient>
                    <linearGradient id="jr-eye-glow" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" style={{ stopColor: 'color-mix(in srgb, var(--os-accent) 45%, #FFFFFF)' }} />
                      <stop offset="100%" style={{ stopColor: 'var(--os-accent)' }} />
                    </linearGradient>
                  </defs>

                  {/* Soft circular backing ring echoing the morphed reactor */}
                  <circle
                    cx="110"
                    cy="116"
                    r="86"
                    fill="none"
                    style={{ stroke: 'var(--os-accent)' }}
                    strokeOpacity="0.18"
                    strokeWidth="1.5"
                    strokeDasharray="6 8"
                  />

                  {/* Minimalist antenna */}
                  <line
                    x1="110"
                    y1="56"
                    x2="110"
                    y2="32"
                    stroke="#94A3B8"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <motion.circle
                    cx="110"
                    cy="27"
                    r="7"
                    style={{ fill: 'var(--os-accent)' }}
                    animate={
                      reducedMotion
                        ? undefined
                        : { opacity: [0.7, 1, 0.7], r: [6.5, 8, 6.5] }
                    }
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  />
                  <circle cx="108" cy="25" r="2.2" style={{ fill: accentPaleTint }} />

                  {/* Ear / sensor pods */}
                  <rect
                    x="28"
                    y="98"
                    width="16"
                    height="38"
                    rx="7"
                    fill="url(#jr-head-shell)"
                    stroke="#CBD5E1"
                    strokeWidth="2"
                  />
                  <rect x="33" y="109" width="5" height="16" rx="2.5" style={{ fill: 'var(--os-accent)' }} />

                  <rect
                    x="176"
                    y="98"
                    width="16"
                    height="38"
                    rx="7"
                    fill="url(#jr-head-shell)"
                    stroke="#CBD5E1"
                    strokeWidth="2"
                  />
                  <rect x="182" y="109" width="5" height="16" rx="2.5" style={{ fill: 'var(--os-accent)' }} />

                  {/* Main rounded ice-white visor housing */}
                  <rect
                    x="42"
                    y="56"
                    width="136"
                    height="118"
                    rx="42"
                    fill="url(#jr-head-shell)"
                    stroke="#CBD5E1"
                    strokeWidth="2.5"
                  />
                  {/* Subtle crown highlight */}
                  <path
                    d="M 66 72 C 88 61, 132 61, 154 72"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />

                  {/* Deep slate recessed visor */}
                  <rect
                    x="60"
                    y="83"
                    width="100"
                    height="56"
                    rx="22"
                    fill="url(#jr-visor-glass)"
                    stroke="#334155"
                    strokeWidth="1.5"
                  />

                  {/* Subtle glass reflection sweep inside visor */}
                  <path
                    d="M 74 91 L 104 91 L 88 128 L 68 128 Z"
                    fill="#FFFFFF"
                    fillOpacity="0.06"
                  />

                  {/* Electric-blue pill eyes */}
                  <motion.rect
                    x="80"
                    y="101"
                    width="18"
                    height="20"
                    rx="9"
                    fill="url(#jr-eye-glow)"
                    animate={
                      reducedMotion
                        ? undefined
                        : { scaleY: [1, 1, 0.14, 1, 1] }
                    }
                    style={{ originX: '89px', originY: '111px' }}
                    transition={{
                      duration: 4.8,
                      repeat: Infinity,
                      times: [0, 0.9, 0.94, 0.98, 1],
                    }}
                  />
                  <motion.rect
                    x="122"
                    y="101"
                    width="18"
                    height="20"
                    rx="9"
                    fill="url(#jr-eye-glow)"
                    animate={
                      reducedMotion
                        ? undefined
                        : { scaleY: [1, 1, 0.14, 1, 1] }
                    }
                    style={{ originX: '131px', originY: '111px' }}
                    transition={{
                      duration: 4.8,
                      repeat: Infinity,
                      times: [0, 0.9, 0.94, 0.98, 1],
                    }}
                  />
                  <circle cx="86" cy="106" r="2.6" fill="#FFFFFF" fillOpacity="0.92" />
                  <circle cx="128" cy="106" r="2.6" fill="#FFFFFF" fillOpacity="0.92" />

                  {/* Minimalist lower status smile bar */}
                  <line
                    x1="96"
                    y1="154"
                    x2="124"
                    y2="154"
                    style={{ stroke: 'var(--os-accent)' }}
                    strokeOpacity={isProjected ? '0.9' : '0.45'}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />

                  {/* Subtle emitter flare indicator oriented toward beam */}
                  {isProjected && (
                    <motion.circle
                      cx={isWide ? 186 : 110}
                      cy={isWide ? 111 : 178}
                      r="5"
                      style={{
                        fill: accentSoftGlow,
                        originX: isWide ? '186px' : '110px',
                        originY: isWide ? '111px' : '178px',
                      }}
                      animate={
                        reducedMotion
                          ? { opacity: 0.9 }
                          : { opacity: [0.65, 1, 0.65], scale: [0.9, 1.35, 0.9] }
                      }
                      transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  )}
                </svg>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Calm architectural status readout & optional availability caption */}
        <div
          className={`relative z-10 ${
            isWide ? 'text-center space-y-2 max-w-[230px]' : 'text-left space-y-1 max-w-[220px]'
          }`}
        >
          <div
            className={`inline-flex items-center gap-2 font-mono-tabular text-[11px] font-medium tracking-[0.16em] uppercase text-[#2563EB] ${
              isWide ? 'justify-center' : 'justify-start'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full bg-[#2563EB] ${
                isSucking && !reducedMotion ? 'animate-ping' : ''
              }`}
              aria-hidden="true"
            />
            <span>{meta.code}</span>
          </div>
          <p
            className={`font-display font-semibold text-[#0F172A] tracking-tight ${
              isWide ? 'text-sm' : isMobile ? 'text-xs' : 'text-sm'
            }`}
          >
            {meta.caption}
          </p>
        </div>
      </div>
    </div>
  );
};
