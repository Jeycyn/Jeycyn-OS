import React, { useEffect, useMemo, useState } from 'react';
import { Cloud, FileCode2, Network, Server } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { useSystem } from '../../os/SystemContext';
import { AppIconGlyph } from '../os/AppIconGlyph';
import {
  ContentEmptyState,
  ContentErrorState,
  ContentLoadingState,
} from './shared/ContentStateView';
import { ProjectCard } from './shared/ProjectCard';
import { ProjectDocumentationView } from './shared/ProjectDocumentationView';

type CloudSection = 'workloads' | 'architecture' | 'iac-serverless';

export const CloudStudioApp: React.FC = () => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp } = useSystem();
  const [activeSection, setActiveSection] = useState<CloudSection>('workloads');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const specialty = repository.getSpecialtyByAppId('cloud-studio');
  const cloudProjects = repository.getProjects({ appId: 'cloud-studio' });

  const pendingIntent = getIntentForApp('cloud-studio');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.projectId) {
      setSelectedProjectId(pendingIntent.projectId);
    }
    clearIntentForApp('cloud-studio');
  }, [pendingIntent, clearIntentForApp]);

  const workloadCategories = useMemo(() => {
    const base = specialty?.categories ?? [];
    const custom = cloudProjects
      .map((p) => p.category)
      .filter((c): c is string => Boolean(c));
    return ['All', ...Array.from(new Set([...base, ...custom]))];
  }, [specialty, cloudProjects]);

  const filteredProjects = useMemo(() => {
    return repository.getProjects({
      appId: 'cloud-studio',
      category: categoryFilter === 'All' ? undefined : categoryFilter,
    });
  }, [repository, categoryFilter]);

  const architectureEntries = useMemo(() => {
    return cloudProjects
      .map((project) => ({
        project,
        doc: repository.getProjectDocumentation(project.id),
      }))
      .filter(({ doc }) => Boolean(doc?.architecture?.trim() || doc?.architectureNotes?.trim()));
  }, [cloudProjects, repository]);

  const iacEntries = useMemo(() => {
    return cloudProjects.filter(
      (project) =>
        project.category === 'Infrastructure as Code' ||
        project.category === 'Serverless' ||
        project.technologies.some((t) =>
          /terraform|cdk|cloudformation|lambda|serverless|aws|iac/i.test(t)
        )
    );
  }, [cloudProjects]);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading Cloud Studio…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Cloud Studio records could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const selectedProject = selectedProjectId
    ? cloudProjects.find((p) => p.id === selectedProjectId) ?? null
    : null;

  if (selectedProject) {
    return (
      <ProjectDocumentationView
        project={selectedProject}
        backLabel="Back to Cloud Studio"
        onBack={() => setSelectedProjectId(null)}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-white/75">
      {/* Cloud Studio Top Console Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white/60 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100/90 overflow-x-auto">
          {(
            [
              { id: 'workloads', label: 'AWS & Cloud Projects', icon: Cloud },
              { id: 'architecture', label: 'Architecture Blueprints', icon: Network },
              { id: 'iac-serverless', label: 'IaC & Serverless', icon: FileCode2 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeSection === tab.id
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

        <span className="font-mono-tabular text-xs text-slate-500 hidden sm:inline">
          cloud_studio · {cloudProjects.length} workloads
        </span>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
        <div className="max-w-3xl space-y-6">
          <header className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200/80">
            <div className="flex items-start gap-4">
              <AppIconGlyph appId="cloud-studio" size="md" />
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A] tracking-tight">
                  {specialty?.title ?? 'Cloud Studio'}
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">{specialty?.summary}</p>
              </div>
            </div>
          </header>

          {activeSection === 'workloads' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/75 pb-3">
                {workloadCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                      categoryFilter === cat
                        ? 'bg-[#2563EB]/10 text-[#2563EB]'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredProjects.length === 0 ? (
                <ContentEmptyState
                  title="Cloud Studio — Awaiting Cloud & AWS Records"
                  description="Published AWS workloads, distributed infrastructure case studies, and deployment documentation bound to Cloud Studio will appear here once authored in the private CMS."
                  collectionKey="projects"
                  schemaFields={[
                    'title',
                    'category (AWS Workloads | IaC | Serverless)',
                    'technologies',
                    'project_documentation.architecture',
                  ]}
                  actionLabel={categoryFilter !== 'All' ? 'Show All Categories' : undefined}
                  onAction={
                    categoryFilter !== 'All' ? () => setCategoryFilter('All') : undefined
                  }
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredProjects.map((project) => (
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
            </div>
          )}

          {activeSection === 'architecture' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  System Topology &amp; Architecture Notes
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Aggregated from Cloud Studio{' '}
                  <span className="font-mono-tabular">project_documentation.architecture</span>
                </p>
              </div>

              {architectureEntries.length === 0 ? (
                <ContentEmptyState
                  title="Architecture Blueprints — Awaiting Documentation"
                  description="System topology narratives, service boundaries, and resilience patterns will populate here from published Cloud Studio project documentation."
                  collectionKey="project_documentation"
                  schemaFields={['architecture', 'architectureNotes', 'galleryAssetIds']}
                />
              ) : (
                <div className="space-y-4">
                  {architectureEntries.map(({ project, doc }) => (
                    <article
                      key={project.id}
                      className="p-5 rounded-xl border border-slate-200/90 bg-white space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h4 className="font-display text-base font-semibold text-[#0F172A]">
                          {project.title}
                        </h4>
                        <button
                          type="button"
                          onClick={() => setSelectedProjectId(project.id)}
                          className="text-xs font-semibold text-[#2563EB] hover:underline shrink-0"
                        >
                          Full Monograph
                        </button>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                        {doc?.architecture?.trim() || doc?.architectureNotes}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSection === 'iac-serverless' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(specialty?.focusAreas ?? []).map((area) => (
                  <div
                    key={area}
                    className="p-4 rounded-xl border border-slate-200/90 bg-white flex items-center gap-3"
                  >
                    <Server size={15} className="text-[#2563EB] shrink-0" />
                    <span className="text-xs font-semibold text-[#0F172A]">{area}</span>
                  </div>
                ))}
              </div>

              {iacEntries.length === 0 ? (
                <ContentEmptyState
                  title="Infrastructure-as-Code & Serverless — Awaiting Records"
                  description="Terraform/CDK templates, serverless event architectures, and cloud automation documentation will appear here once published under Cloud Studio."
                  collectionKey="projects"
                  schemaFields={['category', 'technologies', 'codeHighlights']}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {iacEntries.map((project) => (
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
