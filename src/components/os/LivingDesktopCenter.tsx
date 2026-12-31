import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, FolderKanban, Mail } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { ProjectRecord } from '../../cms/schema';
import { sanitizeMediaSrc } from '../../cms/urlSanitizers';
import { useSystem } from '../../os/SystemContext';
import { OSAppId, OSPreferences } from '../../os/types';
import { AvatarImage } from '../shared/AvatarImage';

interface LivingDesktopCenterProps {
  preferences: OSPreferences;
  onOpenApp: (id: OSAppId) => void;
  layoutMode?: 'tablet-dock' | 'landscape-shelf' | 'rail';
  tabletWidgetDock?: React.ReactNode;
}

interface ProjectSlide {
  project: ProjectRecord;
  imageUrl?: string;
  imageAlt: string;
}

interface StageTransform {
  x: string;
  z: number;
  rotateY: number;
  scale: number;
  opacity: number;
  zIndex: number;
}

const CARD_SIZE_CLASS =
  'w-[clamp(180px,41%,380px)] [@media(max-height:640px)]:w-[clamp(165px,36%,320px)] aspect-[16/10]';

const SPRING = { type: 'spring' as const, stiffness: 240, damping: 27, mass: 0.9 };

function getStageTransform(offset: number): StageTransform {
  const abs = Math.abs(offset);
  const side = offset < 0 ? -1 : 1;
  if (abs === 0) return { x: '0%', z: 0, rotateY: 0, scale: 1, opacity: 1, zIndex: 10 };
  if (abs === 1)
    return { x: `${side * 82}%`, z: -70, rotateY: side * -24, scale: 0.84, opacity: 1, zIndex: 9 };
  return { x: `${side * 140}%`, z: -160, rotateY: side * -32, scale: 0.7, opacity: 0.55, zIndex: 8 };
}

const GalleryPlatform: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute left-1/2 -translate-x-1/2 -bottom-7 w-[104%] max-w-[860px] h-16 [@media(max-height:640px)]:h-12"
  >
    <div className="absolute inset-0 rounded-full bg-gradient-to-t from-sky-400/20 via-white/30 to-transparent border-t border-white/70 blur-[0.5px] shadow-[inset_0_8px_20px_-8px_rgba(255,255,255,0.9)]" />
    <div className="absolute inset-x-[6%] bottom-0 h-[3px] rounded-full bg-gradient-to-r from-transparent via-sky-400/80 to-transparent blur-[1.5px]" />
    <div className="absolute inset-x-[18%] -bottom-3 h-6 rounded-full bg-sky-400/25 blur-xl" />
  </div>
);

const GhostFrame: React.FC<{ offset: number; reducedMotion: boolean }> = ({
  offset,
  reducedMotion,
}) => {
  const t = getStageTransform(offset);
  return (
    <motion.div
      aria-hidden="true"
      initial={false}
      animate={{ x: t.x, z: t.z, rotateY: t.rotateY, scale: t.scale, opacity: 0.9 }}
      transition={reducedMotion ? { duration: 0 } : SPRING}
      style={{ zIndex: t.zIndex, transformStyle: 'preserve-3d' }}
      className={`pointer-events-none absolute ${CARD_SIZE_CLASS} rounded-[22px] overflow-hidden border border-white/75 bg-gradient-to-br from-white/55 via-white/25 to-sky-200/25 backdrop-blur-md shadow-[0_18px_42px_-22px_rgba(15,23,42,0.3)]`}
    >
      <span className="absolute inset-0 bg-gradient-to-br from-white/60 via-transparent to-transparent opacity-70" />
      <span className="absolute inset-x-0 bottom-0 h-[22%] bg-slate-900/[0.06] border-t border-white/60" />
    </motion.div>
  );
};

interface ProjectCardFaceProps {
  slide: ProjectSlide;
  isCenter: boolean;
  hasImage: boolean;
  onImageError: () => void;
}

