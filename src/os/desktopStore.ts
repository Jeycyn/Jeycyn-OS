import { DesktopAppConfigRecord } from '../cms/schema';
import {
  DesktopFolderItem,
  DesktopIconSize,
  DesktopItem,
  DesktopShortcutItem,
  DesktopSortMode,
  OSAppId,
  OSPreferences,
} from './types';

export const PREFS_STORAGE_KEY = 'jeycyn_os_prefs_v2';
export const DESKTOP_ITEMS_STORAGE_KEY = 'jeycyn_os_desktop_items_v2';
export const WINDOW_GEOMETRY_STORAGE_KEY = 'jeycyn_os_window_geom_v1';

export type SavedWindowGeometryMap = Partial<
  Record<
    OSAppId,
    {
      position: { x: number; y: number };
      size: { width: number; height: number };
      isMaximized?: boolean;
    }
  >
>;

export const DESKTOP_GRID_PADDING = { x: 24, y: 20 };

export function getGridCellMetrics(iconSize: DesktopIconSize): {
  cellWidth: number;
  cellHeight: number;
  gap: number;
} {
  switch (iconSize) {
    case 'small':
      return { cellWidth: 86, cellHeight: 90, gap: 8 };
    case 'large':
      return { cellWidth: 114, cellHeight: 118, gap: 12 };
    case 'medium':
    default:
      return { cellWidth: 98, cellHeight: 102, gap: 10 };
  }
}

export function getMaxGridRows(
  viewportHeight: number,
  iconSize: DesktopIconSize,
  taskbarHeight: number
): number {
  const { cellHeight, gap } = getGridCellMetrics(iconSize);
  const usable = Math.max(240, viewportHeight - taskbarHeight - DESKTOP_GRID_PADDING.y * 2);
  return Math.max(3, Math.floor((usable + gap) / (cellHeight + gap)));
}

export function createDefaultPreferences(
  appConfigs: DesktopAppConfigRecord[]
): OSPreferences {
  return {
    themeMode: 'ice-light',
    accentColor: 'electric-blue',
    interfaceDensity: 'comfortable',
    ambientWallpaperMotion: true,
    elevatedGlassSurfaces: true,
    wallpaperId: 'silver-waves',
    showDesktopIcons: true,
    showDesktopGridGuides: false,
    singleClickToOpen: true,
    iconSize: 'medium',
    iconArrangement: 'snap-grid',
    widgets: {
      clockDate: true,
      eventsAchievements: true,
      quickLauncher: true,
    },
    taskbarPosition: 'bottom',
    taskbarShowSearch: true,
    taskbarShowClockSeconds: false,
    taskbarCompact: false,
    taskbarShowRunningLabels: false,
    startMenuShowRecent: true,
    pinnedToTaskbarIds: appConfigs.filter((c) => c.pinnedToTaskbar).map((c) => c.appId),
    pinnedToStartIds: appConfigs.filter((c) => c.pinnedToStart).map((c) => c.appId),
    windowAnimations: true,
    rememberWindowPositions: true,
    defaultWindowBehavior: 'cascade',
    notificationsEnabled: true,
    notifyCategories: {
      system: true,
      content: true,
      contact: true,
    },
    persistNotificationHistory: true,
    saveSearchHistory: true,
    searchMaxResultsPerGroup: 5,
    reducedMotion: false,
    highContrast: false,
    textScale: 'standard',
    keyboardFocusOutlines: true,
  };
}

export function loadPreferences(appConfigs: DesktopAppConfigRecord[]): OSPreferences {
  const defaults = createDefaultPreferences(appConfigs);
  if (typeof window === 'undefined') return defaults;

  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<OSPreferences>;
    const parsedWidgets =
      parsed.widgets && typeof parsed.widgets === 'object'
        ? (parsed.widgets as unknown as Record<string, unknown>)
        : {};
    return {
      ...defaults,
      ...parsed,
      interfaceDensity:
        parsed.interfaceDensity === 'compact' || parsed.interfaceDensity === 'comfortable'
          ? parsed.interfaceDensity
          : defaults.interfaceDensity,
      widgets: {
        clockDate:
          typeof parsedWidgets.clockDate === 'boolean'
            ? parsedWidgets.clockDate
            : defaults.widgets.clockDate,
        eventsAchievements:
          typeof parsedWidgets.eventsAchievements === 'boolean'
            ? parsedWidgets.eventsAchievements
            : defaults.widgets.eventsAchievements,
        quickLauncher:
          typeof parsedWidgets.quickLauncher === 'boolean'
            ? parsedWidgets.quickLauncher
            : defaults.widgets.quickLauncher,
      },
      notifyCategories: {
        ...defaults.notifyCategories,
        ...(parsed.notifyCategories ?? {}),
      },
      pinnedToTaskbarIds: Array.isArray(parsed.pinnedToTaskbarIds)
        ? parsed.pinnedToTaskbarIds
        : defaults.pinnedToTaskbarIds,
      pinnedToStartIds: Array.isArray(parsed.pinnedToStartIds)
        ? parsed.pinnedToStartIds
        : defaults.pinnedToStartIds,
      searchMaxResultsPerGroup:
        typeof parsed.searchMaxResultsPerGroup === 'number' &&
        parsed.searchMaxResultsPerGroup >= 2 &&
        parsed.searchMaxResultsPerGroup <= 12
          ? parsed.searchMaxResultsPerGroup
          : defaults.searchMaxResultsPerGroup,
    };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs: OSPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-browsing failures
  }
}

