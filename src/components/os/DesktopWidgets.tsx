import React, { useEffect, useState } from 'react';
import { ArrowUpRight, FolderKanban, SlidersHorizontal } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { useSystem } from '../../os/SystemContext';
import { OSAppId, OSPreferences } from '../../os/types';
import { StoryItem } from '../../os/storyItems';
import { AppIconGlyph } from './AppIconGlyph';
import { AvatarImage } from '../shared/AvatarImage';
import { EventsAchievementsWidget } from './EventsAchievementsWidget';

interface DesktopWidgetsProps {
  preferences: OSPreferences;
  onOpenApp: (id: OSAppId) => void;
  onOpenSettings: () => void;
  onViewStory?: (story: StoryItem, origin: HTMLElement | null) => void;
  eventsHighlighted?: boolean;
}

const QUICK_LAUNCH_IDS: OSAppId[] = ['projects', 'software-lab', 'ai-lab', 'contact'];

export const DesktopWidgets: React.FC<DesktopWidgetsProps> = ({
  preferences,
  onOpenApp,
  onOpenSettings,
  onViewStory,
  eventsHighlighted = false,
}) => {
  const { repository } = useContent();
  const { openWithIntent } = useSystem();
  const profile = repository.getProfile();
  const avatar = repository.getMediaAsset(profile.avatarAssetId);
  const allApps = repository.getDesktopApps();
  const featuredProject =
    repository
      .getProjects()
      .find((project) => project.featured) ?? repository.getProjects()[0];

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { widgets, elevatedGlassSurfaces, taskbarShowClockSeconds, taskbarPosition } = preferences;
  const anyVisible =
    widgets.clockDate ||
    widgets.welcomeProfile ||
    (widgets.featuredProject && Boolean(featuredProject)) ||
    widgets.quickLauncher ||
    Boolean(onViewStory);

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

  return (
    <aside
      aria-label="Desktop Widgets"
      onClick={(e) => e.stopPropagation()}
      className={`hidden lg:flex flex-col gap-3.5 fixed right-6 z-[5] w-[290px] max-h-[calc(100vh-96px)] overflow-y-auto os-scroll pr-0.5 pointer-events-auto ${
        taskbarPosition === 'top' ? 'top-20' : 'top-6'
      }`}
    >
      {/* Clock & Date Widget */}
      {widgets.clockDate && (
        <section
          aria-label="Clock and Date Widget"
          className={`p-4 rounded-2xl border border-white/80 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.14)] ${surfaceClass}`}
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

      {/* Welcome / Profile Widget */}
      {widgets.welcomeProfile && (
        <button
          type="button"
          onClick={() => onOpenApp('profile')}
          className={`p-4 rounded-2xl border border-white/80 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.14)] hover:border-[#2563EB]/35 transition-colors text-left group ${surfaceClass}`}
        >
          <div className="flex items-center gap-3">
            <AvatarImage
              src={avatar?.url}
              alt={avatar?.alt}
              name={profile.alias || profile.fullName}
              className="w-11 h-11 rounded-xl border border-slate-200 text-sm"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#0F172A] truncate">
                {profile.fullName}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {profile.alias} · {profile.headline}
              </div>
            </div>
            <ArrowUpRight
              size={15}
              className="text-slate-400 group-hover:text-[#2563EB] transition-colors shrink-0"
            />
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-200/70 text-[10px] font-medium tracking-[0.18em] text-[#2563EB]">
            {profile.philosophy}
          </div>
        </button>
      )}

      {/* Featured Project Widget */}
      {widgets.featuredProject && featuredProject && (
        <button
          type="button"
          onClick={() =>
            openWithIntent({ appId: 'projects', projectId: featuredProject.id })
          }
          className={`p-4 rounded-2xl border border-white/80 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.14)] hover:border-[#2563EB]/35 transition-colors text-left group ${surfaceClass}`}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <FolderKanban size={13} className="text-[#2563EB]" />
              Featured Project
            </span>
            <ArrowUpRight
              size={14}
              className="text-slate-400 group-hover:text-[#2563EB] transition-colors"
            />
          </div>

          <div className="text-sm font-semibold text-[#0F172A] truncate">
            {featuredProject.title}
          </div>
          <div className="text-xs text-slate-600 mt-1 line-clamp-2">
            {featuredProject.summary}
          </div>
        </button>
      )}

      {/* Events & Achievements Centre (separate from Projects Gallery) */}
      {onViewStory && (
        <EventsAchievementsWidget
          surfaceClass={surfaceClass}
          onViewStory={onViewStory}
          highlighted={eventsHighlighted}
        />
      )}

      {/* Quick Application Launcher Widget */}
      {widgets.quickLauncher && (
        <section
          aria-label="Quick Application Launcher Widget"
          className={`p-3.5 rounded-2xl border border-white/80 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.14)] ${surfaceClass}`}
        >
          <div className="text-[11px] font-semibold text-slate-500 px-1 mb-2.5">
            Quick Launcher
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {QUICK_LAUNCH_IDS.map((id) => {
              const cfg = allApps.find((c) => c.appId === id);
              if (!cfg) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpenApp(id)}
                  title={cfg.title}
                  className="flex flex-col items-center gap-1.5 p-1.5 rounded-xl hover:bg-white/80 transition-colors group"
                >
                  <div className="transition-transform duration-150 group-hover:-translate-y-0.5">
                    <AppIconGlyph appId={id} size="sm" />
                  </div>
                  <span className="text-[10px] font-medium text-[#0F172A] truncate max-w-full">
                    {cfg.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </aside>
  );
};