const ProjectCardFace: React.FC<ProjectCardFaceProps> = ({
  slide,
  isCenter,
  hasImage,
  onImageError,
}) => (
  <>
    {hasImage ? (
      <img
        src={slide.imageUrl}
        alt={slide.imageAlt}
        referrerPolicy="no-referrer"
        onError={onImageError}
        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
      />
    ) : (
      <div className="relative w-full h-full bg-gradient-to-br from-[#0F1F3D] via-[#17325E] to-[#1D4ED8]/70 flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(125,211,252,0.3),transparent_55%)]"
        />
        <FolderKanban size={isCenter ? 40 : 32} className="relative text-sky-200/80" />
      </div>
    )}

    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-transparent"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/80"
    />

    <div
      className={`absolute inset-x-0 bottom-0 bg-slate-900/65 backdrop-blur-md border-t border-white/15 flex items-center justify-between gap-2.5 text-white ${
        isCenter ? 'px-4 py-2.5 sm:py-3' : 'px-3 py-2'
      }`}
    >
      <h2
        className={`font-display font-semibold text-white truncate leading-tight ${
          isCenter ? 'text-sm sm:text-base' : 'text-xs sm:text-[13px]'
        }`}
      >
        {slide.project.title}
      </h2>
      <span
        className={`shrink-0 rounded-full border text-white flex items-center justify-center transition-colors ${
          isCenter
            ? 'w-8 h-8 sm:w-9 sm:h-9 bg-white/15 border-white/40 group-hover:bg-[#2563EB] group-hover:border-[#2563EB]'
            : 'w-6 h-6 bg-white/10 border-white/30'
        }`}
      >
        <ArrowRight size={isCenter ? 16 : 12} />
      </span>
    </div>
  </>
);

