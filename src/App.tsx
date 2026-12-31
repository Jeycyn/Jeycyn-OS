/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ContentProvider, useContent } from './cms/ContentContext';
import { AppWindowContent } from './components/apps/AppWindowContent';
import { MobileOSShell } from './components/mobile/MobileOSShell';
import { AssistantBot } from './components/assistant/AssistantBot';
import { BootScreen } from './components/os/BootScreen';
import { ContextMenu, ContextMenuState } from './components/os/ContextMenu';
import { DesktopFolderModal } from './components/os/DesktopFolderModal';
import { DesktopIconGrid } from './components/os/DesktopIconGrid';
import { DesktopWidgets } from './components/os/DesktopWidgets';
import { GlobalSearchPalette } from './components/os/GlobalSearchPalette';
import { LivingDesktopCenter } from './components/os/LivingDesktopCenter';
import {
  NotificationCentrePopover,
  NotificationToastStack,
} from './components/os/NotificationCentre';
import { QuickSettingsPanel } from './components/os/QuickSettingsPanel';
import { StartMenu } from './components/os/StartMenu';
import { StoryModeOverlay } from './components/os/StoryModeOverlay';
import { Taskbar } from './components/os/Taskbar';
import { WindowFrame } from './components/os/WindowFrame';
import { BUNDLED_WALLPAPERS } from './os/assets';
import { DESKTOP_GRID_PADDING, getGridCellMetrics } from './os/desktopStore';
import { getStoryItemsFromRepository, StoryItem } from './os/storyItems';
import { SystemProvider, useSystem } from './os/SystemContext';
import { DesktopFolderItem, DesktopItem, DesktopShortcutItem, OSAppId } from './os/types';
import {
  DesktopWidgetLayoutMode,
  readViewportCapabilities,
  resolveDesktopLayoutMode,
  subscribeViewportLayoutMode,
} from './os/viewportLayout';
import { WindowManagerProvider, useWindowManager } from './os/WindowManagerContext';
import { CANONICAL_SITE_ORIGIN, SITE_METADATA, buildCanonicalUrl } from './config/site';

const AdminPortal = lazy(() => import('./components/admin/AdminPortal'));
const PublicReviewPage = lazy(() => import('./components/reviews/PublicReviewPage'));

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

function isReviewPath(pathname: string): boolean {
  return pathname === '/review' || pathname === '/review/';
}

