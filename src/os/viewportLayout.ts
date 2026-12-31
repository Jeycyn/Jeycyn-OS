export type DesktopWidgetLayoutMode =
  | 'mobile'
  | 'tablet-dock'
  | 'landscape-shelf'
  | 'rail';

export interface ViewportCapabilities {
  width: number;
  hoverNone: boolean;
  pointerCoarse: boolean;
}

export const TABLET_DOCK_MIN_WIDTH = 768;
export const TABLET_DOCK_MAX_WIDTH = 1023;
export const LANDSCAPE_SHELF_MIN_WIDTH = 1024;
export const LANDSCAPE_SHELF_ALWAYS_MAX_WIDTH = 1099;
export const LANDSCAPE_SHELF_TOUCH_MAX_WIDTH = 1366;

export const HOVER_NONE_MEDIA_QUERY = '(hover: none)';
export const POINTER_COARSE_MEDIA_QUERY = '(pointer: coarse)';

/**
 * Resolves the responsive desktop/widget layout mode using the hybrid condition:
 * - mobile: width < 768px
 * - tablet-dock (portrait tablet): width 768px-1023px
 * - landscape-shelf:
 *     1. width 1024px-1366px AND (hover: none) AND (pointer: coarse)
 *     2. OR width 1024px-1099px regardless of pointer type
 * - rail (conventional desktop): everything else (>= 1100px non-touch, or >= 1367px)
 */
export function resolveDesktopLayoutMode({
  width,
  hoverNone,
  pointerCoarse,
}: ViewportCapabilities): DesktopWidgetLayoutMode {
  if (width < TABLET_DOCK_MIN_WIDTH) {
    return 'mobile';
  }
  if (width <= TABLET_DOCK_MAX_WIDTH) {
    return 'tablet-dock';
  }
  if (width <= LANDSCAPE_SHELF_ALWAYS_MAX_WIDTH) {
    return 'landscape-shelf';
  }
  if (width <= LANDSCAPE_SHELF_TOUCH_MAX_WIDTH && hoverNone && pointerCoarse) {
    return 'landscape-shelf';
  }
  return 'rail';
}

export function readViewportCapabilities(win?: {
  innerWidth: number;
  matchMedia?: (query: string) => Pick<MediaQueryList, 'matches'>;
}): ViewportCapabilities {
  if (!win) {
    return {
      width: 1280,
      hoverNone: false,
      pointerCoarse: false,
    };
  }

  const match = typeof win.matchMedia === 'function' ? win.matchMedia.bind(win) : null;
  return {
    width: win.innerWidth,
    hoverNone: match ? Boolean(match(HOVER_NONE_MEDIA_QUERY).matches) : false,
    pointerCoarse: match ? Boolean(match(POINTER_COARSE_MEDIA_QUERY).matches) : false,
  };
}

export function subscribeViewportLayoutMode(
  onChange: (mode: DesktopWidgetLayoutMode) => void,
  win?: {
    innerWidth: number;
    addEventListener: (type: 'resize', listener: () => void) => void;
    removeEventListener: (type: 'resize', listener: () => void) => void;
    matchMedia?: (query: string) => MediaQueryList;
  }
): () => void {
  const target = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!target) {
    return () => {};
  }

  const emit = () => {
    onChange(resolveDesktopLayoutMode(readViewportCapabilities(target)));
  };

  target.addEventListener('resize', emit);

  const mediaQueries: MediaQueryList[] = [];
  if (typeof target.matchMedia === 'function') {
    mediaQueries.push(
      target.matchMedia(HOVER_NONE_MEDIA_QUERY),
      target.matchMedia(POINTER_COARSE_MEDIA_QUERY)
    );
  }

  const cleanups: Array<() => void> = [
    () => target.removeEventListener('resize', emit),
  ];

  for (const mq of mediaQueries) {
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', emit);
      cleanups.push(() => mq.removeEventListener('change', emit));
    } else if (typeof mq.addListener === 'function') {
      mq.addListener(emit);
      cleanups.push(() => mq.removeListener(emit));
    }
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}