export const LivingDesktopCenter: React.FC<LivingDesktopCenterProps> = ({
  preferences,
  onOpenApp,
  layoutMode = 'rail',
  tabletWidgetDock,
}) => {
  const { repository } = useContent();
  const { openWithIntent } = useSystem();
  const [activeIndex, setActiveIndex] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});

  const profile = repository.getProfile();
  const avatarAsset = repository.getMediaAsset(profile.avatarAssetId);
  const avatarUrl = sanitizeMediaSrc(avatarAsset?.url);

  // Exclusively published project records (never events or achievements).
  const slides = useMemo<ProjectSlide[]>(() => {
    const published = repository.getProjects();
    return published.map((project) => {
      const candidateIds = [
        ...(project.coverAssetId ? [project.coverAssetId] : []),
        ...(project.galleryAssetIds ?? []),
      ];

      let imageUrl: string | undefined;
      let imageAlt = project.title;

      for (const assetId of candidateIds) {
        const asset = repository.getMediaAsset(assetId);
        if (!asset || asset.visibility === 'private') continue;
        const safeUrl = sanitizeMediaSrc(asset.url);
        if (safeUrl) {
          imageUrl = safeUrl;
          imageAlt = asset.alt?.trim() || project.title;
          break;
        }
      }

      return { project, imageUrl, imageAlt };
    });
  }, [repository]);

  const count = slides.length;
  const safeIndex = count > 0 ? activeIndex % count : 0;

  useEffect(() => {
    if (count > 0 && activeIndex >= count) {
      setActiveIndex(0);
    }
  }, [count, activeIndex]);

  const goPrev = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (count <= 1) return;
      setActiveIndex((prev) => (prev - 1 + count) % count);
    },
    [count]
  );

  const goNext = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (count <= 1) return;
      setActiveIndex((prev) => (prev + 1) % count);
    },
    [count]
  );

  const handleOpenProject = useCallback(
    (projectId: string) => {
      openWithIntent({ appId: 'projects', projectId });
    },
    [openWithIntent]
  );

  const handleGalleryKeyDown = (e: React.KeyboardEvent) => {
    if (count <= 1) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    }
  };

  const getRelativeOffset = (index: number): number => {
    if (count <= 1) return 0;
    let diff = index - safeIndex;
    const half = count / 2;
    if (diff > half) diff -= count;
    if (diff < -half) diff += count;
    return diff;
  };

  const markBroken = (url?: string) => {
    if (url) setBrokenUrls((prev) => ({ ...prev, [url]: true }));
  };

  const reducedMotion = preferences.reducedMotion;
  const bioText = profile.summary?.trim() || profile.philosophy?.trim();

  const occupiedOffsets = new Set(slides.map((_, i) => getRelativeOffset(i)));
  const ghostOffsets = [-1, 1].filter((o) => !occupiedOffsets.has(o));

  const isLandscapeShelf = layoutMode === 'landscape-shelf';

  return (
    <div
      className={`@container relative z-[3] w-full h-full min-w-0 min-h-0 flex flex-col items-center px-[clamp(0.25rem,1.5vw,1rem)] ${
        isLandscapeShelf
          ? 'justify-start gap-[clamp(0.9rem,2vh,1.5rem)] pt-[clamp(0.75rem,2.2vh,1.75rem)] pb-[88px] overflow-y-auto overflow-x-clip os-scroll pointer-events-auto'
          : 'md:max-lg:justify-start lg:justify-center gap-[clamp(1.25rem,3vh,2.5rem)] md:max-lg:gap-[clamp(1rem,2.2vh,1.75rem)] md:max-lg:pt-[clamp(1rem,3vh,2.25rem)] md:max-lg:pb-[88px] md:max-lg:overflow-y-auto md:max-lg:overflow-x-clip md:max-lg:os-scroll md:max-lg:pointer-events-auto lg:pointer-events-none'
      }`}
    >
      {/* A. Upper-Center Open-Canvas Profile Header (no card box) */}
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.36, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-auto shrink-0 flex flex-col items-center gap-[clamp(0.75rem,1.6vh,1rem)] w-full max-w-2xl"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenApp('profile');
          }}
          aria-label={`Open profile for ${profile.fullName}`}
          className="group relative flex items-center gap-[clamp(0.875rem,2vw,1.75rem)] w-full justify-center px-2 py-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45 rounded-3xl"
        >
          <div className="relative shrink-0">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-[clamp(0.45rem,0.8vw,0.75rem)] rounded-full bg-gradient-to-br from-white/80 via-white/40 to-sky-200/40 border border-white/90 shadow-[0_12px_32px_-10px_rgba(37,99,235,0.35)] backdrop-blur-sm transition-transform duration-300 group-hover:scale-105"
            />
            <AvatarImage
              src={avatarUrl}
              alt={avatarAsset?.alt || profile.fullName}
              name={profile.alias || profile.fullName}
              className="relative w-[clamp(4.5rem,7vw,7rem)] h-[clamp(4.5rem,7vw,7rem)] rounded-full ring-2 ring-white/90 shadow-lg text-2xl transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </div>

          <div className="relative min-w-0 flex flex-col items-start">
            <h1 className="font-display text-[clamp(1.65rem,3.2vw,3rem)] font-bold tracking-tight text-[#0F172A] leading-[1.08] text-balance">
              {profile.fullName}
            </h1>
            <p className="text-[clamp(0.875rem,1.25vw,1.15rem)] font-semibold text-[#2563EB] mt-[clamp(0.25rem,0.6vw,0.375rem)] leading-snug">
              {profile.headline}
            </p>
            {bioText && (
              <p className="text-[clamp(0.85rem,1.05vw,1rem)] text-[#334155] leading-relaxed mt-[clamp(0.25rem,0.6vw,0.375rem)] max-w-[min(100%,56ch)] line-clamp-2 text-pretty">
                {bioText}
              </p>
            )}
            <div
              aria-hidden="true"
              className="h-[2px] w-16 bg-gradient-to-r from-[#2563EB] to-transparent mt-3 rounded-full"
            />
          </div>
        </button>

        <nav
          aria-label="Quick portfolio actions"
          onClick={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 px-2"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenApp('profile');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] px-3.5 sm:px-4 py-2 text-xs sm:text-[13px] font-medium text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.8)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45 focus-visible:ring-offset-1"
          >
            <span>View Profile</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenApp('projects');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/82 hover:bg-white border border-white/90 hover:border-[#2563EB]/40 backdrop-blur-md px-3.5 sm:px-4 py-2 text-xs sm:text-[13px] font-medium text-[#0F172A] hover:text-[#2563EB] shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45 focus-visible:ring-offset-1"
          >
            <FolderKanban size={14} aria-hidden="true" />
            <span>Explore Projects</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenApp('contact');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/82 hover:bg-white border border-white/90 hover:border-[#2563EB]/40 backdrop-blur-md px-3.5 sm:px-4 py-2 text-xs sm:text-[13px] font-medium text-[#0F172A] hover:text-[#2563EB] shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45 focus-visible:ring-offset-1"
          >
            <Mail size={14} aria-hidden="true" />
            <span>Get in touch</span>
          </button>
        </nav>
      </motion.div>

      {/* B. Projects-Only Inward-Curving Panoramic Gallery */}
      <section
        aria-label="Projects Gallery"
        tabIndex={0}
        onKeyDown={handleGalleryKeyDown}
        className={`relative w-full max-w-4xl mx-auto overflow-x-clip flex flex-col items-center shrink-0 focus:outline-none pointer-events-none ${
          isLandscapeShelf
            ? 'gap-[clamp(0.9rem,2vh,1.5rem)]'
            : 'gap-[clamp(1.5rem,3.5vh,2.25rem)] md:max-lg:gap-[clamp(1.1rem,2.5vh,1.75rem)]'
        }`}
      >
        <div
          className="relative w-full flex items-center justify-center"
          style={{ perspective: '1200px', transformStyle: 'preserve-3d' }}
        >
          {/* Invisible sizing spacer so stage height always matches the fluid center card height */}
          <div
            aria-hidden="true"
            className={`invisible pointer-events-none shrink-0 ${CARD_SIZE_CLASS}`}
          />

          <GalleryPlatform />

          {ghostOffsets.map((offset) => (
            <GhostFrame key={`ghost-${offset}`} offset={offset} reducedMotion={reducedMotion} />
          ))}

          {count === 0 ? (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ zIndex: 10 }}
              className={`pointer-events-auto absolute ${CARD_SIZE_CLASS} max-w-[420px] rounded-[22px] overflow-hidden border border-white/85 bg-gradient-to-br from-[#0F1F3D] via-[#13294E] to-[#1E3A6D] shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)] text-white`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/15 via-transparent to-sky-400/10"
              />
              <div className="relative h-full flex flex-col items-center justify-center text-center px-5 pb-12">
                <FolderKanban
                  size={26}
                  aria-hidden="true"
                  className="text-sky-300 mb-2 [@media(max-height:640px)]:hidden"
                />
                <h2 className="font-display text-sm sm:text-base font-semibold text-white whitespace-nowrap">
                  No projects shared yet
                </h2>
                <p className="text-xs text-slate-300 mt-1 max-w-[240px] leading-relaxed [@media(max-height:640px)]:hidden">
                  New projects will appear here as they are added.
                </p>
              </div>
              <div className="absolute inset-x-0 bottom-0 px-4 py-2.5 bg-slate-900/65 backdrop-blur-md border-t border-white/15 flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-white">Projects Library</span>
                <button
                  type="button"
                  onClick={() => onOpenApp('projects')}
                  aria-label="Open Projects"
                  className="w-8 h-8 rounded-full bg-white/15 border border-white/40 hover:bg-[#2563EB] hover:border-[#2563EB] text-white flex items-center justify-center transition-colors"
                >
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            slides.map((slide, index) => {
              const offset = getRelativeOffset(index);
              if (Math.abs(offset) > 2) return null;
              const isCenter = offset === 0;
              const t = getStageTransform(offset);
              const hasImage = Boolean(slide.imageUrl && !brokenUrls[slide.imageUrl]);

              return (
                <motion.button
                  key={slide.project.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isCenter) handleOpenProject(slide.project.id);
                    else setActiveIndex(index);
                  }}
                  aria-label={
                    isCenter
                      ? `Open project ${slide.project.title}`
                      : `View project ${slide.project.title}`
                  }
                  initial={false}
                  animate={{ x: t.x, z: t.z, rotateY: t.rotateY, scale: t.scale, opacity: t.opacity }}
                  transition={reducedMotion ? { duration: 0 } : SPRING}
                  style={{ zIndex: t.zIndex, transformStyle: 'preserve-3d' }}
                  className={`pointer-events-auto absolute ${CARD_SIZE_CLASS} ${
                    count === 1 ? 'max-w-[420px]' : ''
                  } rounded-[22px] overflow-hidden border text-left group bg-[#0F1F3D] ${
                    isCenter
                      ? 'border-white/85 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)]'
                      : 'border-white/70 shadow-[0_18px_42px_-18px_rgba(15,23,42,0.26)] hover:border-white/95'
                  }`}
                >
                  <ProjectCardFace
                    slide={slide}
                    isCenter={isCenter}
                    hasImage={hasImage}
                    onImageError={() => markBroken(slide.imageUrl)}
                  />
                </motion.button>
              );
            })
          )}
        </div>

        {/* Centered Pagination Bar: < arrow + pill dots + > arrow */}
        {count > 0 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto relative z-[11] flex items-center justify-center gap-4"
          >
            <button
              type="button"
              onClick={goPrev}
              disabled={count <= 1}
              aria-label="Previous project"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#0F172A] hover:text-[#2563EB] hover:bg-white/70 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#0F172A] transition-colors"
            >
              <ChevronLeft size={18} />
            </button>

            <div role="tablist" aria-label="Project gallery slides" className="flex items-center gap-2">
              {slides.map((slide, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={slide.project.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Show ${slide.project.title}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-2.5 rounded-full transition-all duration-200 ${
                      active
                        ? 'w-6 bg-[#2563EB] shadow-[0_0_10px_rgba(37,99,235,0.55)]'
                        : 'w-2.5 bg-slate-400/60 hover:bg-slate-500'
                    }`}
                  />
                );
              })}
            </div>

            <button
              type="button"
              onClick={goNext}
              disabled={count <= 1}
              aria-label="Next project"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#0F172A] hover:text-[#2563EB] hover:bg-white/70 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#0F172A] transition-colors"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </section>

      {tabletWidgetDock && (
        <div className="w-full flex justify-center shrink-0 pt-1">
          {tabletWidgetDock}
        </div>
      )}
    </div>
  );
};
