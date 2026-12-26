import React, { createContext, useCallback, useContext, useEffect, useReducer, useState } from 'react';
import { useContent } from '../cms/ContentContext';
import {
  autoArrangeDesktopItems,
  clearSavedWindowGeometry,
  createDefaultDesktopItems,
  createDefaultPreferences,
  createDesktopFolder,
  DESKTOP_ITEMS_STORAGE_KEY,
  getMaxGridRows,
  loadDesktopItems,
  loadPreferences,
  reconcileDesktopItems,
  loadSavedWindowGeometry,
  moveDesktopItemToCell,
  moveShortcutIntoFolder,
  PREFS_STORAGE_KEY,
  removeDesktopFolder,
  SavedWindowGeometryMap,
  saveDesktopItems,
  savePreferences,
  saveWindowGeometry,
  sortDesktopItemsList,
} from './desktopStore';
import {
  DesktopFolderItem,
  DesktopItem,
  DesktopSortMode,
  OSAppId,
  OSPreferences,
  OSWindowState,
  SettingsTabId,
} from './types';
import {
  createInitialWindowManagerState,
  TASKBAR_HEIGHT,
  windowManagerReducer,
} from './windowManager';

interface WindowManagerContextValue {
  windows: Partial<Record<OSAppId, OSWindowState>>;
  openWindowList: OSWindowState[];
  focusedWindowId: OSAppId | null;
  recentAppIds: OSAppId[];
  preferences: OSPreferences;
  desktopItems: DesktopItem[];
  openFolderId: string | null;
  renamingItemId: string | null;
  activeSettingsTab: SettingsTabId;
  maxGridRows: number;
  openApp: (appId: OSAppId) => void;
  openSettingsTab: (tab: SettingsTabId) => void;
  setActiveSettingsTab: (tab: SettingsTabId) => void;
  focusWindow: (appId: OSAppId) => void;
  closeWindow: (appId: OSAppId) => void;
  minimizeWindow: (appId: OSAppId) => void;
  toggleMaximizeWindow: (appId: OSAppId) => void;
  minimizeAll: () => void;
  updatePosition: (appId: OSAppId, position: { x: number; y: number }) => void;
  updateSize: (appId: OSAppId, size: { width: number; height: number }) => void;
  updatePreferences: (patch: Partial<OSPreferences>) => void;
  togglePinToTaskbar: (appId: OSAppId) => void;
  togglePinToStart: (appId: OSAppId) => void;
  moveDesktopItem: (itemId: string, col: number, row: number) => void;
  createFolder: (label?: string, cell?: { col: number; row: number } | null) => DesktopFolderItem;
  renameDesktopItem: (itemId: string, label: string) => void;
  setRenamingItemId: (itemId: string | null) => void;
  moveShortcutToFolder: (shortcutId: string, folderId: string | null) => void;
  deleteFolder: (folderId: string) => void;
  sortDesktop: (mode: DesktopSortMode) => void;
  setOpenFolderId: (folderId: string | null) => void;
  clearSavedWindowLayout: () => void;
  resetDesktopLayout: () => void;
  resetAllPreferences: () => void;
}

const WindowManagerContext = createContext<WindowManagerContextValue | null>(null);

