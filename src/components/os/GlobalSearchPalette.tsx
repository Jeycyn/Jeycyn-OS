import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Clock,
  CornerDownLeft,
  FolderKanban,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import {
  GlobalSearchResult,
  searchGlobalContent,
  splitHighlightSegments,
} from '../../os/searchEngine';
import { useSystem } from '../../os/SystemContext';
import { useWindowManager } from '../../os/WindowManagerContext';
import { AppIconGlyph } from './AppIconGlyph';

function HighlightedText({ text, query }: { text: string; query: string }) {
  const segments = useMemo(() => splitHighlightSegments(text, query), [text, query]);
  return (
    <>
      {segments.map((seg, index) =>
        seg.highlight ? (
          <mark
            key={index}
            className="bg-[#2563EB]/15 text-[#1D4ED8] rounded-[2px] px-0.5 font-semibold"
          >
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={index}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
}

export const GlobalSearchPalette: React.FC = () => {
  const { repository, status: cmsStatus, error: cmsError, retry: retryCms } = useContent();
  const { preferences } = useWindowManager();
  const {
    searchOpen,
    searchQuery,
    setSearchQuery,
    closeSearch,
    searchHistory,
    recordSearchHistory,
    clearSearchHistory,
    openWithIntent,
  } = useSystem();

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const launchedRef = useRef(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const response = useMemo(
    () =>
      searchGlobalContent(repository, searchQuery, {
        maxPerGroup: preferences.searchMaxResultsPerGroup,
      }),
    [repository, searchQuery, preferences.searchMaxResultsPerGroup]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [searchQuery, response.totalCount]);

  useEffect(() => {
    if (!searchOpen) {
      if (!launchedRef.current && prevFocusRef.current && document.contains(prevFocusRef.current)) {
        prevFocusRef.current.focus();
      }
      launchedRef.current = false;
      return;
    }

    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    launchedRef.current = false;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen || !searchQuery.trim() || response.flatResults.length === 0) return;
    const el = document.getElementById(`search-result-${activeIndex}`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, searchOpen, searchQuery, response.flatResults.length]);

  if (!searchOpen) return null;

  const activeResult: GlobalSearchResult | undefined =
    response.flatResults[activeIndex] ?? response.flatResults[0];

  const handleLaunchResult = (item: GlobalSearchResult) => {
    launchedRef.current = true;
    if (searchQuery.trim().length >= 2) {
      recordSearchHistory(searchQuery);
    }
    openWithIntent(item.intent);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopPropagation();
      closeSearch();
      return;
    }

    if (e.key === 'Tab' && dialogRef.current) {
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
      return;
    }

    if (response.flatResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % response.flatResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(
        (prev) => (prev - 1 + response.flatResults.length) % response.flatResults.length
      );
    } else if (e.key === 'Enter' && activeResult && document.activeElement === inputRef.current) {
      e.preventDefault();
      handleLaunchResult(activeResult);
    }
  };

  const indexOffsetByResultId = new Map<string, number>();
  response.flatResults.forEach((item, idx) => {
    indexOffsetByResultId.set(item.id, idx);
  });

  const surfaceClass = preferences.elevatedGlassSurfaces
    ? 'bg-white/92 backdrop-blur-2xl'
    : 'bg-white';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="JEYCYN OS Global Search"
      onClick={closeSearch}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-[70] bg-slate-900/20 backdrop-blur-[2px] flex items-start justify-center pt-[8vh] sm:pt-[11vh] px-3 sm:px-4"
    >
      <motion.div
        ref={dialogRef}
        initial={{ opacity: 0, y: -10, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.985 }}
        transition={{ duration: preferences.reducedMotion ? 0 : 0.16, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-3xl rounded-2xl border border-slate-200/90 shadow-[0_32px_90px_-20px_rgba(15,23,42,0.32)] overflow-hidden flex flex-col max-h-[78dvh] ${surfaceClass}`}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200/80 bg-white/75 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#2563EB]/30">
          <Search size={17} className="text-[#2563EB] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={Boolean(searchQuery.trim() && response.totalCount > 0)}
            aria-controls="global-search-results-listbox"
            aria-activedescendant={
              searchQuery.trim() && activeResult ? `search-result-${activeIndex}` : undefined
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search apps, projects, technical documentation, skills, and community…"
            aria-label="Global OS Search"
            className="flex-1 bg-transparent text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search query"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-mono-tabular text-slate-500 border border-slate-200 rounded bg-slate-50">
            ESC
          </kbd>
        </div>

        {/* Status Bar if CMS loading or error */}
        {cmsStatus === 'loading' && (
          <div className="px-5 py-2 bg-slate-50 border-b border-slate-200/70 text-[11px] text-slate-600">
            Updating search results…
          </div>
        )}
        {cmsStatus === 'error' && (
          <div className="px-4 sm:px-5 py-2 bg-rose-50/80 border-b border-rose-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-700">
            <span className="min-w-0 flex-1">{cmsError ?? 'Live search is temporarily unavailable; showing saved content.'}</span>
            <button
              type="button"
              onClick={retryCms}
              className="font-semibold underline shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Column: History or Grouped Results */}
          <div className="flex-1 min-h-0 overflow-y-auto os-scroll p-3 sm:p-4 space-y-4">
            {!searchQuery.trim() ? (
              <div className="space-y-5">
                {preferences.saveSearchHistory && searchHistory.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Recent Searches
                      </span>
                      <button
                        type="button"
                        onClick={clearSearchHistory}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-600"
                      >
                        <Trash2 size={11} />
                        <span>Clear</span>
                      </button>
                    </div>
                    <div className="space-y-1">
                      {searchHistory.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setSearchQuery(q)}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs text-[#0F172A] hover:bg-slate-100/80 transition-colors"
                        >
                          <Clock size={13} className="text-slate-400 shrink-0" />
                          <span className="truncate">{q}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                <section className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
                    Quick Jump
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {repository
                      .getDesktopApps()
                      .slice(0, 6)
                      .map((app) => (
                        <button
                          key={app.appId}
                          type="button"
                          onClick={() => {
                            launchedRef.current = true;
                            openWithIntent({ appId: app.appId });
                          }}
                          className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200/80 bg-white/80 hover:border-[#2563EB]/40 hover:bg-[#F8FAFF] transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                        >
                          <AppIconGlyph appId={app.appId} size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0F172A] truncate">
                              {app.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {app.subtitle}
                            </div>
                          </div>
                        </button>
                      ))}
                  </div>
                </section>
              </div>
            ) : response.totalCount === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <FolderKanban size={24} className="mx-auto text-slate-400" />
                <div className="text-sm font-semibold text-[#0F172A]">
                  No matching results for &ldquo;{searchQuery.trim()}&rdquo;
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  Search covers apps and published public content (projects, case studies,
                  specialties, experience, achievements and community).
                </p>
              </div>
            ) : (
              <div id="global-search-results-listbox" role="listbox" aria-label="Search results" className="space-y-4">
              {response.groups.map((group) => (
                <section key={group.category} className="space-y-1.5">
                  <div className="flex items-center justify-between px-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {group.label}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {group.results.length}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {group.results.map((item) => {
                      const idx = indexOffsetByResultId.get(item.id) ?? 0;
                      const isActive = activeResult?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          id={`search-result-${idx}`}
                          role="option"
                          aria-selected={isActive}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleLaunchResult(item)}
                          className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
                            isActive
                              ? 'bg-[#2563EB]/10 border border-[#2563EB]/30'
                              : 'border border-transparent hover:bg-slate-100/80'
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            <AppIconGlyph appId={item.targetAppId} size="sm" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#0F172A] truncate">
                                <HighlightedText text={item.title} query={searchQuery} />
                              </span>
                              {item.badge && (
                                <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 capitalize shrink-0">
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              <HighlightedText text={item.subtitle} query={searchQuery} />
                            </div>
                            {item.snippet && (
                              <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                                <HighlightedText text={item.snippet} query={searchQuery} />
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
              </div>
            )}
          </div>

          {/* Right Column: Contextual Preview (Desktop) */}
          {activeResult && searchQuery.trim() && (
            <aside className="hidden md:flex w-64 shrink-0 border-l border-slate-200/80 bg-slate-50/75 p-4 flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <AppIconGlyph appId={activeResult.targetAppId} size="md" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">
                      {activeResult.categoryLabel}
                    </div>
                    <div className="text-xs font-semibold text-[#0F172A] truncate">
                      {activeResult.title}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500">{activeResult.subtitle}</div>
                <p className="text-xs text-slate-700 leading-relaxed bg-white p-3 rounded-xl border border-slate-200/80">
                  <HighlightedText text={activeResult.snippet} query={searchQuery} />
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleLaunchResult(activeResult)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors"
              >
                <span>Open in OS</span>
                <ArrowRight size={13} />
              </button>
            </aside>
          )}
        </div>

        {/* Keyboard Navigation Hints */}
        <div className="px-4 sm:px-5 py-2 border-t border-slate-200/80 bg-white/75 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 border border-slate-200 rounded bg-white text-[11px] font-mono-tabular">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft size={11} />
              Open target
            </span>
          </div>
          <span className="text-[11px]">
            Published Public Scope Only
          </span>
        </div>
      </motion.div>
    </div>
  );
};
