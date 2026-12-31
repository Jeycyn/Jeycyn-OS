import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Info, Search, SlidersHorizontal } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { searchGlobalContent } from '../../os/searchEngine';
import { useSystem } from '../../os/SystemContext';
import { OSAppCategory, OSAppId, OSPreferences } from '../../os/types';
import { useWindowManager } from '../../os/WindowManagerContext';
import { AppIconGlyph } from './AppIconGlyph';
import { AvatarImage } from '../shared/AvatarImage';

interface StartMenuProps {
  preferences: OSPreferences;
  initialFocusSearch?: boolean;
  recentAppIds: OSAppId[];
  onOpenApp: (id: OSAppId) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  onReplayBoot: () => void;
}

const CATEGORY_TABS: Array<{ id: 'all' | OSAppCategory; label: string }> = [
  { id: 'all', label: 'All Apps' },
  { id: 'identity', label: 'Identity' },
  { id: 'specialty', label: 'Specialty' },
  { id: 'archive', label: 'Archive' },
  { id: 'communication', label: 'Connect' },
];

export const StartMenu: React.FC<StartMenuProps> = ({
  preferences,
  initialFocusSearch = false,
  recentAppIds,
  onOpenApp,
  onOpenSettings,
  onClose,
  onReplayBoot: _onReplayBoot,
}) => {
  const { repository } = useContent();
  const { openSearch, openWithIntent } = useSystem();
  const { openSettingsTab } = useWindowManager();
  const profile = repository.getProfile();
  const avatarAsset = repository.getMediaAsset(profile.avatarAssetId);
  const allApps = repository.getDesktopApps();

  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | OSAppCategory>('all');
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const actionLaunchedRef = useRef(false);

  useEffect(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    actionLaunchedRef.current = false;
    const timer = window.setTimeout(() => {
      if (initialFocusSearch) {
        inputRef.current?.focus();
      } else {
        menuRef.current?.focus();
      }
    }, 30);
    return () => {
      window.clearTimeout(timer);
      if (
        !actionLaunchedRef.current &&
        prevFocusRef.current &&
        document.contains(prevFocusRef.current)
      ) {
        prevFocusRef.current.focus();
      }
    };
  }, [initialFocusSearch]);

  const pinnedApps = useMemo(
    () => allApps.filter((a) => preferences.pinnedToStartIds.includes(a.appId)),
    [allApps, preferences.pinnedToStartIds]
  );

  const libraryApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allApps.filter((a) => {
      if (activeCategory !== 'all' && a.category !== activeCategory) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [allApps, activeCategory, query]);

  const cmsMatches = useMemo(() => {
    if (!query.trim()) return [];
    const res = searchGlobalContent(repository, query, { maxPerGroup: 3 });
    return res.flatResults.filter((item) => item.category !== 'application').slice(0, 6);
  }, [repository, query]);

  const recentApps = useMemo(() => {
    return recentAppIds
      .map((id) => allApps.find((a) => a.appId === id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .slice(0, 4);
  }, [allApps, recentAppIds]);

  const handleLaunch = (id: OSAppId) => {
    actionLaunchedRef.current = true;
    onOpenApp(id);
    onClose();
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && query.trim()) {
      e.preventDefault();
      if (libraryApps.length > 0) {
        handleLaunch(libraryApps[0].appId);
      } else if (cmsMatches.length > 0) {
        actionLaunchedRef.current = true;
        openWithIntent(cmsMatches[0].intent);
        onClose();
      }
    }
  };

  const isTopBar = preferences.taskbarPosition === 'top';
  const offsetClass = isTopBar
    ? preferences.taskbarCompact
      ? 'top-[60px]'
      : 'top-[68px]'
    : preferences.taskbarCompact
      ? 'bottom-[60px]'
      : 'bottom-[68px]';

  return (
    <motion.div
      ref={menuRef}
      tabIndex={-1}
      initial={{ opacity: 0, y: isTopBar ? -12 : 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: isTopBar ? -8 : 10, scale: 0.98 }}
      transition={{ duration: preferences.reducedMotion ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-label="JEYCYN OS Start Menu"
      className={`fixed left-4 z-40 w-[680px] max-w-[calc(100vw-32px)] rounded-2xl border border-slate-200/90 shadow-[0_32px_80px_-20px_rgba(15,23,42,0.22)] overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${offsetClass} ${
        preferences.elevatedGlassSurfaces
          ? 'bg-white/88 backdrop-blur-2xl'
          : 'bg-white/97 backdrop-blur-md'
      }`}
    >
      {/* Search Bar */}
      <div className="p-4 border-b border-slate-200/75 bg-white/55 flex items-center gap-2.5">
        <div className="relative flex-1 flex items-center">
          <Search size={16} className="absolute left-3.5 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            aria-label="Search applications and published content"
            placeholder="Search apps, projects, technical docs, or specialties…"
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200/90 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            actionLaunchedRef.current = true;
            onClose();
            openSearch(query);
          }}
          className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#2563EB] hover:border-[#2563EB]/40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          Search
        </button>
      </div>

      {/* Main Content */}
      <div className="p-5 space-y-5 max-h-[min(68dvh,calc(100dvh-120px))] overflow-y-auto os-scroll">
        {/* Profile Identity Banner */}
        <button
          type="button"
          onClick={() => handleLaunch('profile')}
          className="w-full flex items-center justify-between gap-4 p-3.5 rounded-xl border border-slate-200/80 bg-white/80 hover:border-[#2563EB]/35 hover:bg-[#F8FAFF] transition-colors text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <AvatarImage
              src={avatarAsset?.url}
              alt={avatarAsset?.alt}
              name={profile.alias || profile.fullName}
              className="w-12 h-12 rounded-xl border border-slate-200 text-base"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-semibold text-[#0F172A] truncate">
                  {profile.fullName}
                </span>
                <span className="text-xs text-slate-400">·</span>
                <span className="text-xs font-medium text-[#2563EB] truncate">
                  {profile.alias}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5 truncate">
                {profile.philosophy}
              </div>
            </div>
          </div>
          <ArrowRight
            size={16}
            className="text-slate-400 group-hover:text-[#2563EB] group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </button>

        {/* Pinned Apps (when not actively filtering) */}
        {!query.trim() && activeCategory === 'all' && pinnedApps.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2.5 px-1">
              <h3 className="text-xs font-semibold text-slate-500">Pinned Applications</h3>
              <span className="text-xs text-slate-400 tabular-nums">
                {pinnedApps.length} pinned
              </span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {pinnedApps.map((app) => (
                <button
                  key={app.appId}
                  type="button"
                  onClick={() => handleLaunch(app.appId)}
                  className="flex flex-col items-center gap-2 p-2.5 rounded-xl hover:bg-slate-100/80 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                >
                  <div className="transition-transform duration-150 group-hover:-translate-y-0.5">
                    <AppIconGlyph appId={app.appId} size="md" />
                  </div>
                  <span className="text-[11px] font-medium text-[#0F172A] text-center leading-tight line-clamp-1">
                    {app.shortLabel}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Categorized Application Library */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-xs font-semibold text-slate-500 px-1">
              Application Library
            </h3>
            <div
              role="tablist"
              aria-label="Application categories"
              className="flex items-center gap-1 p-1 rounded-lg bg-slate-100/90 max-w-full min-w-0 overflow-x-auto os-scroll"
            >
              {CATEGORY_TABS.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
                    activeCategory === cat.id
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {libraryApps.length === 0 && cmsMatches.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500">
              No matching applications or records found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            libraryApps.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {libraryApps.map((app) => (
                  <button
                    key={app.appId}
                    type="button"
                    onClick={() => handleLaunch(app.appId)}
                    className="flex items-center gap-3 p-2 rounded-xl hover:bg-slate-100/80 transition-colors text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                  >
                    <AppIconGlyph appId={app.appId} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#0F172A] truncate">
                        {app.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{app.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            )
          )}
        </div>

        {/* Published CMS Matches when searching inside Start */}
        {query.trim() && cmsMatches.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2 px-1">
              <h3 className="text-xs font-semibold text-slate-500">
                Matching Published Content
              </h3>
              <button
                type="button"
                onClick={() => {
                  actionLaunchedRef.current = true;
                  onClose();
                  openSearch(query);
                }}
                className="text-[11px] font-medium text-[#2563EB] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
              >
                See all in Search
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {cmsMatches.map((match) => (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => {
                    actionLaunchedRef.current = true;
                    openWithIntent(match.intent);
                    onClose();
                  }}
                  className="flex items-center gap-3 p-2 rounded-xl border border-slate-200/75 bg-white/80 hover:border-[#2563EB]/40 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                >
                  <AppIconGlyph appId={match.targetAppId} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">
                      {match.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {match.categoryLabel} · {match.subtitle}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Recent Applications */}
        {!query.trim() && preferences.startMenuShowRecent && recentApps.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-slate-500 mb-2 px-1">
              Recent Applications
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {recentApps.map((item) => (
                <button
                  key={item.appId}
                  type="button"
                  onClick={() => handleLaunch(item.appId)}
                  className="flex items-center gap-3 p-2 rounded-xl bg-white/60 hover:bg-white transition-colors text-left border border-slate-200/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                >
                  <AppIconGlyph appId={item.appId} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {item.category} · Opened in session
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Discreet Commercial Site Navigation */}
      <nav
        aria-label="Jeycyn Solutions pages"
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-5 py-2.5 border-t border-slate-200/75 bg-white/75 text-[11px] text-slate-600"
      >
        <span className="font-medium text-slate-500">Jeycyn Solutions</span>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <a
            href="/about"
            className="hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded"
          >
            About
          </a>
          <a
            href="/services/web-development"
            className="hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded"
          >
            Web Dev
          </a>
          <a
            href="/services/computer-repair"
            className="hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded"
          >
            IT Support
          </a>
          <a
            href="/services/cctv-installation"
            className="hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded"
          >
            CCTV
          </a>
          <a
            href="/services/access-control"
            className="hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded"
          >
            Access Control
          </a>
          <a
            href="/services/graphic-design"
            className="hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded"
          >
            Design
          </a>
          <a
            href="/contact"
            className="hover:text-[#2563EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded"
          >
            Contact
          </a>
        </div>
      </nav>

      {/* Footer Actions */}
      <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200/75 bg-slate-50/70">
        <button
          type="button"
          onClick={() => {
            actionLaunchedRef.current = true;
            onOpenSettings();
            onClose();
          }}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-[#0F172A] hover:bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          <SlidersHorizontal size={14} />
          Settings
        </button>

        <button
          type="button"
          onClick={() => {
            actionLaunchedRef.current = true;
            onClose();
            openSettingsTab('about');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-[#2563EB] hover:bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          <Info size={13} />
          About &amp; Status
        </button>
      </div>
    </motion.div>
  );
};
