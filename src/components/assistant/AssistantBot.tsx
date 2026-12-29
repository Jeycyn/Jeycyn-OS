import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ArrowUpRight, ChevronDown, Search, X } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { sanitizeHttpUrl } from '../../cms/validation';
import { searchGlobalContent } from '../../os/searchEngine';
import { useSystem } from '../../os/SystemContext';
import { AppLaunchIntent } from '../../os/types';
import { buildQuickActions, matchFaqs } from './assistantLogic';
import {
  BotBounds,
  BotState,
  clampBotToBounds,
  createBotState,
  stepBot,
} from './botMotion';

interface AssistantBotProps {
  isMobile: boolean;
  /** OS-level "reduce motion" preference. The browser setting is honoured through CSS too. */
  reducedMotion: boolean;
}

const HINT_SESSION_KEY = 'jeycyn_os_assistant_hint_seen';

const BotFace: React.FC<{ size: number }> = ({ size }) => {
  const gradientId = `jey-bot-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      <line x1="32" y1="7" x2="32" y2="15" stroke="#1D4ED8" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="6" r="3.5" fill="#93C5FD" />
      <rect x="2" y="29" width="7" height="13" rx="3.5" fill="#93C5FD" />
      <rect x="55" y="29" width="7" height="13" rx="3.5" fill="#93C5FD" />
      <rect x="7" y="14" width="50" height="42" rx="15" fill={`url(#${gradientId})`} />
      <rect x="13" y="21" width="38" height="26" rx="10" fill="#EEF4FF" />
      <g className="jey-bot-eyes">
        <circle cx="24.5" cy="33" r="4" fill="#1D4ED8" />
        <circle cx="39.5" cy="33" r="4" fill="#1D4ED8" />
      </g>
      <path d="M26 41 Q32 45.5 38 41" stroke="#1D4ED8" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    </svg>
  );
};

