import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Mail,
  MessageCircle,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { sanitizeHttpUrl, sanitizeMailtoHref } from '../../cms/urlSanitizers';
import { searchGlobalContent } from '../../os/searchEngine';
import { useSystem } from '../../os/SystemContext';
import type { AppLaunchIntent, OSTaskbarPosition } from '../../os/types';
import {
  AssistantAction,
  AssistantAnswer,
  buildQuickActions,
  buildStarterQuestions,
  matchFaqs,
  resolveAssistantQuery,
} from './assistantLogic';
import {
  BotBounds,
  BotState,
  clampBotToBounds,
  createBotState,
  stepBot,
} from './botMotion';

interface AssistantBotProps {
  isMobile: boolean;
  /** OS-level "reduce motion" preference. The browser setting is honoured in JS and CSS too. */
  reducedMotion: boolean;
  taskbarPosition?: OSTaskbarPosition;
  taskbarHeight?: number;
  hasOpenWindow?: boolean;
}

const HINT_SESSION_KEY = 'jeycyn_os_assistant_hint_seen';
const DRIFT_PREFERENCE_KEY = 'jeycyn_os_assistant_drift_v1';

function readDriftPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DRIFT_PREFERENCE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDriftPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DRIFT_PREFERENCE_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore storage failures */
  }
}

function readSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const BotFace: React.FC<{ size: number }> = ({ size }) => {
  const gradientId = `jey-bot-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--os-accent) 82%, white)' }} />
          <stop offset="1" style={{ stopColor: 'var(--os-accent-hover)' }} />
        </linearGradient>
      </defs>
      <line
        x1="32"
        y1="7"
        x2="32"
        y2="15"
        style={{ stroke: 'var(--os-accent-hover)' }}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle
        cx="32"
        cy="6"
        r="3.5"
        style={{ fill: 'color-mix(in srgb, var(--os-accent) 42%, white)' }}
      />
      <rect
        x="2"
        y="29"
        width="7"
        height="13"
        rx="3.5"
        style={{ fill: 'color-mix(in srgb, var(--os-accent) 42%, white)' }}
      />
      <rect
        x="55"
        y="29"
        width="7"
        height="13"
        rx="3.5"
        style={{ fill: 'color-mix(in srgb, var(--os-accent) 42%, white)' }}
      />
      <rect x="7" y="14" width="50" height="42" rx="15" fill={`url(#${gradientId})`} />
      <rect
        x="13"
        y="21"
        width="38"
        height="26"
        rx="10"
        style={{ fill: 'color-mix(in srgb, var(--os-accent) 8%, #ffffff)' }}
      />
      <g className="jey-bot-eyes">
        <circle cx="24.5" cy="33" r="4" style={{ fill: 'var(--os-accent-hover)' }} />
        <circle cx="39.5" cy="33" r="4" style={{ fill: 'var(--os-accent-hover)' }} />
      </g>
      <path
        d="M26 41 Q32 45.5 38 41"
        style={{ stroke: 'var(--os-accent-hover)' }}
        strokeWidth="2.6"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
};

export const AssistantBot: React.FC<AssistantBotProps> = ({
  isMobile,
  reducedMotion,
  taskbarPosition = 'bottom',
  taskbarHeight = 56,
  hasOpenWindow = false,
}) => {
  const { repository } = useContent();
  const { openWithIntent } = useSystem();

  const assistant = repository.getAssistantConfig();
  const profile = repository.getProfile();
  const contact = repository.getContactInformation();

  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [driftEnabled, setDriftEnabled] = useState<boolean>(readDriftPreference);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(readSystemReducedMotion);
  const [query, setQuery] = useState('');
  const [submittedAnswer, setSubmittedAnswer] = useState<AssistantAnswer | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [hintSide, setHintSide] = useState<'left' | 'right' | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef<BotState | null>(null);
  const pauseRef = useRef({ hover: false, focus: false, open: false, hasOpenWindow });

  const size = isMobile ? 46 : 56;
  const active = assistant.enabled && !hidden;
  const effectiveReducedMotion = reducedMotion || prefersReducedMotion;
  const canDrift = !isMobile && !effectiveReducedMotion;
  const shouldDrift = canDrift && driftEnabled;

  // Listen for browser prefers-reduced-motion changes so JS drifting respects it immediately.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches);
    setPrefersReducedMotion(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const getBounds = useCallback((): BotBounds => {
    const topClearance = isMobile
      ? 64
      : taskbarPosition === 'top'
        ? taskbarHeight + 12
        : 12;
    const bottomClearance = isMobile
      ? 88
      : taskbarPosition === 'bottom'
        ? taskbarHeight + 18
        : 18;
    const sideMargin = isMobile ? 12 : 16;

    return {
      minX: sideMargin,
      minY: topClearance,
      maxX: Math.max(sideMargin, window.innerWidth - size - sideMargin),
      maxY: Math.max(topClearance, window.innerHeight - size - bottomClearance),
    };
  }, [isMobile, size, taskbarHeight, taskbarPosition]);

  // Keep viewport metrics synced for responsive panel clamping while open.
  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      if (stateRef.current) {
        const clamped = clampBotToBounds(stateRef.current, getBounds());
        stateRef.current = clamped;
        setAnchor((prev) => (prev ? { x: clamped.x, y: clamped.y } : prev));
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [getBounds]);

  // --- Calm stationary default & optional drifting motion --------------------------------------
  useLayoutEffect(() => {
    if (!active) return;
    const el = wrapperRef.current;
    if (!el) return;

    const apply = () => {
      const s = stateRef.current;
      if (s) el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
    };

    const bounds = getBounds();
    if (!stateRef.current) {
      // Always start stationary in the bottom-right corner rather than spawning randomly.
      const base = createBotState(bounds, performance.now() / 1000, Math.random);
      stateRef.current = { ...base, x: bounds.maxX, y: bounds.maxY };
    }

    if (!shouldDrift) {
      if (isMobile) {
        // Stationary CSS bottom/right positioning with safe-area insets handles mobile cleanly.
        el.style.transform = '';
        return;
      }
      const park = () => {
        const b = getBounds();
        stateRef.current = { ...stateRef.current!, x: b.maxX, y: b.maxY };
        apply();
      };
      park();
      window.addEventListener('resize', park);
      return () => window.removeEventListener('resize', park);
    }

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const pause = pauseRef.current;
      if (
        !pause.hover &&
        !pause.focus &&
        !pause.open &&
        !pause.hasOpenWindow &&
        !document.hidden
      ) {
        stateRef.current = stepBot(stateRef.current!, dt, getBounds(), now / 1000, Math.random);
      }
      apply();
      raf = requestAnimationFrame(tick);
    };
    apply();
    raf = requestAnimationFrame(tick);

    const onResize = () => {
      stateRef.current = clampBotToBounds(stateRef.current!, getBounds());
      apply();
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [active, shouldDrift, getBounds]);

  useEffect(() => {
    pauseRef.current.open = open;
  }, [open]);

  useEffect(() => {
    pauseRef.current.hasOpenWindow = hasOpenWindow;
  }, [hasOpenWindow]);

  // --- One-time friendly nudge -----------------------------------------------------------------
  useEffect(() => {
    if (!active || open) return;
    try {
      if (sessionStorage.getItem(HINT_SESSION_KEY) === '1') return;
    } catch {
      /* storage unavailable: just show the hint */
    }
    const show = window.setTimeout(() => {
      const s = stateRef.current;
      setHintSide(s && s.x < window.innerWidth / 2 ? 'right' : 'left');
      try {
        sessionStorage.setItem(HINT_SESSION_KEY, '1');
      } catch {
        /* ignore */
      }
    }, 2500);
    const hide = window.setTimeout(() => setHintSide(null), 10_000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [active, open]);

  // --- Panel behaviour: outside click, Escape, focus -------------------------------------------
  useEffect(() => {
    if (!open) return;
    if (!isMobile) inputRef.current?.focus();

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, isMobile]);

  // --- Content, all sourced from the live published CMS ----------------------------------------
  const trimmedQuery = query.trim();
  const searching = trimmedQuery.length >= 2 && !submittedAnswer;

  const searchResults = useMemo(
    () =>
      searching
        ? searchGlobalContent(repository, trimmedQuery, { maxPerGroup: 3 }).flatResults.slice(0, 6)
        : [],
    [repository, trimmedQuery, searching]
  );
  const faqMatches = useMemo(
    () => (searching ? matchFaqs(assistant.faqs, trimmedQuery) : []),
    [assistant.faqs, trimmedQuery, searching]
  );
  const quickActions = useMemo(() => buildQuickActions(profile, contact), [profile, contact]);
  const starterQuestions = useMemo(() => buildStarterQuestions(repository), [repository]);
  const { featuredProjects, featuredIsLatest } = useMemo(() => {
    const featured = repository.getProjects({ featuredOnly: true });
    return {
      featuredProjects: (featured.length > 0 ? featured : repository.getProjects()).slice(0, 3),
      featuredIsLatest: featured.length === 0,
    };
  }, [repository]);
  const explorableApps = useMemo(
    () => repository.getDesktopApps().filter((app) => app.appId !== 'settings'),
    [repository]
  );

  if (!assistant.enabled) return null;

  // Collapsing to a compact stationary pill prevents visitors from losing Jey until a refresh.
  if (hidden) {
    const restoreOffsetStyle: React.CSSProperties = isMobile
      ? {
          right: 12,
          bottom: `calc(88px + env(safe-area-inset-bottom, 0px))`,
        }
      : {
          right: 16,
          bottom: taskbarPosition === 'bottom' ? taskbarHeight + 16 : 16,
        };

    return (
      <button
        type="button"
        style={restoreOffsetStyle}
        onClick={() => {
          setHidden(false);
          setOpen(false);
        }}
        aria-label={`Show ${assistant.name}, portfolio guide`}
        className={`fixed inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-md backdrop-blur-md transition-colors hover:border-[color:color-mix(in_srgb,var(--os-accent)_40%,transparent)] hover:text-[var(--os-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--os-accent)] ${
          isMobile ? 'z-[45]' : 'z-[35]'
        }`}
      >
        <MessageCircle size={13} aria-hidden="true" className="text-[var(--os-accent)]" />
        <span>{assistant.name}</span>
      </button>
    );
  }

  const go = (intent: Omit<AppLaunchIntent, 'id'>) => {
    openWithIntent(intent);
    setOpen(false);
  };

  const askQuestion = (questionText: string) => {
    const cleaned = questionText.trim();
    if (!cleaned) return;
    setQuery(cleaned);
    setSubmittedAnswer(resolveAssistantQuery(repository, assistant, cleaned));
  };

  const resetConversation = () => {
    setQuery('');
    setSubmittedAnswer(null);
    setOpenFaqId(null);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const toggleDrift = () => {
    if (!canDrift) return;
    setDriftEnabled((prev) => {
      const next = !prev;
      writeDriftPreference(next);
      return next;
    });
  };

  const togglePanel = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const s = stateRef.current;
    setAnchor(s ? { x: s.x, y: s.y } : null);
    setHintSide(null);
    setOpen(true);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (trimmedQuery.length === 0) return;
    askQuestion(trimmedQuery);
  };

  // Panel placement: beside the bot on desktop (clamped to current viewport), bottom sheet on mobile.
  const panelStyle: React.CSSProperties = {};
  if (!isMobile) {
    const fallbackX = viewport.width - size - 16;
    const fallbackY =
      taskbarPosition === 'bottom'
        ? viewport.height - size - taskbarHeight - 18
        : viewport.height - size - 18;
    const a = anchor ?? { x: fallbackX, y: fallbackY };
    const topClearance = taskbarPosition === 'top' ? taskbarHeight + 12 : 12;
    const bottomClearance = taskbarPosition === 'bottom' ? taskbarHeight + 16 : 16;
    const panelWidth = Math.min(352, viewport.width - 16);

    const leftOfBot = a.x > viewport.width / 2;
    if (leftOfBot) {
      const maxRight = Math.max(12, viewport.width - panelWidth - 12);
      panelStyle.right = Math.min(maxRight, Math.max(12, viewport.width - a.x + 12));
    } else {
      const maxLeft = Math.max(12, viewport.width - panelWidth - 12);
      panelStyle.left = Math.min(maxLeft, Math.max(12, a.x + size + 12));
    }

    if (a.y > viewport.height / 2) {
      panelStyle.bottom = Math.max(bottomClearance, viewport.height - (a.y + size));
    } else {
      panelStyle.top = Math.max(topClearance, a.y);
    }

    panelStyle.width = panelWidth;
    panelStyle.maxHeight = Math.max(
      260,
      Math.min(560, viewport.height - topClearance - bottomClearance)
    );
  }

  const renderAction = (action: AssistantAction) => {
    const baseClass =
      'inline-flex items-center gap-1 rounded-full bg-[var(--os-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--os-accent-hover)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--os-accent)]';

    if (action.kind === 'mailto' && action.href) {
      const safeMailto = sanitizeMailtoHref(action.href.replace(/^mailto:/i, '').split('?')[0]);
      if (!safeMailto) return null;
      return (
        <a key={action.id} href={safeMailto} className={baseClass}>
          <Mail size={12} aria-hidden="true" />
          <span>{action.label}</span>
        </a>
      );
    }

    if (action.kind === 'external' && action.href) {
      const safeHref = sanitizeHttpUrl(action.href);
      if (!safeHref) return null;
      return (
        <a
          key={action.id}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className={baseClass}
        >
          <span>{action.label}</span>
          <ArrowUpRight size={12} aria-hidden="true" />
        </a>
      );
    }

    if (action.kind === 'app' && action.intent) {
      return (
        <button
          key={action.id}
          type="button"
          onClick={() => go(action.intent!)}
          className={baseClass}
        >
          <span>{action.label}</span>
          <ArrowUpRight size={12} aria-hidden="true" />
        </button>
      );
    }

    return null;
  };

  const renderFaq = (faq: (typeof assistant.faqs)[number]) => {
    const expanded = openFaqId === faq.id;
    return (
      <div key={faq.id} className="rounded-xl border border-slate-200/90 bg-white">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setOpenFaqId(expanded ? null : faq.id)}
          className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--os-accent)]"
        >
          <span className="text-xs font-semibold text-[#0F172A]">{faq.question}</span>
          <ChevronDown
            size={14}
            aria-hidden="true"
            className={`shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
        {expanded && (
          <div className="px-3 pb-3 space-y-2">
            <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-line">{faq.answer}</p>
            {faq.actionAppId && explorableApps.some((a) => a.appId === faq.actionAppId) && (
              <button
                type="button"
                onClick={() => go({ appId: faq.actionAppId! })}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--os-accent)] hover:underline"
              >
                <span>{faq.actionLabel || 'Open'}</span>
                <ArrowUpRight size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div
        ref={wrapperRef}
        className={`fixed ${
          isMobile
            ? 'z-[45] right-3 bottom-[calc(88px+env(safe-area-inset-bottom,0px))]'
            : 'left-0 top-0 z-[35]'
        }`}
        style={{ width: size, height: size, willChange: shouldDrift ? 'transform' : undefined }}
      >
        {hintSide && (
          <div
            role="status"
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap max-w-[calc(100vw-80px)] truncate rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-[#0F172A] shadow-lg ${
              hintSide === 'left' ? 'right-full mr-2' : 'left-full ml-2'
            }`}
          >
            Need help exploring?
          </div>
        )}
        {shouldDrift && (
          <span
            aria-hidden="true"
            className="jey-bot-ring pointer-events-none absolute inset-0 rounded-full"
            style={{ backgroundColor: 'color-mix(in srgb, var(--os-accent) 32%, transparent)' }}
          />
        )}
        <button
          ref={buttonRef}
          type="button"
          aria-label={`Open ${assistant.name}, portfolio guide`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={togglePanel}
          onMouseEnter={() => (pauseRef.current.hover = true)}
          onMouseLeave={() => (pauseRef.current.hover = false)}
          onFocus={() => (pauseRef.current.focus = true)}
          onBlur={() => (pauseRef.current.focus = false)}
          className={`${
            !effectiveReducedMotion && shouldDrift ? 'jey-bot-float ' : ''
          }relative block h-full w-full rounded-full shadow-[0_10px_22px_-6px_rgba(15,23,42,0.32)] transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--os-accent)]`}
        >
          <BotFace size={size} />
        </button>
      </div>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={`${assistant.name}, portfolio guide`}
          style={panelStyle}
          className={`fixed flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-[0_24px_60px_-18px_rgba(15,23,42,0.35)] ${
            isMobile
              ? 'z-[46] left-3 right-3 bottom-[calc(88px+env(safe-area-inset-bottom,0px))] max-h-[min(72dvh,calc(100dvh-160px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)))]'
              : 'z-[36] max-w-[calc(100vw-24px)]'
          }`}
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 pt-3.5 pb-2.5">
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold text-[#0F172A] truncate">
                {assistant.name}
              </div>
              <div className="text-[11px] text-slate-500 truncate">Portfolio guide</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {canDrift && (
                <button
                  type="button"
                  aria-pressed={driftEnabled}
                  onClick={toggleDrift}
                  title="Toggle gentle floating movement around the desktop"
                  className={`px-2 py-1 rounded-md text-[11px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--os-accent)] ${
                    driftEnabled
                      ? 'bg-[var(--os-accent-soft)] text-[var(--os-accent)] font-medium'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {driftEnabled ? 'Floating' : 'Float gently'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setHidden(true);
                  setOpen(false);
                }}
                className="px-2 py-1 rounded-md text-[11px] text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--os-accent)]"
              >
                Hide
              </button>
              <button
                type="button"
                aria-label="Close assistant"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--os-accent)]"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto os-scroll px-4 py-3.5 space-y-4">
            {!submittedAnswer && !searching && (
              <p
                className="rounded-2xl rounded-tl-md px-3.5 py-2.5 text-[13px] leading-relaxed text-[#0F172A]"
                style={{ backgroundColor: 'color-mix(in srgb, var(--os-accent) 9%, #ffffff)' }}
              >
                {assistant.greeting}
              </p>
            )}

            <form onSubmit={handleSubmit} className="relative flex items-center gap-1.5">
              <label className="relative block flex-1 min-w-0">
                <span className="sr-only">Ask a question or search this portfolio</span>
                <Search
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  ref={inputRef}
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (submittedAnswer) setSubmittedAnswer(null);
                  }}
                  placeholder="Ask about projects, skills, or contact…"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[var(--os-accent)] focus:outline-none focus:ring-2 focus:ring-[color:color-mix(in_srgb,var(--os-accent)_20%,transparent)]"
                />
              </label>
              <button
                type="submit"
                disabled={trimmedQuery.length === 0}
                aria-label="Ask Jey"
                className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--os-accent)] text-white transition-colors hover:bg-[var(--os-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--os-accent)]"
              >
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>

            {submittedAnswer ? (
              <div className="space-y-3" aria-live="polite">
                <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Sparkles
                        size={13}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--os-accent)]"
                      />
                      <h3 className="text-xs font-semibold text-[#0F172A] truncate">
                        {submittedAnswer.title}
                      </h3>
                    </div>
                  </div>

                  <p className="text-[13px] leading-relaxed text-slate-700">
                    {submittedAnswer.message}
                  </p>

                  {submittedAnswer.details && submittedAnswer.details.length > 0 && (
                    <ul className="space-y-1 border-t border-slate-200/70 pt-2">
                      {submittedAnswer.details.map((line) => (
                        <li
                          key={line}
                          className="text-xs leading-snug text-slate-600 pl-3 relative before:content-[''] before:w-1 before:h-1 before:rounded-full before:bg-[var(--os-accent)] before:absolute before:left-0 before:top-[7px]"
                        >
                          {line}
                        </li>
                      ))}
                    </ul>
                  )}

                  {submittedAnswer.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {submittedAnswer.actions.map(renderAction)}
                    </div>
                  )}
                </div>

                {submittedAnswer.relatedResults && submittedAnswer.relatedResults.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Matching items
                    </div>
                    {submittedAnswer.relatedResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => go(item.intent)}
                        className="w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-left transition-colors hover:border-[color:color-mix(in_srgb,var(--os-accent)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--os-accent)_4%,#ffffff)]"
                      >
                        <div className="text-xs font-semibold text-[#0F172A] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.categoryLabel}
                          {item.subtitle ? ` · ${item.subtitle}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {submittedAnswer.followUps && submittedAnswer.followUps.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Ask next
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {submittedAnswer.followUps.map((followUp) => (
                        <button
                          key={followUp}
                          type="button"
                          onClick={() => askQuestion(followUp)}
                          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-[color:color-mix(in_srgb,var(--os-accent)_45%,transparent)] hover:text-[var(--os-accent)]"
                        >
                          {followUp}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={resetConversation}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0F172A]"
                >
                  <ArrowLeft size={12} aria-hidden="true" />
                  <span>Back to start</span>
                </button>
              </div>
            ) : searching ? (
              <div className="space-y-3" aria-live="polite">
                <button
                  type="button"
                  onClick={() => askQuestion(trimmedQuery)}
                  className="w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--os-accent) 30%, transparent)',
                    backgroundColor: 'color-mix(in srgb, var(--os-accent) 7%, #ffffff)',
                    color: 'var(--os-accent-hover)',
                  }}
                >
                  <span className="truncate">Ask Jey: “{trimmedQuery}”</span>
                  <ArrowRight size={13} aria-hidden="true" className="shrink-0" />
                </button>

                {faqMatches.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Answers
                    </div>
                    {faqMatches.map(renderFaq)}
                  </div>
                )}
                {searchResults.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Found on this site
                    </div>
                    {searchResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => go(item.intent)}
                        className="w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-left transition-colors hover:border-[color:color-mix(in_srgb,var(--os-accent)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--os-accent)_4%,#ffffff)]"
                      >
                        <div className="text-xs font-semibold text-[#0F172A] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.categoryLabel}
                          {item.subtitle ? ` · ${item.subtitle}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {faqMatches.length === 0 && searchResults.length === 0 && (
                  <div className="space-y-2.5 rounded-xl border border-dashed border-slate-300 p-3">
                    <p className="text-xs leading-relaxed text-slate-600">
                      Press Enter to ask Jey about “{trimmedQuery}”, or jump straight to Projects or
                      Contact.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => go({ appId: 'projects' })}
                        className="text-xs font-semibold text-[var(--os-accent)] hover:underline"
                      >
                        Explore projects
                      </button>
                      <button
                        type="button"
                        onClick={() => go({ appId: 'contact' })}
                        className="text-xs font-semibold text-[var(--os-accent)] hover:underline"
                      >
                        Get in touch
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                {starterQuestions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Try asking
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {starterQuestions.map((question) => (
                        <button
                          key={question}
                          type="button"
                          onClick={() => askQuestion(question)}
                          className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-[color:color-mix(in_srgb,var(--os-accent)_45%,transparent)] hover:bg-[color-mix(in_srgb,var(--os-accent)_5%,#ffffff)] hover:text-[var(--os-accent)]"
                        >
                          {question}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {quickActions.map((action) => {
                    const safeHref = action.href ? sanitizeHttpUrl(action.href) : null;
                    return safeHref ? (
                      <a
                        key={action.id}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--os-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--os-accent-hover)] transition-colors"
                      >
                        <span>{action.label}</span>
                        <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                    ) : action.appId ? (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() => go({ appId: action.appId! })}
                        className="rounded-full bg-[var(--os-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--os-accent-hover)] transition-colors"
                      >
                        {action.label}
                      </button>
                    ) : null;
                  })}
                </div>

                {featuredProjects.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {featuredIsLatest ? 'Latest work' : 'Featured work'}
                    </div>
                    {featuredProjects.map((project) => (
                      <button
                        key={project.id}
                        type="button"
                        onClick={() => go({ appId: 'projects', projectId: project.id })}
                        className="w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-left transition-colors hover:border-[color:color-mix(in_srgb,var(--os-accent)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--os-accent)_4%,#ffffff)]"
                      >
                        <div className="text-xs font-semibold text-[#0F172A] truncate">
                          {project.title}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">
                          {project.summary}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {assistant.faqs.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Common questions
                    </div>
                    {assistant.faqs.map(renderFaq)}
                  </div>
                )}

                {explorableApps.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Explore
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {explorableApps.map((app) => (
                        <button
                          key={app.appId}
                          type="button"
                          onClick={() => go({ appId: app.appId })}
                          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-[color:color-mix(in_srgb,var(--os-accent)_45%,transparent)] hover:text-[var(--os-accent)]"
                        >
                          {app.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
