import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, FileSearch, Lock, ShieldCheck } from 'lucide-react';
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

type SecuritySection = 'projects' | 'investigations' | 'research' | 'domains';

export const SecurityCentreApp: React.FC = () => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp } = useSystem();
  const [section, setSection] = useState<SecuritySection>('projects');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const specialty = repository.getSpecialtyByAppId('security-centre');
  const securityProjects = repository.getProjects({ appId: 'security-centre' });

  const pendingIntent = getIntentForApp('security-centre');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.projectId) {
      setSelectedProjectId(pendingIntent.projectId);
    }
    clearIntentForApp('security-centre');
  }, [pendingIntent, clearIntentForApp]);

  const investigations = useMemo(
    () =>
      securityProjects.filter(
        (p) =>
          p.kind === 'investigation' ||
          p.category?.toLowerCase().includes('investigation')
      ),
    [securityProjects]
  );

  const learningAndResearch = useMemo(
    () =>
      securityProjects.filter(
        (p) =>
          p.kind === 'research' ||
          p.category?.toLowerCase().includes('research') ||
          p.category?.toLowerCase().includes('learning')
      ),
    [securityProjects]
  );

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading Security Centre…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Security Centre records could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const selectedProject = selectedProjectId
    ? securityProjects.find((p) => p.id === selectedProjectId) ?? null
    : null;

  if (selectedProject) {
    return (
      <ProjectDocumentationView
        project={selectedProject}
        backLabel="Back to Security Centre"
        onBack={() => setSelectedProjectId(null)}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-white/75">
      {/* Security Centre Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white/60 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100/90 overflow-x-auto">
          {(
            [
              { id: 'projects', label: 'Security Projects', icon: ShieldCheck },
              { id: 'investigations', label: 'Investigations', icon: FileSearch },
              { id: 'research', label: 'Learning & Research', icon: BookOpenCheck },
              { id: 'domains', label: 'Hardening Scope', icon: Lock },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  section === tab.id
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
          read-only · public-safe scope
        </span>
      </div>

      {/* Main Security Centre View */}
      <div className="flex-1 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
        <div className="max-w-3xl space-y-6">
          <header className="flex items-start gap-4 pb-5 border-b border-slate-200/80">
            <AppIconGlyph appId="security-centre" size="md" />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0F172A] tracking-tight">
                {specialty?.title ?? 'Security Centre'}
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">{specialty?.summary}</p>
            </div>
          </header>

          {section === 'projects' && (
            <>
              {securityProjects.length === 0 ? (
                <ContentEmptyState
                  title="Security Projects — Awaiting Published Write-ups"
                  description="Defensive tooling, IAM/trust architectures, security engineering builds, and sanitized technical documentation will render here once published in the CMS."
                  collectionKey="projects"
                  schemaFields={[
                    'title',
                    'kind (project | investigation | research)',
                    'technologies',
                    'project_documentation',
                  ]}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {securityProjects.map((project) => (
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

          {section === 'investigations' && (
            <>
              {investigations.length === 0 ? (
                <ContentEmptyState
                  title="Technical Investigations — Awaiting Case Notes"
                  description="Post-incident reviews, vulnerability analyses, and defensive investigation logs (kind: 'investigation') will display here once published."
                  collectionKey="projects"
                  schemaFields={['kind: investigation', 'problem', 'challenges', 'results']}
                />
              ) : (
                <div className="space-y-4">
                  {investigations.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      specialtyTitle="Investigation"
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

          {section === 'research' && (
            <>
              {learningAndResearch.length === 0 ? (
                <ContentEmptyState
                  title="Security Learning & Research — Awaiting Study Logs"
                  description="Applied cybersecurity research notes, protocol studies, and defensive engineering labs (kind: 'research') will populate here from the private CMS."
                  collectionKey="projects"
                  schemaFields={['kind: research', 'overview', 'architectureNotes']}
                />
              ) : (
                <div className="space-y-4">
                  {learningAndResearch.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      specialtyTitle="Security Research"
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

          {section === 'domains' && (
            <div className="space-y-4">
              <div className="p-5 rounded-xl border border-slate-200/90 bg-white space-y-3">
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Cybersecurity Focus Domains
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Public-facing JEYCYN OS views strictly consume read-only, published security
                  documentation via <span className="font-mono-tabular">ContentRepository</span>.
                  No administrative routes or credentials exist on the client environment.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {(specialty?.focusAreas ?? []).map((area) => (
                    <div
                      key={area}
                      className="px-3.5 py-2.5 rounded-lg border border-slate-200/80 bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
                    >
                      {area}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
