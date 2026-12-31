import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  Award,
  Bell,
  Calendar,
  Clock,
  Compass,
  FolderKanban,
  Home,
  Mail,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { sanitizeMediaSrc } from '../../cms/urlSanitizers';
import {
  searchGlobalContent,
  splitHighlightSegments,
} from '../../os/searchEngine';
import {
  formatContentSourceBadge,
  formatNetworkStatus,
  formatServerStatus,
} from '../../os/statusLabels';
import { getStoryItemsFromRepository, StoryItem } from '../../os/storyItems';
import { useSystem } from '../../os/SystemContext';
import { OSAppId, OSPreferences, SettingsTabId } from '../../os/types';
import { AppWindowContent } from '../apps/AppWindowContent';
import { AppIconGlyph, JeycynOSMark } from '../os/AppIconGlyph';
import { AvatarImage } from '../shared/AvatarImage';

interface MobileOSShellProps {
  activeAppId: OSAppId | null;
  preferences: OSPreferences;
  activeSettingsTab: SettingsTabId;
  onChangeSettingsTab: (tab: SettingsTabId) => void;
  onOpenApp: (id: OSAppId) => void;
  onCloseApp: () => void;
  onUpdatePreferences: (patch: Partial<OSPreferences>) => void;
  onResetDesktopLayout: () => void;
  onResetAllPreferences: () => void;
  onReplayBoot: () => void;
  onViewStory?: (story: StoryItem, origin: HTMLElement | null) => void;
  eventsHighlighted?: boolean;
}

