import React, { useEffect, useMemo, useState } from 'react';
import { Check, Code2, Copy, FolderGit2, Layers, Search } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { ProjectCodeHighlight } from '../../cms/schema';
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

interface SoftwareLabAppProps {
  onOpenApp: (id: OSAppId) => void;
}

type SoftwareTab = 'projects' | 'code' | 'architecture';

export const SoftwareLabApp: React.FC<SoftwareLabAppProps> = ({ onOpenApp }) => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp } = useSystem();
  const [activeTab, setActiveTab] = useState<SoftwareTab>('projects');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const specialty = repository.getSpecialtyByAppId('software-lab');
  const allSoftwareProjects = repository.getProjects({ appId: 'software-lab' });

  const pendingIntent = getIntentForApp('software-lab');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.projectId) {
      setSelectedProjectId(pendingIntent.projectId);
    }
    clearIntentForApp('software-lab');
  }, [pendingIntent, clearIntentForApp]);

  const categories = useMemo(() => {
    const base = specialty?.categories ?? [];
    const fromProjects = allSoftwareProjects
      .map((p) => p.category)
      .filter((c): c is string => Boolean(c));
    return ['All', ...Array.from(new Set([...base, ...fromProjects]))];
  }, [specialty, allSoftwareProjects]);

  const filteredProjects = useMemo(() => {
    return repository.getProjects({
      appId: 'software-lab',
      category: selectedCategory === 'All' ? undefined : selectedCategory,
      query: searchQuery,
    });
  }, [repository, selectedCategory, searchQuery]);

  const codeHighlights = useMemo(() => {
    const items: Array<{ projectId: string; projectTitle: string; highlight: ProjectCodeHighlight }> =
      [];
    for (const project of allSoftwareProjects) {
      const doc = repository.getProjectDocumentation(project.id);
      if (doc?.codeHighlights) {
        for (const highlight of doc.codeHighlights) {
          items.push({ projectId: project.id, projectTitle: project.title, highlight });
        }
      }
    }
    return items;
  }, [allSoftwareProjects, repository]);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading Software Lab…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Software Lab records could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const selectedProject = selectedProjectId
    ? allSoftwareProjects.find((p) => p.id === selectedProjectId) ?? null
    : null;

  if (selectedProject) {
    return (
      <ProjectDocumentationView
        project={selectedProject}
        backLabel="Back to Software Lab"
        onBack={() => setSelectedProjectId(null)}
      />
    );
  }

  const handleCopySnippet = (id: string, snippet: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(snippet).catch(() => {});
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  return (
    <div className="flex flex-col h-full bg-white/75">
      {/* Lab Header & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white/60 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100/90 overflow-x-auto">
          {(
            [
              { id: 'projects', label: 'Engineering Portfolio', icon: FolderGit2 },
              { id: 'code', label: 'Code Highlights', icon: Code2 },
              { id: 'architecture', label: 'Focus & Architecture', icon: Layers },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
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
          onClick={() => onOpenApp('projects')}
          className="text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap"
        >
          All Projects Library
        </button>
      </div>

      {/* Main Engineering Workbench */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Technology Categories Rail */}
        <aside className="md:w-52 shrink-0 border-b md:border-b-0 md:border-r border-slate-200/80 bg-white/50 p-3 md:p-4 flex md:flex-col gap-1 overflow-x-auto os-scroll">
          <div className="hidden md:block text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-2.5 pb-1.5">
            Tech Categories
          </div>
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  if (activeTab !== 'projects') setActiveTab('projects');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium text-left transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#2563EB]/10 text-[#2563EB]'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-[#0F172A]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </aside>

        {/* Active Workbench View */}
        <div className="flex-1 overflow-y-auto os-scroll p-6 sm:p-7 select-text">
          <div className="max-w-3xl space-y-6">
            <header className="flex items-start gap-4">
              <AppIconGlyph appId="software-lab" size="md" />
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A] tracking-tight">
                  {specialty?.title ?? 'Software Lab'}
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">{specialty?.summary}</p>
              </div>
            </header>

            {activeTab === 'projects' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-sm">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter software builds by stack or title…"
                      aria-label="Filter Software Lab projects"
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                    />
                  </div>
                  <span className="font-mono-tabular text-xs text-slate-500">
                    {filteredProjects.length} {filteredProjects.length === 1 ? 'build' : 'builds'}
                  </span>
                </div>

                {filteredProjects.length === 0 ? (
                  <ContentEmptyState
                    title={
                      allSoftwareProjects.length === 0
                        ? 'Software Lab — Awaiting Published Projects'
                        : 'No builds match current category or query'
                    }
                    description={
                      allSoftwareProjects.length === 0
                        ? 'Software architecture projects, repository links, and full engineering monographs bound to appId "software-lab" will render here once published in the CMS.'
                        : 'Clear the active search filter or choose another technology category to inspect available records.'
                    }
                    collectionKey="projects"
                    schemaFields={[
                      'title',
                      'category',
                      'technologies',
                      'repositoryUrl',
                      'project_documentation',
                    ]}
                    actionLabel={allSoftwareProjects.length > 0 ? 'Reset Filters' : undefined}
                    onAction={
                      allSoftwareProjects.length > 0
                        ? () => {
                            setSelectedCategory('All');
                            setSearchQuery('');
                          }
                        : undefined
                    }
                  />
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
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

            {activeTab === 'code' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    Indexed Code Highlights
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Curated architectural snippets pulled from Software Lab documentation records
                  </p>
                </div>

                {codeHighlights.length === 0 ? (
                  <ContentEmptyState
                    title="Code Highlights Index — Awaiting Documentation Snippets"
                    description="Key architectural implementations and annotated source excerpts from project_documentation.codeHighlights will index here automatically when published."
                    collectionKey="project_documentation"
                    schemaFields={['codeHighlights[].title', 'language', 'snippet', 'caption']}
                  />
                ) : (
                  <div className="space-y-4">
                    {codeHighlights.map(({ projectId, projectTitle, highlight }) => (
                      <div
                        key={`${projectId}-${highlight.id}`}
                        className="rounded-xl border border-slate-200/90 bg-white overflow-hidden"
                      >
                        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200/80 bg-slate-50/80">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0F172A] truncate">
                              {highlight.title}
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedProjectId(projectId)}
                              className="text-[11px] text-[#2563EB] hover:underline truncate"
                            >
                              From {projectTitle}
                            </button>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono-tabular text-[11px] text-slate-500 uppercase">
                              {highlight.language}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopySnippet(highlight.id, highlight.snippet)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:text-[#2563EB]"
                            >
                              {copiedId === highlight.id ? <Check size={12} /> : <Copy size={12} />}
                              {copiedId === highlight.id ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                        <pre className="p-4 overflow-x-auto text-xs font-mono-tabular text-[#0F172A] bg-[#F8FAFC] leading-relaxed">
                          <code>{highlight.snippet}</code>
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'architecture' && (
              <div className="space-y-4">
                <div className="p-5 rounded-xl border border-slate-200/90 bg-white space-y-3">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    Software Engineering Domains
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Configured focus areas in the <span className="font-mono-tabular">specialties</span>{' '}
                    collection for Software Lab:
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
    </div>
  );
};
