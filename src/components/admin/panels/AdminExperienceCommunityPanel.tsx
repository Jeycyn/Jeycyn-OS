import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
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
  PortfolioContentSnapshot,
  PublicationStatus,
} from '../../../cms/schema';

interface PanelProps {
  snapshot: PortfolioContentSnapshot;
  onReload: () => Promise<void>;
}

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
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={editingAch.published}
              onChange={(e) =>
                setEditingAch((p) => (p ? { ...p, published: e.target.checked } : null))
              }
              className="h-4 w-4 accent-[#2563EB]"
            />
            <span>Published to Profile</span>
          </label>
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
                <div className="text-sm font-semibold text-[#0F172A]">{ach.title}</div>
                <div className="text-xs text-slate-500">
                  {ach.issuerOrContext ?? 'General'} · {ach.published ? 'Published' : 'Draft'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAch({ ...ach })}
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
              activityType: 'education',
              title: '',
              organizationOrVenue: '',
              roleLabel: '',
              dateLabel: '',
              summary: '',
              impactNotes: '',
              participantsOrReach: '',
              mediaAssetIds: [],
              externalUrl: '',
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
                <div className="text-sm font-semibold text-[#0F172A]">{item.title}</div>
                <div className="text-xs text-slate-500">
                  {item.activityType} · {item.dateLabel} ·{' '}
                  {item.status ?? (item.published ? 'published' : 'draft')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing({ ...item })}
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
                  await deleteCommunityActivity(confirmDelete.id, confirmDelete.title);
                  await onReload();
                  setConfirmDelete(null);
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
