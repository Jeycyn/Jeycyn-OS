import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, FlaskConical, Search } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { ExperimentStatus } from '../../cms/schema';
import { useSystem } from '../../os/SystemContext';
import {
  ContentEmptyState,
  ContentErrorState,
  ContentLoadingState,
} from './shared/ContentStateView';
import { ProjectDocumentationView } from './shared/ProjectDocumentationView';

const STATUS_OPTIONS: Array<{ id: 'all' | ExperimentStatus; label: string }> = [
  { id: 'all', label: 'All Studies' },
  { id: 'active', label: 'Active' },
  { id: 'prototype', label: 'Prototype' },
  { id: 'paused', label: 'Paused' },
  { id: 'completed', label: 'Completed' },
];

export const ExperimentsApp: React.FC = () => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp } = useSystem();
  const [statusFilter, setStatusFilter] = useState<'all' | ExperimentStatus>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const allExperiments = repository.getExperiments({ query });
  const specialties = repository.getSpecialties();

  const pendingIntent = getIntentForApp('experiments');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.projectId) {
      setSelectedId(pendingIntent.projectId);
    }
    clearIntentForApp('experiments');
  }, [pendingIntent, clearIntentForApp]);

  const filteredExperiments = useMemo(() => {
    if (statusFilter === 'all') return allExperiments;
    return allExperiments.filter((exp) => exp.experimentStatus === statusFilter);
  }, [allExperiments, statusFilter]);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading Experiments notebook…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Experiments records could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const selectedExperiment = selectedId
    ? allExperiments.find((e) => e.id === selectedId) ?? null
    : null;

  if (selectedExperiment) {
    return (
      <ProjectDocumentationView
        project={selectedExperiment}
        backLabel="Back to Experiments Notebook"
        onBack={() => setSelectedId(null)}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-white/75">
      {/* Lab Notebook Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white/60 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100/90 overflow-x-auto">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === opt.id
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-56">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter technical notes…"
            aria-label="Filter Experiments"
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Notebook Entries */}
      <div className="flex-1 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
        <div className="max-w-3xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FlaskConical size={16} className="text-[#2563EB]" />
              <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                Exploratory Prototypes &amp; Technical Notes
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-slate-500">
              {filteredExperiments.length}{' '}
              {filteredExperiments.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>

          {filteredExperiments.length === 0 ? (
            <ContentEmptyState
              title="Experiments Notebook — Awaiting Prototype Logs"
              description="Rapid prototypes, architectural explorations, status flags (active, prototype, paused, completed), and technical notes will appear here once published in the CMS."
              collectionKey="projects"
              schemaFields={[
                'kind: experiment',
                'experimentStatus',
                'technicalNotes',
                'technologies',
              ]}
              actionLabel={
                statusFilter !== 'all' || query
                  ? 'Show All Studies'
                  : undefined
              }
              onAction={
                statusFilter !== 'all' || query
                  ? () => {
                      setStatusFilter('all');
                      setQuery('');
                    }
                  : undefined
              }
            />
          ) : (
            <div className="divide-y divide-slate-200/80 border border-slate-200/90 rounded-2xl bg-white overflow-hidden">
              {filteredExperiments.map((exp) => {
                const spec = specialties.find((s) => s.id === exp.specialtyId);
                return (
                  <article
                    key={exp.id}
                    className="p-5 hover:bg-slate-50/75 transition-colors space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-slate-500">
                        <span className="font-semibold text-[#2563EB] capitalize">
                          {exp.experimentStatus ?? 'prototype'}
                        </span>
                        {spec && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span>{spec.title}</span>
                          </>
                        )}
                      </div>
                      {exp.publishedAt && (
                        <span className="font-mono-tabular text-slate-500">
                          {exp.publishedAt}
                        </span>
                      )}
                    </div>

                    <h3 className="font-display text-base font-semibold text-[#0F172A]">
                      <button
                        type="button"
                        onClick={() => setSelectedId(exp.id)}
                        className="text-left hover:text-[#2563EB] transition-colors"
                      >
                        {exp.title}
                      </button>
                    </h3>

                    <p className="text-sm text-slate-600 leading-relaxed">{exp.summary}</p>

                    {exp.technicalNotes && (
                      <div className="p-3.5 rounded-xl border border-slate-200/75 bg-[#F8FAFC] text-xs text-slate-700 leading-relaxed font-mono-tabular">
                        {exp.technicalNotes}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="text-xs text-slate-500 truncate">
                        {exp.technologies.join(' · ')}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedId(exp.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] shrink-0"
                      >
                        <span>Inspect Notes</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