function MobileHighlightText({ text, query }: { text: string; query: string }) {
  const segments = useMemo(() => splitHighlightSegments(text, query), [text, query]);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.highlight ? (
          <mark
            key={idx}
            className="bg-[#2563EB]/15 text-[#1D4ED8] rounded-[2px] px-0.5 font-semibold"
          >
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
}

export const MobileOSShell: React.FC<MobileOSShellProps> = ({
  activeAppId,
  preferences,
  activeSettingsTab,
  onChangeSettingsTab,
  onOpenApp,
  onCloseApp,
  onUpdatePreferences,
  onResetDesktopLayout,
  onResetAllPreferences,
  onReplayBoot,
  onViewStory,
  eventsHighlighted = false,
}) => {
  const { repository, connectionSource, status: contentStatus, lastSyncedAt } = useContent();
  const {
    openWithIntent,
    searchHistory,
    recordSearchHistory,
    clearSearchHistory,
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    dismissNotification,
    clearNotifications,
    isBrowserOnline,
    backendHealthStatus,
    backendHealth,
    pendingOperationsCount,
    refreshSystemStatus,
  } = useSystem();

  const profile = repository.getProfile();
  const avatarAsset = repository.getMediaAsset(profile.avatarAssetId);
  const mobileWallpaper = repository.getMediaAsset('asset-wallpaper-mobile');
  const mobileWallpaperSrc = mobileWallpaper
    ? sanitizeMediaSrc(mobileWallpaper.url)
    : undefined;
  const allApps = repository.getDesktopApps();
  const desktopApps = allApps.filter((a) => a.showOnDesktop);
  const openableAppIds = useMemo(
    () => new Set(allApps.map((a) => a.appId)),
    [allApps]
  );
  const specialtyApps = repository.getSpecialties();
  const mobileProjects = repository.getProjects();
  const hasSystemIssue =
    !isBrowserOnline ||
    connectionSource === 'supabase-error' ||
    backendHealthStatus === 'unreachable';
  const { all: mobileStories } = useMemo(
    () => getStoryItemsFromRepository(repository),
    [repository]
  );

  const [now, setNow] = useState(() => new Date());
  const [drawerMode, setDrawerMode] = useState<'home' | 'search' | 'specialties' | 'alerts'>(
    'home'
  );
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const searchResponse = useMemo(
    () =>
      searchGlobalContent(repository, query, {
        maxPerGroup: preferences.searchMaxResultsPerGroup,
      }),
    [repository, query, preferences.searchMaxResultsPerGroup]
  );

  const activeAppConfig = activeAppId
    ? allApps.find((a) => a.appId === activeAppId)
    : undefined;

  const timeString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    ...(preferences.taskbarShowClockSeconds ? { second: '2-digit' } : {}),
  });

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F6F8FB] flex flex-col">
      {/* Vertical Mobile Wallpaper */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {mobileWallpaperSrc && (
          <img
            src={mobileWallpaperSrc}
            alt=""
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover ${
              preferences.ambientWallpaperMotion && !preferences.reducedMotion
                ? 'animate-wallpaper-drift'
                : ''
            }`}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-white/35 via-transparent to-white/45" />
      </div>

      {/* Compact Top Status Header (<= 48px) */}
      <header className="relative z-10 flex items-center justify-between px-4 pt-[env(safe-area-inset-top,0px)] min-h-[calc(3rem+env(safe-area-inset-top,0px))] shrink-0">
        <div className="flex items-center gap-2">
          <JeycynOSMark size={17} className="text-[#0F172A]" />
          <span className="font-display text-xs font-semibold tracking-[0.14em] text-[#0F172A]">
            JEYCYN OS
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span className="font-mono-tabular text-xs font-medium text-[#0F172A] mr-1">
            {timeString}
          </span>
          <button
            type="button"
            onClick={() => {
              onCloseApp();
              setDrawerMode((prev) => (prev === 'alerts' ? 'home' : 'alerts'));
            }}
            aria-label={`Notifications${
              hasSystemIssue ? ', attention needed' : ''
            }${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            className={`relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl ${
              drawerMode === 'alerts' ? 'text-[#2563EB]' : 'text-slate-700'
            }`}
          >
            <Bell size={16} />
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[#2563EB] text-white text-[9px] font-mono-tabular font-semibold flex items-center justify-center leading-none">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onOpenApp('settings')}
            aria-label="OS Preferences"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-slate-700"
          >
            <SlidersHorizontal size={16} />
          </button>
        </div>
      </header>

      {/* Scrollable Mobile Workspace */}
      <main className="relative z-10 flex-1 overflow-y-auto px-4 pt-2 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] space-y-5">
        {drawerMode === 'home' && (
          <>
            <button
              type="button"
              onClick={() => onOpenApp('profile')}
              className="w-full flex items-center gap-3.5 p-4 rounded-2xl bg-white/82 backdrop-blur-xl border border-slate-200/85 shadow-[0_12px_30px_-14px_rgba(15,23,42,0.12)] text-left active:scale-[0.99] transition-transform"
            >
              <AvatarImage
                src={avatarAsset?.url}
                alt={avatarAsset?.alt}
                name={profile.alias || profile.fullName}
                className="w-14 h-14 rounded-xl border border-slate-200 text-lg"
              />
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-base font-semibold text-[#0F172A] truncate">
                  {profile.fullName}
                </h1>
                <div className="text-xs text-slate-600 truncate">
                  {profile.alias} · {profile.headline}
                </div>
                <div className="text-[11px] font-medium tracking-[0.12em] text-[#2563EB] mt-1 truncate">
                  {profile.philosophy}
                </div>
              </div>
            </button>

            <section aria-label="Applications">
              <h2 className="text-xs font-semibold text-slate-600 px-1 mb-3">
                Applications
              </h2>
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                {desktopApps.map((app, index) => (
                  <motion.button
                    key={app.appId}
                    type="button"
                    initial={preferences.reducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: preferences.reducedMotion ? 0 : 0.35,
                      delay: preferences.reducedMotion ? 0 : index * 0.025,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    onClick={() => onOpenApp(app.appId)}
                    className="flex flex-col items-center justify-center gap-2 p-3 min-h-[96px] rounded-2xl bg-white/75 backdrop-blur-md border border-white/80 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.12)] active:scale-95 transition-transform"
                  >
                    <AppIconGlyph appId={app.appId} size="md" />
                    <span className="text-[11px] font-medium text-[#0F172A] text-center leading-tight line-clamp-2">
                      {app.shortLabel}
                    </span>
                  </motion.button>
                ))}
              </div>
            </section>

            {/* Mobile Projects-Only Strip */}
            {mobileProjects.length > 0 && (
              <section aria-label="Projects Gallery" className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <FolderKanban size={13} className="text-[#2563EB]" />
                    <span>Projects</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => onOpenApp('projects')}
                    className="min-h-[44px] min-w-[44px] -mr-2 px-2 inline-flex items-center justify-end rounded-lg text-xs font-medium text-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                  >
                    See all
                  </button>
                </div>
                <div className="flex gap-3 overflow-x-auto pb-1 snap-x snap-mandatory">
                  {mobileProjects.map((project) => {
                    const coverId = project.coverAssetId ?? project.galleryAssetIds?.[0];
                    const asset = coverId ? repository.getMediaAsset(coverId) : undefined;
                    const coverUrl =
                      asset && asset.visibility !== 'private'
                        ? sanitizeMediaSrc(asset.url)
                        : undefined;

                    return (
                      <button
                        key={project.id}
                        type="button"
                        onClick={() =>
                          openWithIntent({ appId: 'projects', projectId: project.id })
                        }
                        className="snap-start shrink-0 w-[236px] rounded-2xl overflow-hidden bg-white/85 border border-white/85 shadow-[0_10px_26px_-16px_rgba(15,23,42,0.2)] text-left"
                      >
                        <div className="h-28 bg-gradient-to-br from-[#F4F7FC] to-[#DCE7F8] relative overflow-hidden">
                          {coverUrl ? (
                            <img
                              src={coverUrl}
                              alt={asset?.alt || project.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <FolderKanban size={26} className="text-[#2563EB]/45" />
                            </div>
                          )}
                        </div>
                        <div className="p-3">
                          <div className="text-xs font-semibold text-[#0F172A] truncate">
                            {project.title}
                          </div>
                          <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                            {project.summary}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Mobile Events & Achievements Centre */}
            {onViewStory && (
              <section
                data-events-centre="true"
                tabIndex={-1}
                aria-label="Events and Achievements Centre"
                className={`p-3.5 rounded-2xl bg-white/80 backdrop-blur-xl border shadow-[0_10px_26px_-16px_rgba(15,23,42,0.16)] space-y-2.5 focus:outline-none ${
                  eventsHighlighted
                    ? 'border-[#2563EB]/60 ring-2 ring-[#2563EB]/25'
                    : 'border-white/85'
                }`}
              >
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                  <Sparkles size={13} className="text-[#2563EB]" />
                  <span>Events & Achievements</span>
                </h2>
                {mobileStories.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    Events, talks and achievements will appear here as they are added.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {mobileStories.map((story) => (
                      <div
                        key={story.id}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/85 border border-slate-200/75"
                      >
                        {story.posterUrl ? (
                          <img
                            src={story.posterUrl}
                            alt={story.posterAlt || story.title}
                            referrerPolicy="no-referrer"
                            className="w-12 h-11 rounded-lg object-cover shrink-0 border border-slate-200/75"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
                            {story.kind === 'achievement' ? (
                              <Award size={16} />
                            ) : (
                              <Calendar size={16} />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-medium text-[#2563EB] truncate">
                            {story.categoryLabel}
                            {story.dateLabel ? ` · ${story.dateLabel}` : ''}
                          </div>
                          <div className="text-xs font-semibold text-[#0F172A] truncate">
                            {story.title}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => onViewStory(story, e.currentTarget)}
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg bg-[#0F172A] text-white text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45 focus-visible:ring-offset-1"
                        >
                          <Play size={10} fill="currentColor" />
                          <span>View Story</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Discreet Jeycyn Solutions Commercial Links */}
            <nav
              aria-label="Jeycyn Solutions pages"
              className="p-3.5 rounded-2xl bg-white/75 backdrop-blur-xl border border-white/85 shadow-[0_10px_26px_-16px_rgba(15,23,42,0.12)] space-y-2"
            >
              <div className="text-xs font-semibold text-[#0F172A]">Jeycyn Solutions</div>
              <div className="flex flex-wrap gap-x-3.5 gap-y-2 text-xs text-slate-600">
                <a href="/about" className="hover:text-[#2563EB] underline-offset-2 hover:underline">
                  About
                </a>
                <a href="/services/web-development" className="hover:text-[#2563EB] underline-offset-2 hover:underline">
                  Web Development
                </a>
                <a href="/services/computer-repair" className="hover:text-[#2563EB] underline-offset-2 hover:underline">
                  IT Support
                </a>
                <a href="/services/cctv-installation" className="hover:text-[#2563EB] underline-offset-2 hover:underline">
                  CCTV Installation
                </a>
                <a href="/services/access-control" className="hover:text-[#2563EB] underline-offset-2 hover:underline">
                  Access Control
                </a>
                <a href="/services/graphic-design" className="hover:text-[#2563EB] underline-offset-2 hover:underline">
                  Graphic Design
                </a>
                <a href="/contact" className="hover:text-[#2563EB] underline-offset-2 hover:underline">
                  Contact
                </a>
              </div>
            </nav>
          </>
        )}

        {drawerMode === 'search' && (
          <section className="space-y-4">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search applications and published portfolio content"
                placeholder="Search apps, projects, docs, specialties…"
                className="w-full pl-10 pr-10 h-12 text-sm rounded-2xl border border-slate-200 bg-white/90 backdrop-blur-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {!query.trim() ? (
              <div className="space-y-4">
                {preferences.saveSearchHistory && searchHistory.length > 0 && (
                  <div className="rounded-2xl border border-slate-200/85 bg-white/85 backdrop-blur-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Recent Searches
                      </span>
                      <button
                        type="button"
                        onClick={clearSearchHistory}
                        className="min-h-[44px] px-2 -mr-2 inline-flex items-center rounded-lg text-xs text-rose-600 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="space-y-1">
                      {searchHistory.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setQuery(item)}
                          className="w-full min-h-[44px] flex items-center gap-2 py-2 px-2 rounded-lg text-xs text-[#0F172A] active:bg-slate-100 text-left"
                        >
                          <Clock size={13} className="text-slate-400 shrink-0" />
                          <span className="truncate">{item}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="divide-y divide-slate-200/75 rounded-2xl border border-slate-200/85 bg-white/85 backdrop-blur-xl overflow-hidden">
                  {allApps
                    .filter((a) => a.appId !== 'settings')
                    .map((app) => (
                      <button
                        key={app.appId}
                        type="button"
                        onClick={() => onOpenApp(app.appId)}
                        className="w-full flex items-center gap-3.5 px-4 py-3.5 min-h-[60px] text-left active:bg-slate-100/70"
                      >
                        <AppIconGlyph appId={app.appId} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#0F172A] truncate">
                            {app.title}
                          </div>
                          <div className="text-xs text-slate-500 truncate">{app.subtitle}</div>
                        </div>
                      </button>
                    ))}
                </div>
              </div>
            ) : searchResponse.totalCount === 0 ? (
              <div className="p-6 rounded-2xl border border-slate-200/85 bg-white/85 text-center text-xs text-slate-500">
                No published applications or portfolio records match &ldquo;{query.trim()}&rdquo;.
              </div>
            ) : (
              <div className="space-y-3">
                {searchResponse.groups.map((group) => (
                  <div
                    key={group.category}
                    className="rounded-2xl border border-slate-200/85 bg-white/88 backdrop-blur-xl overflow-hidden divide-y divide-slate-100"
                  >
                    <div className="px-4 py-2 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {group.label}
                    </div>
                    {group.results.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (query.trim().length >= 2) recordSearchHistory(query);
                          openWithIntent(item.intent);
                        }}
                        className="w-full flex items-start gap-3 px-4 py-3 text-left active:bg-slate-100/70"
                      >
                        <AppIconGlyph appId={item.targetAppId} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#0F172A] truncate">
                            <MobileHighlightText text={item.title} query={query} />
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            <MobileHighlightText text={item.subtitle} query={query} />
                          </div>
                          {item.snippet && (
                            <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                              <MobileHighlightText text={item.snippet} query={query} />
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {drawerMode === 'specialties' && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold text-slate-600 px-1">
              Specialty Laboratories
            </h2>
            <div className="space-y-2.5">
              {specialtyApps.map((spec) => {
                const canOpen = openableAppIds.has(spec.appId);
                const content = (
                  <>
                    <AppIconGlyph appId={spec.appId} size="md" />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-semibold truncate ${
                          canOpen ? 'text-[#0F172A]' : 'text-slate-700'
                        }`}
                      >
                        {spec.title}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                        {spec.summary}
                      </div>
                    </div>
                  </>
                );

                return canOpen ? (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => onOpenApp(spec.appId)}
                    className="w-full flex items-center gap-3.5 p-4 rounded-2xl bg-white/85 backdrop-blur-xl border border-slate-200/85 shadow-xs text-left active:scale-[0.99] transition-transform"
                  >
                    {content}
                    <ArrowUpRight size={15} className="text-slate-400 shrink-0" aria-hidden="true" />
                  </button>
                ) : (
                  <div
                    key={spec.id}
                    className="w-full flex items-center gap-3.5 p-4 rounded-2xl bg-white/65 backdrop-blur-md border border-slate-200/70 text-left"
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {drawerMode === 'alerts' && (
          <section className="space-y-4">
            {hasSystemIssue && (
              <div className="rounded-2xl border border-amber-200/90 bg-white/90 backdrop-blur-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                    <Activity size={14} className="text-amber-600" />
                    Connection Issue
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshSystemStatus(true)}
                    disabled={pendingOperationsCount > 0}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                  >
                    <RefreshCw size={12} className={pendingOperationsCount > 0 ? 'animate-spin' : ''} />
                    Verify
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1.5 text-xs">
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50">
                    <span className="text-slate-500">Network</span>
                    <span className="font-medium text-[#0F172A]">
                      {formatNetworkStatus(isBrowserOnline)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50">
                    <span className="text-slate-500">Server Status</span>
                    <span className="font-medium text-[#0F172A]">
                      {formatServerStatus(backendHealthStatus, backendHealth?.ok)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50">
                    <span className="text-slate-500">Content Source</span>
                    <span className="font-medium text-[#0F172A]">
                      {formatContentSourceBadge(connectionSource, contentStatus)}
                    </span>
                  </div>
                  {lastSyncedAt && (
                    <div className="text-[11px] font-mono-tabular text-slate-400 px-1">
                      Updated {new Date(lastSyncedAt).toLocaleTimeString()}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200/85 bg-white/88 backdrop-blur-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200/75 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A]">
                  Notifications
                </span>
                <div className="flex items-center gap-1">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="min-h-[44px] px-2.5 inline-flex items-center rounded-lg text-xs font-medium text-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                    >
                      Mark read
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={clearNotifications}
                      aria-label="Clear notifications"
                      className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>

              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No updates or alerts yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {notifications.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => markRead(item.id)}
                      className="px-4 py-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A]">
                          {item.title}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            dismissNotification(item.id);
                          }}
                          aria-label="Dismiss notification"
                          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      <p className="text-xs text-slate-600">{item.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end px-1">
              <button
                type="button"
                onClick={() => {
                  onChangeSettingsTab('about');
                  onOpenApp('settings');
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2 rounded-lg text-xs font-medium text-slate-500 hover:text-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
              >
                <Activity size={13} />
                <span>System status &amp; diagnostics</span>
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Thumb-Zone Bottom Navigation Dock */}
      <nav
        aria-label="Mobile OS Dock"
        className="fixed bottom-0 left-0 right-0 z-30 min-h-[calc(60px+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] bg-white/88 backdrop-blur-2xl border-t border-slate-200/85 grid grid-cols-4 items-center px-2"
      >
        <button
          type="button"
          onClick={() => {
            onCloseApp();
            setDrawerMode('home');
          }}
          className={`flex flex-col items-center justify-center min-h-[44px] gap-1 ${
            !activeAppId && drawerMode === 'home' ? 'text-[#2563EB]' : 'text-slate-600'
          }`}
        >
          <Home size={19} />
          <span className="text-[11px] font-medium leading-none">Desktop</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCloseApp();
            setDrawerMode('search');
          }}
          className={`flex flex-col items-center justify-center min-h-[44px] gap-1 ${
            !activeAppId && drawerMode === 'search' ? 'text-[#2563EB]' : 'text-slate-600'
          }`}
        >
          <Search size={19} />
          <span className="text-[11px] font-medium leading-none">Search</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCloseApp();
            setDrawerMode('specialties');
          }}
          className={`flex flex-col items-center justify-center min-h-[44px] gap-1 ${
            !activeAppId && drawerMode === 'specialties' ? 'text-[#2563EB]' : 'text-slate-600'
          }`}
        >
          <Compass size={19} />
          <span className="text-[11px] font-medium leading-none">Labs</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenApp('contact')}
          className={`flex flex-col items-center justify-center min-h-[44px] gap-1 ${
            activeAppId === 'contact' ? 'text-[#2563EB]' : 'text-slate-600'
          }`}
        >
          <Mail size={19} />
          <span className="text-[11px] font-medium leading-none">Contact</span>
        </button>
      </nav>

      {/* Full-Height Mobile Application Sheet */}
      <AnimatePresence>
        {activeAppId && activeAppConfig && (
          <motion.div
            key={activeAppId}
            initial={preferences.reducedMotion ? false : { y: '100%' }}
            animate={{ y: 0 }}
            exit={preferences.reducedMotion ? { opacity: 0 } : { y: '100%' }}
            transition={{
              duration: preferences.reducedMotion ? 0 : 0.26,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="fixed inset-0 z-40 flex flex-col bg-[#F6F8FB]"
          >
            <div className="flex items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top,0px)] min-h-[calc(3.5rem+env(safe-area-inset-top,0px))] bg-white/92 backdrop-blur-xl border-b border-slate-200/85 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <AppIconGlyph appId={activeAppId} size="sm" />
                <span className="text-sm font-semibold text-[#0F172A] truncate">
                  {activeAppConfig.title}
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseApp}
                aria-label={`Close ${activeAppConfig.title}`}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-600 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden pb-[env(safe-area-inset-bottom,0px)]">
              <AppWindowContent
                appId={activeAppId}
                onOpenApp={onOpenApp}
                preferences={preferences}
                activeSettingsTab={activeSettingsTab}
                onChangeSettingsTab={onChangeSettingsTab}
                onUpdatePreferences={onUpdatePreferences}
                onResetDesktopLayout={onResetDesktopLayout}
                onResetAllPreferences={onResetAllPreferences}
                onReplayBoot={onReplayBoot}
                isMobile
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
