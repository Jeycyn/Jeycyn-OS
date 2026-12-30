import React, { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { OSAppId, OSPreferences } from '../../os/types';
import { StoryItem } from '../../os/storyItems';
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

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { widgets, elevatedGlassSurfaces, taskbarShowClockSeconds, taskbarPosition } = preferences;
  const showEventsAchievements = Boolean(onViewStory) && widgets.eventsAchievements;
  const anyVisible =
    widgets.clockDate ||
    showEventsAchievements ||
    widgets.quickLauncher;

  if (!anyVisible) return null;

  const surfaceClass = elevatedGlassSurfaces
    ? 'bg-white/76 backdrop-blur-xl'
    : 'bg-white/94 backdrop-blur-md';

  const timeString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    ...(taskbarShowClockSeconds ? { second: '2-digit' } : {}),
  });

  const weekdayString = now.toLocaleDateString([], { weekday: 'long' });
  const dateString = now.toLocaleDateString([], {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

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
      {/* Clock & Date Widget */}
      {widgets.clockDate && (
        <section
          aria-label="Clock and Date Widget"
          className={`os-density-widget-card p-4 rounded-2xl border border-white/80 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.14)] ${surfaceClass}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-display font-mono-tabular text-3xl font-semibold tracking-tight text-[#0F172A] leading-none">
                {timeString}
              </div>
              <div className="text-xs font-medium text-slate-600 mt-2">
                {weekdayString} · {dateString}
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Configure widgets"
              title="Configure widgets"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#2563EB] hover:bg-white/70 transition-colors"
            >
              <SlidersHorizontal size={13} />
            </button>
          </div>
        </section>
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