export const AssistantBot: React.FC<AssistantBotProps> = ({ isMobile, reducedMotion }) => {
  const { repository } = useContent();
  const { openWithIntent } = useSystem();

  const assistant = repository.getAssistantConfig();
  const profile = repository.getProfile();
  const contact = repository.getContactInformation();

  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [query, setQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [hintSide, setHintSide] = useState<'left' | 'right' | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef<BotState | null>(null);
  const pauseRef = useRef({ hover: false, focus: false, open: false });

  const size = isMobile ? 46 : 56;
  const active = assistant.enabled && !hidden;

  const getBounds = useCallback((): BotBounds => {
    const minY = isMobile ? 64 : 12;
    return {
      minX: 8,
      minY,
      maxX: Math.max(8, window.innerWidth - size - 8),
      // Keep clear of the taskbar (desktop) or bottom navigation (mobile).
      maxY: Math.max(minY, window.innerHeight - size - (isMobile ? 88 : 80)),
    };
  }, [isMobile, size]);

  // --- Slow drifting motion -------------------------------------------------------------------
  useLayoutEffect(() => {
    if (!active) return;
    const el = wrapperRef.current;
    if (!el) return;

    const apply = () => {
      const s = stateRef.current;
      if (s) el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
    };

    if (!stateRef.current) {
      stateRef.current = createBotState(getBounds(), performance.now() / 1000, Math.random);
    }

    // Small touch screens have no free space to wander in, so a drifting bot ends up on top of app
    // tiles and swallows taps. Park it like a standard floating action button instead.
    if (reducedMotion || isMobile) {
      // No wandering: park the bot in the bottom-right corner.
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
      if (!pause.hover && !pause.focus && !pause.open && !document.hidden) {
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
  }, [active, reducedMotion, getBounds]);

  useEffect(() => {
    pauseRef.current.open = open;
  }, [open]);

  // --- One-time friendly nudge ----------------------------------------------------------------
  useEffect(() => {
    if (!active) return;
    try {
      if (sessionStorage.getItem(HINT_SESSION_KEY) === '1') return;
    } catch {
      /* storage unavailable: just show the hint */
    }
    const show = window.setTimeout(() => {
      const s = stateRef.current;
      setHintSide(s && s.x > window.innerWidth / 2 ? 'left' : 'right');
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
  }, [active]);

  // --- Panel behaviour: outside click, Escape, focus --------------------------------------------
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

  // --- Content, all sourced from the CMS ----------------------------------------------------------
  const trimmedQuery = query.trim();
  const searching = trimmedQuery.length >= 2;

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
  const featuredProjects = useMemo(() => {
    const featured = repository.getProjects({ featuredOnly: true });
    return (featured.length > 0 ? featured : repository.getProjects()).slice(0, 3);
  }, [repository]);
  const featuredIsLatest = repository.getProjects({ featuredOnly: true }).length === 0;
  const explorableApps = repository.getDesktopApps().filter((app) => app.appId !== 'settings');

  if (!active) return null;

  const go = (intent: Omit<AppLaunchIntent, 'id'>) => {
    openWithIntent(intent);
    setOpen(false);
    setQuery('');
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

  // Panel placement: beside the bot on desktop (flipping so it stays on screen), bottom sheet on mobile.
  const panelStyle: React.CSSProperties = {};
  if (!isMobile) {
    const a = anchor ?? { x: window.innerWidth - size - 8, y: window.innerHeight - size - 80 };
    const leftOfBot = a.x > window.innerWidth / 2;
    if (leftOfBot) panelStyle.right = Math.max(8, window.innerWidth - a.x + 10);
    else panelStyle.left = a.x + size + 10;
    if (a.y > window.innerHeight / 2) panelStyle.bottom = Math.max(72, window.innerHeight - (a.y + size));
    else panelStyle.top = Math.max(12, a.y);
    panelStyle.maxHeight = Math.min(540, window.innerHeight - 100);
  }

  const renderFaq = (faq: (typeof assistant.faqs)[number]) => {
    const expanded = openFaqId === faq.id;
    return (
      <div key={faq.id} className="rounded-xl border border-slate-200/90 bg-white">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setOpenFaqId(expanded ? null : faq.id)}
          className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left"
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
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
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
        className="fixed left-0 top-0 z-[35]"
        style={{ width: size, height: size, willChange: 'transform' }}
      >
        {hintSide && (
          <div
            role="status"
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-[#0F172A] shadow-lg ${
              hintSide === 'left' ? 'right-full mr-2' : 'left-full ml-2'
            }`}
          >
            Need help finding something?
          </div>
        )}
        <span
          aria-hidden="true"
          className="jey-bot-ring pointer-events-none absolute inset-0 rounded-full bg-[#3B82F6]/35"
        />
        <button
          ref={buttonRef}
          type="button"
          aria-label={`Open ${assistant.name}, the site assistant`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={togglePanel}
          onMouseEnter={() => (pauseRef.current.hover = true)}
          onMouseLeave={() => (pauseRef.current.hover = false)}
          onFocus={() => (pauseRef.current.focus = true)}
          onBlur={() => (pauseRef.current.focus = false)}
          className="jey-bot-float relative block h-full w-full rounded-full drop-shadow-[0_10px_18px_rgba(37,99,235,0.35)] transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
        >
          <BotFace size={size} />
        </button>
      </div>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={`${assistant.name}, site assistant`}
          style={panelStyle}
          className={`fixed z-[36] flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-[0_24px_60px_-18px_rgba(15,23,42,0.35)] ${
            isMobile ? 'left-3 right-3 bottom-[88px] max-h-[70vh]' : 'w-[340px]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              <span className="font-display text-sm font-semibold text-[#0F172A] truncate">
                {assistant.name}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setHidden(true);
                  setOpen(false);
                }}
                className="px-2 py-1 rounded-md text-[11px] text-slate-500 hover:bg-slate-100"
              >
                Hide for now
              </button>
              <button
                type="button"
                aria-label="Close assistant"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto os-scroll px-4 pb-4 space-y-4">
            <p className="rounded-2xl rounded-tl-md bg-[#EEF4FF] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#0F172A]">
              {assistant.greeting}
            </p>

            <label className="relative block">
              <span className="sr-only">Search this site</span>
              <Search
                size={14}
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search projects, skills, anything…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#2563EB]/50 focus:outline-none"
              />
            </label>

            {searching ? (
              <div className="space-y-3">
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
                        className="w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-left hover:border-[#2563EB]/40 hover:bg-[#F8FAFF] transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#0F172A] truncate">{item.title}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.categoryLabel}
                          {item.subtitle ? ` · ${item.subtitle}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {faqMatches.length === 0 && searchResults.length === 0 && (
                  <div className="space-y-2 rounded-xl border border-dashed border-slate-300 p-3">
                    <p className="text-xs text-slate-600">
                      I couldn't find anything for “{trimmedQuery}”. Try another word, or message me directly.
                    </p>
                    <button
                      type="button"
                      onClick={() => go({ appId: 'contact' })}
                      className="text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      Get in touch
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {quickActions.map((action) => {
                    const safeHref = action.href ? sanitizeHttpUrl(action.href) : null;
                    return safeHref ? (
                      <a
                        key={action.id}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
                      >
                        <span>{action.label}</span>
                        <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                    ) : action.appId ? (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() => go({ appId: action.appId! })}
                        className="rounded-full bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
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
                        className="w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-left hover:border-[#2563EB]/40 hover:bg-[#F8FAFF] transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#0F172A] truncate">{project.title}</div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">{project.summary}</div>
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
                          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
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
