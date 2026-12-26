import { DesktopAppConfigRecord } from '../cms/schema';
import { OSAppId, OSWindowLaunchBehavior, OSWindowState } from './types';

export const TASKBAR_HEIGHT = 56;
export const MIN_WINDOW_WIDTH = 420;
export const MIN_WINDOW_HEIGHT = 320;
/** Right-hand lane used by DesktopWidgets (w-[290px] + right-6 margin + breathing room). */
export const WIDGET_LANE_WIDTH = 330;
/** Widgets are hidden below Tailwind's `lg` breakpoint. */
const WIDGET_BREAKPOINT = 1024;
const DESKTOP_ICON_LANE = 240;

export interface WindowManagerState {
  windows: Partial<Record<OSAppId, OSWindowState>>;
  focusedWindowId: OSAppId | null;
  recentAppIds: OSAppId[];
}

export type WindowManagerAction =
  | {
      type: 'OPEN_APP';
      appId: OSAppId;
      config: DesktopAppConfigRecord;
      viewport: { width: number; height: number };
      launchBehavior?: OSWindowLaunchBehavior;
      savedGeometry?: {
        position: { x: number; y: number };
        size: { width: number; height: number };
        isMaximized?: boolean;
      };
    }
  | { type: 'FOCUS_WINDOW'; appId: OSAppId }
  | { type: 'CLOSE_WINDOW'; appId: OSAppId }
  | { type: 'MINIMIZE_WINDOW'; appId: OSAppId }
  | { type: 'TOGGLE_MAXIMIZE'; appId: OSAppId }
  | { type: 'MINIMIZE_ALL' }
  | { type: 'UPDATE_POSITION'; appId: OSAppId; position: { x: number; y: number } }
  | { type: 'UPDATE_SIZE'; appId: OSAppId; size: { width: number; height: number } };

/**
 * Re-packs open windows' zIndex values starting from 10 to prevent unbounded
 * zIndex drift while preserving exact relative stacking order.
 */
function normalizeStackOrder(
  windows: Partial<Record<OSAppId, OSWindowState>>,
  topAppId?: OSAppId
): Partial<Record<OSAppId, OSWindowState>> {
  const entries = (Object.values(windows) as OSWindowState[])
    .filter((w) => Boolean(w && w.isOpen))
    .sort((a, b) => a.zIndex - b.zIndex);

  const next: Partial<Record<OSAppId, OSWindowState>> = {};
  let z = 10;

  for (const win of entries) {
    if (win.id === topAppId) continue;
    next[win.id] = { ...win, zIndex: z++ };
  }

  if (topAppId && windows[topAppId]) {
    next[topAppId] = { ...windows[topAppId]!, zIndex: z };
  }

  return next;
}

function findNextVisibleFocus(
  windows: Partial<Record<OSAppId, OSWindowState>>,
  excludeId?: OSAppId
): OSAppId | null {
  const visible = (Object.values(windows) as OSWindowState[])
    .filter((w) => w && w.isOpen && !w.isMinimized && w.id !== excludeId)
    .sort((a, b) => b.zIndex - a.zIndex);
  return visible[0]?.id ?? null;
}

export function createInitialWindowManagerState(
  configs: DesktopAppConfigRecord[],
  viewport: { width: number; height: number }
): WindowManagerState {
  const profileCfg = configs.find((c) => c.appId === 'profile');
  const softwareCfg = configs.find((c) => c.appId === 'software-lab');
  const windows: Partial<Record<OSAppId, OSWindowState>> = {};

  if (profileCfg) {
    // On desktop-width screens, keep the first window out of the widget lane (shrinking it if needed).
    const rightBound =
      viewport.width >= WIDGET_BREAKPOINT ? viewport.width - WIDGET_LANE_WIDTH : viewport.width - 36;
    const profileWidth = Math.max(
      MIN_WINDOW_WIDTH,
      Math.min(profileCfg.defaultSize.width, rightBound - DESKTOP_ICON_LANE)
    );
    const safeX = Math.max(
      DESKTOP_ICON_LANE,
      Math.min(profileCfg.defaultPositionOffset.x, rightBound - profileWidth)
    );
    const safeY = Math.max(
      18,
      Math.min(
        profileCfg.defaultPositionOffset.y,
        viewport.height - profileCfg.defaultSize.height - TASKBAR_HEIGHT - 20
      )
    );
    windows.profile = {
      id: 'profile',
      isOpen: true,
      isMinimized: false,
      isMaximized: false,
      zIndex: 11,
      position: { x: safeX, y: safeY },
      size: { ...profileCfg.defaultSize, width: profileWidth },
    };
  }

  if (softwareCfg) {
    windows['software-lab'] = {
      id: 'software-lab',
      isOpen: true,
      isMinimized: true,
      isMaximized: false,
      zIndex: 10,
      position: { ...softwareCfg.defaultPositionOffset },
      size: { ...softwareCfg.defaultSize },
    };
  }

  return {
    windows,
    focusedWindowId: profileCfg ? 'profile' : null,
    recentAppIds: ['profile', 'projects'],
  };
}

