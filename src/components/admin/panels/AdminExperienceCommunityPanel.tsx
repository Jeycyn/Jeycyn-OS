import React, { useMemo, useState } from 'react';
import { Film, Image as ImageIcon, Plus, Star, Trash2, X } from 'lucide-react';
import {
  deleteAchievement,
  deleteCommunityActivity,
  deleteExperience,
  saveAchievement,
  saveCommunityActivity,
  saveExperience,
} from '../../../cms/admin/adminService';
import {
  AchievementRecord,
  CommunityActivityRecord,
  CommunityActivityType,
  ExperienceRecord,
  MediaAssetRecord,
  PortfolioContentSnapshot,
  PublicationStatus,
} from '../../../cms/schema';

interface PanelProps {
  snapshot: PortfolioContentSnapshot;
  onReload: () => Promise<void>;
}

interface MediaAttachmentPickerProps {
  mediaAssets: Record<string, MediaAssetRecord>;
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  helperText?: string;
}

const MAX_ATTACHED_MEDIA = 20;

const MediaAttachmentPicker: React.FC<MediaAttachmentPickerProps> = ({
  mediaAssets,
  selectedIds,
  onChange,
  helperText,
}) => {
  const [selectedCandidateId, setSelectedCandidateId] = useState('');

  const availableAssets = useMemo(
    () =>
      Object.values(mediaAssets).filter((asset) => {
        if (asset.visibility === 'private') return false;
        const mime = asset.mimeType?.toLowerCase() ?? '';
        const isImage = mime.startsWith('image/');
        const isMp4 = mime === 'video/mp4';
        return isImage || isMp4;
      }),
    [mediaAssets]
  );

  const attachedAssets = selectedIds
    .map((id) => mediaAssets[id])
    .filter((asset): asset is MediaAssetRecord => Boolean(asset));

  const addOptions = availableAssets.filter((asset) => !selectedIds.includes(asset.id));

  const handleAdd = () => {
    if (!selectedCandidateId) return;
    if (selectedIds.includes(selectedCandidateId) || selectedIds.length >= MAX_ATTACHED_MEDIA) {
      return;
    }
    onChange([...selectedIds, selectedCandidateId]);
    setSelectedCandidateId('');
  };

  const handleRemove = (id: string) => {
    onChange(selectedIds.filter((existing) => existing !== id));
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[#0F172A]">
            Poster Image &amp; Story Video ({selectedIds.length}/{MAX_ATTACHED_MEDIA})
          </div>
          {helperText && <p className="text-[11px] text-slate-500 mt-0.5">{helperText}</p>}
        </div>
      </div>

      {attachedAssets.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {attachedAssets.map((asset) => {
            const isVideo = asset.mimeType?.toLowerCase() === 'video/mp4';
            return (
              <div
                key={asset.id}
                className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 bg-white"
              >
                <div className="w-10 h-10 rounded-md overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center text-slate-500">
                  {isVideo ? (
                    <Film size={16} />
                  ) : asset.url ? (
                    <img
                      src={asset.url}
                      alt={asset.alt || asset.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon size={16} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[#0F172A] truncate">{asset.title}</div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-wide">
                    {isVideo ? 'MP4 Video' : 'Poster Image'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(asset.id)}
                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  aria-label={`Remove ${asset.title}`}
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">
          No media attached yet. Upload images or MP4 files in Media Library to attach them here.
        </p>
      )}

      {addOptions.length > 0 && selectedIds.length < MAX_ATTACHED_MEDIA && (
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={selectedCandidateId}
            onChange={(e) => setSelectedCandidateId(e.target.value)}
            className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
          >
            <option value="">Select a public image or MP4 from Media Library...</option>
            {addOptions.map((asset) => {
              const isVideo = asset.mimeType?.toLowerCase() === 'video/mp4';
              return (
                <option key={asset.id} value={asset.id}>
                  [{isVideo ? 'Video' : 'Image'}] {asset.title}
                </option>
              );
            })}
          </select>
          <button
            type="button"
            onClick={handleAdd}
            disabled={!selectedCandidateId}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] disabled:opacity-50"
          >
            Attach
          </button>
        </div>
      )}
    </div>
  );
};

export const AdminExperienceAchievementsPanel: React.FC<PanelProps> = ({
  snapshot,
  onReload,
}) => {
  const [tab, setTab] = useState<'experience' | 'achievements'>('experience');
  const [editingExp, setEditingExp] = useState<ExperienceRecord | null>(null);
  const [highlightsText, setHighlightsText] = useState('');
  const [editingAch, setEditingAch] = useState<AchievementRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'exp' | 'ach';
    id: string;
    label: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const handleSaveExp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExp) return;
    setFeedback(null);
    try {
      await saveExperience({
        ...editingExp,
        highlights: highlightsText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
      });
      await onReload();
      setEditingExp(null);
      setFeedback({ kind: 'ok', text: 'Experience entry saved.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    }
  };

  const handleSaveAch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAch) return;
    setFeedback(null);
    try {
      await saveAchievement(editingAch);
      await onReload();
      setEditingAch(null);
      setFeedback({ kind: 'ok', text: 'Achievement saved.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.kind === 'exp') {
        await deleteExperience(confirmDelete.id, confirmDelete.label);
      } else {
        await deleteAchievement(confirmDelete.id, confirmDelete.label);
      }
      await onReload();
      setFeedback({ kind: 'ok', text: `Deleted "${confirmDelete.label}".` });
      setConfirmDelete(null);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Delete failed.',
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
            Experience &amp; Achievements
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Chronological career roles and verified technical distinctions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100">
            <button
              type="button"
              onClick={() => setTab('experience')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'experience' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
              }`}
            >
              Experience ({snapshot.experience.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('achievements')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'achievements' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
              }`}
            >
              Achievements ({snapshot.achievements.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (tab === 'experience') {
                setHighlightsText('');
                setEditingExp({
                  id: `exp-${crypto.randomUUID().slice(0, 8)}`,
                  role: '',
                  organization: '',
                  periodLabel: '',
                  isCurrent: false,
                  summary: '',
                  highlights: [],
                  order: snapshot.experience.length + 1,
                  published: false,
                  updatedAt: new Date().toISOString(),
                });
              } else {
                setEditingAch({
                  id: `ach-${crypto.randomUUID().slice(0, 8)}`,
                  title: '',
                  issuerOrContext: '',
                  dateLabel: '',
                  summary: '',
                  verificationUrl: '',
                  mediaAssetIds: [],
                  videoUrl: '',
                  featured: false,
                  order: snapshot.achievements.length + 1,
                  published: false,
                  updatedAt: new Date().toISOString(),
                });
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
          >
            <Plus size={14} />
            <span>{tab === 'experience' ? 'Add Role' : 'Add Achievement'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
              : 'border-rose-200 bg-rose-50/70 text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === 'experience' && editingExp && (
        <form
          onSubmit={handleSaveExp}
          className="p-6 rounded-2xl border border-[#2563EB]/30 bg-white space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              placeholder="Role / Title"
              value={editingExp.role}
              onChange={(e) => setEditingExp((p) => (p ? { ...p, role: e.target.value } : null))}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="text"
              placeholder="Organization"
              value={editingExp.organization}
              onChange={(e) =>
                setEditingExp((p) => (p ? { ...p, organization: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="text"
              placeholder="Period Label (e.g. 2024 — Present)"
              value={editingExp.periodLabel}
              onChange={(e) =>
                setEditingExp((p) => (p ? { ...p, periodLabel: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="number"
              placeholder="Sort Order"
              value={editingExp.order}
              onChange={(e) =>
                setEditingExp((p) => (p ? { ...p, order: Number(e.target.value) } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editingExp.isCurrent)}
                onChange={(e) =>
                  setEditingExp((p) => (p ? { ...p, isCurrent: e.target.checked } : null))
                }
                className="h-4 w-4 accent-[#2563EB]"
              />
              <span>Current Role</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={editingExp.published}
                onChange={(e) =>
                  setEditingExp((p) => (p ? { ...p, published: e.target.checked } : null))
                }
                className="h-4 w-4 accent-[#2563EB]"
              />
              <span>Published to Profile</span>
            </label>
          </div>

          <textarea
            rows={3}
            placeholder="Role description"
            value={editingExp.summary}
            onChange={(e) =>
              setEditingExp((p) => (p ? { ...p, summary: e.target.value } : null))
            }
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />

          <textarea
            rows={3}
            placeholder="Highlights (one per line)"
            value={highlightsText}
            onChange={(e) => setHighlightsText(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingExp(null)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
            >
              Save Experience
            </button>
          </div>
        </form>
      )}

      {tab === 'achievements' && editingAch && (
        <form
          onSubmit={handleSaveAch}
          className="p-6 rounded-2xl border border-[#2563EB]/30 bg-white space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              placeholder="Achievement Title"
              value={editingAch.title}
              onChange={(e) => setEditingAch((p) => (p ? { ...p, title: e.target.value } : null))}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="text"
              placeholder="Issuer / Context"
              value={editingAch.issuerOrContext ?? ''}
              onChange={(e) =>
                setEditingAch((p) => (p ? { ...p, issuerOrContext: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="text"
              placeholder="Date Label"
              value={editingAch.dateLabel ?? ''}
              onChange={(e) =>
                setEditingAch((p) => (p ? { ...p, dateLabel: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="url"
              placeholder="Verification URL (https://...)"
              value={editingAch.verificationUrl ?? ''}
              onChange={(e) =>
                setEditingAch((p) => (p ? { ...p, verificationUrl: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="number"
              min={0}
              max={999}
              placeholder="Sort Order (lower shows first)"
              value={editingAch.order}
              onChange={(e) =>
                setEditingAch((p) =>
                  p ? { ...p, order: Math.max(0, Number(e.target.value) || 0) } : null
                )
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="url"
              placeholder="Story Video URL (https://...mp4, optional)"
              value={editingAch.videoUrl ?? ''}
              onChange={(e) =>
                setEditingAch((p) => (p ? { ...p, videoUrl: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <textarea
            rows={3}
            placeholder="Summary"
            value={editingAch.summary}
            onChange={(e) =>
              setEditingAch((p) => (p ? { ...p, summary: e.target.value } : null))
            }
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />
          <MediaAttachmentPicker
            mediaAssets={snapshot.mediaAssets}
            selectedIds={editingAch.mediaAssetIds ?? []}
            onChange={(nextIds) =>
              setEditingAch((p) => (p ? { ...p, mediaAssetIds: nextIds } : null))
            }
            helperText="First attached image is used as the widget/story poster; attached MP4 plays inside Story Mode."
          />
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editingAch.featured)}
                onChange={(e) =>
                  setEditingAch((p) => (p ? { ...p, featured: e.target.checked } : null))
                }
                className="h-4 w-4 accent-[#2563EB]"
              />
              <span>Featured (Pin to top of Achievements widget)</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={editingAch.published}
                onChange={(e) =>
                  setEditingAch((p) => (p ? { ...p, published: e.target.checked } : null))
                }
                className="h-4 w-4 accent-[#2563EB]"
              />
              <span>Published to Profile &amp; Desktop Widget</span>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingAch(null)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
            >
              Save Achievement
            </button>
          </div>
        </form>
      )}

      {/* List Display */}
      <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100">
        {tab === 'experience' ? (
          snapshot.experience.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No experience entries yet.
            </div>
          ) : (
            snapshot.experience.map((exp) => (
              <div key={exp.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-[#0F172A]">
                    {exp.role} · {exp.organization}
                  </div>
                  <div className="text-xs text-slate-500">
                    {exp.periodLabel} {exp.isCurrent ? '· Current' : ''} ·{' '}
                    {exp.published ? 'Published' : 'Draft'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHighlightsText(exp.highlights.join('\n'));
                      setEditingExp({ ...exp });
                    }}
                    className="px-3 py-1 text-xs rounded-md border border-slate-200"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({ kind: 'exp', id: exp.id, label: exp.role })
                    }
                    className="p-1.5 rounded-md border border-rose-200 text-rose-600"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))
          )
        ) : snapshot.achievements.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No achievements recorded yet.
          </div>
        ) : (
          snapshot.achievements.map((ach) => (
            <div key={ach.id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                  <span>{ach.title}</span>
                  {ach.featured && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-medium">
                      <Star size={10} />
                      Featured
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {ach.issuerOrContext ?? 'General'} · #{ach.order} ·{' '}
                  {ach.published ? 'Published' : 'Draft'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditingAch({
                      ...ach,
                      mediaAssetIds: ach.mediaAssetIds ?? [],
                      videoUrl: ach.videoUrl ?? '',
                      featured: Boolean(ach.featured),
                    })
                  }
                  className="px-3 py-1 text-xs rounded-md border border-slate-200"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({ kind: 'ach', id: ach.id, label: ach.title })
                  }
                  className="p-1.5 rounded-md border border-rose-200 text-rose-600"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#0F172A]">Confirm Delete</h3>
            <p className="text-sm text-slate-600">
              Permanently remove <span className="font-semibold">{confirmDelete.label}</span>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeDelete()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminCommunityPanel: React.FC<PanelProps> = ({ snapshot, onReload }) => {
  const [editing, setEditing] = useState<CommunityActivityRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<CommunityActivityRecord | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const handleSave = async (targetStatus: PublicationStatus) => {
    if (!editing) return;
    setFeedback(null);
    try {
      await saveCommunityActivity({
        ...editing,
        status: targetStatus,
        published: targetStatus === 'published',
      });
      await onReload();
      setEditing(null);
      setFeedback({ kind: 'ok', text: `Community record saved (${targetStatus}).` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
            Community &amp; Education Initiatives
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage talks, mentorship, education programs, events, and documented impact.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({
              id: `comm-${crypto.randomUUID().slice(0, 8)}`,
              activityType: 'event',
              title: '',
              organizationOrVenue: '',
              roleLabel: '',
              dateLabel: '',
              summary: '',
              impactNotes: '',
              participantsOrReach: '',
              mediaAssetIds: [],
              externalUrl: '',
              videoUrl: '',
              featured: false,
              order: snapshot.communityActivities.length + 1,
              status: 'draft',
              published: false,
              updatedAt: new Date().toISOString(),
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
        >
          <Plus size={14} />
          <span>New Activity</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
              : 'border-rose-200 bg-rose-50/70 text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {editing && (
        <div className="p-6 rounded-2xl border border-[#2563EB]/30 bg-white space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              placeholder="Activity Title"
              value={editing.title}
              onChange={(e) => setEditing((c) => (c ? { ...c, title: e.target.value } : null))}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <select
              value={editing.activityType}
              onChange={(e) =>
                setEditing((c) =>
                  c ? { ...c, activityType: e.target.value as CommunityActivityType } : null
                )
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              <option value="education">Education Initiative</option>
              <option value="event">Event</option>
              <option value="collaboration">Collaboration</option>
              <option value="mentorship">Mentorship</option>
              <option value="talk">Talk</option>
              <option value="open-source">Open Source</option>
              <option value="writing">Writing</option>
            </select>
            <input
              type="text"
              placeholder="Organization or Venue"
              value={editing.organizationOrVenue ?? ''}
              onChange={(e) =>
                setEditing((c) => (c ? { ...c, organizationOrVenue: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="text"
              placeholder="Role (e.g. Mentor, Speaker, Lead)"
              value={editing.roleLabel ?? ''}
              onChange={(e) =>
                setEditing((c) => (c ? { ...c, roleLabel: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="text"
              placeholder="Event Date Label"
              value={editing.dateLabel}
              onChange={(e) =>
                setEditing((c) => (c ? { ...c, dateLabel: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="url"
              placeholder="External URL (https://...)"
              value={editing.externalUrl ?? ''}
              onChange={(e) =>
                setEditing((c) => (c ? { ...c, externalUrl: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="text"
              placeholder="Hosted By / Reach (e.g. Hosted by DevFest · 120 attendees)"
              value={editing.participantsOrReach ?? ''}
              onChange={(e) =>
                setEditing((c) => (c ? { ...c, participantsOrReach: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="number"
              min={0}
              max={999}
              placeholder="Sort Order (lower shows first)"
              value={editing.order ?? 0}
              onChange={(e) =>
                setEditing((c) =>
                  c ? { ...c, order: Math.max(0, Number(e.target.value) || 0) } : null
                )
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="url"
              placeholder="Story Video URL (https://...mp4, optional)"
              value={editing.videoUrl ?? ''}
              onChange={(e) =>
                setEditing((c) => (c ? { ...c, videoUrl: e.target.value } : null))
              }
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 md:col-span-2"
            />
          </div>

          <textarea
            rows={3}
            placeholder="Description"
            value={editing.summary}
            onChange={(e) => setEditing((c) => (c ? { ...c, summary: e.target.value } : null))}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />

          <textarea
            rows={3}
            placeholder="Documented Outcomes & Impact Notes"
            value={editing.impactNotes ?? ''}
            onChange={(e) =>
              setEditing((c) => (c ? { ...c, impactNotes: e.target.value } : null))
            }
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />

          <MediaAttachmentPicker
            mediaAssets={snapshot.mediaAssets}
            selectedIds={editing.mediaAssetIds ?? []}
            onChange={(nextIds) =>
              setEditing((c) => (c ? { ...c, mediaAssetIds: nextIds } : null))
            }
            helperText="First attached image is used as the Events widget card poster; attached MP4 plays in Story Mode."
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editing.featured)}
                onChange={(e) =>
                  setEditing((c) => (c ? { ...c, featured: e.target.checked } : null))
                }
                className="h-4 w-4 accent-[#2563EB]"
              />
              <span>Featured (Pin to top of Events widget)</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Click <span className="font-semibold text-[#0F172A]">Publish</span> to show this item
              in the desktop Events &amp; Achievements widget and Story Mode.
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-xs rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSave('draft')}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200"
            >
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => void handleSave('published')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
            >
              Publish
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100">
        {snapshot.communityActivities.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No community activities created yet.
          </div>
        ) : (
          snapshot.communityActivities.map((item) => (
            <div key={item.id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                  <span>{item.title}</span>
                  {item.featured && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-medium">
                      <Star size={10} />
                      Featured
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {item.activityType} · {item.dateLabel} · #{item.order ?? 0} ·{' '}
                  {item.status ?? (item.published ? 'published' : 'draft')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...item,
                      mediaAssetIds: item.mediaAssetIds ?? [],
                      videoUrl: item.videoUrl ?? '',
                      featured: Boolean(item.featured),
                      order: item.order ?? 0,
                    })
                  }
                  className="px-3 py-1 text-xs rounded-md border border-slate-200"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(item)}
                  className="p-1.5 rounded-md border border-rose-200 text-rose-600"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#0F172A]">Confirm Delete</h3>
            <p className="text-sm text-slate-600">
              Delete community activity <span className="font-semibold">{confirmDelete.title}</span>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setFeedback(null);
                  try {
                    await deleteCommunityActivity(confirmDelete.id, confirmDelete.title);
                    await onReload();
                    setFeedback({
                      kind: 'ok',
                      text: `Deleted "${confirmDelete.title}".`,
                    });
                    setConfirmDelete(null);
                  } catch (err) {
                    setFeedback({
                      kind: 'error',
                      text: err instanceof Error ? err.message : 'Delete failed.',
                    });
                    setConfirmDelete(null);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
