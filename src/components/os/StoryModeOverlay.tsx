import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  ExternalLink,
  Film,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  RotateCcw,
  Square,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { StoryItem } from '../../os/storyItems';

interface StoryModeOverlayProps {
  stories: StoryItem[];
  activeStoryId: string | null;
  reducedMotion: boolean;
  onSelectStory: (storyId: string) => void;
  /** Stops playback, resets media, and returns to / focuses the Events & Achievements centre. */
  onStopStory: (story: StoryItem) => void;
  /** Stops playback, unmounts Story Mode, and restores previous desktop focus/window state. */
  onExitStory: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const StoryModeOverlay: React.FC<StoryModeOverlayProps> = ({
  stories,
  activeStoryId,
  reducedMotion,
  onSelectStory,
  onStopStory,
  onExitStory,
}) => {
  const activeIndex = activeStoryId
    ? stories.findIndex((item) => item.id === activeStoryId)
    : -1;
  const activeStory = activeIndex >= 0 ? stories[activeIndex] : null;
  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex >= 0 && activeIndex < stories.length - 1;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const minimizeBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasExpandedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  const releaseVideoElement = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    try {
      video.pause();
      video.currentTime = 0;
      video.removeAttribute('src');
      video.load();
    } catch {
      // Ignore teardown errors on detached elements
    }
  }, []);

  const resetPlaybackState = useCallback(() => {
    setIsPlaying(false);
    setIsLoading(false);
    setHasError(false);
    setCurrentTime(0);
    setDuration(0);
    setPosterFailed(false);
  }, []);

  // Stop & release inactive video whenever story changes or overlay unmounts
  useEffect(() => {
    resetPlaybackState();
    setIsMinimized(false);
    return () => {
      releaseVideoElement();
    };
  }, [activeStoryId, resetPlaybackState, releaseVideoElement]);

  // Capture trigger focus when opening and manage focus across expand/minimize transitions
  useEffect(() => {
    if (!activeStory) {
      wasExpandedRef.current = false;
      return;
    }

    if (isMinimized) {
      wasExpandedRef.current = false;
      const timer = window.setTimeout(() => {
        restoreBtnRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    }

    if (!wasExpandedRef.current && document.activeElement instanceof HTMLElement) {
      if (!dialogRef.current?.contains(document.activeElement)) {
        previousFocusRef.current = document.activeElement;
      }
    }
    wasExpandedRef.current = true;
    const timer = window.setTimeout(() => {
      minimizeBtnRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [activeStory, isMinimized]);

  // Track fullscreen exit events (e.g. Esc)
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleTogglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !activeStory?.videoUrl || hasError) return;
    if (video.paused || video.ended) {
      setIsLoading(true);
      try {
        await video.play();
      } catch {
        setIsLoading(false);
        setIsPlaying(false);
      }
    } else {
      video.pause();
    }
  }, [activeStory?.videoUrl, hasError]);

  const handleSeek = (nextTime: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(duration) || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, nextTime));
    video.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleVolumeChange = (nextVolume: number) => {
    const clamped = Math.max(0, Math.min(1, nextVolume));
    setVolume(clamped);
    setIsMuted(clamped === 0);
    if (videoRef.current) {
      videoRef.current.volume = clamped;
      videoRef.current.muted = clamped === 0;
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted && videoRef.current.volume === 0) {
        videoRef.current.volume = 0.7;
        setVolume(0.7);
      }
    }
  };

  const handleToggleFullscreen = async () => {
    const container = videoContainerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        await container.requestFullscreen();
      }
    } catch {
      // Fullscreen optional depending on browser/iframe permissions
    }
  };

  const handleRetryVideo = () => {
    const video = videoRef.current;
    if (!video || !activeStory?.videoUrl) return;
    setHasError(false);
    setIsLoading(true);
    video.src = activeStory.videoUrl;
    video.load();
  };

  const handleNavigate = useCallback(
    (delta: -1 | 1) => {
      const target = stories[activeIndex + delta];
      if (!target) return;
      releaseVideoElement();
      resetPlaybackState();
      onSelectStory(target.id);
    },
    [stories, activeIndex, releaseVideoElement, resetPlaybackState, onSelectStory]
  );

  const handleMinimize = useCallback(() => {
    const video = videoRef.current;
    if (video && !video.paused) {
      video.pause();
    }
    setIsMinimized(true);
  }, []);

  const handleRestore = useCallback(() => {
    setIsMinimized(false);
  }, []);

  const handleStop = useCallback(() => {
    if (!activeStory) return;
    setIsMinimized(false);
    releaseVideoElement();
    resetPlaybackState();
    onStopStory(activeStory);
  }, [activeStory, releaseVideoElement, resetPlaybackState, onStopStory]);

  const handleExit = useCallback(() => {
    setIsMinimized(false);
    releaseVideoElement();
    resetPlaybackState();
    onExitStory();
  }, [releaseVideoElement, resetPlaybackState, onExitStory]);

  // Keyboard navigation and focus trap while Story Mode is expanded
  useEffect(() => {
    if (!activeStory || isMinimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isRangeOrInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';

      if (e.key === 'Escape') {
        if (document.fullscreenElement) return;
        e.preventDefault();
        e.stopPropagation();
        handleExit();
      } else if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      } else if (!isRangeOrInput && e.key === 'ArrowLeft' && hasPrev) {
        e.preventDefault();
        handleNavigate(-1);
      } else if (!isRangeOrInput && e.key === 'ArrowRight' && hasNext) {
        e.preventDefault();
        handleNavigate(1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeStory, isMinimized, hasPrev, hasNext, handleExit, handleNavigate]);

  if (typeof document === 'undefined') return null;

  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  return createPortal(
    <AnimatePresence>
      {activeStory && (
        <motion.div
          key="story-mode-backdrop"
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.22 }}
          role={isMinimized ? undefined : 'dialog'}
          aria-modal={isMinimized ? undefined : true}
          aria-hidden={isMinimized ? true : undefined}
          aria-label={isMinimized ? undefined : `Story Mode: ${activeStory.title}`}
          onClick={handleExit}
          className={`fixed inset-0 z-[65] bg-slate-200/35 backdrop-blur-md items-center justify-center p-3 sm:p-5 lg:p-8 ${
            isMinimized ? 'hidden pointer-events-none' : 'flex'
          }`}
        >
          {/* Deep Navy Frosted-Glass Theater Modal */}
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.98, y: 10 }}
            transition={{
              duration: reducedMotion ? 0 : 0.28,
              ease: [0.16, 1, 0.3, 1],
            }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[1180px] max-h-[92dvh] rounded-3xl border border-sky-400/25 bg-[#0B1730]/92 backdrop-blur-2xl shadow-[0_32px_90px_-20px_rgba(2,6,23,0.65),0_0_50px_-22px_rgba(56,189,248,0.28)] text-white flex flex-col overflow-hidden focus-visible:outline-none"
          >
            {/* Subtle luminous bottom rim glow */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-16 -bottom-px h-[2px] bg-gradient-to-r from-transparent via-sky-400/65 to-transparent"
            />

            {/* Top Window Bar */}
            <header className="flex items-center justify-between gap-3 px-4 sm:px-6 h-13 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 via-violet-500 to-sky-500 flex items-center justify-center text-white shadow-sm shrink-0">
                  <Play size={13} fill="currentColor" className="ml-0.5" />
                </div>
                <div className="text-sm font-semibold text-white truncate">
                  Story Mode – {activeStory.title}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={isMuted ? 'Unmute story audio' : 'Mute story audio'}
                  title={isMuted ? 'Unmute' : 'Mute'}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <button
                  ref={minimizeBtnRef}
                  type="button"
                  onClick={handleMinimize}
                  aria-label="Minimize Story Mode"
                  title="Minimize"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <Minus size={16} />
                </button>
                <button
                  type="button"
                  onClick={handleExit}
                  aria-label="Close Story Mode"
                  title="Close"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <X size={17} />
                </button>
              </div>
            </header>

            {/* Two-Column Body: Left (~62%) Video / Right (~38%) Editorial Details */}
            <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-[minmax(0,62%)_minmax(0,38%)] gap-5 sm:gap-6 p-4 sm:p-6">
              {/* LEFT (~62%): Rounded HTML5 Video Container */}
              <div className="flex flex-col justify-center min-w-0">
                <div
                  ref={videoContainerRef}
                  className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/12 shadow-[0_22px_55px_-20px_rgba(0,0,0,0.8)] flex items-center justify-center"
                >
                  {activeStory.videoUrl ? (
                    <>
                      <video
                        key={activeStory.id}
                        ref={videoRef}
                        src={activeStory.videoUrl}
                        poster={!posterFailed ? activeStory.posterUrl : undefined}
                        preload="metadata"
                        playsInline
                        muted={isMuted}
                        onLoadStart={() => {
                          setIsLoading(true);
                          setHasError(false);
                        }}
                        onLoadedMetadata={(e) => {
                          const v = e.currentTarget;
                          setDuration(Number.isFinite(v.duration) ? v.duration : 0);
                          v.volume = volume;
                          v.muted = isMuted;
                        }}
                        onCanPlay={() => setIsLoading(false)}
                        onWaiting={() => setIsLoading(true)}
                        onPlaying={() => {
                          setIsLoading(false);
                          setIsPlaying(true);
                        }}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                        onError={() => {
                          setIsLoading(false);
                          setIsPlaying(false);
                          setHasError(true);
                        }}
                        onClick={() => void handleTogglePlay()}
                        className="w-full h-full object-contain cursor-pointer"
                      >
                        Your browser does not support HTML5 MP4 playback.
                      </video>

                      {isLoading && !hasError && (
                        <div className="absolute inset-0 bg-black/35 flex items-center justify-center pointer-events-none">
                          <Loader2 size={30} className="text-sky-300 animate-spin" />
                        </div>
                      )}

                      {hasError && (
                        <div className="absolute inset-0 bg-[#071022]/94 flex flex-col items-center justify-center text-center px-6 gap-2.5">
                          <AlertCircle size={30} className="text-amber-300" />
                          <div className="text-sm font-semibold text-white">
                            Video could not be loaded
                          </div>
                          <p className="text-xs text-slate-300 max-w-sm">
                            Check your connection or try loading this video presentation again.
                          </p>
                          <button
                            type="button"
                            onClick={handleRetryVideo}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold mt-1 transition-colors"
                          >
                            <RotateCcw size={13} />
                            <span>Retry</span>
                          </button>
                        </div>
                      )}

                      {/* Centered Circular Play Overlay when paused */}
                      {!isPlaying && !isLoading && !hasError && (
                        <button
                          type="button"
                          onClick={() => void handleTogglePlay()}
                          aria-label="Play video"
                          className="absolute inset-0 flex items-center justify-center bg-black/15 hover:bg-black/25 transition-colors"
                        >
                          <span className="w-16 h-16 rounded-full bg-[#0B1730]/78 backdrop-blur-md border border-white/40 text-white flex items-center justify-center shadow-[0_14px_34px_rgba(2,6,23,0.65)] hover:bg-[#2563EB]/90 hover:border-white/75 hover:scale-105 transition-all">
                            <Play size={24} className="ml-1" fill="currentColor" />
                          </span>
                        </button>
                      )}

                      {/* Sleek Bottom Control Bar */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent pt-8 pb-3 px-3.5 sm:px-4 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void handleTogglePlay()}
                          disabled={hasError}
                          aria-label={isPlaying ? 'Pause video' : 'Play video'}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white hover:text-sky-300 disabled:opacity-40 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                        >
                          {isPlaying ? (
                            <Pause size={16} fill="currentColor" />
                          ) : (
                            <Play size={16} className="ml-0.5" fill="currentColor" />
                          )}
                        </button>

                        <span className="font-mono-tabular text-[11px] font-medium text-white/90 whitespace-nowrap shrink-0">
                          {formatTime(currentTime)} / {formatTime(duration)}
                        </span>

                        {/* Blue Seek Bar */}
                        <div className="relative flex-1 h-4 flex items-center min-w-[60px] rounded-full focus-within:ring-2 focus-within:ring-sky-400 focus-within:ring-offset-2 focus-within:ring-offset-black/85">
                          <div className="w-full h-1 rounded-full bg-white/25 overflow-hidden pointer-events-none">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-sky-400"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <input
                            type="range"
                            aria-label="Seek video position"
                            aria-valuemin={0}
                            aria-valuemax={duration > 0 ? Math.floor(duration) : 0}
                            aria-valuenow={Math.floor(Math.min(currentTime, duration || 0))}
                            aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
                            min={0}
                            max={duration > 0 ? duration : 0}
                            step={0.1}
                            value={Math.min(currentTime, duration || 0)}
                            disabled={duration <= 0 || hasError}
                            onChange={(e) => handleSeek(Number(e.target.value))}
                            className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default focus:outline-none"
                          />
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#3B82F6] ring-2 ring-white shadow-sm transition-transform peer-focus-visible:scale-125 peer-focus-visible:ring-sky-300"
                            style={{ left: `${progressPct}%` }}
                          />
                        </div>

                        {/* Volume Control */}
                        <div className="flex items-center gap-1.5 shrink-0 group/vol">
                          <button
                            type="button"
                            onClick={handleToggleMute}
                            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-white/90 hover:text-sky-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                          >
                            {isMuted || volume === 0 ? (
                              <VolumeX size={16} />
                            ) : (
                              <Volume2 size={16} />
                            )}
                          </button>
                          <input
                            type="range"
                            aria-label="Video volume"
                            min={0}
                            max={1}
                            step={0.05}
                            value={isMuted ? 0 : volume}
                            onChange={(e) => handleVolumeChange(Number(e.target.value))}
                            className="hidden sm:block w-14 h-1 accent-[#3B82F6] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-full"
                          />
                        </div>

                        {/* Fullscreen Toggle */}
                        <button
                          type="button"
                          onClick={() => void handleToggleFullscreen()}
                          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/90 hover:text-sky-300 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                        >
                          {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                        </button>
                      </div>
                    </>
                  ) : (
                    /* Clean non-breaking unavailable state when no MP4 is linked yet */
                    <div className="relative w-full h-full flex items-center justify-center">
                      {activeStory.posterUrl && !posterFailed && (
                        <img
                          src={activeStory.posterUrl}
                          alt={activeStory.posterAlt || activeStory.title}
                          referrerPolicy="no-referrer"
                          onError={() => setPosterFailed(true)}
                          className="absolute inset-0 w-full h-full object-cover opacity-40"
                        />
                      )}
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-[#071022]/85 via-[#071022]/40 to-[#071022]/30"
                      />
                      <div className="relative z-10 max-w-sm px-6 py-5 rounded-2xl bg-[#0B1730]/78 backdrop-blur-md border border-sky-400/20 text-center">
                        <div className="w-12 h-12 rounded-full bg-sky-400/15 border border-sky-300/30 flex items-center justify-center mx-auto mb-3 text-sky-300">
                          <Film size={22} />
                        </div>
                        <div className="text-sm font-semibold text-white">
                          Video presentation unavailable
                        </div>
                        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                          No narrated MP4 video has been linked to this story yet.
                          Explore the event details alongside while it is prepared.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT (~38%): Editorial Story Details */}
              <div className="lg:overflow-y-auto os-scroll pr-1 flex flex-col justify-center">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeStory.id}
                    initial={reducedMotion ? false : { opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, x: -10 }}
                    transition={{
                      duration: reducedMotion ? 0 : 0.22,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="space-y-4"
                  >
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight text-balance">
                        {activeStory.title}
                      </h2>
                      <p className="text-lg sm:text-xl font-semibold text-sky-400 mt-1 leading-snug">
                        {activeStory.categoryLabel}
                      </p>
                      {activeStory.subtitle && (
                        <p className="italic text-base text-white/85 mt-1.5">
                          {activeStory.subtitle}
                        </p>
                      )}
                      {/* Thin blue accent divider */}
                      <div
                        aria-hidden="true"
                        className="h-[3px] w-24 rounded-full bg-gradient-to-r from-[#2563EB] via-sky-400 to-transparent mt-4"
                      />
                    </div>

                    <p className="text-sm text-slate-200/90 leading-relaxed text-pretty">
                      {activeStory.description}
                    </p>

                    {/* 3-Column Metadata Strip with Icons (Date, Venue, Hosted By / Reach) */}
                    {(activeStory.dateLabel ||
                      activeStory.venueOrIssuer ||
                      activeStory.reachLabel ||
                      activeStory.roleLabel) && (
                      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-0 divide-y sm:divide-y-0 sm:divide-x divide-white/12 text-left">
                        <div className="sm:pr-3">
                          <Calendar size={20} className="text-sky-400 mb-2" aria-hidden="true" />
                          <dt className="text-[13px] font-semibold text-white">Date</dt>
                          <dd className="text-[13px] text-white/85 mt-0.5 leading-snug">
                            {activeStory.dateLabel || '—'}
                          </dd>
                        </div>
                        <div className="pt-3 sm:pt-0 sm:px-3">
                          <MapPin size={20} className="text-sky-400 mb-2" aria-hidden="true" />
                          <dt className="text-[13px] font-semibold text-white">Venue</dt>
                          <dd className="text-[13px] text-white/85 mt-0.5 leading-snug">
                            {activeStory.venueOrIssuer || '—'}
                          </dd>
                        </div>
                        <div className="pt-3 sm:pt-0 sm:pl-3">
                          <Users size={20} className="text-sky-400 mb-2" aria-hidden="true" />
                          <dt className="text-[13px] font-semibold text-white">
                            {activeStory.reachLabel ? 'Hosted By / Reach' : 'Hosted By'}
                          </dt>
                          <dd className="text-[13px] text-white/85 mt-0.5 leading-snug">
                            {activeStory.reachLabel || activeStory.roleLabel || '—'}
                          </dd>
                        </div>
                      </dl>
                    )}

                    {/* Optional Quote / Editorial Highlight Block */}
                    {activeStory.editorialNotes && (
                      <blockquote className="flex items-start gap-3">
                        <span
                          aria-hidden="true"
                          className="font-display text-5xl font-bold leading-none text-[#3B82F6] select-none -mt-1"
                        >
                          &ldquo;
                        </span>
                        <div className="min-w-0">
                          <p className="italic text-sm text-white/90 leading-relaxed whitespace-pre-line">
                            {activeStory.editorialNotes}
                          </p>
                          <footer className="text-[11px] text-white/55 mt-1.5">
                            — {activeStory.title}
                          </footer>
                        </div>
                      </blockquote>
                    )}

                    {activeStory.externalUrl && (
                      <div className="pt-1">
                        <a
                          href={activeStory.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:text-sky-300 transition-colors"
                        >
                          <span>View reference link</span>
                          <ExternalLink size={13} />
                        </a>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* Bottom Transport Bar */}
            <footer className="mx-4 sm:mx-6 py-4 border-t border-white/10 flex flex-wrap sm:grid sm:grid-cols-[auto_1fr_auto] items-center justify-between gap-3 shrink-0">
              {/* Left: Previous pill */}
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => handleNavigate(-1)}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full border border-white/25 bg-white/[0.05] hover:bg-white/[0.14] text-xs sm:text-sm font-semibold text-white disabled:opacity-35 disabled:hover:bg-white/[0.05] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <ArrowLeft size={14} />
                <span>Previous</span>
              </button>

              {/* Center: Dot indicators */}
              {stories.length > 1 ? (
                <div
                  role="tablist"
                  aria-label="Story navigation dots"
                  className="hidden sm:flex items-center justify-center gap-3"
                >
                  {stories.map((story, idx) => {
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={story.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`View story ${story.title}`}
                        onClick={() => {
                          if (story.id === activeStory.id) return;
                          releaseVideoElement();
                          resetPlaybackState();
                          onSelectStory(story.id);
                        }}
                        className={`w-3 h-3 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1730] ${
                          isActive
                            ? 'bg-[#3B82F6] shadow-[0_0_12px_rgba(59,130,246,0.9)]'
                            : 'bg-white/25 hover:bg-white/50'
                        }`}
                      />
                    );
                  })}
                </div>
              ) : (
                <span aria-hidden="true" className="hidden sm:block" />
              )}

              {/* Right: Next (solid blue), Stop Story (crimson-glass), Exit Story (outlined glass) */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={() => handleNavigate(1)}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-xs sm:text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(37,99,235,0.85)] disabled:opacity-40 disabled:hover:bg-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1730]"
                >
                  <span>Next</span>
                  <ArrowRight size={15} />
                </button>
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full border border-rose-400/55 bg-rose-500/15 hover:bg-rose-500/30 text-xs sm:text-sm font-semibold text-rose-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1730]"
                >
                  <Square size={12} className="text-rose-300" fill="currentColor" aria-hidden="true" />
                  <span>Stop Story</span>
                </button>
                <button
                  type="button"
                  onClick={handleExit}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full border border-white/25 bg-white/[0.05] hover:bg-white/[0.14] text-xs sm:text-sm font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <X size={13} />
                  <span>Exit Story</span>
                </button>
              </div>
            </footer>
          </motion.div>
        </motion.div>
      )}
      {activeStory && isMinimized && (
        <motion.div
          key="story-mode-minimized-pill"
          role="region"
          aria-label="Minimized Story Mode player"
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? undefined : { opacity: 0, y: 10 }}
          transition={{ duration: reducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] left-4 z-[65] max-w-[calc(100vw-2rem)] flex items-center gap-2.5 pl-3 pr-2 py-2 rounded-full border border-sky-400/35 bg-[#0B1730]/94 backdrop-blur-xl text-white shadow-[0_18px_45px_-12px_rgba(2,6,23,0.55)]"
        >
          <span
            aria-hidden="true"
            className="w-6 h-6 rounded-full bg-gradient-to-br from-indigo-500 via-violet-500 to-sky-500 flex items-center justify-center shrink-0"
          >
            <Play size={11} fill="currentColor" className="ml-0.5" />
          </span>
          <div className="min-w-0 pr-1">
            <div className="text-xs font-semibold truncate max-w-[180px] sm:max-w-[240px]">
              {activeStory.title}
            </div>
            <div className="text-[11px] font-mono-tabular text-sky-300/90 leading-tight">
              {activeStory.videoUrl && duration > 0
                ? `Minimized · ${formatTime(currentTime)} / ${formatTime(duration)}`
                : 'Minimized'}
            </div>
          </div>
          <button
            ref={restoreBtnRef}
            type="button"
            onClick={handleRestore}
            aria-label={`Restore Story Mode: ${activeStory.title}`}
            title="Restore Story Mode"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-[11px] font-semibold text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0B1730]"
          >
            <Maximize2 size={11} aria-hidden="true" />
            <span>Restore</span>
          </button>
          <button
            type="button"
            onClick={handleExit}
            aria-label="Close Story Mode"
            title="Close Story Mode"
            className="w-7 h-7 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/12 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            <X size={14} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
