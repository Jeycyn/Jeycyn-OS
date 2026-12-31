import React from 'react';
import { OSAppId, OSPreferences } from '../../os/types';
import { StoryItem } from '../../os/storyItems';
import { ClientReviewsWidget } from './ClientReviewsWidget';
import { EventsAchievementsWidget } from './EventsAchievementsWidget';
import { ContactLinksWidget } from './ContactLinksWidget';

export type DesktopWidgetsVariant = 'rail' | 'tablet-dock' | 'landscape-shelf';

interface DesktopWidgetsProps {
  preferences: OSPreferences;
  onOpenApp: (id: OSAppId) => void;
  onOpenSettings: () => void;
  onViewStory?: (story: StoryItem, origin: HTMLElement | null) => void;
  eventsHighlighted?: boolean;
  variant?: DesktopWidgetsVariant;
}

export const DesktopWidgets: React.FC<DesktopWidgetsProps> = ({
  preferences,
  onOpenApp,
  onOpenSettings,
  onViewStory,
  eventsHighlighted = false,
  variant = 'rail',
}) => {
  const { widgets, elevatedGlassSurfaces, taskbarPosition } = preferences;
  const showReviews = widgets.clockDate;
  const showEventsAchievements = Boolean(onViewStory) && widgets.eventsAchievements;
  const showContactLinks = widgets.quickLauncher;
  const anyVisible = showReviews || showEventsAchievements || showContactLinks;

  if (!anyVisible) return null;

  const surfaceClass = elevatedGlassSurfaces
    ? 'bg-white/76 backdrop-blur-xl'
    : 'bg-white/94 backdrop-blur-md';

  const taskbarHeight = preferences.taskbarCompact ? 48 : 56;

  if (variant === 'landscape-shelf') {
    const visibleCount = [showReviews, showEventsAchievements, showContactLinks].filter(Boolean).length;
    const gridClass =
      visibleCount >= 3
        ? 'max-w-[960px] grid-cols-1 @min-[540px]:grid-cols-2 @min-[760px]:grid-cols-3'
        : visibleCount === 2
          ? 'max-w-[680px] grid-cols-1 @min-[540px]:grid-cols-2'
          : 'max-w-[420px] grid-cols-1';

    return (
      <aside
        aria-label="Desktop Widgets"
        data-widget-layout="landscape-shelf"
        onClick={(e) => e.stopPropagation()}
        className={`os-density-widgets pointer-events-auto w-full grid items-start gap-2.5 ${gridClass}`}
      >
        {/* Client Reviews Widget (reuses existing widgets.clockDate visibility key for compatibility) */}
        {widgets.clockDate && (
          <div className="min-w-0">
            <ClientReviewsWidget
              surfaceClass={surfaceClass}
              onOpenSettings={onOpenSettings}
            />
          </div>
        )}

        {/* Events & Achievements Centre (compact horizontal card mode) */}
        {showEventsAchievements && onViewStory && (
          <div className="min-w-0">
            <EventsAchievementsWidget
              surfaceClass={surfaceClass}
              onViewStory={onViewStory}
              highlighted={eventsHighlighted}
              compact
            />
          </div>
        )}

        {/* Contact & Social Links Widget (CMS-managed icons & links) */}
        {showContactLinks && (
          <div className="min-w-0">
            <ContactLinksWidget
              surfaceClass={surfaceClass}
              onOpenContact={() => onOpenApp('contact')}
            />
          </div>
        )}
      </aside>
    );
  }

  if (variant === 'tablet-dock') {
    const hasLeftColumn = showReviews || showContactLinks;
    const hasRightColumn = showEventsAchievements && Boolean(onViewStory);
    const twoColumns = hasLeftColumn && hasRightColumn;

    return (
      <aside
        aria-label="Desktop Widgets"
        data-widget-layout="tablet-dock"
        onClick={(e) => e.stopPropagation()}
        className={`os-density-widgets pointer-events-auto w-full ${
          twoColumns
            ? 'max-w-[680px] grid grid-cols-1 @min-[520px]:grid-cols-2 items-start gap-3'
            : hasRightColumn
              ? 'max-w-[380px] grid grid-cols-1 gap-3'
              : showReviews && showContactLinks
                ? 'max-w-[680px] grid grid-cols-1 @min-[520px]:grid-cols-2 items-start gap-3'
                : 'max-w-[340px] grid grid-cols-1 gap-3'
        }`}
      >
        {hasLeftColumn && (
          <div
            className={
              twoColumns
                ? 'flex flex-col gap-3 min-w-0'
                : 'contents'
            }
          >
            {/* Client Reviews Widget (reuses existing widgets.clockDate visibility key for compatibility) */}
            {widgets.clockDate && (
              <ClientReviewsWidget
                surfaceClass={surfaceClass}
                onOpenSettings={onOpenSettings}
              />
            )}

            {/* Contact & Social Links Widget (CMS-managed icons & links) */}
            {showContactLinks && (
              <ContactLinksWidget
                surfaceClass={surfaceClass}
                onOpenContact={() => onOpenApp('contact')}
              />
            )}
          </div>
        )}

        {/* Events & Achievements Centre (separate from Projects Gallery) */}
        {hasRightColumn && onViewStory && (
          <div className="min-w-0">
            <EventsAchievementsWidget
              surfaceClass={surfaceClass}
              onViewStory={onViewStory}
              highlighted={eventsHighlighted}
            />
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside
      aria-label="Desktop Widgets"
      data-widget-layout="rail"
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
      {showContactLinks && (
        <ContactLinksWidget
          surfaceClass={surfaceClass}
          onOpenContact={() => onOpenApp('contact')}
        />
      )}
    </aside>
  );
};
