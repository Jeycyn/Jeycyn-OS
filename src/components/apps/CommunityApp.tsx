import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Users } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { CommunityActivityType, MediaAssetRecord } from '../../cms/schema';
import { sanitizeHttpUrl } from '../../cms/validation';
import { useSystem } from '../../os/SystemContext';
import {
  ContentEmptyState,
  ContentErrorState,
  ContentLoadingState,
} from './shared/ContentStateView';
import { MediaGallery } from './shared/MediaGallery';

const ACTIVITY_FILTERS: Array<{ id: 'all' | CommunityActivityType; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'education', label: 'Education' },
  { id: 'event', label: 'Events' },
  { id: 'collaboration', label: 'Collaborations' },
  { id: 'mentorship', label: 'Mentorship' },
  { id: 'talk', label: 'Talks' },
  { id: 'open-source', label: 'Open Source' },
];

const ACTIVITY_LABELS: Record<CommunityActivityType, string> = {
  education: 'Education Initiative',
  event: 'Event',
  collaboration: 'Collaboration',
  mentorship: 'Mentorship',
  talk: 'Talk & Lecture',
  'open-source': 'Open Source',
  writing: 'Technical Writing',
};

export const CommunityApp: React.FC = () => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp } = useSystem();
  const [filter, setFilter] = useState<'all' | CommunityActivityType>('all');
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);

  const activities = repository.getCommunityActivities();

  const pendingIntent = getIntentForApp('community');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.activityId) {
      setSelectedActivityId(pendingIntent.activityId);
    }
    clearIntentForApp('community');
  }, [pendingIntent, clearIntentForApp]);

  const filteredActivities = useMemo(() => {
    if (filter === 'all') return activities;
    return activities.filter((item) => item.activityType === filter);
  }, [activities, filter]);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading Community initiatives…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Community records could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const selectedActivity = selectedActivityId
    ? activities.find((a) => a.id === selectedActivityId) ?? null
    : null;

  if (selectedActivity) {
    const media = (selectedActivity.mediaAssetIds ?? [])
      .map((id) => repository.getMediaAsset(id))
      .filter((asset): asset is MediaAssetRecord => Boolean(asset));

    return (
      <div className="flex flex-col h-full bg-white/80">
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3 border-b border-slate-200/80 bg-white/65 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedActivityId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] hover:text-[#2563EB] transition-colors"
          >
            <ArrowLeft size={14} />
            <span>Back to Community Log</span>
          </button>

          {(() => {
            const safeExternalUrl = sanitizeHttpUrl(selectedActivity.externalUrl);
            if (!safeExternalUrl) return null;
            return (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
              >
                <span>External Record</span>
                <ExternalLink size={12} />
              </a>
            );
          })()}
        </div>

        <article className="flex-1 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
          <div className="max-w-2xl space-y-6">
            <header className="space-y-2 pb-5 border-b border-slate-200/80">
              <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-[#2563EB]">
                <span>{ACTIVITY_LABELS[selectedActivity.activityType]}</span>
                {selectedActivity.organizationOrVenue && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-slate-600">{selectedActivity.organizationOrVenue}</span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono-tabular text-slate-500">
                  {selectedActivity.dateLabel}
                </span>
              </div>

              <h1 className="font-display text-2xl font-semibold text-[#0F172A] tracking-tight">
                {selectedActivity.title}
              </h1>
            </header>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-[#0F172A]">Overview</h2>
              <p className="text-[15px] leading-relaxed text-slate-700 whitespace-pre-line">
                {selectedActivity.summary}
              </p>
            </section>

            {selectedActivity.impactNotes && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-[#0F172A]">Impact Documentation</h2>
                <div className="p-5 rounded-xl border border-slate-200/90 bg-[#F8FAFC] text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {selectedActivity.impactNotes}
                </div>
              </section>
            )}

            {selectedActivity.participantsOrReach && (
              <section className="space-y-1.5">
                <h2 className="text-sm font-semibold text-[#0F172A]">Scope &amp; Reach</h2>
                <p className="text-sm text-slate-600">{selectedActivity.participantsOrReach}</p>
              </section>
            )}

            {media.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-[#0F172A]">Documentation Media</h2>
                <MediaGallery assets={media} columns={2} />
              </section>
            )}
          </div>
        </article>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white/75">
      {/* Category Filter Strip */}
      <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white/60 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100/90 overflow-x-auto">
          {ACTIVITY_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === item.id
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <span className="font-mono-tabular text-xs text-slate-500 hidden sm:inline shrink-0">
          {filteredActivities.length} {filteredActivities.length === 1 ? 'record' : 'records'}
        </span>
      </div>

      {/* Main Community Feed */}
      <div className="flex-1 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
        <div className="max-w-3xl space-y-5">
          <header className="flex items-center gap-2.5">
            <Users size={16} className="text-[#2563EB]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                Community, Education &amp; Impact
              </h2>
              <p className="text-xs text-slate-500">
                Verified education initiatives, technical mentorship, events, and collaborations
              </p>
            </div>
          </header>

          {filteredActivities.length === 0 ? (
            <ContentEmptyState
              title="Community Collection — Awaiting Published Activities"
              description="Verified education programs, workshops, collaborations, mentorship cohorts, speaking engagements, and impact documentation will appear here once published in the private CMS."
              collectionKey="community_activities"
              schemaFields={[
                'activityType (education | event | collaboration | mentorship | talk | open-source)',
                'title',
                'organizationOrVenue',
                'dateLabel',
                'impactNotes',
              ]}
              actionLabel={filter !== 'all' ? 'View All Categories' : undefined}
              onAction={filter !== 'all' ? () => setFilter('all') : undefined}
            />
          ) : (
            <div className="space-y-3.5">
              {filteredActivities.map((item) => (
                <article
                  key={item.id}
                  className="p-5 rounded-2xl border border-slate-200/90 bg-white hover:border-[#2563EB]/40 transition-colors space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-500">
                      <span className="font-semibold text-[#2563EB]">
                        {ACTIVITY_LABELS[item.activityType]}
                      </span>
                      {item.organizationOrVenue && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>{item.organizationOrVenue}</span>
                        </>
                      )}
                    </div>
                    <span className="font-mono-tabular text-slate-500">{item.dateLabel}</span>
                  </div>

                  <h3 className="font-display text-base font-semibold text-[#0F172A]">
                    <button
                      type="button"
                      onClick={() => setSelectedActivityId(item.id)}
                      className="text-left hover:text-[#2563EB] transition-colors"
                    >
                      {item.title}
                    </button>
                  </h3>

                  <p className="text-sm text-slate-600 leading-relaxed">{item.summary}</p>

                  <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setSelectedActivityId(item.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
                    >
                      <span>Impact Documentation</span>
                      <ArrowRight size={13} />
                    </button>

                    {(() => {
                      const safeExternalUrl = sanitizeHttpUrl(item.externalUrl);
                      if (!safeExternalUrl) return null;
                      return (
                        <a
                          href={safeExternalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-[#0F172A]"
                        >
                          <span>Reference</span>
                          <ExternalLink size={12} />
                        </a>
                      );
                    })()}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
