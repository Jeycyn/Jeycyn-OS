import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  HOVER_NONE_MEDIA_QUERY,
  POINTER_COARSE_MEDIA_QUERY,
  readViewportCapabilities,
  resolveDesktopLayoutMode,
  subscribeViewportLayoutMode,
  type DesktopWidgetLayoutMode,
} from '../src/os/viewportLayout.ts';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

test('resolveDesktopLayoutMode enforces mobile, portrait tablet, hybrid landscape shelf, and desktop rail rules', () => {
  const cases: Array<{
    label: string;
    width: number;
    hoverNone: boolean;
    pointerCoarse: boolean;
    expected: DesktopWidgetLayoutMode;
  }> = [
    // Mobile (< 768px)
    { label: 'phone portrait 390 touch', width: 390, hoverNone: true, pointerCoarse: true, expected: 'mobile' },
    { label: 'narrow 767 fine', width: 767, hoverNone: false, pointerCoarse: false, expected: 'mobile' },

    // Portrait tablet (768px - 1023px)
    { label: 'portrait tablet 768 touch', width: 768, hoverNone: true, pointerCoarse: true, expected: 'tablet-dock' },
    { label: 'portrait tablet 820 fine', width: 820, hoverNone: false, pointerCoarse: false, expected: 'tablet-dock' },
    { label: 'portrait tablet upper bound 1023 touch', width: 1023, hoverNone: true, pointerCoarse: true, expected: 'tablet-dock' },
    { label: 'portrait tablet upper bound 1023 fine', width: 1023, hoverNone: false, pointerCoarse: false, expected: 'tablet-dock' },

    // Hybrid rule 2: 1024px - 1099px regardless of pointer/hover type
    { label: '1024 fine pointer -> landscape-shelf', width: 1024, hoverNone: false, pointerCoarse: false, expected: 'landscape-shelf' },
    { label: '1024 touch pointer -> landscape-shelf', width: 1024, hoverNone: true, pointerCoarse: true, expected: 'landscape-shelf' },
    { label: '1024 mixed hover:none + fine -> landscape-shelf', width: 1024, hoverNone: true, pointerCoarse: false, expected: 'landscape-shelf' },
    { label: '1099 fine pointer -> landscape-shelf', width: 1099, hoverNone: false, pointerCoarse: false, expected: 'landscape-shelf' },
    { label: '1099 mixed hover:hover + coarse -> landscape-shelf', width: 1099, hoverNone: false, pointerCoarse: true, expected: 'landscape-shelf' },

    // Hybrid rule 1: 1100px - 1366px ONLY when (hover: none) AND (pointer: coarse)
    { label: '1100 fine pointer -> rail', width: 1100, hoverNone: false, pointerCoarse: false, expected: 'rail' },
    { label: '1100 hover:none only -> rail', width: 1100, hoverNone: true, pointerCoarse: false, expected: 'rail' },
    { label: '1100 pointer:coarse only -> rail', width: 1100, hoverNone: false, pointerCoarse: true, expected: 'rail' },
    { label: '1100 hover:none + coarse -> landscape-shelf', width: 1100, hoverNone: true, pointerCoarse: true, expected: 'landscape-shelf' },
    { label: '1180 iPad Air landscape touch -> landscape-shelf', width: 1180, hoverNone: true, pointerCoarse: true, expected: 'landscape-shelf' },
    { label: '1280 laptop fine -> rail', width: 1280, hoverNone: false, pointerCoarse: false, expected: 'rail' },
    { label: '1280 tablet touch -> landscape-shelf', width: 1280, hoverNone: true, pointerCoarse: true, expected: 'landscape-shelf' },
    { label: '1366 laptop fine -> rail', width: 1366, hoverNone: false, pointerCoarse: false, expected: 'rail' },
    { label: '1366 iPad Pro touch -> landscape-shelf', width: 1366, hoverNone: true, pointerCoarse: true, expected: 'landscape-shelf' },

    // Conventional desktop (>= 1367px)
    { label: '1367 touch -> rail', width: 1367, hoverNone: true, pointerCoarse: true, expected: 'rail' },
    { label: '1440 fine -> rail', width: 1440, hoverNone: false, pointerCoarse: false, expected: 'rail' },
  ];

  for (const c of cases) {
    assert.equal(
      resolveDesktopLayoutMode({
        width: c.width,
        hoverNone: c.hoverNone,
        pointerCoarse: c.pointerCoarse,
      }),
      c.expected,
      c.label
    );
  }
});