export function loadSavedWindowGeometry(): SavedWindowGeometryMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(WINDOW_GEOMETRY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedWindowGeometryMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveWindowGeometry(map: SavedWindowGeometryMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WINDOW_GEOMETRY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota failures
  }
}

export function clearSavedWindowGeometry(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WINDOW_GEOMETRY_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}

export function createDefaultDesktopItems(
  appConfigs: DesktopAppConfigRecord[],
  maxRows = 5
): DesktopItem[] {
  const desktopConfigs = appConfigs
    .filter((c) => c.showOnDesktop)
    .sort((a, b) => a.order - b.order);

  return desktopConfigs.map((cfg, idx) => ({
    id: `shortcut-${cfg.appId}`,
    kind: 'shortcut',
    appId: cfg.appId,
    label: cfg.shortLabel,
    col: Math.floor(idx / maxRows),
    row: idx % maxRows,
    folderId: null,
    order: cfg.order,
  }));
}

/**
 * Keeps saved desktop icons in step with the apps visitors can currently open: icons for apps that
 * are no longer available are removed, and icons for newly available apps (for example a lab that
 * just got its first published project) are added in the next free cell. Returns the same array
 * when nothing changed so it is safe to call from effects.
 */
export function reconcileDesktopItems(
  items: DesktopItem[],
  appConfigs: DesktopAppConfigRecord[],
  maxRows = 5
): DesktopItem[] {
  const availableIds = new Set(appConfigs.map((c) => c.appId));
  let next = items.filter((i) => i.kind !== 'shortcut' || availableIds.has(i.appId));
  let changed = next.length !== items.length;

  const existingAppIds = new Set(
    next.filter((i): i is DesktopShortcutItem => i.kind === 'shortcut').map((i) => i.appId)
  );
  for (const def of createDefaultDesktopItems(appConfigs, maxRows)) {
    if (def.kind === 'shortcut' && !existingAppIds.has(def.appId)) {
      const free = findNextFreeCell(next, maxRows);
      next = [...next, { ...def, col: free.col, row: free.row }];
      changed = true;
    }
  }
  return changed ? next : items;
}

