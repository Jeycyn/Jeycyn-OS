import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Cpu, FlaskConical, Search } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { useSystem } from '../../os/SystemContext';
import { OSAppId } from '../../os/types';
import { AppIconGlyph } from '../os/AppIconGlyph';
import {
  ContentEmptyState,
  ContentErrorState,
  ContentLoadingState,
} from './shared/ContentStateView';
import { ProjectCard } from './shared/ProjectCard';
import { ProjectDocumentationView } from './shared/ProjectDocumentationView';

interface AiLabAppProps {
  onOpenApp: (id: OSAppId) => void;
}

type AiLabView = 'systems' | 'research' | 'experiments';

export const AiLabApp: React.FC<AiLabAppProps> = ({ onOpenApp }) => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp } = useSystem();
  const [view, setView] = useState<AiLabView>('systems');
  const [query, setQuery] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const specialty = repository.getSpecialtyByAppId('ai-lab');
  const aiProjects = repository.getProjects({ appId: 'ai-lab', query });

  const pendingIntent = getIntentForApp('ai-lab');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.projectId) {
      setSelectedProjectId(pendingIntent.projectId);
    }
    clearIntentForApp('ai-lab');
  }, [pendingIntent, clearIntentForApp]);
  const aiExperiments = useMemo(() => {
    const specialtyMatch = specialty?.id;
    return repository.getExperiments({
      specialtyId: specialtyMatch,
      query,
    });
  }, [repository, specialty?.id, query]);

  const researchProjects = useMemo(
    () =>
      aiProjects.filter(
        (p) => p.kind === 'research' || p.category?.toLowerCase().includes('research')
      ),
    [aiProjects]
  );

  const systemProjects = useMemo(
    () => aiProjects.filter((p) => p.kind !== 'experiment'),
    [aiProjects]
  );

  const allLookupProjects = useMemo(
    () => [...aiProjects, ...aiExperiments],
    [aiProjects, aiExperiments]
  );

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading AI Lab…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'AI Lab records could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const selectedProject = selectedProjectId
    ? allLookupProjects.find((p) => p.id === selectedProjectId) ?? null
    : null;

  if (selectedProject) {
    return (
      <ProjectDocumentationView
        project={selectedProject}
        backLabel="Back to AI Lab"
        onBack={() => setSelectedProjectId(null)}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-white/75">
      {/* Studio Sub-navigation & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white/60 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100/90 overflow-x-auto">
          {(
            [
              { id: 'systems', label: 'Intelligent Systems', icon: Cpu },
              { id: 'research', label: 'Research & Studies', icon: BookOpen },
              { id: 'experiments', label: 'AI Experiments', icon: FlaskConical },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  view === tab.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onOpenApp('experiments')}
          className="text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap"
        >
          Open Experiments Notebook
        </button>
      </div>

      {/* Main Research Studio Canvas */}
      <div className="flex-1 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
        <div className="max-w-3xl space-y-6">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
            <div className="flex items-start gap-4">
              <AppIconGlyph appId="ai-lab" size="md" />
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A] tracking-tight">
                  {specialty?.title ?? 'AI Lab'}
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">{specialty?.summary}</p>
              </div>
            </div>

            <div className="relative sm:w-56 shrink-0">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search AI Lab…"
                aria-label="Search AI Lab records"
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
          </header>

          {/* Focus Track Summary */}
          {specialty?.focusAreas && specialty.focusAreas.length > 0 && (
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-semibold text-slate-700">Research Tracks:</span>
              {specialty.focusAreas.map((area, i) => (
                <React.Fragment key={area}>
                  {i > 0 && (
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                  )}
                  <span>{area}</span>
                </React.Fragment>
              ))}
            </div>
          )}

          {view === 'systems' && (
            <>
              {systemProjects.length === 0 ? (
                <ContentEmptyState
                  title="Intelligent Systems — Awaiting CMS Records"
                  description="Production AI architectures, agentic workflows, model evaluation harnesses, and technical monographs assigned to AI Lab will render here once published."
                  collectionKey="projects"
                  schemaFields={[
                    'title',
                    'kind (project | research)',
                    'technologies',
                    'project_documentation',
                  ]}
                  actionLabel={query ? 'Clear Search' : undefined}
                  onAction={query ? () => setQuery('') : undefined}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {systemProjects.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      specialtyTitle={specialty?.title}
                      coverAsset={
                        project.coverAssetId
                          ? repository.getMediaAsset(project.coverAssetId)
                          : undefined
                      }
                      onSelect={setSelectedProjectId}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {view === 'research' && (
            <>
              {researchProjects.length === 0 ? (
                <ContentEmptyState
                  title="AI Research Notes — Awaiting Published Studies"
                  description="Applied AI research briefs, hypothesis notes, benchmarks, and evaluation findings (kind: 'research') will display here once synced from the private CMS."
                  collectionKey="projects"
                  schemaFields={['kind: research', 'objectives', 'challenges', 'results']}
                />
              ) : (
                <div className="space-y-4">
                  {researchProjects.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      specialtyTitle="AI Research"
                      coverAsset={
                        project.coverAssetId
                          ? repository.getMediaAsset(project.coverAssetId)
                          : undefined
                      }
                      onSelect={setSelectedProjectId}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {view === 'experiments' && (
            <>
              {aiExperiments.length === 0 ? (
                <ContentEmptyState
                  title="AI Experiments — Awaiting Exploratory Studies"
                  description="Active AI prototypes and exploratory notebooks linked to specialtyId 'spec-ai' will surface here alongside full technical notes."
                  collectionKey="projects"
                  schemaFields={['kind: experiment', 'experimentStatus', 'technicalNotes']}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {aiExperiments.map((exp) => (
                    <ProjectCard
                      key={exp.id}
                      project={exp}
                      specialtyTitle="AI Experiment"
                      coverAsset={
                        exp.coverAssetId
                          ? repository.getMediaAsset(exp.coverAssetId)
                          : undefined
                      }
                      onSelect={setSelectedProjectId}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