function JeycynEnvironment() {
  const { repository, connectionSource, error: cmsError, retry: retryCmsSync } = useContent();
  const {
    windows,
    openWindowList,
    focusedWindowId,
    recentAppIds,
    preferences,
    desktopItems,
    openFolderId,
    renamingItemId,
    activeSettingsTab,
    maxGridRows,
    openApp,
    openSettingsTab,
    setActiveSettingsTab,
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    minimizeAll,
    updatePosition,
    updateSize,
    updatePreferences,
    togglePinToTaskbar,
    togglePinToStart,
    moveDesktopItem,
    createFolder,
    renameDesktopItem,
    setRenamingItemId,
    moveShortcutToFolder,
    deleteFolder,
    sortDesktop,
    setOpenFolderId,
    resetDesktopLayout,
    resetAllPreferences,
  } = useWindowManager();

  const {
    searchOpen,
    openSearch,
    closeSearch,
    mobileActiveAppId,
    setMobileActiveAppId,
    setNotificationCentreOpen,
    setQuickSettingsOpen,
  } = useSystem();

  const [bootComplete, setBootComplete] = useState(false);
  const [bootKey, setBootKey] = useState(0);
  const [layoutMode, setLayoutMode] = useState<DesktopWidgetLayoutMode>(() =>
    typeof window !== 'undefined'
      ? resolveDesktopLayoutMode(readViewportCapabilities(window))
      : 'rail'
  );
  const isMobileViewport = layoutMode === 'mobile';
  const isDockedWidgetLayout =
    layoutMode === 'tablet-dock' || layoutMode === 'landscape-shelf';

  const [selectedItemId, setSelectedItemId] = useState<string | null>('shortcut-projects');
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [focusStartSearch, setFocusStartSearch] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [refreshPulseKey, setRefreshPulseKey] = useState(0);
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [eventsHighlighted, setEventsHighlighted] = useState(false);

  const prevFocusedElementRef = useRef<HTMLElement | null>(null);
  const prevFocusedWindowRef = useRef<OSAppId | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const { all: allStories } = useMemo(
    () => getStoryItemsFromRepository(repository),
    [repository]
  );

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return subscribeViewportLayoutMode(setLayoutMode);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.textScale = preferences.textScale;
    return () => {
      delete root.dataset.textScale;
    };
  }, [preferences.textScale]);

  useEffect(() => {
    if (!bootComplete) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setContextMenu(null);
        setStartMenuOpen(false);
        if (searchOpen) {
          closeSearch();
        } else {
          openSearch();
        }
      } else if (e.key === 'Escape') {
        setStartMenuOpen(false);
        setContextMenu(null);
        setOpenFolderId(null);
        setRenamingItemId(null);
        setNotificationCentreOpen(false);
        setQuickSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    bootComplete,
    searchOpen,
    openSearch,
    closeSearch,
    setOpenFolderId,
    setRenamingItemId,
    setNotificationCentreOpen,
    setQuickSettingsOpen,
  ]);

  const handleOpenApp = useCallback(
    (id: OSAppId) => {
      setStartMenuOpen(false);
      setContextMenu(null);
      setNotificationCentreOpen(false);
      setQuickSettingsOpen(false);
      if (isMobileViewport) {
        setMobileActiveAppId(id);
        return;
      }
      openApp(id);
    },
    [
      isMobileViewport,
      openApp,
      setMobileActiveAppId,
      setNotificationCentreOpen,
      setQuickSettingsOpen,
    ]
  );

  const handleOpenDesktopItem = useCallback(
    (item: DesktopItem) => {
      if (item.kind === 'folder') {
        setContextMenu(null);
        setStartMenuOpen(false);
        setOpenFolderId(item.id);
        return;
      }
      handleOpenApp(item.appId);
    },
    [handleOpenApp, setOpenFolderId]
  );

  const handleTaskbarAppClick = useCallback(
    (id: OSAppId) => {
      setStartMenuOpen(false);
      setContextMenu(null);
      const win = windows[id];
      if (!win || !win.isOpen) {
        openApp(id);
        return;
      }
      if (win.isMinimized) {
        focusWindow(id);
        return;
      }
      if (focusedWindowId === id) {
        minimizeWindow(id);
      } else {
        focusWindow(id);
      }
    },
    [windows, focusedWindowId, openApp, focusWindow, minimizeWindow]
  );

  const handleToggleStartMenu = useCallback((withSearchFocus = false) => {
    setContextMenu(null);
    setFocusStartSearch(withSearchFocus);
    setStartMenuOpen((prev) => (withSearchFocus ? true : !prev));
  }, []);

  const handleReplayBoot = useCallback(() => {
    setStartMenuOpen(false);
    setContextMenu(null);
    setOpenFolderId(null);
    setNotificationCentreOpen(false);
    setQuickSettingsOpen(false);
    closeSearch();
    setBootComplete(false);
    setBootKey((k) => k + 1);
  }, [setOpenFolderId, setNotificationCentreOpen, setQuickSettingsOpen, closeSearch]);

  const handleDesktopContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setStartMenuOpen(false);
    setNotificationCentreOpen(false);
    setQuickSettingsOpen(false);
    const { cellWidth, cellHeight, gap } = getGridCellMetrics(preferences.iconSize);
    const topOffset = preferences.taskbarPosition === 'top' ? taskbarHeight : 0;
    const col = Math.max(
      0,
      Math.floor((e.clientX - DESKTOP_GRID_PADDING.x) / (cellWidth + gap))
    );
    const row = Math.max(
      0,
      Math.min(
        maxGridRows - 1,
        Math.floor((e.clientY - topOffset - DESKTOP_GRID_PADDING.y) / (cellHeight + gap))
      )
    );
    setContextMenu({
      kind: 'desktop',
      x: e.clientX,
      y: e.clientY,
      gridCell: { col, row },
    });
  };

  const handleRefreshDesktop = useCallback(() => {
    setSelectedItemId(null);
    setRenamingItemId(null);
    setRefreshPulseKey((k) => k + 1);
  }, [setRenamingItemId]);

  const handleViewStory = useCallback(
    (story: StoryItem, origin: HTMLElement | null) => {
      prevFocusedElementRef.current =
        origin ?? (document.activeElement as HTMLElement | null);
      prevFocusedWindowRef.current = focusedWindowId;
      setStartMenuOpen(false);
      setContextMenu(null);
      setNotificationCentreOpen(false);
      setQuickSettingsOpen(false);
      setActiveStoryId(story.id);
    },
    [focusedWindowId, setNotificationCentreOpen, setQuickSettingsOpen]
  );

  const pulseEventsHighlight = useCallback(() => {
    setEventsHighlighted(true);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setEventsHighlighted(false);
      highlightTimerRef.current = null;
    }, 1800);
  }, []);

  // Stop Story: stops playback, returns to & focuses the Events & Achievements centre
  const handleStopStory = useCallback(
    (story: StoryItem) => {
      setActiveStoryId(null);

      if (isMobileViewport) {
        setMobileActiveAppId(null);
        window.requestAnimationFrame(() => {
          const centre = document.querySelector<HTMLElement>('[data-events-centre="true"]');
          centre?.scrollIntoView({ behavior: preferences.reducedMotion ? 'auto' : 'smooth', block: 'center' });
          centre?.focus();
          pulseEventsHighlight();
        });
        return;
      }

      const centre = document.querySelector<HTMLElement>('[data-events-centre="true"]');
      const centreVisible = Boolean(centre && centre.offsetParent !== null);
      if (centre && centreVisible) {
        centre.scrollIntoView({ behavior: preferences.reducedMotion ? 'auto' : 'smooth', block: 'center' });
        centre.focus();
        pulseEventsHighlight();
      } else {
        // Fallback when widget lane is hidden (e.g. tablet width): open corresponding app
        openApp(story.kind === 'achievement' ? 'profile' : 'community');
      }
    },
    [isMobileViewport, setMobileActiveAppId, preferences.reducedMotion, pulseEventsHighlight, openApp]
  );

  // Exit Story: stops playback, unmounts Story Mode, restores prior focus & window state
  const handleExitStory = useCallback(() => {
    setActiveStoryId(null);
    const prevWin = prevFocusedWindowRef.current;
    const prevEl = prevFocusedElementRef.current;
    window.requestAnimationFrame(() => {
      if (prevWin && windows[prevWin]?.isOpen && !windows[prevWin]?.isMinimized) {
        focusWindow(prevWin);
      }
      if (prevEl && typeof prevEl.focus === 'function' && document.contains(prevEl)) {
        prevEl.focus();
      }
    });
  }, [windows, focusWindow]);

  const activeWallpaper =
    BUNDLED_WALLPAPERS.find((w) => w.id === preferences.wallpaperId) ??
    BUNDLED_WALLPAPERS[0];

  const desktopFolders = desktopItems.filter(
    (item): item is DesktopFolderItem => item.kind === 'folder'
  );
  const openFolder = openFolderId
    ? desktopFolders.find((f) => f.id === openFolderId) ?? null
    : null;
  const openFolderShortcuts = openFolder
    ? desktopItems.filter(
        (i): i is DesktopShortcutItem =>
          i.kind === 'shortcut' && i.folderId === openFolder.id
      )
    : [];

  const taskbarHeight = preferences.taskbarCompact ? 48 : 56;
  const anyWidgetsVisible =
    preferences.widgets.clockDate ||
    preferences.widgets.eventsAchievements ||
    preferences.widgets.quickLauncher;

  return (
    <MotionConfig reducedMotion={preferences.reducedMotion ? 'always' : 'user'}>
      <div
        data-theme={preferences.themeMode}
        data-accent={preferences.accentColor}
        data-density={preferences.interfaceDensity}
        data-contrast={preferences.highContrast ? 'high' : 'standard'}
        data-text-scale={preferences.textScale}
        data-focus-outlines={preferences.keyboardFocusOutlines ? 'true' : 'false'}
        data-reduced-motion={preferences.reducedMotion ? 'true' : 'false'}
        className="relative h-dvh w-screen overflow-hidden bg-[var(--os-ice-white)] text-[#0F172A]"
      >
        {bootComplete && connectionSource === 'supabase-error' && cmsError && (
          <div
            role="alert"
            className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] max-w-lg w-[calc(100%-2rem)] px-4 py-2.5 rounded-xl border border-rose-200 bg-white/95 backdrop-blur-md shadow-lg flex items-center justify-between gap-3 text-xs"
          >
            <span className="text-rose-700 truncate">{cmsError}</span>
            <button
              type="button"
              onClick={retryCmsSync}
              className="px-2.5 py-1 rounded-md border border-rose-200 text-rose-700 font-medium hover:bg-rose-50 shrink-0"
            >
              Retry Sync
            </button>
          </div>
        )}

        {!bootComplete && (
          <BootScreen key={`boot-${bootKey}`} onComplete={() => setBootComplete(true)} />
        )}

        {isMobileViewport ? (
          <div key="mobile-shell" inert={!bootComplete} className="h-full w-full">
            <MobileOSShell
              activeAppId={mobileActiveAppId}
              preferences={preferences}
              activeSettingsTab={activeSettingsTab}
              onChangeSettingsTab={setActiveSettingsTab}
              onOpenApp={handleOpenApp}
              onCloseApp={() => setMobileActiveAppId(null)}
              onUpdatePreferences={updatePreferences}
              onResetDesktopLayout={resetDesktopLayout}
              onResetAllPreferences={resetAllPreferences}
              onReplayBoot={handleReplayBoot}
              onViewStory={handleViewStory}
              eventsHighlighted={eventsHighlighted}
            />
          </div>
        ) : (
          <motion.div
            key={`desktop-${refreshPulseKey}`}
            inert={!bootComplete}
            initial={preferences.reducedMotion ? false : { opacity: refreshPulseKey > 0 ? 0.88 : 1 }}
            animate={{ opacity: 1 }}
            transition={{
              duration: preferences.reducedMotion ? 0 : 0.25,
              ease: [0.16, 1, 0.3, 1],
            }}
            onClick={() => {
              setStartMenuOpen(false);
              setContextMenu(null);
              setNotificationCentreOpen(false);
              setQuickSettingsOpen(false);
              setSelectedItemId(null);
              setRenamingItemId(null);
            }}
            onContextMenu={handleDesktopContextMenu}
            className="relative h-full w-full overflow-hidden select-none"
          >
            {/* Ice-White Abstract Wallpaper Layer */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              <img
                src={activeWallpaper.src}
                alt=""
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover transition-opacity duration-300 ${
                  preferences.ambientWallpaperMotion && !preferences.reducedMotion
                    ? 'animate-wallpaper-drift'
                    : ''
                }`}
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    preferences.themeMode === 'slate-contrast'
                      ? 'linear-gradient(180deg, rgba(226, 232, 240, 0.36) 0%, rgba(241, 245, 249, 0.16) 55%, rgba(226, 232, 240, 0.42) 100%)'
                      : 'linear-gradient(180deg, rgba(246, 248, 251, 0.22) 0%, rgba(246, 248, 251, 0.06) 55%, rgba(246, 248, 251, 0.34) 100%)',
                }}
              />
            </div>

            {/* Flow-Based Desktop Shell: Icons Column + Fluid Center Stage (Zero Overlap) */}
            <div
              style={
                preferences.taskbarPosition === 'top'
                  ? { paddingTop: taskbarHeight, paddingBottom: 8 }
                  : { paddingTop: 8, paddingBottom: taskbarHeight }
              }
              className={`relative z-[3] h-full w-full pointer-events-none grid items-stretch pr-4 ${
                anyWidgetsVisible && layoutMode === 'rail' ? 'lg:pr-[314px]' : ''
              } ${
                preferences.showDesktopIcons
                  ? 'grid-cols-[auto_minmax(0,1fr)] gap-x-[clamp(1rem,3vw,3rem)]'
                  : 'grid-cols-[minmax(0,1fr)]'
              }`}
            >
              {/* Desktop Icons & Folders Grid */}
              <DesktopIconGrid
                items={desktopItems}
                visible={preferences.showDesktopIcons}
                taskbarOffsetTop={preferences.taskbarPosition === 'top' ? taskbarHeight : 0}
                selectedItemId={selectedItemId}
                renamingItemId={renamingItemId}
                iconSize={preferences.iconSize}
                maxGridRows={maxGridRows}
                singleClickToOpen={preferences.singleClickToOpen}
                showGridGuides={preferences.showDesktopGridGuides}
                windows={windows}
                onSelect={setSelectedItemId}
                onOpenItem={handleOpenDesktopItem}
                onMoveItem={moveDesktopItem}
                onStartRename={setRenamingItemId}
                onCommitRename={renameDesktopItem}
                onCancelRename={() => setRenamingItemId(null)}
                onOpenContextMenu={(menu) => {
                  setStartMenuOpen(false);
                  setNotificationCentreOpen(false);
                  setQuickSettingsOpen(false);
                  setContextMenu(menu);
                }}
              />

              {/* Living Desktop: Upper-Centre Profile & Projects-Only Curved Gallery */}
              <LivingDesktopCenter
                preferences={preferences}
                onOpenApp={handleOpenApp}
                layoutMode={layoutMode === 'rail' ? 'rail' : layoutMode === 'landscape-shelf' ? 'landscape-shelf' : 'tablet-dock'}
                tabletWidgetDock={
                  isDockedWidgetLayout ? (
                    <DesktopWidgets
                      variant={layoutMode}
                      preferences={preferences}
                      onOpenApp={handleOpenApp}
                      onOpenSettings={() => openSettingsTab('desktop')}
                      onViewStory={handleViewStory}
                      eventsHighlighted={eventsHighlighted}
                    />
                  ) : undefined
                }
              />
            </div>

            {/* Non-obstructing Configurable Desktop Widgets (single mounted instance across breakpoints) */}
            {!isDockedWidgetLayout && (
              <DesktopWidgets
                variant="rail"
                preferences={preferences}
                onOpenApp={handleOpenApp}
                onOpenSettings={() => openSettingsTab('desktop')}
                onViewStory={handleViewStory}
                eventsHighlighted={eventsHighlighted}
              />
            )}

            {/* Open Folder Modal */}
            <AnimatePresence>
              {openFolder && (
                <DesktopFolderModal
                  folder={openFolder}
                  items={openFolderShortcuts}
                  elevatedGlass={preferences.elevatedGlassSurfaces}
                  onClose={() => setOpenFolderId(null)}
                  onOpenApp={handleOpenApp}
                  onRenameFolder={renameDesktopItem}
                  onMoveOutToDesktop={(shortcutId) =>
                    moveShortcutToFolder(shortcutId, null)
                  }
                  onDeleteFolder={deleteFolder}
                  onItemContextMenu={(menu) => {
                    setStartMenuOpen(false);
                    setContextMenu(menu);
                  }}
                />
              )}
            </AnimatePresence>

            {/* Floating & Maximized Windows Layer */}
            <AnimatePresence>
              {openWindowList.map((win) => (
                <WindowFrame
                  key={win.id}
                  windowState={win}
                  isFocused={focusedWindowId === win.id}
                  elevatedGlass={preferences.elevatedGlassSurfaces}
                  windowAnimations={preferences.windowAnimations && !preferences.reducedMotion}
                  taskbarPosition={preferences.taskbarPosition}
                  taskbarHeight={taskbarHeight}
                  onFocus={focusWindow}
                  onClose={closeWindow}
                  onMinimize={minimizeWindow}
                  onToggleMaximize={toggleMaximizeWindow}
                  onUpdatePosition={updatePosition}
                  onUpdateSize={updateSize}
                >
                  <AppWindowContent
                    appId={win.id}
                    onOpenApp={handleOpenApp}
                    preferences={preferences}
                    activeSettingsTab={activeSettingsTab}
                    onChangeSettingsTab={setActiveSettingsTab}
                    onUpdatePreferences={updatePreferences}
                    onResetDesktopLayout={resetDesktopLayout}
                    onResetAllPreferences={resetAllPreferences}
                    onReplayBoot={handleReplayBoot}
                  />
                </WindowFrame>
              ))}
            </AnimatePresence>

            {/* Desktop & Icon Context Menu */}
            {contextMenu && (
              <ContextMenu
                menu={contextMenu}
                preferences={preferences}
                folders={desktopFolders}
                onClose={() => setContextMenu(null)}
                onUpdatePreferences={updatePreferences}
                onSortDesktop={sortDesktop}
                onRefreshDesktop={handleRefreshDesktop}
                onNewFolder={(cell) => {
                  const folder = createFolder(undefined, cell);
                  if (folder) setSelectedItemId(folder.id);
                }}
                onOpenSettingsTab={openSettingsTab}
                onOpenItem={handleOpenDesktopItem}
                onStartRename={setRenamingItemId}
                onMoveShortcutToFolder={moveShortcutToFolder}
                onCreateFolderAndMove={(shortcutId) => {
                  const folder = createFolder('New Folder', null);
                  if (folder) {
                    moveShortcutToFolder(shortcutId, folder.id);
                  }
                }}
                onDeleteFolder={deleteFolder}
                onTogglePinTaskbar={togglePinToTaskbar}
                onTogglePinStart={togglePinToStart}
              />
            )}

            {/* Start Menu */}
            <AnimatePresence>
              {startMenuOpen && (
                <StartMenu
                  preferences={preferences}
                  initialFocusSearch={focusStartSearch}
                  recentAppIds={recentAppIds}
                  onOpenApp={handleOpenApp}
                  onOpenSettings={() => openSettingsTab('appearance')}
                  onClose={() => setStartMenuOpen(false)}
                  onReplayBoot={handleReplayBoot}
                />
              )}
            </AnimatePresence>

            {/* Notification Centre & Quick Settings Popovers */}
            <NotificationCentrePopover />
            <QuickSettingsPanel
              onMinimizeAll={() => {
                setStartMenuOpen(false);
                setContextMenu(null);
                minimizeAll();
              }}
            />

            {/* Translucent Taskbar */}
            <Taskbar
              windows={windows}
              focusedWindowId={focusedWindowId}
              startMenuOpen={startMenuOpen}
              preferences={preferences}
              onToggleStartMenu={handleToggleStartMenu}
              onTaskbarAppClick={handleTaskbarAppClick}
              onMinimizeAll={() => {
                setStartMenuOpen(false);
                setContextMenu(null);
                minimizeAll();
              }}
            />
          </motion.div>
        )}

        {/* OS-Wide Global Search Palette (Ctrl/Cmd + K) & Toast Stack */}
        {bootComplete && (
          <>
            <GlobalSearchPalette />
            <NotificationToastStack />
            <StoryModeOverlay
              stories={allStories}
              activeStoryId={activeStoryId}
              reducedMotion={preferences.reducedMotion}
              onSelectStory={(storyId) => setActiveStoryId(storyId)}
              onStopStory={handleStopStory}
              onExitStory={handleExitStory}
            />
            <AssistantBot
              isMobile={isMobileViewport}
              reducedMotion={preferences.reducedMotion}
              taskbarPosition={preferences.taskbarPosition}
              taskbarHeight={taskbarHeight}
              hasOpenWindow={openWindowList.some((w) => !w.isMinimized)}
            />
          </>
        )}
      </div>
    </MotionConfig>
  );
}

export default function App() {
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const adminRoute = isAdminPath(pathname);
    const reviewRoute = isReviewPath(pathname);
    document.title = adminRoute
      ? SITE_METADATA.adminTitle
      : reviewRoute
        ? SITE_METADATA.reviewTitle
        : SITE_METADATA.title;

    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = adminRoute
      ? 'noindex, nofollow, noarchive'
      : reviewRoute
        ? 'noindex, follow'
        : 'index, follow';

    const existingCanonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (adminRoute || reviewRoute) {
      existingCanonical?.remove();
    } else if (pathname === '/') {
      const canonical = existingCanonical ?? document.createElement('link');
      canonical.rel = 'canonical';
      canonical.href = buildCanonicalUrl('/', CANONICAL_SITE_ORIGIN);
      if (!existingCanonical) {
        document.head.appendChild(canonical);
      }
    }
  }, [pathname]);

  const navigateToOS = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/');
      setPathname('/');
    }
  }, []);

  return (
    <ContentProvider>
      {isAdminPath(pathname) ? (
        <div className="h-dvh w-screen overflow-y-auto bg-[#F6F8FB]">
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
                Loading JEYCYN OS Private CMS…
              </div>
            }
          >
            <AdminPortal onExitToOS={navigateToOS} />
          </Suspense>
        </div>
      ) : isReviewPath(pathname) ? (
        <div className="h-dvh w-screen overflow-y-auto bg-[#F6F8FB]">
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
                Loading client review form…
              </div>
            }
          >
            <PublicReviewPage onExitToOS={navigateToOS} />
          </Suspense>
        </div>
      ) : (
        <WindowManagerProvider>
          <SystemProvider>
            <JeycynEnvironment />
          </SystemProvider>
        </WindowManagerProvider>
      )}
    </ContentProvider>
  );
}
