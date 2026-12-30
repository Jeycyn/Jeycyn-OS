import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Search, SlidersHorizontal, WifiOff } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { useSystem } from '../../os/SystemContext';
import { OSAppId, OSPreferences, OSWindowState } from '../../os/types';
import { AppIconGlyph, JeycynOSMark } from './AppIconGlyph';

interface TaskbarProps {
  windows: Partial<Record<OSAppId, OSWindowState>>;
  focusedWindowId: OSAppId | null;
  startMenuOpen: boolean;
  preferences: OSPreferences;
  onToggleStartMenu: (focusSearch?: boolean) => void;
  onTaskbarAppClick: (id: OSAppId) => void;
  onMinimizeAll: () => void;
}

export function getSearchShortcutLabel(platformHint?: string): '⌘K' | 'Ctrl+K' {
  const raw =
    platformHint ??
    (typeof navigator !== 'undefined'
      ? (
          (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
            ?.platform ||
          navigator.platform ||
          navigator.userAgent ||
          ''
        )
      : '');
  return /mac|iphone|ipad|ipod/i.test(raw) ? '⌘K' : 'Ctrl+K';
}

export const Taskbar: React.FC<TaskbarProps> = ({
  windows,
  focusedWindowId,
  startMenuOpen,
  preferences,
  onToggleStartMenu,
  onTaskbarAppClick,
  onMinimizeAll,
}) => {
  const { repository, connectionSource, status: contentStatus } = useContent();
  const {
    openSearch,
    unreadCount,
    notificationCentreOpen,
    setNotificationCentreOpen,
    quickSettingsOpen,
    setQuickSettingsOpen,
    isBrowserOnline,
    backendHealthStatus,
  } = useSystem();
  const allConfigs = repository.getDesktopApps();

  const [now, setNow] = useState(() => new Date());
  const [hoveredTooltip, setHoveredTooltip] = useState<{
    id: OSAppId;
    title: string;
    statusLabel: string | null;
    centerX: number;
    anchorY: number;
  } | null>(null);
  const searchShortcutLabel = useMemo(() => getSearchShortcutLabel(), []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const taskbarAppIds: OSAppId[] = [...preferences.pinnedToTaskbarIds];
  (Object.keys(windows) as OSAppId[]).forEach((id) => {
    const win = windows[id];
    if (win?.isOpen && !taskbarAppIds.includes(id)) {
      taskbarAppIds.push(id);
    }
  });

  const timeString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    ...(preferences.taskbarShowClockSeconds ? { second: '2-digit' } : {}),
  });
  const dateString = now.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });

  const isTopBar = preferences.taskbarPosition === 'top';
  const barHeightClass = preferences.taskbarCompact ? 'h-12' : 'h-14';
  const btnHeightClass = preferences.taskbarCompact ? 'h-8' : 'h-9';
  const iconButtonClass = preferences.taskbarCompact ? 'h-8' : 'h-10';

  const hasSystemIssue =
    !isBrowserOnline ||
    connectionSource === 'supabase-error' ||
    backendHealthStatus === 'unreachable';

  const statusDotClass = !isBrowserOnline
    ? 'bg-rose-500'
    : connectionSource === 'supabase-error' ||
        backendHealthStatus === 'unreachable' ||
        backendHealthStatus === 'checking' ||
        contentStatus === 'loading'
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  return (
    <footer
      onClick={(e) => e.stopPropagation()}
      className={`fixed left-0 right-0 z-40 px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 border-slate-200/85 transition-[height] duration-150 ${
        isTopBar ? 'top-0 border-b' : 'bottom-0 border-t'
      } ${barHeightClass} ${
        preferences.elevatedGlassSurfaces
          ? 'bg-white/78 backdrop-blur-2xl'
          : 'bg-white/95 backdrop-blur-md'
      }`}
    >
      {/* Left Zone: Start Button & Global Search Trigger */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setNotificationCentreOpen(false);
            setQuickSettingsOpen(false);
            onToggleStartMenu(false);
          }}
          aria-expanded={startMenuOpen}
          aria-label="Open Start Menu"
          className={`flex items-center gap-2 px-3 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${btnHeightClass} ${
            startMenuOpen
              ? 'bg-[#0F172A] text-white border-[#0F172A] shadow-sm'
              : 'bg-white/90 text-[#0F172A] border-slate-200/90 hover:border-[#2563EB]/40 hover:bg-white'
          }`}
        >
          <JeycynOSMark
            size={16}
            className={startMenuOpen ? 'text-white' : 'text-[#0F172A]'}
          />
          <span>Start</span>
        </button>

        {preferences.taskbarShowSearch && (
          <button
            type="button"
            onClick={() => {
              if (startMenuOpen) onToggleStartMenu(false);
              openSearch();
            }}
            aria-label={`Search JEYCYN OS (${searchShortcutLabel})`}
            title={`Search (${searchShortcutLabel})`}
            className={`hidden md:flex items-center justify-between gap-3 lg:gap-5 px-3 w-44 lg:w-56 rounded-xl border border-slate-200/85 bg-white/75 hover:bg-white hover:border-slate-300 text-xs text-slate-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${btnHeightClass}`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Search size={13} className="text-slate-400 shrink-0" />
              <span className="truncate">Search JEYCYN OS…</span>
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
              {searchShortcutLabel}
            </span>
          </button>
        )}
      </div>

      {/* Center Zone: Pinned & Running Applications */}
      <div
        className="flex items-center gap-1 sm:gap-1.5 min-w-0 overflow-x-auto os-scroll py-1"
        onScroll={() => setHoveredTooltip(null)}
      >
        {taskbarAppIds.map((id) => {
          const def = allConfigs.find((c) => c.appId === id);
          if (!def) return null;

          const win = windows[id];
          const isOpen = Boolean(win?.isOpen);
          const isMinimized = Boolean(win?.isMinimized);
          const isActive = isOpen && !isMinimized && focusedWindowId === id;
          const statusLabel = isOpen
            ? isActive
              ? 'Active'
              : isMinimized
                ? 'Minimized'
                : 'Open'
            : null;

          return (
            <div
              key={id}
              className="relative flex flex-col items-center shrink-0"
              onMouseEnter={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const rawCenterX = rect.left + rect.width / 2;
                const safeMargin = 88;
                const clampedX = Math.min(
                  Math.max(safeMargin, rawCenterX),
                  Math.max(safeMargin, window.innerWidth - safeMargin)
                );
                setHoveredTooltip({
                  id,
                  title: def.title,
                  statusLabel,
                  centerX: clampedX,
                  anchorY: isTopBar ? rect.bottom + 8 : window.innerHeight - rect.top + 8,
                });
              }}
              onMouseLeave={() => setHoveredTooltip((prev) => (prev?.id === id ? null : prev))}
            >

              <button
                type="button"
                onClick={() => {
                  setNotificationCentreOpen(false);
                  setQuickSettingsOpen(false);
                  onTaskbarAppClick(id);
                }}
                aria-label={`${def.title}${isOpen ? (isActive ? ', active' : ', open') : ''}`}
                className={`relative flex items-center justify-center gap-2 rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${iconButtonClass} ${
                  preferences.taskbarShowRunningLabels && isOpen
                    ? 'px-2.5'
                    : preferences.taskbarCompact
                      ? 'w-9'
                      : 'w-10'
                } ${
                  isActive
                    ? 'bg-white shadow-[0_4px_14px_-4px_rgba(37,99,235,0.22)] ring-1 ring-[#2563EB]/30 -translate-y-0.5'
                    : isOpen
                      ? 'bg-white/75 hover:bg-white hover:-translate-y-0.5'
                      : 'hover:bg-white/70 hover:-translate-y-0.5'
                }`}
              >
                <AppIconGlyph appId={id} size="sm" />
                {preferences.taskbarShowRunningLabels && isOpen && (
                  <span className="hidden lg:inline text-[11px] font-medium text-[#0F172A] max-w-[84px] truncate">
                    {def.shortLabel}
                  </span>
                )}
              </button>

              {isOpen && (
                <span
                  aria-hidden="true"
                  className={`absolute h-[3px] rounded-full transition-all duration-200 ${
                    isTopBar ? '-top-0.5' : '-bottom-0.5'
                  } ${isActive ? 'w-4 bg-[#2563EB]' : 'w-1.5 bg-slate-400'}`}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Right Zone: System Status, Notifications, Quick Settings & Live Clock */}
      <div className="relative flex items-center gap-1 shrink-0">
        {!preferences.taskbarShowSearch && (
          <button
            type="button"
            onClick={() => openSearch()}
            aria-label={`Open Search (${searchShortcutLabel})`}
            title={`Search (${searchShortcutLabel})`}
            className={`w-9 rounded-xl flex items-center justify-center text-slate-600 hover:text-[#2563EB] hover:bg-white/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${btnHeightClass}`}
          >
            <Search size={15} />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setNotificationCentreOpen(false);
            setQuickSettingsOpen((prev) => !prev);
          }}
          aria-expanded={quickSettingsOpen}
          aria-label={`Quick Settings${hasSystemIssue ? ', attention needed' : ''}`}
          title="Quick Settings"
          className={`px-2.5 rounded-xl flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${btnHeightClass} ${
            quickSettingsOpen
              ? 'bg-white text-[#0F172A] shadow-xs ring-1 ring-slate-200'
              : 'text-slate-600 hover:text-[#0F172A] hover:bg-white/80'
          }`}
        >
          {!isBrowserOnline ? (
            <WifiOff size={13} className="text-rose-600" />
          ) : (
            hasSystemIssue && (
              <span className={`w-2 h-2 rounded-full ${statusDotClass}`} aria-hidden="true" />
            )
          )}
          <SlidersHorizontal size={13} className="text-[#2563EB]" />
          <span className="hidden lg:inline text-xs font-medium">Settings</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setQuickSettingsOpen(false);
            setNotificationCentreOpen((prev) => !prev);
          }}
          aria-expanded={notificationCentreOpen}
          aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
          title="Notification Centre"
          className={`relative w-9 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${btnHeightClass} ${
            notificationCentreOpen
              ? 'bg-white text-[#2563EB] shadow-xs ring-1 ring-slate-200'
              : 'text-slate-600 hover:text-[#0F172A] hover:bg-white/80'
          }`}
        >
          <Bell size={15} />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#2563EB] text-white text-[9px] font-mono-tabular font-semibold flex items-center justify-center leading-none">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setNotificationCentreOpen(false);
            setQuickSettingsOpen(false);
            onMinimizeAll();
          }}
          title="Minimize all windows to show desktop"
          aria-label={`Current time ${timeString}, click to show desktop`}
          className={`px-2.5 rounded-xl flex flex-col items-end justify-center hover:bg-white/80 transition-colors text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${btnHeightClass}`}
        >
          <span className="font-mono-tabular text-[11px] font-medium text-[#0F172A] leading-none">
            {timeString}
          </span>
          <span className="font-mono-tabular text-[11px] text-slate-500 leading-none mt-0.5">
            {dateString}
          </span>
        </button>
      </div>
      {hoveredTooltip && (
        <div
          aria-hidden="true"
          style={{
            left: hoveredTooltip.centerX,
            ...(isTopBar
              ? { top: hoveredTooltip.anchorY }
              : { bottom: hoveredTooltip.anchorY }),
          }}
          className="pointer-events-none fixed z-50 -translate-x-1/2 max-w-[calc(100vw-16px)] px-2.5 py-1.5 rounded-lg bg-[#0F172A] text-white text-[11px] font-medium whitespace-nowrap shadow-lg flex items-center gap-1.5"
        >
          <span className="truncate">{hoveredTooltip.title}</span>
          {hoveredTooltip.statusLabel && (
            <span className="text-slate-300 font-normal shrink-0">
              · {hoveredTooltip.statusLabel}
            </span>
          )}
        </div>
      )}
    </footer>
  );
};
