import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Eye,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteProject,
  saveProject,
  updateProjectStatus,
} from '../../../cms/admin/adminService';
import {
  ExperimentStatus,
  PortfolioContentSnapshot,
  ProjectKind,
  ProjectRecord,
  PublicationStatus,
} from '../../../cms/schema';
import { normalizeSlug } from '../../../cms/validation';
import { OSAppId } from '../../../os/types';
import { ProjectDocumentationView } from '../../apps/shared/ProjectDocumentationView';

interface AdminProjectsPanelProps {
  snapshot: PortfolioContentSnapshot;
  onReload: () => Promise<void>;
  onOpenDocumentation: (projectId: string) => void;
}

const APP_TARGETS: Array<{ id: OSAppId; label: string }> = [
  { id: 'software-lab', label: 'Software Lab' },
  { id: 'cloud-studio', label: 'Cloud Studio' },
  { id: 'ai-lab', label: 'AI Lab' },
  { id: 'robotics-lab', label: 'Robotics Lab' },
  { id: 'security-centre', label: 'Security Centre' },
  { id: 'projects', label: 'Projects Library Only' },
  { id: 'experiments', label: 'Experiments Notebook' },
];

export const AdminProjectsPanel: React.FC<AdminProjectsPanelProps> = ({
  snapshot,
  onReload,
  onOpenDocumentation,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PublicationStatus>('all');
  const [editing, setEditing] = useState<ProjectRecord | null>(null);
  const [previewProject, setPreviewProject] = useState<ProjectRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ProjectRecord | null>(null);
  const [techInput, setTechInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.slug} ${p.category ?? ''} ${p.technologies.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot.projects, search, statusFilter]);

  const publicAssets = useMemo(
    () =>
      Object.values(snapshot.mediaAssets).filter((a) => a.visibility !== 'private'),
    [snapshot.mediaAssets]
  );

  const startNewProject = () => {
    const firstSpec = snapshot.specialties[0];
    setMessage(null);
    const blank: ProjectRecord = {
      id: `proj-${crypto.randomUUID().slice(0, 10)}`,
      slug: '',
      title: '',
      summary: '',
      specialtyId: firstSpec?.id ?? 'spec-software',
      appId: (firstSpec?.appId ?? 'software-lab') as OSAppId,
      kind: 'project',
      category: '',
      technicalNotes: '',
      status: 'draft',
      featured: false,
      coverAssetId: '',
      galleryAssetIds: [],
      technologies: [],
      repositoryUrl: '',
      liveUrl: '',
      demoUrl: '',
      updatedAt: new Date().toISOString(),
    };
    setTechInput('');
    setEditing(blank);
  };

  const startEditProject = (proj: ProjectRecord) => {
    setMessage(null);
    setTechInput(proj.technologies.join(', '));
    setEditing({ ...proj });
  };

  const handleSave = async (targetStatus?: PublicationStatus) => {
    if (!editing) return;
    setSaving(true);
    setMessage(null);
    try {
      const technologies = techInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const finalSlug = editing.slug.trim() || normalizeSlug(editing.title);
      const record: ProjectRecord = {
        ...editing,
        slug: finalSlug,
        technologies,
        status: targetStatus ?? editing.status,
      };
      await saveProject(record);
      await onReload();
      setEditing(null);
      setMessage({
        kind: 'ok',
        text: `Saved "${record.title}" (${record.status}).`,
      });
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save project.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (proj: ProjectRecord, next: PublicationStatus) => {
    setMessage(null);
    try {
      await updateProjectStatus(proj.id, proj.title, next);
      await onReload();
      setMessage({ kind: 'ok', text: `Updated "${proj.title}" to ${next}.` });
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Status update failed.',
      });
    }
  };

  const handleConfirmedDelete = async () => {
    if (!confirmDelete) return;
    setSaving(true);
    try {
      await deleteProject(confirmDelete.id, confirmDelete.title);
      await onReload();
      if (editing?.id === confirmDelete.id) setEditing(null);
      setMessage({ kind: 'ok', text: `Deleted "${confirmDelete.title}".` });
      setConfirmDelete(null);
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Delete failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
            Projects &amp; Experiments
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Drafts and archived items remain isolated behind RLS until explicitly published.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewProject}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors shadow-sm"
        >
          <Plus size={14} />
          <span>New Project / Experiment</span>
        </button>
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            message.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
              : 'border-rose-200 bg-rose-50/70 text-rose-700'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Search & Status Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by title, slug, or tech…"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100">
          {(['all', 'published', 'draft', 'archived'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                statusFilter === s
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Editor Modal / Inline Form */}
      {editing && (
        <section className="p-6 rounded-2xl border border-[#2563EB]/30 bg-white space-y-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              {snapshot.projects.some((p) => p.id === editing.id)
                ? `Edit: ${editing.title || 'Project'}`
                : 'New Project Record'}
            </h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-slate-400 hover:text-[#0F172A]"
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
              <input
                type="text"
                value={editing.title}
                onChange={(e) => {
                  const title = e.target.value;
                  setEditing((prev) =>
                    prev
                      ? {
                          ...prev,
                          title,
                          slug: prev.slug ? prev.slug : normalizeSlug(title),
                        }
                      : null
                  );
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Slug (lowercase kebab-case)
              </label>
              <input
                type="text"
                value={editing.slug}
                onChange={(e) =>
                  setEditing((p) => (p ? { ...p, slug: normalizeSlug(e.target.value) } : null))
                }
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Specialty</label>
              <select
                value={editing.specialtyId}
                onChange={(e) => {
                  const spec = snapshot.specialties.find((s) => s.id === e.target.value);
                  setEditing((p) =>
                    p
                      ? {
                          ...p,
                          specialtyId: e.target.value,
                          appId: spec?.appId ?? p.appId,
                        }
                      : null
                  );
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                {snapshot.specialties.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Target App Workspace
              </label>
              <select
                value={editing.appId}
                onChange={(e) =>
                  setEditing((p) => (p ? { ...p, appId: e.target.value as OSAppId } : null))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                {APP_TARGETS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Record Kind</label>
              <select
                value={editing.kind ?? 'project'}
                onChange={(e) =>
                  setEditing((p) => (p ? { ...p, kind: e.target.value as ProjectKind } : null))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="project">Project</option>
                <option value="experiment">Experiment</option>
                <option value="research">Research Study</option>
                <option value="investigation">Security Investigation</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input
                type="text"
                value={editing.category ?? ''}
                onChange={(e) =>
                  setEditing((p) => (p ? { ...p, category: e.target.value } : null))
                }
                placeholder="e.g. Serverless, Embedded, Developer Tooling"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>

            {editing.kind === 'experiment' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Experiment Status
                </label>
                <select
                  value={editing.experimentStatus ?? 'prototype'}
                  onChange={(e) =>
                    setEditing((p) =>
                      p ? { ...p, experimentStatus: e.target.value as ExperimentStatus } : null
                    )
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                >
                  <option value="active">Active</option>
                  <option value="prototype">Prototype</option>
                  <option value="paused">Paused</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cover Media Asset
              </label>
              <select
                value={editing.coverAssetId ?? ''}
                onChange={(e) =>
                  setEditing((p) => (p ? { ...p, coverAssetId: e.target.value } : null))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="">None</option>
                {publicAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.title} ({asset.id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Summary</label>
            <textarea
              rows={3}
              value={editing.summary}
              onChange={(e) =>
                setEditing((p) => (p ? { ...p, summary: e.target.value } : null))
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Technologies (comma-separated)
              </label>
              <input
                type="text"
                value={techInput}
                onChange={(e) => setTechInput(e.target.value)}
                placeholder="TypeScript, AWS Lambda, PostgreSQL"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Repository URL
              </label>
              <input
                type="url"
                value={editing.repositoryUrl ?? ''}
                onChange={(e) =>
                  setEditing((p) => (p ? { ...p, repositoryUrl: e.target.value } : null))
                }
                placeholder="https://github.com/..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Live / Demo URL
              </label>
              <input
                type="url"
                value={editing.liveUrl ?? ''}
                onChange={(e) =>
                  setEditing((p) =>
                    p ? { ...p, liveUrl: e.target.value, demoUrl: e.target.value } : null
                  )
                }
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Technical Notes (optional)
            </label>
            <textarea
              rows={2}
              value={editing.technicalNotes ?? ''}
              onChange={(e) =>
                setEditing((p) => (p ? { ...p, technicalNotes: e.target.value } : null))
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer">
            <input
              type="checkbox"
              checked={editing.featured}
              onChange={(e) =>
                setEditing((p) => (p ? { ...p, featured: e.target.checked } : null))
              }
              className="h-4 w-4 accent-[#2563EB]"
            />
            <span>Mark as Featured Project (for Desktop Widget &amp; Projects spotlight)</span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200/80">
            <button
              type="button"
              onClick={() => setPreviewProject({ ...editing, technologies: techInput.split(',').map((t) => t.trim()).filter(Boolean) })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 text-[#0F172A] hover:border-[#2563EB]/40"
            >
              <Eye size={14} />
              <span>Preview</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave('draft')}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave('published')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
              >
                <Send size={13} />
                <span>Publish</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Searchable Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white overflow-x-auto">
        {filteredProjects.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No projects found. Click &ldquo;New Project / Experiment&rdquo; to create your first
            record.
          </div>
        ) : (
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="bg-slate-50/90 border-b border-slate-200/80 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Title &amp; Slug</th>
                <th className="py-3 px-4 font-semibold">Workspace</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Updated</th>
                <th className="py-3 px-4 font-semibold text-right">Lifecycle Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProjects.map((proj) => (
                <tr key={proj.id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#0F172A]">{proj.title}</div>
                    <div className="font-mono-tabular text-[11px] text-slate-500">
                      /{proj.slug} {proj.featured ? '· Featured' : ''}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    {proj.appId} · {proj.kind ?? 'project'}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-medium capitalize ${
                        proj.status === 'published'
                          ? 'text-emerald-700'
                          : proj.status === 'draft'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {proj.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-slate-500">
                    {new Date(proj.updatedAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => startEditProject(proj)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 text-[#0F172A] hover:border-[#2563EB]/40"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenDocumentation(proj.id)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 text-[#2563EB] hover:bg-[#F8FAFF]"
                    >
                      Docs
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewProject(proj)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-600 hover:text-[#0F172A]"
                    >
                      Preview
                    </button>
                    {proj.status !== 'published' ? (
                      <button
                        type="button"
                        onClick={() => void handleQuickStatus(proj, 'published')}
                        title="Publish"
                        className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                      >
                        <Check size={12} className="inline mr-1" />
                        Publish
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleQuickStatus(proj, 'draft')}
                        className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100"
                      >
                        Unpublish
                      </button>
                    )}
                    {proj.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => void handleQuickStatus(proj, 'archived')}
                        title="Archive"
                        className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-[#0F172A]"
                      >
                        <Archive size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(proj)}
                      title="Delete project"
                      className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Preview Modal */}
      {previewProject && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
          onClick={() => setPreviewProject(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl h-[82vh] rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col"
          >
            <ProjectDocumentationView
              project={previewProject}
              backLabel="Close Preview"
              onBack={() => setPreviewProject(null)}
            />
          </div>
        </div>
      )}

      {/* Confirmed Delete Modal */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full p-6 rounded-2xl bg-white border border-slate-200 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#0F172A]">
              Confirm Permanent Deletion
            </h3>
            <p className="text-sm text-slate-600">
              Delete <span className="font-semibold text-[#0F172A]">{confirmDelete.title}</span>{' '}
              and its attached documentation monograph? This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmedDelete()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                Delete Project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
