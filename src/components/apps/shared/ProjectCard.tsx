import React from 'react';
import { ArrowRight, ExternalLink, GitBranch } from 'lucide-react';
import { ExperimentStatus, MediaAssetRecord, ProjectKind, ProjectRecord } from '../../../cms/schema';
import { sanitizeHttpUrl, sanitizeMediaSrc } from '../../../cms/urlSanitizers';

const PROJECT_KIND_LABELS: Partial<Record<ProjectKind, string>> = {
  experiment: 'Experiment',
  research: 'Research',
  investigation: 'Investigation',
};

const EXPERIMENT_STATUS_BADGES: Record<
  ExperimentStatus,
  { label: string; className: string }
> = {
  active: {
    label: 'Active',
    className: 'bg-[#2563EB]/10 text-[#1D4ED8] border-[#2563EB]/20',
  },
  prototype: {
    label: 'Prototype',
    className: 'bg-amber-50 text-amber-800 border-amber-200/80',
  },
  paused: {
    label: 'Paused',
    className: 'bg-slate-100 text-slate-600 border-slate-200/90',
  },
  completed: {
    label: 'Completed',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  },
};

function getProjectStatusBadge(status?: ProjectRecord['experimentStatus']) {
  if (!status || !Object.prototype.hasOwnProperty.call(EXPERIMENT_STATUS_BADGES, status)) {
    return null;
  }
  return EXPERIMENT_STATUS_BADGES[status];
}

function getProjectKindLabel(kind?: ProjectRecord['kind']) {
  if (!kind || !Object.prototype.hasOwnProperty.call(PROJECT_KIND_LABELS, kind)) {
    return null;
  }
  return PROJECT_KIND_LABELS[kind] ?? null;
}

interface ProjectCardProps {
  project: ProjectRecord;
  coverAsset?: MediaAssetRecord;
  specialtyTitle?: string;
  onSelect: (projectId: string) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  coverAsset,
  specialtyTitle,
  onSelect,
}) => {
  const demoHref = sanitizeHttpUrl(project.liveUrl || project.demoUrl);
  const repoHref = sanitizeHttpUrl(project.repositoryUrl);
  const coverSrc = coverAsset ? sanitizeMediaSrc(coverAsset.url) : null;
  const kindLabel = getProjectKindLabel(project.kind);
  const statusBadge = getProjectStatusBadge(project.experimentStatus);

  return (
    <article className="group flex flex-col rounded-2xl border border-slate-200/90 bg-white hover:border-[#2563EB]/45 transition-colors overflow-hidden shadow-[0_6px_20px_-14px_rgba(15,23,42,0.12)]">
      {coverAsset && coverSrc && (
        <button
          type="button"
          onClick={() => onSelect(project.id)}
          aria-label={`View ${project.title}`}
          className="aspect-[16/9] w-full bg-slate-100 overflow-hidden block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-inset"
        >
          <img
            src={coverSrc}
            alt={coverAsset.alt || project.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </button>
      )}

      <div className="flex-1 flex flex-col p-5 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-500">
          <span className="truncate min-w-0">
            {[specialtyTitle, project.category, kindLabel]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {(statusBadge || project.publishedAt) && (
            <div className="flex items-center gap-2 shrink-0">
              {statusBadge && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold leading-tight tracking-wide ${statusBadge.className}`}
                >
                  {statusBadge.label}
                </span>
              )}
              {project.publishedAt && (
                <span className="font-mono-tabular">{project.publishedAt}</span>
              )}
            </div>
          )}
        </div>

        <div>
          <h3 className="font-display text-base font-semibold text-[#0F172A] tracking-tight group-hover:text-[#2563EB] transition-colors">
            <button
              type="button"
              onClick={() => onSelect(project.id)}
              className="text-left rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
            >
              {project.title}
            </button>
          </h3>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed line-clamp-3 select-text">
            {project.summary}
          </p>
        </div>

        {project.technologies.length > 0 && (
          <div className="text-xs text-slate-500 leading-relaxed pt-1">
            {project.technologies.slice(0, 5).join(' · ')}
            {project.technologies.length > 5 ? ` · +${project.technologies.length - 5}` : ''}
          </div>
        )}

        <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelect(project.id)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
          >
            <span>View project</span>
            <ArrowRight size={13} />
          </button>

          <div className="flex items-center gap-2.5">
            {repoHref && (
              <a
                href={repoHref}
                target="_blank"
                rel="noopener noreferrer"
                title="View Repository"
                aria-label={`Open ${project.title} repository`}
                className="text-slate-400 hover:text-[#0F172A] transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
              >
                <GitBranch size={14} />
              </a>
            )}
            {demoHref && (
              <a
                href={demoHref}
                target="_blank"
                rel="noopener noreferrer"
                title="Open Live Link"
                aria-label={`Open ${project.title} live link`}
                className="text-slate-400 hover:text-[#2563EB] transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
              >
                <ExternalLink size={14} />
              </a>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
