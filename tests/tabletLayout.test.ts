import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

test('App.tsx tracks 768px-1023px tablet band and mounts exactly one DesktopWidgets instance per viewport', () => {
  const app = readText('src/App.tsx');

  // Breakpoint state matches 768px-1023px tablet desktop band
  assert.match(app, /width >= 768 && width < 1024/);
  assert.match(app, /window\.innerWidth >= 768 && window\.innerWidth < 1024/);

  // Tablet dock passed only when isTabletDesktopViewport is true
  assert.match(
    app,
    /tabletWidgetDock=\{\s*isTabletDesktopViewport \? \(\s*<DesktopWidgets\s+variant="tablet-dock"/
  );

  // Desktop rail mounted strictly when NOT in tablet band (zero duplicate EventsAchievementsWidget instances)
  assert.match(
    app,
    /\{!isTabletDesktopViewport && \(\s*<DesktopWidgets\s+variant="rail"/
  );

  // Existing desktop rail padding at 1024px+ preserved
  assert.match(app, /anyWidgetsVisible \? 'lg:pr-\[314px\]' : ''/);
});

test('DesktopWidgets tablet-dock reuses all three widgets in a 2-column layout without duplicating logic or breaking preferences', () => {
  const widgets = readText('src/components/os/DesktopWidgets.tsx');

  // Variant prop defaults to rail
  assert.match(widgets, /variant = 'rail'/);
  assert.match(widgets, /data-widget-layout="tablet-dock"/);
  assert.match(widgets, /data-widget-layout="rail"/);

  // Backward-compatible preference keys preserved
  assert.match(widgets, /widgets\.clockDate/);
  assert.match(widgets, /widgets\.eventsAchievements/);
  assert.match(widgets, /widgets\.quickLauncher/);

  // Tablet dock uses two-column grid with container-query safeguard (no nested scrollbars)
  assert.match(widgets, /@min-\[520px\]:grid-cols-2/);
  assert.match(widgets, /items-start/);
  const dockSection = widgets.slice(
    widgets.indexOf("if (variant === 'tablet-dock')"),
    widgets.indexOf('data-widget-layout="rail"')
  );
  assert.doesNotMatch(dockSection, /overflow-y-auto/);
  assert.doesNotMatch(dockSection, /max-h-/);

  // Left column places ClientReviewsWidget above ContactLinksWidget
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

test('LivingDesktopCenter shifts upward on 768-1023px, scrolls safely on short heights, clears AssistantBot, and keeps desktop >=1024px centered', () => {
  const center = readText('src/components/os/LivingDesktopCenter.tsx');

  // Container query context + upward tablet alignment + desktop centering preserved
  assert.match(center, /@container/);
  assert.match(center, /md:max-lg:justify-start/);
  assert.match(center, /lg:justify-center/);

  // Modest tighter gaps and top offset on tablet only
  assert.match(center, /md:max-lg:gap-\[clamp\(1rem,2\.2vh,1\.75rem\)\]/);
  assert.match(center, /md:max-lg:pt-\[clamp\(1rem,3vh,2\.25rem\)\]/);

  // Bottom clearance for resting AssistantBot (56px + 16px = 72px) -> pb-[88px]
  assert.match(center, /md:max-lg:pb-\[88px\]/);

  // Safe vertical scrolling on shorter tablet heights without flex-shrinking sections
  assert.match(center, /md:max-lg:overflow-y-auto/);
  assert.match(center, /md:max-lg:overflow-x-clip/);
  assert.match(center, /pointer-events-auto shrink-0 flex flex-col items-center/);
  assert.match(center, /tabletWidgetDock && \(/);
});

test('protected areas (DesktopIconGrid, Taskbar, MobileOSShell) remain untouched for tablet dock', () => {
  const iconGrid = readText('src/components/os/DesktopIconGrid.tsx');
  const taskbar = readText('src/components/os/Taskbar.tsx');
  const mobile = readText('src/components/mobile/MobileOSShell.tsx');
  const desktopStore = readText('src/os/desktopStore.ts');

  assert.doesNotMatch(iconGrid, /DesktopWidgets|tabletWidgetDock/);
  assert.doesNotMatch(taskbar, /DesktopWidgets|ClientReviewsWidget|tablet-dock/);
  assert.match(taskbar, /timeString/);
  assert.match(taskbar, /dateString/);

  assert.doesNotMatch(mobile, /DesktopWidgets|ClientReviewsWidget|ContactLinksWidget|EventsAchievementsWidget/);

  // Existing preference keys intact
  assert.match(desktopStore, /clockDate:\s*true/);
  assert.match(desktopStore, /eventsAchievements:\s*true/);
  assert.match(desktopStore, /quickLauncher:\s*true/);
});
