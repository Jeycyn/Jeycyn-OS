import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  FileText,
  GitBranch,
  Mail,
} from 'lucide-react';
import { useContent } from '../../../cms/ContentContext';
import { MediaAssetRecord, ProjectRecord } from '../../../cms/schema';
import { sanitizeHttpUrl, sanitizeMediaSrc } from '../../../cms/urlSanitizers';
import { useOptionalSystem } from '../../../os/SystemContext';
import { MediaGallery } from './MediaGallery';

const GLANCE_FULL_MAX_CHARS = 220;
const GLANCE_FULL_MAX_LINES = 3;

function isGlanceComplete(text?: string): boolean {
  if (!text) return false;
  return text.length <= GLANCE_FULL_MAX_CHARS && text.split(/\r?\n/).length <= GLANCE_FULL_MAX_LINES;
}

interface ProjectDocumentationViewProps {
  project: ProjectRecord;
  backLabel: string;
  onBack: () => void;
}

export const ProjectDocumentationView: React.FC<ProjectDocumentationViewProps> = ({
  project,
  backLabel,
  onBack,
}) => {
  const { repository } = useContent();
  const system = useOptionalSystem();
  const doc = repository.getProjectDocumentation(project.id);
  const specialty = repository
    .getSpecialties()
    .find((s) => s.id === project.specialtyId || s.appId === project.appId);
  const canOpenContact =
    Boolean(system) && repository.getDesktopApps().some((app) => app.appId === 'contact');

  const [copiedSnippetId, setCopiedSnippetId] = useState<string | null>(null);

  const overviewText = doc?.overview?.trim() || project.summary;
  const problemText = doc?.problem?.trim();
  const objectives = doc?.objectives?.filter((o) => o.trim().length > 0) ?? [];
  const technologies =
    doc?.technologies && doc.technologies.length > 0
      ? doc.technologies
      : project.technologies;
  const architectureText = doc?.architecture?.trim() || doc?.architectureNotes?.trim();
  const implementationText = doc?.implementation?.trim() || project.technicalNotes?.trim();
  const challengesText = doc?.challenges?.trim();
  const resultsText = doc?.results?.trim();
  const lessonsText = doc?.lessons?.trim();
  const diagrams = doc?.diagrams ?? [];
  const references = doc?.references ?? [];
  const codeHighlights = doc?.codeHighlights ?? [];
  const hardwareComponents = doc?.hardwareComponents ?? [];
  const customSections = [...(doc?.sections ?? [])].sort((a, b) => a.order - b.order);

  const repoHref = sanitizeHttpUrl(doc?.repositoryUrl || project.repositoryUrl);
  const demoHref = sanitizeHttpUrl(doc?.demoUrl || project.liveUrl || project.demoUrl);

  const galleryAssetIds = Array.from(
    new Set([
      ...(project.coverAssetId ? [project.coverAssetId] : []),
      ...(project.galleryAssetIds ?? []),
      ...(doc?.galleryAssetIds ?? []),
      ...(doc?.mediaAssetIds ?? []),
    ])
  );

  const galleryAssets = galleryAssetIds
    .map((id) => repository.getMediaAsset(id))
    .filter((asset): asset is MediaAssetRecord => Boolean(asset));

  const handleCopyCode = (id: string, snippet: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(snippet).catch(() => {});
    }
    setCopiedSnippetId(id);
    window.setTimeout(() => setCopiedSnippetId((curr) => (curr === id ? null : curr)), 2000);
  };

  return (
    <div className="flex flex-col h-full bg-white/80">
      {/* Inline Documentation Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3 border-b border-slate-200/80 bg-white/65 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] hover:text-[#2563EB] transition-colors"
        >
          <ArrowLeft size={14} />
          <span>{backLabel}</span>
        </button>

        <div className="flex items-center gap-2">
          {repoHref && (
            <a
              href={repoHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
            >
              <GitBranch size={13} />
              <span>Repository</span>
            </a>
          )}
          {demoHref && (
            <a
              href={demoHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors"
            >
              <ExternalLink size={13} />
              <span>Live Demo</span>
            </a>
          )}
        </div>
      </div>

      {/* Monograph Body */}
      <article className="flex-1 overflow-y-auto os-scroll p-4 sm:p-6 md:p-8 select-text">
        <div className="max-w-3xl space-y-8">
          <header className="space-y-3 pb-6 border-b border-slate-200/80">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#2563EB]">
              <span>{specialty?.title ?? project.appId}</span>
              {project.category && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    /
                  </span>
                  <span className="text-slate-600">{project.category}</span>
                </>
              )}
              {project.experimentStatus && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="capitalize text-slate-600">
                    {project.experimentStatus}
                  </span>
                </>
              )}
              {project.publishedAt && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono-tabular text-slate-500">
                    {project.publishedAt}
                  </span>
                </>
              )}
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A]">
              {project.title}
            </h2>

            {technologies.length > 0 && (
              <div className="text-xs text-slate-500 pt-1">
                <span className="font-semibold text-slate-700">Stack: </span>
                {technologies.join(' · ')}
              </div>
            )}
          </header>

          {(() => {
            const candidateGlanceItems: Array<readonly [string, string | undefined]> = [
              ['The problem', problemText],
              ['What I built', overviewText],
              ['The result', resultsText],
            ];
            const glanceItems = candidateGlanceItems.filter(
              (entry): entry is readonly [string, string] => Boolean(entry[1])
            );
            const showGlance = glanceItems.length >= 2;
            const showFullOverview =
              Boolean(overviewText) && !(showGlance && isGlanceComplete(overviewText));
            const showFullProblem =
              Boolean(problemText) && !(showGlance && isGlanceComplete(problemText));

            return (
              <>
                {showGlance && (
                  <section
                    aria-label="Case study at a glance"
                    className="grid grid-cols-1 md:grid-cols-3 gap-3"
                  >
                    {glanceItems.map(([label, text]) => {
                      const fitsFull = isGlanceComplete(text);
                      return (
                        <div
                          key={label}
                          className="rounded-xl border border-slate-200/90 bg-white p-4 space-y-1.5"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">
                            {label}
                          </div>
                          <p
                            className={`text-[13px] leading-relaxed text-slate-700 whitespace-pre-line ${
                              fitsFull ? '' : 'line-clamp-5'
                            }`}
                          >
                            {text}
                          </p>
                        </div>
                      );
                    })}
                  </section>
                )}

                {showFullOverview && (
                  <section className="space-y-2.5">
                    <h3 className="font-display text-base font-semibold text-[#0F172A]">
                      About this project
                    </h3>
                    <p className="text-[15px] leading-relaxed text-slate-700 max-w-[68ch] whitespace-pre-line">
                      {overviewText}
                    </p>
                  </section>
                )}

                {showFullProblem && (
                  <section className="space-y-2.5">
                    <h3 className="font-display text-base font-semibold text-[#0F172A]">
                      The problem
                    </h3>
                    <p className="text-[15px] leading-relaxed text-slate-700 max-w-[68ch] whitespace-pre-line">
                      {problemText}
                    </p>
                  </section>
                )}
              </>
            );
          })()}

          {objectives.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                Objectives
              </h3>
              <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5 max-w-[65ch]">
                {objectives.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {architectureText && (
            <section className="space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                How it's built
              </h3>
              <div className="p-5 rounded-xl border border-slate-200/90 bg-[#F8FAFC] text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                {architectureText}
              </div>
            </section>
          )}

          {implementationText && (
            <section className="space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                How I built it
              </h3>
              <p className="text-[15px] leading-relaxed text-slate-700 max-w-[68ch] whitespace-pre-line">
                {implementationText}
              </p>
            </section>
          )}

          {hardwareComponents.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                Hardware Components
              </h3>
              <div className="border border-slate-200/90 rounded-xl overflow-hidden bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200/80 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Component</th>
                      <th className="py-2.5 px-4 font-semibold">Specification</th>
                      <th className="py-2.5 px-4 font-semibold hidden sm:table-cell">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {hardwareComponents.map((comp) => (
                      <tr key={comp.id}>
                        <td className="py-2.5 px-4 font-medium text-[#0F172A]">{comp.name}</td>
                        <td className="py-2.5 px-4 font-mono-tabular text-slate-600">
                          {comp.specification}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 hidden sm:table-cell">
                          {comp.role ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {codeHighlights.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                Code Highlights
              </h3>
              <div className="space-y-4">
                {codeHighlights.map((highlight) => (
                  <div
                    key={highlight.id}
                    className="rounded-xl border border-slate-200/90 bg-white overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200/80 bg-slate-50/80">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#0F172A] truncate">
                          {highlight.title}
                        </div>
                        {highlight.caption && (
                          <div className="text-[11px] text-slate-500 truncate">
                            {highlight.caption}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-tabular text-[11px] text-slate-500 uppercase">
                          {highlight.language}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(highlight.id, highlight.snippet)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
                        >
                          {copiedSnippetId === highlight.id ? (
                            <Check size={12} />
                          ) : (
                            <Copy size={12} />
                          )}
                          {copiedSnippetId === highlight.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <pre className="p-4 overflow-x-auto text-xs font-mono-tabular text-[#0F172A] bg-[#F8FAFC] leading-relaxed">
                      <code>{highlight.snippet}</code>
                    </pre>
                  </div>
                ))}
              </div>
            </section>
          )}

          {challengesText && (
            <section className="space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                Challenges along the way
              </h3>
              <p className="text-[15px] leading-relaxed text-slate-700 max-w-[68ch] whitespace-pre-line">
                {challengesText}
              </p>
            </section>
          )}

          {resultsText && (
            <section className="space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                The result
              </h3>
              <p className="text-[15px] leading-relaxed text-slate-700 max-w-[68ch] whitespace-pre-line">
                {resultsText}
              </p>
            </section>
          )}

          {lessonsText && (
            <section className="space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                What I learned
              </h3>
              <p className="text-[15px] leading-relaxed text-slate-700 max-w-[68ch] whitespace-pre-line">
                {lessonsText}
              </p>
            </section>
          )}

          {diagrams.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                Architecture Diagrams
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {diagrams.map((diagram) => {
                  const diagramSrc = sanitizeMediaSrc(diagram.url);
                  if (!diagramSrc) return null;
                  return (
                    <figure
                      key={diagram.id}
                      className="rounded-xl border border-slate-200/90 bg-white overflow-hidden"
                    >
                      <div className="aspect-video bg-slate-50 overflow-hidden">
                        <img
                          src={diagramSrc}
                          alt={diagram.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <figcaption className="px-3.5 py-2.5 border-t border-slate-100">
                        <div className="text-xs font-semibold text-[#0F172A]">{diagram.title}</div>
                        {diagram.caption && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{diagram.caption}</div>
                        )}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </section>
          )}

          {customSections.map((sec) => (
            <section key={sec.id} className="space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                {sec.heading}
              </h3>
              <p className="text-[15px] leading-relaxed text-slate-700 max-w-[68ch] whitespace-pre-line">
                {sec.bodyMarkdown}
              </p>
            </section>
          ))}

          {galleryAssets.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                Visual Documentation
              </h3>
              <MediaGallery assets={galleryAssets} columns={2} />
            </section>
          )}

          {references.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="font-display text-base font-semibold text-[#0F172A]">
                References &amp; External Material
              </h3>
              <ul className="space-y-1.5 text-xs">
                {references.map((ref) => {
                  const refHref = sanitizeHttpUrl(ref.url);
                  if (!refHref) return null;
                  return (
                    <li key={ref.id}>
                      <a
                        href={refHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#2563EB] hover:underline"
                      >
                        <span>{ref.label}</span>
                        <ExternalLink size={11} />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {!doc && (
            <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex items-start gap-2.5 text-xs text-slate-600">
              <FileText size={15} className="text-[#2563EB] shrink-0 mt-0.5" />
              <span>
                Additional case study sections (problem, architecture, implementation, challenges
                and outcomes) will appear here once added.
              </span>
            </div>
          )}

          {canOpenContact && system && (
            <section
              aria-label="Start a conversation"
              className="pt-6 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            >
              <div className="space-y-1">
                <h3 className="font-display text-sm font-semibold text-[#0F172A]">
                  Have a similar project in mind?
                </h3>
                <p className="text-xs text-slate-600">
                  Reach out through Contact to discuss scope, architecture or collaboration.
                </p>
              </div>
              <button
                type="button"
                onClick={() => system.openWithIntent({ appId: 'contact' })}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors shadow-sm shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45 focus-visible:ring-offset-1"
              >
                <Mail size={14} aria-hidden="true" />
                <span>Discuss a similar project</span>
              </button>
            </section>
          )}
        </div>
      </article>
    </div>
  );
};