test('subscribeViewportLayoutMode reacts to resize and hover/pointer media query changes and cleans up listeners', () => {
  const resizeListeners = new Set<() => void>();
  const mqState = new Map<string, boolean>([
    [HOVER_NONE_MEDIA_QUERY, true],
    [POINTER_COARSE_MEDIA_QUERY, true],
  ]);
  const mqListeners = new Map<string, Set<() => void>>([
    [HOVER_NONE_MEDIA_QUERY, new Set()],
    [POINTER_COARSE_MEDIA_QUERY, new Set()],
  ]);

  const fakeWin = {
    innerWidth: 1280,
    addEventListener(type: 'resize', listener: () => void) {
      if (type === 'resize') resizeListeners.add(listener);
    },
    removeEventListener(type: 'resize', listener: () => void) {
      if (type === 'resize') resizeListeners.delete(listener);
    },
    matchMedia(query: string) {
      const set = mqListeners.get(query)!;
      return {
        get matches() {
          return Boolean(mqState.get(query));
        },
        media: query,
        addEventListener(_type: string, listener: () => void) {
          set.add(listener);
        },
        removeEventListener(_type: string, listener: () => void) {
          set.delete(listener);
        },
      } as unknown as MediaQueryList;
    },
  };

  assert.deepEqual(readViewportCapabilities(fakeWin), {
    width: 1280,
    hoverNone: true,
    pointerCoarse: true,
  });

  const observed: DesktopWidgetLayoutMode[] = [];
  const unsubscribe = subscribeViewportLayoutMode((mode) => observed.push(mode), fakeWin);

  // Connecting a mouse/trackpad switches hover:none & pointer:coarse to false at 1280px -> rail
  mqState.set(HOVER_NONE_MEDIA_QUERY, false);
  for (const fn of mqListeners.get(HOVER_NONE_MEDIA_QUERY)!) fn();
  assert.equal(observed.at(-1), 'rail');

  // Re-enabling touch capabilities switches 1280px back -> landscape-shelf
  mqState.set(HOVER_NONE_MEDIA_QUERY, true);
  mqState.set(POINTER_COARSE_MEDIA_QUERY, true);
  for (const fn of mqListeners.get(POINTER_COARSE_MEDIA_QUERY)!) fn();
  assert.equal(observed.at(-1), 'landscape-shelf');

  // Resizing wider than 1366px even on touch -> rail
  fakeWin.innerWidth = 1400;
  for (const fn of resizeListeners) fn();
  assert.equal(observed.at(-1), 'rail');

  // Resizing into portrait tablet -> tablet-dock
  fakeWin.innerWidth = 900;
  for (const fn of resizeListeners) fn();
  assert.equal(observed.at(-1), 'tablet-dock');

  // Resizing into mobile -> mobile
  fakeWin.innerWidth = 390;
  for (const fn of resizeListeners) fn();
  assert.equal(observed.at(-1), 'mobile');

  // Cleanup removes all listeners
  unsubscribe();
  assert.equal(resizeListeners.size, 0);
  assert.equal(mqListeners.get(HOVER_NONE_MEDIA_QUERY)!.size, 0);
  assert.equal(mqListeners.get(POINTER_COARSE_MEDIA_QUERY)!.size, 0);
});