export function windowManagerReducer(
  state: WindowManagerState,
  action: WindowManagerAction
): WindowManagerState {
  switch (action.type) {
    case 'OPEN_APP': {
      const { appId, config, viewport, launchBehavior = 'cascade', savedGeometry } = action;
      const existing = state.windows[appId];
      const nextRecent = [
        appId,
        ...state.recentAppIds.filter((item) => item !== appId),
      ].slice(0, 6);

      if (existing && existing.isOpen) {
        const updated = {
          ...state.windows,
          [appId]: { ...existing, isMinimized: false },
        };
        return {
          windows: normalizeStackOrder(updated, appId),
          focusedWindowId: appId,
          recentAppIds: nextRecent,
        };
      }

      // Compute slight cascade offset if multiple visible windows exist
      const openVisibleCount = (Object.values(state.windows) as OSWindowState[]).filter(
        (w) => w && w.isOpen && !w.isMinimized
      ).length;
      const cascade = (openVisibleCount % 5) * 24;

      const baseSize = savedGeometry?.size ?? config.defaultSize;
      const width = Math.min(baseSize.width, Math.max(MIN_WINDOW_WIDTH, viewport.width - 48));
      const height = Math.min(
        baseSize.height,
        Math.max(MIN_WINDOW_HEIGHT, viewport.height - TASKBAR_HEIGHT - 36)
      );

      const maxX = Math.max(16, viewport.width - width - 24);
      const maxY = Math.max(12, viewport.height - height - TASKBAR_HEIGHT - 16);

      let rawX = config.defaultPositionOffset.x + cascade;
      let rawY = config.defaultPositionOffset.y + cascade;
      if (savedGeometry?.position) {
        rawX = savedGeometry.position.x;
        rawY = savedGeometry.position.y;
      } else if (launchBehavior === 'centered') {
        rawX = Math.round((viewport.width - width) / 2) + (openVisibleCount % 3) * 14;
        rawY = Math.round((viewport.height - TASKBAR_HEIGHT - height) / 2) + (openVisibleCount % 3) * 14;
      }

      const safeX = Math.max(16, Math.min(rawX, maxX));
      const safeY = Math.max(12, Math.min(rawY, maxY));

      const updated: Partial<Record<OSAppId, OSWindowState>> = {
        ...state.windows,
        [appId]: {
          id: appId,
          isOpen: true,
          isMinimized: false,
          isMaximized: savedGeometry?.isMaximized ?? launchBehavior === 'maximized',
          zIndex: 999,
          position: { x: safeX, y: safeY },
          size: { width, height },
        },
      };

      return {
        windows: normalizeStackOrder(updated, appId),
        focusedWindowId: appId,
        recentAppIds: nextRecent,
      };
    }

    case 'FOCUS_WINDOW': {
      const target = state.windows[action.appId];
      if (!target || !target.isOpen) return state;
      const updated = {
        ...state.windows,
        [action.appId]: { ...target, isMinimized: false },
      };
      return {
        ...state,
        windows: normalizeStackOrder(updated, action.appId),
        focusedWindowId: action.appId,
      };
    }

    case 'CLOSE_WINDOW': {
      if (!state.windows[action.appId]) return state;
      const updated = { ...state.windows };
      delete updated[action.appId];
      const nextFocus =
        state.focusedWindowId === action.appId
          ? findNextVisibleFocus(updated)
          : state.focusedWindowId;
      return {
        ...state,
        windows: normalizeStackOrder(updated),
        focusedWindowId: nextFocus,
      };
    }

    case 'MINIMIZE_WINDOW': {
      const target = state.windows[action.appId];
      if (!target || !target.isOpen) return state;
      const updated = {
        ...state.windows,
        [action.appId]: { ...target, isMinimized: true },
      };
      const nextFocus =
        state.focusedWindowId === action.appId
          ? findNextVisibleFocus(updated, action.appId)
          : state.focusedWindowId;
      return {
        ...state,
        windows: updated,
        focusedWindowId: nextFocus,
      };
    }

    case 'TOGGLE_MAXIMIZE': {
      const target = state.windows[action.appId];
      if (!target || !target.isOpen) return state;
      const updated = {
        ...state.windows,
        [action.appId]: {
          ...target,
          isMaximized: !target.isMaximized,
          isMinimized: false,
        },
      };
      return {
        ...state,
        windows: normalizeStackOrder(updated, action.appId),
        focusedWindowId: action.appId,
      };
    }

    case 'MINIMIZE_ALL': {
      const updated: Partial<Record<OSAppId, OSWindowState>> = {};
      (Object.keys(state.windows) as OSAppId[]).forEach((id) => {
        const w = state.windows[id];
        if (w) updated[id] = { ...w, isMinimized: true };
      });
      return {
        ...state,
        windows: updated,
        focusedWindowId: null,
      };
    }

    case 'UPDATE_POSITION': {
      const target = state.windows[action.appId];
      if (!target || target.isMaximized) return state;
      return {
        ...state,
        windows: {
          ...state.windows,
          [action.appId]: { ...target, position: action.position },
        },
      };
    }

    case 'UPDATE_SIZE': {
      const target = state.windows[action.appId];
      if (!target || target.isMaximized) return state;
      return {
        ...state,
        windows: {
          ...state.windows,
          [action.appId]: {
            ...target,
            size: {
              width: Math.max(MIN_WINDOW_WIDTH, action.size.width),
              height: Math.max(MIN_WINDOW_HEIGHT, action.size.height),
            },
          },
        },
      };
    }

    default:
      return state;
  }
}
