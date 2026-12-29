import React, { useEffect, useState } from 'react';
import { Camera, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { saveProfile, saveSpecialty, uploadMediaAsset } from '../../../cms/admin/adminService';
import { prepareAvatarFile } from '../../../cms/admin/avatarImage';
import { resolveAvatarAssetIdForSave } from '../../../cms/avatarUtils';
import { sanitizeMediaSrc } from '../../../cms/validation';
import { AvatarImage } from '../../shared/AvatarImage';
import {
  PortfolioContentSnapshot,
  ProfessionalLink,
  ProfileRecord,
  SpecialtyRecord,
} from '../../../cms/schema';

interface AdminProfilePanelProps {
  snapshot: PortfolioContentSnapshot;
  onReload: () => Promise<void>;
}

export const AdminProfilePanel: React.FC<AdminProfilePanelProps> = ({ snapshot, onReload }) => {
  // Placeholder ids are not database rows. Only keep an avatar id in the form if it is a real
  // uploaded asset, otherwise saving breaks the foreign key.
  const [form, setForm] = useState<ProfileRecord>(() => ({
    ...snapshot.profile,
    avatarAssetId:
      resolveAvatarAssetIdForSave(
        snapshot.profile.avatarAssetId,
        undefined,
        Object.keys(snapshot.mediaAssets)
      ) ?? '',
  }));
  const [links, setLinks] = useState<ProfessionalLink[]>(
    () => snapshot.profile.professionalLinks ?? []
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // --- Profile picture upload ---------------------------------------------------------------
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [avatarAlt, setAvatarAlt] = useState('');
  const [avatarStage, setAvatarStage] = useState<string | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const avatarBusy = avatarStage !== null;

  useEffect(() => {
    if (!pendingFile) {
      setPendingPreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPendingPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  const currentAvatarUrl =
    (form.avatarAssetId && snapshot.mediaAssets[form.avatarAssetId]?.url) || undefined;
  const avatarName = form.alias || form.fullName || 'Profile';
  const usingCustomAvatar = Boolean(form.avatarAssetId);

  const handleAvatarUpload = async () => {
    if (!pendingFile) return;
    setFeedback(null);
    setAvatarStage('Preparing image…');
    try {
      const prepared = await prepareAvatarFile(pendingFile);
      const name = form.alias || form.fullName || 'Profile';
      const asset = await uploadMediaAsset({
        file: prepared,
        title: `${name} - profile picture`,
        alt: avatarAlt.trim() || `Portrait of ${name}`,
        aspectRatio: '1:1',
        visibility: 'public',
        folder: 'profile',
        onProgress: (_percent, stage) => setAvatarStage(stage),
      });
      // Save from the stored profile so unsaved edits in the form below are not written by accident.
      await saveProfile({ ...snapshot.profile, avatarAssetId: asset.id });
      setForm((f) => ({ ...f, avatarAssetId: asset.id }));
      setPendingFile(null);
      setAvatarAlt('');
      setFileInputKey((k) => k + 1);
      await onReload();
      setFeedback({ kind: 'ok', text: 'Profile picture updated. It is now live on the site.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to upload profile picture.',
      });
    } finally {
      setAvatarStage(null);
    }
  };

  const handleAvatarRemove = async () => {
    setFeedback(null);
    setAvatarStage('Removing picture…');
    try {
      await saveProfile({ ...snapshot.profile, avatarAssetId: '' });
      setForm((f) => ({ ...f, avatarAssetId: '' }));
      await onReload();
      setFeedback({ kind: 'ok', text: 'Picture removed. Your initials are shown instead.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to change profile picture.',
      });
    } finally {
      setAvatarStage(null);
    }
  };

  const publicAssets = Object.values(snapshot.mediaAssets).filter(
    (a) => a.visibility !== 'private'
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await saveProfile({
        ...form,
        professionalLinks: links,
      });
      await onReload();
      setFeedback({ kind: 'ok', text: 'Profile updated in Supabase.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  const addLink = () => {
    setLinks((prev) => [
      ...prev,
      {
        id: `link-${crypto.randomUUID().slice(0, 8)}`,
        label: '',
        handleOrDomain: '',
        url: 'https://',
        category: 'other',
      },
    ]);
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
          Owner Profile &amp; Identity
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Feeds My Profile app, Start Menu identity, and Desktop Welcome widget.
        </p>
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

      <div className="p-6 rounded-2xl border border-slate-200/90 bg-white space-y-4">
        <div className="flex items-center gap-2">
          <Camera size={15} className="text-[#2563EB]" />
          <span className="text-sm font-semibold text-[#0F172A]">Profile Picture</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-5 items-start">
          <div className="flex gap-3 items-center shrink-0">
            <div className="text-center">
              <AvatarImage
                src={currentAvatarUrl ? sanitizeMediaSrc(currentAvatarUrl) ?? undefined : undefined}
                alt="Current profile picture"
                name={avatarName}
                className="w-24 h-24 rounded-2xl border border-slate-200 text-3xl"
              />
              <div className="text-[10px] text-slate-500 mt-1">
                {usingCustomAvatar ? 'Current picture' : 'No picture yet'}
              </div>
            </div>
            {pendingPreview && sanitizeMediaSrc(pendingPreview, { allowBlob: true }) && (
              <div className="text-center">
                <div className="w-24 h-24 rounded-2xl overflow-hidden border-2 border-[#2563EB]/50 bg-slate-100">
                  <img
                    src={sanitizeMediaSrc(pendingPreview, { allowBlob: true }) ?? undefined}
                    alt="New profile picture preview"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="text-[10px] text-[#2563EB] mt-1">New (square crop)</div>
              </div>
            )}
          </div>

          <div className="flex-1 w-full space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Choose a photo (JPG, PNG or WebP)
              </label>
              <input
                key={fileInputKey}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={avatarBusy}
                onChange={(e) => setPendingFile(e.target.files?.[0] ?? null)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border file:border-slate-200 file:bg-white file:text-xs file:font-medium hover:file:border-[#2563EB]/40"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                It is cropped to a centred square and shrunk automatically, so any phone photo works.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Description for screen readers (optional)
              </label>
              <input
                type="text"
                value={avatarAlt}
                onChange={(e) => setAvatarAlt(e.target.value)}
                placeholder={`Portrait of ${form.alias || form.fullName || 'you'}`}
                disabled={avatarBusy}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAvatarUpload}
                disabled={!pendingFile || avatarBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F172A] text-white disabled:opacity-40"
              >
                {avatarBusy ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                <span>{avatarBusy ? avatarStage : 'Upload & use as profile picture'}</span>
              </button>
              {usingCustomAvatar && (
                <button
                  type="button"
                  onClick={handleAvatarRemove}
                  disabled={avatarBusy}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 hover:border-rose-300 disabled:opacity-40"
                >
                  Remove picture
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 rounded-2xl border border-slate-200/90 bg-white space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Alias</label>
            <input
              type="text"
              value={form.alias}
              onChange={(e) => setForm((f) => ({ ...f, alias: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Headline</label>
            <input
              type="text"
              value={form.headline}
              onChange={(e) => setForm((f) => ({ ...f, headline: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Philosophy</label>
            <input
              type="text"
              value={form.philosophy}
              onChange={(e) => setForm((f) => ({ ...f, philosophy: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
            <input
              type="text"
              value={form.locationLabel ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, locationLabel: e.target.value }))}
              placeholder="Optional"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Avatar Media Asset
            </label>
            <select
              value={form.avatarAssetId}
              onChange={(e) => setForm((f) => ({ ...f, avatarAssetId: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              <option value="">No picture (show initials)</option>
              {publicAssets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.title} ({asset.id})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            About me (short intro, shown first on your profile)
          </label>
          <textarea
            rows={3}
            value={form.summary}
            onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
            placeholder="2-3 plain sentences: what you do, who you do it for, and what a visitor should do next."
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Biography</label>
          <textarea
            rows={5}
            value={form.biography ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, biography: e.target.value }))}
            placeholder="Long-form biography displayed inside My Profile -> My story"
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />
        </div>

        {/* Professional Links */}
        <div className="space-y-3 pt-2 border-t border-slate-200/80">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0F172A]">Professional Links</span>
            <button
              type="button"
              onClick={addLink}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:border-[#2563EB]/40"
            >
              <Plus size={13} />
              <span>Add Link</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Tip: put your CV online (Google Drive, your site), add it here with the type “CV / Résumé”, and a
            Download CV button appears on your profile and in the assistant.
          </p>

          {links.map((link, idx) => (
            <div key={link.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input
                type="text"
                placeholder="Label (e.g. GitHub)"
                value={link.label}
                onChange={(e) =>
                  setLinks((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, label: e.target.value } : l))
                  )
                }
                className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200"
              />
              <input
                type="text"
                placeholder="Handle / Domain"
                value={link.handleOrDomain}
                onChange={(e) =>
                  setLinks((prev) =>
                    prev.map((l, i) =>
                      i === idx ? { ...l, handleOrDomain: e.target.value } : l
                    )
                  )
                }
                className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200"
              />
              <select
                aria-label="Link type"
                value={link.category ?? 'other'}
                onChange={(e) =>
                  setLinks((prev) =>
                    prev.map((l, i) =>
                      i === idx
                        ? { ...l, category: e.target.value as NonNullable<ProfessionalLink['category']> }
                        : l
                    )
                  )
                }
                className="sm:col-span-2 px-2 py-2 text-xs rounded-lg border border-slate-200 bg-white"
              >
                <option value="code">Code (GitHub…)</option>
                <option value="social">Social</option>
                <option value="writing">Writing</option>
                <option value="research">Research</option>
                <option value="cv">CV / Résumé</option>
                <option value="other">Other</option>
              </select>
              <input
                type="url"
                placeholder="https://..."
                value={link.url}
                onChange={(e) =>
                  setLinks((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, url: e.target.value } : l))
                  )
                }
                className="sm:col-span-4 px-3 py-2 text-xs rounded-lg border border-slate-200"
              />
              <button
                type="button"
                onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                className="sm:col-span-1 p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 justify-self-end"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
          >
            <Save size={14} />
            <span>{saving ? 'Saving…' : 'Save Profile'}</span>
          </button>
        </div>
      </div>
    </form>
  );
};

interface AdminSpecialtiesPanelProps {
  snapshot: PortfolioContentSnapshot;
  onReload: () => Promise<void>;
}

export const AdminSpecialtiesPanel: React.FC<AdminSpecialtiesPanelProps> = ({
  snapshot,
  onReload,
}) => {
  const [editing, setEditing] = useState<SpecialtyRecord | null>(null);
  const [focusInput, setFocusInput] = useState('');
  const [categoriesInput, setCategoriesInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const startEdit = (spec: SpecialtyRecord) => {
    setEditing({ ...spec });
    setFocusInput(spec.focusAreas.join(', '));
    setCategoriesInput((spec.categories ?? []).join(', '));
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setFeedback(null);
    try {
      await saveSpecialty({
        ...editing,
        focusAreas: focusInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        categories: categoriesInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      await onReload();
      setEditing(null);
      setFeedback({ kind: 'ok', text: `Updated specialty "${editing.title}".` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save specialty.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
          Specialties &amp; Lab Taxonomies
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Configure specialty descriptions, focus technologies, category rails, and display order.
        </p>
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
        <form
          onSubmit={handleSave}
          className="p-6 rounded-2xl border border-[#2563EB]/30 bg-white space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
              <input
                type="text"
                value={editing.title}
                onChange={(e) => setEditing((s) => (s ? { ...s, title: e.target.value } : null))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Order</label>
              <input
                type="number"
                value={editing.order}
                onChange={(e) =>
                  setEditing((s) => (s ? { ...s, order: Number(e.target.value) } : null))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.published}
                  onChange={(e) =>
                    setEditing((s) => (s ? { ...s, published: e.target.checked } : null))
                  }
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span>Published publicly</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={editing.summary}
              onChange={(e) => setEditing((s) => (s ? { ...s, summary: e.target.value } : null))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Focus Areas / Technologies (comma-separated)
              </label>
              <input
                type="text"
                value={focusInput}
                onChange={(e) => setFocusInput(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Categories (comma-separated)
              </label>
              <input
                type="text"
                value={categoriesInput}
                onChange={(e) => setCategoriesInput(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
            >
              {saving ? 'Saving…' : 'Save Specialty'}
            </button>
          </div>
        </form>
      )}

      <div className="divide-y divide-slate-200/80 rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        {[...snapshot.specialties]
          .sort((a, b) => a.order - b.order)
          .map((spec) => (
            <div
              key={spec.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-semibold text-[#0F172A]">
                  #{spec.order} · {spec.title}{' '}
                  <span className="font-mono-tabular text-[11px] font-normal text-slate-500">
                    ({spec.appId})
                  </span>
                </div>
                <div className="text-xs text-slate-600 mt-0.5">{spec.summary}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-xs font-medium ${
                    spec.published ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {spec.published ? 'Published' : 'Hidden'}
                </span>
                <button
                  type="button"
                  onClick={() => startEdit(spec)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:border-[#2563EB]/40"
                >
                  Edit
                </button>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
};