test('App.tsx uses hybrid viewport layout mode, mounts one DesktopWidgets instance, and removes 314px gutter in landscape shelf', () => {
  const app = readText('src/App.tsx');

  assert.match(app, /resolveDesktopLayoutMode\(readViewportCapabilities\(window\)\)/);
  assert.match(app, /subscribeViewportLayoutMode\(setLayoutMode\)/);
  assert.match(app, /const isDockedWidgetLayout =\s*layoutMode === 'tablet-dock' \|\| layoutMode === 'landscape-shelf'/);

  // Single DesktopWidgets instance toggled strictly by isDockedWidgetLayout
  assert.match(
    app,
    /tabletWidgetDock=\{\s*isDockedWidgetLayout \? \(\s*<DesktopWidgets\s+variant=\{layoutMode\}/
  );
  assert.match(
    app,
    /\{!isDockedWidgetLayout && \(\s*<DesktopWidgets\s+variant="rail"/
  );

  // Right gutter only active when rail layout is mounted
  assert.match(app, /anyWidgetsVisible && layoutMode === 'rail' \? 'lg:pr-\[314px\]' : ''/);
});

test('DesktopWidgets supports landscape-shelf, tablet-dock, and rail reusing all widgets and preference keys', () => {
  const widgets = readText('src/components/os/DesktopWidgets.tsx');

  assert.match(widgets, /export type DesktopWidgetsVariant = 'rail' \| 'tablet-dock' \| 'landscape-shelf'/);
  assert.match(widgets, /variant = 'rail'/);
  assert.match(widgets, /data-widget-layout="landscape-shelf"/);
  assert.match(widgets, /data-widget-layout="tablet-dock"/);
  assert.match(widgets, /data-widget-layout="rail"/);

  // Backward-compatible preference keys preserved
  assert.match(widgets, /widgets\.clockDate/);
  assert.match(widgets, /widgets\.eventsAchievements/);
  assert.match(widgets, /widgets\.quickLauncher/);

  // Landscape compact horizontal shelf: responsive 1->2->3 cols, no nested scrollbars, compact events card
  const shelfSection = widgets.slice(
    widgets.indexOf("if (variant === 'landscape-shelf')"),
    widgets.indexOf("if (variant === 'tablet-dock')")
  );
  assert.match(shelfSection, /@min-\[540px\]:grid-cols-2 @min-\[760px\]:grid-cols-3/);
  assert.match(shelfSection, /items-start/);
  assert.doesNotMatch(shelfSection, /overflow-y-auto/);
  assert.doesNotMatch(shelfSection, /max-h-/);
  assert.match(shelfSection, /<ClientReviewsWidget/);
  assert.match(shelfSection, /<EventsAchievementsWidget[\s\S]*compact/);
  assert.match(shelfSection, /<ContactLinksWidget/);

  // Tablet dock remains 2-column without nested scrollbars
  const dockSection = widgets.slice(
    widgets.indexOf("if (variant === 'tablet-dock')"),
    widgets.indexOf('data-widget-layout="rail"')
  );
  assert.match(dockSection, /@min-\[520px\]:grid-cols-2/);
  assert.match(dockSection, /items-start/);
  assert.doesNotMatch(dockSection, /overflow-y-auto/);
  assert.doesNotMatch(dockSection, /max-h-/);

  const reviewsPos = dockSection.indexOf('<ClientReviewsWidget');
  const contactPos = dockSection.indexOf('<ContactLinksWidget');
  const eventsPos = dockSection.indexOf('<EventsAchievementsWidget');
  assert.ok(reviewsPos > -1 && contactPos > -1 && eventsPos > -1);
  assert.ok(reviewsPos < contactPos, 'Client Reviews must appear above Contact Links');
  assert.ok(contactPos < eventsPos, 'Events & Achievements must sit in the right column after the left stack');

  // Desktop rail keeps original fixed right-hand positioning at lg:
  const railSection = widgets.slice(widgets.indexOf('data-widget-layout="rail"'));
  assert.match(railSection, /hidden lg:flex flex-col gap-3\.5 fixed right-6 z-\[5\] w-\[290px\]/);
  assert.match(railSection, /widgets\.clockDate && \(\s*<ClientReviewsWidget/);
  assert.match(railSection, /<EventsAchievementsWidget/);
  assert.match(railSection, /<ContactLinksWidget/);
});

test('LivingDesktopCenter handles landscape-shelf and tablet-dock scrolling, clears AssistantBot, and keeps desktop rail centered', () => {
  const center = readText('src/components/os/LivingDesktopCenter.tsx');
  const events = readText('src/components/os/EventsAchievementsWidget.tsx');

  assert.match(center, /@container/);
  assert.match(center, /layoutMode = 'rail'/);
  assert.match(center, /const isLandscapeShelf = layoutMode === 'landscape-shelf'/);
  assert.match(center, /justify-start gap-\[clamp\(0\.9rem,2vh,1\.5rem\)\] pt-\[clamp\(0\.75rem,2\.2vh,1\.75rem\)\] pb-\[88px\] overflow-y-auto overflow-x-clip os-scroll pointer-events-auto/);
  assert.match(center, /md:max-lg:justify-start/);
  assert.match(center, /lg:justify-center/);
  assert.match(center, /md:max-lg:gap-\[clamp\(1rem,2\.2vh,1\.75rem\)\]/);
  assert.match(center, /md:max-lg:pt-\[clamp\(1rem,3vh,2\.25rem\)\]/);
  assert.match(center, /md:max-lg:pb-\[88px\]/);
  assert.match(center, /md:max-lg:overflow-y-auto/);
  assert.match(center, /md:max-lg:overflow-x-clip/);
  assert.match(center, /pointer-events-auto shrink-0 flex flex-col items-center/);
  assert.match(center, /tabletWidgetDock && \(/);

  // Compact EventsAchievementsWidget branch preserves data & View Story interaction
  assert.match(events, /compact\?: boolean/);
  assert.match(events, /compact = false/);
  assert.match(events, /w-20 h-14 rounded-xl/);
  assert.match(events, /View Story/);
});

test('protected areas (DesktopIconGrid, Taskbar, MobileOSShell) remain untouched for widget dock/shelf', () => {
  const iconGrid = readText('src/components/os/DesktopIconGrid.tsx');
  const taskbar = readText('src/components/os/Taskbar.tsx');
  const mobile = readText('src/components/mobile/MobileOSShell.tsx');
  const desktopStore = readText('src/os/desktopStore.ts');

  assert.doesNotMatch(iconGrid, /DesktopWidgets|tabletWidgetDock|landscape-shelf/);
  assert.doesNotMatch(taskbar, /DesktopWidgets|ClientReviewsWidget|tablet-dock|landscape-shelf/);
  assert.match(taskbar, /timeString/);
  assert.match(taskbar, /dateString/);

  assert.doesNotMatch(mobile, /DesktopWidgets|ClientReviewsWidget|ContactLinksWidget|EventsAchievementsWidget/);

  // Existing preference keys intact
  assert.match(desktopStore, /clockDate:\s*true/);
  assert.match(desktopStore, /eventsAchievements:\s*true/);
  assert.match(desktopStore, /quickLauncher:\s*true/);
});
