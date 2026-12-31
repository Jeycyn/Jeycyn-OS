import React from 'react';
import { OSAppId, OSPreferences } from '../../os/types';
import { StoryItem } from '../../os/storyItems';
import { ClientReviewsWidget } from './ClientReviewsWidget';
import { EventsAchievementsWidget } from './EventsAchievementsWidget';
import { ContactLinksWidget } from './ContactLinksWidget';

interface DesktopWidgetsProps {
  preferences: OSPreferences;
  onOpenApp: (id: OSAppId) => void;
  onOpenSettings: () => void;
  onViewStory?: (story: StoryItem, origin: HTMLElement | null) => void;
  eventsHighlighted?: boolean;
}

export const DesktopWidgets: React.FC<DesktopWidgetsProps> = ({
  preferences,
  onOpenApp,
  onOpenSettings,
  onViewStory,
  eventsHighlighted = false,
}) => {
  const { widgets, elevatedGlassSurfaces, taskbarPosition } = preferences;
  const showEventsAchievements = Boolean(onViewStory) && widgets.eventsAchievements;
  const anyVisible =
    widgets.clockDate ||
    showEventsAchievements ||
    widgets.quickLauncher;

  if (!anyVisible) return null;

  const surfaceClass = elevatedGlassSurfaces
    ? 'bg-white/76 backdrop-blur-xl'
    : 'bg-white/94 backdrop-blur-md';

  const taskbarHeight = preferences.taskbarCompact ? 48 : 56;

  return (
    <aside
      aria-label="Desktop Widgets"
      onClick={(e) => e.stopPropagation()}
      style={{
        top: taskbarPosition === 'top' ? taskbarHeight + 16 : 24,
        maxHeight: `calc(100dvh - ${taskbarHeight + 40}px)`,
      }}
      className="os-density-widgets hidden lg:flex flex-col gap-3.5 fixed right-6 z-[5] w-[290px] overflow-y-auto os-scroll pr-0.5 pointer-events-auto"
    >
      {/* Client Reviews Widget (reuses existing widgets.clockDate visibility key for compatibility) */}
      {widgets.clockDate && (
        <ClientReviewsWidget
          surfaceClass={surfaceClass}
          onOpenSettings={onOpenSettings}
        />
      )}

      {/* Events & Achievements Centre (separate from Projects Gallery) */}
      {showEventsAchievements && onViewStory && (
        <EventsAchievementsWidget
          surfaceClass={surfaceClass}
          onViewStory={onViewStory}
          highlighted={eventsHighlighted}
        />
      )}

      {/* Contact & Social Links Widget (CMS-managed icons & links) */}
      {widgets.quickLauncher && (
        <ContactLinksWidget
          surfaceClass={surfaceClass}
          onOpenContact={() => onOpenApp('contact')}
        />
      )}
    </aside>
  );
};