export const WindowManagerProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { repository } = useContent();
  const appConfigs = repository.getDesktopApps();
  // Preferences (pins etc.) and window lookups use every enabled app so a lab that gains content later
  // is already known; only the visible list decides what is shown.
  const allAppConfigs = repository.getAllDesktopApps();

  const [state, dispatch] = useReducer(windowManagerReducer, undefined, () => {
    const viewport =
      typeof window !== 'undefined'
        ? { width: window.innerWidth, height: window.innerHeight }
        : { width: 1440, height: 900 };
    return createInitialWindowManagerState(appConfigs, viewport);
  });

  const [preferences, setPreferences] = useState<OSPreferences>(() =>
    loadPreferences(allAppConfigs)
  );

  const [savedGeometry, setSavedGeometry] = useState<SavedWindowGeometryMap>(() =>
    loadSavedWindowGeometry()
  );

  const [maxGridRows, setMaxGridRows] = useState(() =>
    typeof window !== 'undefined'
      ? getMaxGridRows(window.innerHeight, preferences.iconSize, TASKBAR_HEIGHT)
      : 5
  );

  const [desktopItems, setDesktopItems] = useState<DesktopItem[]>(() =>
    loadDesktopItems(appConfigs, maxGridRows)
  );

  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [renamingItemId, setRenamingItemId] = useState<string | null>(null);
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTabId>('appearance');

  useEffect(() => {
    const updateRows = () => {
      setMaxGridRows(
        getMaxGridRows(
          window.innerHeight,
          preferences.iconSize,
          preferences.taskbarCompact ? 48 : TASKBAR_HEIGHT
        )
      );
    };
    updateRows();
    window.addEventListener('resize', updateRows);
    return () => window.removeEventListener('resize', updateRows);
  }, [preferences.iconSize, preferences.taskbarCompact]);

  useEffect(() => {
    savePreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    saveDesktopItems(desktopItems);
  }, [desktopItems]);

  // Content loads after first render and can change when pages are published, so keep the desktop
  // icons in step with the apps that are currently available.
  const availableAppKey = appConfigs.map((c) => c.appId).join('|');
  useEffect(() => {
    setDesktopItems((prev) => reconcileDesktopItems(prev, appConfigs, maxGridRows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableAppKey, maxGridRows]);

  useEffect(() => {
    if (!preferences.rememberWindowPositions) return;
    const nextMap: SavedWindowGeometryMap = { ...savedGeometry };
    let changed = false;
    for (const win of Object.values(state.windows) as OSWindowState[]) {
      if (!win || !win.isOpen) continue;
      const prev = nextMap[win.id];
      if (
        !prev ||
        prev.position.x !== win.position.x ||
        prev.position.y !== win.position.y ||
        prev.size.width !== win.size.width ||
        prev.size.height !== win.size.height ||
        Boolean(prev.isMaximized) !== Boolean(win.isMaximized)
      ) {
        nextMap[win.id] = {
          position: win.position,
          size: win.size,
          isMaximized: win.isMaximized,
        };
        changed = true;
      }
    }
    if (changed) {
      setSavedGeometry(nextMap);
      saveWindowGeometry(nextMap);
    }
  }, [state.windows, preferences.rememberWindowPositions, savedGeometry]);

  const openApp = useCallback(
    (appId: OSAppId) => {
      const config = repository.getAllDesktopApps().find((c) => c.appId === appId);
      if (!config) return;
      const viewport =
        typeof window !== 'undefined'
          ? { width: window.innerWidth, height: window.innerHeight }
          : { width: 1440, height: 900 };
      dispatch({
        type: 'OPEN_APP',
        appId,
        config,
        viewport,
        launchBehavior: preferences.defaultWindowBehavior,
        savedGeometry: preferences.rememberWindowPositions ? savedGeometry[appId] : undefined,
      });
    },
    [repository, preferences.defaultWindowBehavior, preferences.rememberWindowPositions, savedGeometry]
  );

  const openSettingsTab = useCallback(
    (tab: SettingsTabId) => {
      setActiveSettingsTab(tab);
      openApp('settings');
    },
    [openApp]
  );

  const focusWindow = useCallback((appId: OSAppId) => {
    dispatch({ type: 'FOCUS_WINDOW', appId });
  }, []);

  const closeWindow = useCallback((appId: OSAppId) => {
    dispatch({ type: 'CLOSE_WINDOW', appId });
  }, []);

  const minimizeWindow = useCallback((appId: OSAppId) => {
    dispatch({ type: 'MINIMIZE_WINDOW', appId });
  }, []);

  const toggleMaximizeWindow = useCallback((appId: OSAppId) => {
    dispatch({ type: 'TOGGLE_MAXIMIZE', appId });
  }, []);

  const minimizeAll = useCallback(() => {
    dispatch({ type: 'MINIMIZE_ALL' });
    setOpenFolderId(null);
  }, []);

  const updatePosition = useCallback(
    (appId: OSAppId, position: { x: number; y: number }) => {
      dispatch({ type: 'UPDATE_POSITION', appId, position });
    },
    []
  );

  const updateSize = useCallback(
    (appId: OSAppId, size: { width: number; height: number }) => {
      dispatch({ type: 'UPDATE_SIZE', appId, size });
    },
    []
  );

  const updatePreferences = useCallback(
    (patch: Partial<OSPreferences>) => {
      setPreferences((prev) => {
        const next: OSPreferences = {
          ...prev,
          ...patch,
          widgets: patch.widgets ? { ...prev.widgets, ...patch.widgets } : prev.widgets,
          notifyCategories: patch.notifyCategories
            ? { ...prev.notifyCategories, ...patch.notifyCategories }
            : prev.notifyCategories,
        };
        if (patch.iconArrangement === 'auto-arrange') {
          setDesktopItems((items) => autoArrangeDesktopItems(items, maxGridRows));
        }
        return next;
      });
    },
    [maxGridRows]
  );

  const togglePinToTaskbar = useCallback((appId: OSAppId) => {
    setPreferences((prev) => {
      const exists = prev.pinnedToTaskbarIds.includes(appId);
      return {
        ...prev,
        pinnedToTaskbarIds: exists
          ? prev.pinnedToTaskbarIds.filter((id) => id !== appId)
          : [...prev.pinnedToTaskbarIds, appId],
      };
    });
  }, []);

  const togglePinToStart = useCallback((appId: OSAppId) => {
    setPreferences((prev) => {
      const exists = prev.pinnedToStartIds.includes(appId);
      return {
        ...prev,
        pinnedToStartIds: exists
          ? prev.pinnedToStartIds.filter((id) => id !== appId)
          : [...prev.pinnedToStartIds, appId],
      };
    });
  }, []);

  const moveDesktopItem = useCallback(
    (itemId: string, col: number, row: number) => {
      setDesktopItems((prev) =>
        moveDesktopItemToCell(
          prev,
          itemId,
          col,
          row,
          maxGridRows,
          preferences.iconArrangement === 'auto-arrange'
        )
      );
    },
    [maxGridRows, preferences.iconArrangement]
  );

  const createFolder = useCallback(
    (label?: string, cell: { col: number; row: number } | null = null) => {
      const res = createDesktopFolder(desktopItems, label ?? '', cell, maxGridRows);
      setDesktopItems(res.nextItems);
      setRenamingItemId(res.folder.id);
      return res.folder;
    },
    [desktopItems, maxGridRows]
  );

  const renameDesktopItem = useCallback((itemId: string, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) {
      setRenamingItemId(null);
      return;
    }
    setDesktopItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, label: trimmed } : item))
    );
    setRenamingItemId(null);
  }, []);

  const moveShortcutToFolder = useCallback(
    (shortcutId: string, folderId: string | null) => {
      setDesktopItems((prev) =>
        moveShortcutIntoFolder(prev, shortcutId, folderId, maxGridRows)
      );
    },
    [maxGridRows]
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      setOpenFolderId((prev) => (prev === folderId ? null : prev));
      setDesktopItems((prev) => removeDesktopFolder(prev, folderId, maxGridRows));
    },
    [maxGridRows]
  );

  const sortDesktop = useCallback(
    (mode: DesktopSortMode) => {
      setDesktopItems((prev) =>
        sortDesktopItemsList(prev, mode, repository.getDesktopApps(), maxGridRows)
      );
    },
    [maxGridRows, repository]
  );

  const clearSavedWindowLayout = useCallback(() => {
    setSavedGeometry({});
    clearSavedWindowGeometry();
  }, []);

  const resetDesktopLayout = useCallback(() => {
    setOpenFolderId(null);
    setRenamingItemId(null);
    const defaults = createDefaultDesktopItems(repository.getDesktopApps(), maxGridRows);
    setDesktopItems(defaults);
    try {
      window.localStorage.removeItem(DESKTOP_ITEMS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, [maxGridRows, repository]);

  const resetAllPreferences = useCallback(() => {
    const defaults = createDefaultPreferences(repository.getAllDesktopApps());
    setPreferences(defaults);
    clearSavedWindowLayout();
    resetDesktopLayout();
    try {
      window.localStorage.removeItem(PREFS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, [repository, resetDesktopLayout, clearSavedWindowLayout]);

  const openWindowList = (Object.values(state.windows) as OSWindowState[]).filter(
    (w) => w && w.isOpen
  );

  return (
    <WindowManagerContext.Provider
      value={{
        windows: state.windows,
        openWindowList,
        focusedWindowId: state.focusedWindowId,
        recentAppIds: state.recentAppIds,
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
        clearSavedWindowLayout,
        resetDesktopLayout,
        resetAllPreferences,
      }}
    >
      {children}
    </WindowManagerContext.Provider>
  );
};

export function useWindowManager(): WindowManagerContextValue {
  const ctx = useContext(WindowManagerContext);
  if (!ctx) {
    throw new Error('useWindowManager must be used within a WindowManagerProvider');
  }
  return ctx;
}
