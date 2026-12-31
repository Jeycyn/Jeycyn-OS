import React, { useMemo, useState } from 'react';
import { Award, Calendar, CalendarDays, Play, Trophy } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { getStoryItemsFromRepository, StoryItem } from '../../os/storyItems';

interface EventsAchievementsWidgetProps {
  surfaceClass?: string;
  onViewStory: (story: StoryItem, origin: HTMLElement | null) => void;
  highlighted?: boolean;
  compact?: boolean;
}

export const EventsAchievementsWidget: React.FC<EventsAchievementsWidgetProps> = ({
  surfaceClass = 'bg-white/76 backdrop-blur-xl',
  onViewStory,
  highlighted = false,
  compact = false,
}) => {
  const { repository } = useContent();
  const [tab, setTab] = useState<'events' | 'achievements'>('events');
  const [brokenPosters, setBrokenPosters] = useState<Record<string, boolean>>({});

  const { events, achievements } = useMemo(
    () => getStoryItemsFromRepository(repository),
    [repository]
  );

  const visibleItems = tab === 'events' ? events : achievements;
  const featuredItem = visibleItems[0];
  const secondaryItems = visibleItems.slice(1);

  const isPosterValid = (item: StoryItem) =>
    Boolean(item.posterUrl && !brokenPosters[item.posterUrl]);

  return (
    <section
      id="events-achievements-centre"
      data-events-centre="true"
      tabIndex={-1}
      aria-label="Events and Achievements Centre"
      className={`os-density-widget-card p-3.5 rounded-2xl border shadow-[0_14px_34px_-16px_rgba(15,23,42,0.14)] focus:outline-none transition-all ${surfaceClass} ${
        highlighted
          ? 'border-[#2563EB]/65 ring-2 ring-[#2563EB]/30'
          : 'border-white/80'
      }`}
    >
      <h2 className="sr-only">Events and Achievements</h2>
      {/* Segmented Pill Toggle */}
      <div
        role="tablist"
        aria-label="Events and Achievements filter"
        className={`grid grid-cols-2 gap-1 p-1 rounded-full bg-white/55 border border-white/90 shadow-[inset_0_1px_2px_rgba(15,23,42,0.06)] ${
          compact ? 'mb-2.5' : 'mb-3.5'
        }`}
      >
        {(
          [
            { id: 'events', label: 'Events', Icon: CalendarDays },
            { id: 'achievements', label: 'Achievements', Icon: Trophy },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-all ${
              compact ? 'px-2 py-1.5' : 'px-2.5 py-2'
            } ${
              tab === id
                ? 'bg-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.8)]'
                : 'bg-transparent text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Icon size={14} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {!featuredItem ? (
        <div
          className={`px-3 rounded-2xl bg-white/50 border border-dashed border-slate-300/80 text-center ${
            compact ? 'py-4' : 'py-6'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-[#2563EB]/10 border border-[#2563EB]/15 flex items-center justify-center text-[#2563EB] mx-auto mb-2">
            {tab === 'events' ? <Calendar size={16} /> : <Award size={16} />}
          </div>
          <div className="text-xs font-semibold text-[#0F172A]">
            {tab === 'events' ? 'No events to show yet' : 'No achievements to show yet'}
          </div>
          <p className="text-xs text-slate-500 mt-1 leading-snug">
            {tab === 'events'
              ? 'Talks, workshops and event highlights will appear here.'
              : 'Awards, recognitions and milestones will appear here.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col">
          {compact ? (
            <article className="group flex items-start gap-2.5">
              <div className="relative w-20 h-14 rounded-xl overflow-hidden border border-white/80 shadow-[0_8px_18px_-10px_rgba(15,23,42,0.28)] bg-[#0F1F3D] shrink-0">
                {isPosterValid(featuredItem) ? (
                  <img
                    src={featuredItem.posterUrl}
                    alt={featuredItem.posterAlt || featuredItem.title}
                    referrerPolicy="no-referrer"
                    onError={() => {
                      if (featuredItem.posterUrl) {
                        setBrokenPosters((prev) => ({
                          ...prev,
                          [featuredItem.posterUrl!]: true,
                        }));
                      }
                    }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="relative w-full h-full bg-gradient-to-br from-[#0F1F3D] via-[#17325E] to-[#1D4ED8]/70 flex items-center justify-center">
                    {featuredItem.kind === 'achievement' ? (
                      <Award size={18} className="relative text-sky-200/85" />
                    ) : (
                      <Calendar size={18} className="relative text-sky-200/85" />
                    )}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-[11px] font-medium text-[#2563EB] truncate">
                  {featuredItem.categoryLabel}
                </div>
                <h3 className="font-display text-xs font-bold text-[#0F172A] leading-snug line-clamp-1">
                  {featuredItem.title}
                </h3>
                <p className="text-[11px] text-[#334155] line-clamp-2 leading-snug">
                  {featuredItem.description}
                </p>
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={(e) => onViewStory(featuredItem, e.currentTarget)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold shadow-sm transition-colors"
                  >
                    <Play size={10} fill="currentColor" aria-hidden="true" />
                    <span>View Story</span>
                  </button>
                </div>
              </div>
            </article>
          ) : (
            /* Featured Top Item with 16:9 Poster */
            <article className="group flex flex-col">
              <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-white/80 shadow-[0_10px_24px_-12px_rgba(15,23,42,0.28)] bg-[#0F1F3D]">
                {isPosterValid(featuredItem) ? (
                  <img
                    src={featuredItem.posterUrl}
                    alt={featuredItem.posterAlt || featuredItem.title}
                    referrerPolicy="no-referrer"
                    onError={() => {
                      if (featuredItem.posterUrl) {
                        setBrokenPosters((prev) => ({
                          ...prev,
                          [featuredItem.posterUrl!]: true,
                        }));
                      }
                    }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="relative w-full h-full bg-gradient-to-br from-[#0F1F3D] via-[#17325E] to-[#1D4ED8]/70 flex items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(125,211,252,0.28),transparent_60%)]"
                    />
                    {featuredItem.kind === 'achievement' ? (
                      <Award size={28} className="relative text-sky-200/85" />
                    ) : (
                      <Calendar size={28} className="relative text-sky-200/85" />
                    )}
                  </div>
                )}
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-900/65 backdrop-blur-md border border-white/20 text-[11px] font-semibold text-white">
                  {featuredItem.categoryLabel}
                </span>
              </div>

              <div className="mt-3 px-0.5">
                <h3 className="font-display text-sm font-bold text-[#0F172A] leading-snug line-clamp-1">
                  {featuredItem.title}
                </h3>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <p className="min-w-0 text-xs text-[#334155] line-clamp-2 leading-relaxed">
                    {featuredItem.description}
                  </p>
                  <button
                    type="button"
                    onClick={(e) => onViewStory(featuredItem, e.currentTarget)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-[0_8px_18px_-8px_rgba(37,99,235,0.8)] transition-colors"
                  >
                    <Play size={11} fill="currentColor" aria-hidden="true" />
                    <span>View Story</span>
                  </button>
                </div>
              </div>
            </article>
          )}

          {/* Compact List Rows Beneath */}
          {secondaryItems.length > 0 && (
            <div className={`${compact ? 'mt-3 gap-2' : 'mt-4 gap-2.5'} flex flex-col`}>
              <h3 className="px-0.5 text-xs font-semibold text-[#0F172A]">
                {tab === 'events' ? 'Other Events' : 'Other Achievements'}
              </h3>
              {secondaryItems.map((item) => {
                const subtitle =
                  item.subtitle || item.dateLabel || item.venueOrIssuer || item.categoryLabel;

                return (
                  <article
                    key={item.id}
                    className="flex items-center gap-3"
                  >
                    {isPosterValid(item) ? (
                      <img
                        src={item.posterUrl}
                        alt={item.posterAlt || item.title}
                        referrerPolicy="no-referrer"
                        onError={() => {
                          if (item.posterUrl) {
                            setBrokenPosters((prev) => ({
                              ...prev,
                              [item.posterUrl!]: true,
                            }));
                          }
                        }}
                        className="w-14 h-11 rounded-lg object-cover border border-white/85 shadow-sm shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-11 rounded-lg bg-[#2563EB]/10 border border-[#2563EB]/15 flex items-center justify-center text-[#2563EB] shrink-0">
                        {item.kind === 'achievement' ? (
                          <Award size={16} />
                        ) : (
                          <Calendar size={16} />
                        )}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <h4 className="text-[13px] font-semibold text-[#0F172A] leading-tight line-clamp-1">
                        {item.title}
                      </h4>
                      <p className="text-xs text-[#334155] line-clamp-1 mt-0.5">
                        {subtitle}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => onViewStory(item, e.currentTarget)}
                      aria-label={`View story: ${item.title}`}
                      className="shrink-0 px-3 py-1.5 rounded-full bg-white/80 hover:bg-[#2563EB] border border-[#2563EB]/25 text-[#2563EB] hover:text-white text-xs font-semibold shadow-sm transition-colors"
                    >
                      View
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