export function loadDesktopItems(
  appConfigs: DesktopAppConfigRecord[],
  maxRows = 5
): DesktopItem[] {
  const defaults = createDefaultDesktopItems(appConfigs, maxRows);
  if (typeof window === 'undefined') return defaults;

  try {
    const raw = window.localStorage.getItem(DESKTOP_ITEMS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as DesktopItem[];
    if (!Array.isArray(parsed) || parsed.length === 0) return defaults;

    return reconcileDesktopItems(parsed, appConfigs, maxRows);
  } catch {
    return defaults;
  }
}

export function saveDesktopItems(items: DesktopItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DESKTOP_ITEMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

function isTopLevel(item: DesktopItem): boolean {
  return item.kind === 'folder' || item.folderId === null;
}

export function findNextFreeCell(
  items: DesktopItem[],
  maxRows: number
): { col: number; row: number } {
  const occupied = new Set(
    items.filter(isTopLevel).map((item) => `${item.col}:${item.row}`)
  );
  for (let col = 0; col < 24; col++) {
    for (let row = 0; row < maxRows; row++) {
      if (!occupied.has(`${col}:${row}`)) {
        return { col, row };
      }
    }
  }
  return { col: 0, row: 0 };
}

export function autoArrangeDesktopItems(
  items: DesktopItem[],
  maxRows: number
): DesktopItem[] {
  const topLevel = items
    .filter(isTopLevel)
    .sort((a, b) => a.col - b.col || a.row - b.row || a.order - b.order);

  const arrangedTop = new Map<string, { col: number; row: number }>();
  topLevel.forEach((item, idx) => {
    arrangedTop.set(item.id, {
      col: Math.floor(idx / maxRows),
      row: idx % maxRows,
    });
  });

  return items.map((item) => {
    const pos = arrangedTop.get(item.id);
    return pos ? { ...item, col: pos.col, row: pos.row } : item;
  });
}

export function sortDesktopItemsList(
  items: DesktopItem[],
  mode: DesktopSortMode,
  appConfigs: DesktopAppConfigRecord[],
  maxRows: number
): DesktopItem[] {
  const configMap = new Map<OSAppId, DesktopAppConfigRecord>(
    appConfigs.map((c) => [c.appId, c])
  );

  const topLevel = items.filter(isTopLevel).slice();
  topLevel.sort((a, b) => {
    // Keep folders grouped ahead when sorting by category or name
    if (mode === 'name') {
      return a.label.localeCompare(b.label);
    }
    if (mode === 'category') {
      const catA = a.kind === 'folder' ? '00-folder' : configMap.get(a.appId)?.category ?? 'zz';
      const catB = b.kind === 'folder' ? '00-folder' : configMap.get(b.appId)?.category ?? 'zz';
      const cmp = catA.localeCompare(catB);
      return cmp !== 0 ? cmp : a.label.localeCompare(b.label);
    }
    // default order
    const ordA = a.kind === 'folder' ? 100 + a.order : configMap.get(a.appId)?.order ?? a.order;
    const ordB = b.kind === 'folder' ? 100 + b.order : configMap.get(b.appId)?.order ?? b.order;
    return ordA - ordB;
  });

  const posMap = new Map<string, { col: number; row: number }>();
  topLevel.forEach((item, idx) => {
    posMap.set(item.id, {
      col: Math.floor(idx / maxRows),
      row: idx % maxRows,
    });
  });

  return items.map((item) => {
    const pos = posMap.get(item.id);
    return pos ? { ...item, col: pos.col, row: pos.row } : item;
  });
}

export function moveDesktopItemToCell(
  items: DesktopItem[],
  itemId: string,
  targetCol: number,
  targetRow: number,
  maxRows: number,
  autoArrange: boolean
): DesktopItem[] {
  const clampedCol = Math.max(0, targetCol);
  const clampedRow = Math.max(0, Math.min(maxRows - 1, targetRow));

  const moving = items.find((i) => i.id === itemId);
  if (!moving) return items;

  const occupant = items.find(
    (i) => i.id !== itemId && isTopLevel(i) && i.col === clampedCol && i.row === clampedRow
  );

  let nextItems: DesktopItem[];

  if (occupant && moving.kind === 'shortcut' && occupant.kind === 'folder') {
    // Drop shortcut directly into folder
    nextItems = items.map((i) =>
      i.id === moving.id ? { ...i, folderId: occupant.id } : i
    );
  } else if (occupant) {
    // Swap positions cleanly with occupant
    nextItems = items.map((i) => {
      if (i.id === moving.id) {
        return i.kind === 'shortcut'
          ? { ...i, folderId: null, col: clampedCol, row: clampedRow }
          : { ...i, col: clampedCol, row: clampedRow };
      }
      if (i.id === occupant.id) {
        return { ...i, col: moving.col, row: moving.row };
      }
      return i;
    });
  } else {
    nextItems = items.map((i) => {
      if (i.id !== moving.id) return i;
      return i.kind === 'shortcut'
        ? { ...i, folderId: null, col: clampedCol, row: clampedRow }
        : { ...i, col: clampedCol, row: clampedRow };
    });
  }

  return autoArrange ? autoArrangeDesktopItems(nextItems, maxRows) : nextItems;
}

export function createDesktopFolder(
  items: DesktopItem[],
  label: string,
  preferredCell: { col: number; row: number } | null,
  maxRows: number
): { nextItems: DesktopItem[]; folder: DesktopFolderItem } {
  const occupied = new Set(
    items.filter(isTopLevel).map((i) => `${i.col}:${i.row}`)
  );

  let cell = preferredCell
    ? {
        col: Math.max(0, preferredCell.col),
        row: Math.max(0, Math.min(maxRows - 1, preferredCell.row)),
      }
    : findNextFreeCell(items, maxRows);

  if (occupied.has(`${cell.col}:${cell.row}`)) {
    cell = findNextFreeCell(items, maxRows);
  }

  const existingFolders = items.filter((i) => i.kind === 'folder').length;
  const folder: DesktopFolderItem = {
    id: `folder-${Date.now()}`,
    kind: 'folder',
    label: label.trim() || `Workspace Folder ${existingFolders + 1}`,
    col: cell.col,
    row: cell.row,
    order: 200 + existingFolders,
  };

  return {
    nextItems: [...items, folder],
    folder,
  };
}

export function moveShortcutIntoFolder(
  items: DesktopItem[],
  shortcutId: string,
  folderId: string | null,
  maxRows: number
): DesktopItem[] {
  const target = items.find((i) => i.id === shortcutId);
  if (!target || target.kind !== 'shortcut') return items;

  if (folderId === null) {
    const free = findNextFreeCell(items, maxRows);
    return items.map((i) =>
      i.id === shortcutId
        ? { ...i, folderId: null, col: free.col, row: free.row }
        : i
    );
  }

  return items.map((i) =>
    i.id === shortcutId ? { ...i, folderId } : i
  );
}

export function removeDesktopFolder(
  items: DesktopItem[],
  folderId: string,
  maxRows: number
): DesktopItem[] {
  let working = items.filter((i) => i.id !== folderId);
  const orphaned = working.filter(
    (i): i is DesktopShortcutItem => i.kind === 'shortcut' && i.folderId === folderId
  );

  for (const shortcut of orphaned) {
    const free = findNextFreeCell(working, maxRows);
    working = working.map((i) =>
      i.id === shortcut.id
        ? { ...i, folderId: null, col: free.col, row: free.row }
        : i
    );
  }
  return working;
}
