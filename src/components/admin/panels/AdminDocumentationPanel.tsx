import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { saveProjectDocumentation } from '../../../cms/admin/adminService';
import {
  PortfolioContentSnapshot,
  ProjectDocumentationRecord,
} from '../../../cms/schema';

interface AdminDocumentationPanelProps {
  snapshot: PortfolioContentSnapshot;
  selectedProjectId: string | null;
  onSelectProjectId: (id: string) => void;
  onReload: () => Promise<void>;
}

export const AdminDocumentationPanel: React.FC<AdminDocumentationPanelProps> = ({
  snapshot,
  selectedProjectId,
  onSelectProjectId,
  onReload,
}) => {
  const activeProjectId = selectedProjectId || snapshot.projects[0]?.id || '';
  const existingDoc = snapshot.projectDocumentation.find(
    (d) => d.projectId === activeProjectId
  );

  const [form, setForm] = useState<ProjectDocumentationRecord>(() => ({
    id: existingDoc?.id ?? `doc-${activeProjectId || crypto.randomUUID().slice(0, 8)}`,
    projectId: activeProjectId,
    overview: existingDoc?.overview ?? '',
    problem: existingDoc?.problem ?? '',
    objectives: existingDoc?.objectives ?? [],
    technologies: existingDoc?.technologies ?? [],
    architecture: existingDoc?.architecture ?? '',
    architectureNotes: existingDoc?.architectureNotes ?? '',
    implementation: existingDoc?.implementation ?? '',
    challenges: existingDoc?.challenges ?? '',
    results: existingDoc?.results ?? '',
    lessons: existingDoc?.lessons ?? '',
    diagrams: existingDoc?.diagrams ?? [],
    references: existingDoc?.references ?? [],
    codeHighlights: existingDoc?.codeHighlights ?? [],
    hardwareComponents: existingDoc?.hardwareComponents ?? [],
    sections: existingDoc?.sections ?? [],
    mediaAssetIds: existingDoc?.mediaAssetIds ?? [],
    galleryAssetIds: existingDoc?.galleryAssetIds ?? [],
    repositoryUrl: existingDoc?.repositoryUrl ?? '',
    demoUrl: existingDoc?.demoUrl ?? '',
    updatedAt: existingDoc?.updatedAt ?? new Date().toISOString(),
  }));

  const [objectivesText, setObjectivesText] = useState((existingDoc?.objectives ?? []).join('\n'));
  const [techText, setTechText] = useState((existingDoc?.technologies ?? []).join(', '));
  const [diagramUrl, setDiagramUrl] = useState(existingDoc?.diagrams?.[0]?.url ?? '');
  const [diagramTitle, setDiagramTitle] = useState(existingDoc?.diagrams?.[0]?.title ?? '');
  const [refLabel, setRefLabel] = useState(existingDoc?.references?.[0]?.label ?? '');
  const [refUrl, setRefUrl] = useState(existingDoc?.references?.[0]?.url ?? '');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const doc = snapshot.projectDocumentation.find((d) => d.projectId === activeProjectId);
    setForm({
      id: doc?.id ?? `doc-${activeProjectId || crypto.randomUUID().slice(0, 8)}`,
      projectId: activeProjectId,
      overview: doc?.overview ?? '',
      problem: doc?.problem ?? '',
      objectives: doc?.objectives ?? [],
      technologies: doc?.technologies ?? [],
      architecture: doc?.architecture ?? '',
      architectureNotes: doc?.architectureNotes ?? '',
      implementation: doc?.implementation ?? '',
      challenges: doc?.challenges ?? '',
      results: doc?.results ?? '',
      lessons: doc?.lessons ?? '',
      diagrams: doc?.diagrams ?? [],
      references: doc?.references ?? [],
      codeHighlights: doc?.codeHighlights ?? [],
      hardwareComponents: doc?.hardwareComponents ?? [],
      sections: doc?.sections ?? [],
      mediaAssetIds: doc?.mediaAssetIds ?? [],
      galleryAssetIds: doc?.galleryAssetIds ?? [],
      repositoryUrl: doc?.repositoryUrl ?? '',
      demoUrl: doc?.demoUrl ?? '',
      updatedAt: doc?.updatedAt ?? new Date().toISOString(),
    });
    setObjectivesText((doc?.objectives ?? []).join('\n'));
    setTechText((doc?.technologies ?? []).join(', '));
    setDiagramUrl(doc?.diagrams?.[0]?.url ?? '');
    setDiagramTitle(doc?.diagrams?.[0]?.title ?? '');
    setRefLabel(doc?.references?.[0]?.label ?? '');
    setRefUrl(doc?.references?.[0]?.url ?? '');
    setStatusMsg(null);
  }, [activeProjectId, snapshot.projectDocumentation]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const payload: ProjectDocumentationRecord = {
        ...form,
        projectId: activeProjectId,
        objectives: objectivesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        technologies: techText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        diagrams:
          diagramUrl.trim() && diagramTitle.trim()
            ? [{ id: 'diag-1', title: diagramTitle.trim(), url: diagramUrl.trim() }]
            : [],
        references:
          refLabel.trim() && refUrl.trim()
            ? [{ id: 'ref-1', label: refLabel.trim(), url: refUrl.trim() }]
            : [],
      };
      await saveProjectDocumentation(payload);
      await onReload();
      setStatusMsg({ kind: 'ok', text: 'Documentation monograph saved to Supabase.' });
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (snapshot.projects.length === 0) {
    return (
      <div className="p-8 rounded-2xl border border-dashed border-slate-300 bg-white text-center text-sm text-slate-600">
        Create a project first in the Projects section before authoring its documentation monograph.
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
            Project Documentation Engine
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Structured monographs bound to <span className="font-mono-tabular">cms_project_documentation</span>.
          </p>
        </div>
        <select
          value={activeProjectId}
          onChange={(e) => onSelectProjectId(e.target.value)}
          aria-label="Select project to document"
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A]"
        >
          {snapshot.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title} ({p.status})
            </option>
          ))}
        </select>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            statusMsg.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
              : 'border-rose-200 bg-rose-50/70 text-rose-700'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="p-6 rounded-2xl border border-slate-200/90 bg-white space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Overview</label>
            <textarea
              rows={3}
              value={form.overview}
              onChange={(e) => setForm((f) => ({ ...f, overview: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Problem Statement
            </label>
            <textarea
              rows={3}
              value={form.problem ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, problem: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Objectives (one per line)
            </label>
            <textarea
              rows={3}
              value={objectivesText}
              onChange={(e) => setObjectivesText(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Architecture Narrative
            </label>
            <textarea
              rows={3}
              value={form.architecture ?? form.architectureNotes}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  architecture: e.target.value,
                  architectureNotes: e.target.value,
                }))
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Implementation</label>
            <textarea
              rows={3}
              value={form.implementation ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, implementation: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Challenges</label>
            <textarea
              rows={3}
              value={form.challenges ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, challenges: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Results</label>
            <textarea
              rows={3}
              value={form.results ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, results: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Lessons Learned</label>
            <textarea
              rows={3}
              value={form.lessons ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, lessons: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Technologies (comma-separated)
            </label>
            <input
              type="text"
              value={techText}
              onChange={(e) => setTechText(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Architecture Diagram Title
            </label>
            <input
              type="text"
              value={diagramTitle}
              onChange={(e) => setDiagramTitle(e.target.value)}
              placeholder="e.g. Event Topology"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Diagram Image URL (https://)
            </label>
            <input
              type="url"
              value={diagramUrl}
              onChange={(e) => setDiagramUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Reference Label
            </label>
            <input
              type="text"
              value={refLabel}
              onChange={(e) => setRefLabel(e.target.value)}
              placeholder="e.g. RFC / Technical Paper"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Reference URL (https://)
            </label>
            <input
              type="url"
              value={refUrl}
              onChange={(e) => setRefUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
          >
            <Save size={14} />
            <span>{saving ? 'Saving…' : 'Save Documentation Monograph'}</span>
          </button>
        </div>
      </div>
    </form>
  );
};
