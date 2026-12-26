import React, { useEffect, useMemo, useState } from 'react';
import { FolderKanban, Search, X } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { useSystem } from '../../os/SystemContext';
import {
  ContentEmptyState,
  ContentErrorState,
  ContentLoadingState,
} from './shared/ContentStateView';
import { ProjectCard } from './shared/ProjectCard';
import { ProjectDocumentationView } from './shared/ProjectDocumentationView';

export const ProjectsApp: React.FC = () => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp } = useSystem();
  const [searchQuery, setSearchQuery] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('all');
  const [technologyFilter, setTechnologyFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'featured' | 'title'>('featured');
  const [page, setPage] = useState(1);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const PAGE_SIZE = 8;

  const specialties = repository.getSpecialties();
  const allProjects = repository.getProjects();

  const pendingIntent = getIntentForApp('projects');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.projectId) {
      const found = allProjects.find((p) => p.id === pendingIntent.projectId);
      if (found) setSelectedProjectId(found.id);
    } else if (pendingIntent.projectSlug) {
      const found = allProjects.find((p) => p.slug === pendingIntent.projectSlug);
      if (found) setSelectedProjectId(found.id);
    }
    if (pendingIntent.searchQuery) {
      setSearchQuery(pendingIntent.searchQuery);
    }
    clearIntentForApp('projects');
  }, [pendingIntent, allProjects, clearIntentForApp]);

  const availableTechnologies = useMemo(() => {
    const techSet = new Set<string>();
    for (const p of allProjects) {
      for (const t of p.technologies) {
        techSet.add(t);
      }
    }
    return Array.from(techSet).sort((a, b) => a.localeCompare(b));
  }, [allProjects]);

  const sortedProjects = useMemo(() => {
    const matches = repository.getProjects({
      specialtyId: specialtyFilter === 'all' ? undefined : specialtyFilter,
      technology: technologyFilter === 'all' ? undefined : technologyFilter,
      query: searchQuery,
    });

    if (sortBy === 'title') {
      return [...matches].sort((a, b) => a.title.localeCompare(b.title));
    }
    return [...matches].sort((a, b) => Number(b.featured) - Number(a.featured));
  }, [repository, specialtyFilter, technologyFilter, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sortedProjects.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const filteredProjects = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return sortedProjects.slice(start, start + PAGE_SIZE);
  }, [sortedProjects, safePage]);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading Projects library…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Projects catalog could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const selectedProject = selectedProjectId
    ? allProjects.find((p) => p.id === selectedProjectId) ?? null
    : null;

  if (selectedProject) {
    return (
      <ProjectDocumentationView
        project={selectedProject}
        backLabel="Back to Projects Library"
        onBack={() => setSelectedProjectId(null)}
      />
    );
  }

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || specialtyFilter !== 'all' || technologyFilter !== 'all';

  return (
    <div className="flex flex-col h-full bg-white/75">
      {/* Search & Filter Toolbar */}
      <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white/60 space-y-3 shrink-0">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search projects by name, summary, or technology…"
              aria-label="Search Projects library"
              className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-slate-200 bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {availableTechnologies.length > 0 && (
              <select
                value={technologyFilter}
                onChange={(e) => setTechnologyFilter(e.target.value)}
                aria-label="Filter by technology"
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 bg-white text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
              >
                <option value="all">All Technologies</option>
                {availableTechnologies.map((tech) => (
                  <option key={tech} value={tech}>
                    {tech}
                  </option>
                ))}
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'featured' | 'title')}
              aria-label="Sort projects"
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 bg-white text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            >
              <option value="featured">Featured First</option>
              <option value="title">Title A–Z</option>
            </select>
          </div>
        </div>

        {/* Specialty Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSpecialtyFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              specialtyFilter === 'all'
                ? 'bg-[#2563EB]/10 text-[#2563EB]'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
            }`}
          >
            All Domains
          </button>
          {specialties.map((spec) => (
            <button
              key={spec.id}
              type="button"
              onClick={() => setSpecialtyFilter(spec.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                specialtyFilter === spec.id
                  ? 'bg-[#2563EB]/10 text-[#2563EB]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
              }`}
            >
              {spec.title}
            </button>
          ))}
        </div>
      </div>

      {/* Library Grid */}
      <div className="flex-1 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
        <div className="max-w-4xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FolderKanban size={16} className="text-[#2563EB]" />
              <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                Projects Archive
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-slate-500">
              {sortedProjects.length} {sortedProjects.length === 1 ? 'project' : 'projects'}
            </span>
          </div>

          {filteredProjects.length === 0 ? (
            <ContentEmptyState
              title={
                allProjects.length === 0
                  ? 'Projects Library — Awaiting Published Records'
                  : 'No projects match your active filters'
              }
              description={
                allProjects.length === 0
                  ? 'Published projects across Software Lab, Cloud Studio, AI Lab, Robotics Lab, and Security Centre will appear here with searchable tags, media galleries, and full inline documentation.'
                  : 'Adjust or reset your search terms and specialty filter to inspect available records.'
              }
              collectionKey="projects"
              schemaFields={[
                'title',
                'specialtyId',
                'technologies',
                'galleryAssetIds',
                'repositoryUrl',
                'liveUrl',
              ]}
              actionLabel={hasActiveFilters ? 'Clear All Filters' : undefined}
              onAction={
                hasActiveFilters
                  ? () => {
                      setSearchQuery('');
                      setSpecialtyFilter('all');
                      setTechnologyFilter('all');
                    }
                  : undefined
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredProjects.map((project) => {
                  const spec = specialties.find((s) => s.id === project.specialtyId);
                  return (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      specialtyTitle={spec?.title}
                      coverAsset={
                        project.coverAssetId
                          ? repository.getMediaAsset(project.coverAssetId)
                          : undefined
                      }
                      onSelect={setSelectedProjectId}
                    />
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-slate-200/80 text-xs">
                  <span className="text-slate-500 font-mono-tabular">
                    Page {safePage} of {totalPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[#0F172A] disabled:opacity-45 hover:border-[#2563EB]/40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[#0F172A] disabled:opacity-45 hover:border-[#2563EB]/40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
