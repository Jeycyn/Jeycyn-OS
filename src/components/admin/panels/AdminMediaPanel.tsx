import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileLock2,
  Link2,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createPrivateMediaSignedUrl,
  deleteMediaAsset,
  updateMediaMetadata,
  uploadMediaAsset,
} from '../../../cms/admin/adminService';
import { findAssetReferences, getOrphanMediaAssets } from '../../../cms/mediaSecurity';
import { MediaAssetRecord, PortfolioContentSnapshot } from '../../../cms/schema';
import { sanitizeHttpUrl, sanitizeMediaSrc } from '../../../cms/validation';

interface AdminMediaPanelProps {
  snapshot: PortfolioContentSnapshot;
  onReload: () => Promise<void>;
}

export const AdminMediaPanel: React.FC<AdminMediaPanelProps> = ({ snapshot, onReload }) => {
  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<
    'all' | 'public' | 'private' | 'orphans'
  >('all');

  const [file, setFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadAlt, setUploadAlt] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadVisibility, setUploadVisibility] = useState<'public' | 'private'>('public');
  const [uploadAspect, setUploadAspect] = useState<MediaAssetRecord['aspectRatio']>('auto');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ percent: number; stage: string } | null>(
    null
  );

  const [editingAsset, setEditingAsset] = useState<MediaAssetRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MediaAssetRecord | null>(null);
  const [signedPreview, setSignedPreview] = useState<{
    asset: MediaAssetRecord;
    url: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  const allAssets = useMemo(
    () => Object.values(snapshot.mediaAssets),
    [snapshot.mediaAssets]
  );

  const orphanIds = useMemo(
    () => new Set(getOrphanMediaAssets(snapshot).map((a) => a.id)),
    [snapshot]
  );

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allAssets.filter((asset) => {
      const vis = asset.visibility ?? 'public';
      if (visibilityFilter === 'orphans' && !orphanIds.has(asset.id)) return false;
      if (
        (visibilityFilter === 'public' || visibilityFilter === 'private') &&
        vis !== visibilityFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${asset.title} ${asset.alt} ${asset.id} ${asset.mimeType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allAssets, search, visibilityFilter, orphanIds]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setFeedback({ kind: 'error', text: 'Select a file to upload.' });
      return;
    }
    setUploading(true);
    setUploadProgress({ percent: 5, stage: 'Starting upload…' });
    setFeedback(null);
    try {
      const created = await uploadMediaAsset({
        file,
        title: uploadTitle.trim() || file.name,
        alt: uploadAlt.trim() || uploadTitle.trim() || file.name,
        caption: uploadCaption.trim() || undefined,
        aspectRatio: uploadAspect,
        visibility: uploadVisibility,
        onProgress: (percent, stage) => setUploadProgress({ percent, stage }),
      });
      await onReload();
      setFile(null);
      setUploadTitle('');
      setUploadAlt('');
      setUploadCaption('');
      setFeedback({
        kind: 'ok',
        text: `Verified & uploaded "${created.title}" (${created.id}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Upload failed.',
      });
    } finally {
      setUploading(false);
      window.setTimeout(() => setUploadProgress(null), 1500);
    }
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;
    setFeedback(null);
    try {
      await updateMediaMetadata(editingAsset.id, {
        title: editingAsset.title,
        alt: editingAsset.alt,
        caption: editingAsset.caption,
        aspectRatio: editingAsset.aspectRatio,
      });
      await onReload();
      setEditingAsset(null);
      setFeedback({ kind: 'ok', text: `Updated metadata for "${editingAsset.title}".` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Metadata update failed.',
      });
    }
  };

  const handleSafeDelete = async () => {
    if (!confirmDelete) return;
    setFeedback(null);
    try {
      const result = await deleteMediaAsset(confirmDelete, snapshot);
      await onReload();
      if (result.storageCleanupFailed) {
        setFeedback({
          kind: 'warn',
          text:
            result.warning ??
            `Deleted metadata for "${confirmDelete.title}", but storage object cleanup failed. Remove the orphaned file manually in Supabase Storage.`,
        });
      } else if (result.storageAlreadyMissing) {
        setFeedback({
          kind: 'ok',
          text: `Deleted asset "${confirmDelete.title}". Note: storage object was already absent.`,
        });
      } else {
        setFeedback({ kind: 'ok', text: `Deleted asset "${confirmDelete.title}".` });
      }
      setConfirmDelete(null);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Delete blocked.',
      });
      setConfirmDelete(null);
    }
  };

  const handleOpenPrivate = async (asset: MediaAssetRecord) => {
    if (!asset.storagePath) return;
    setFeedback(null);
    try {
      const signed = await createPrivateMediaSignedUrl(asset.storagePath, 60);
      setSignedPreview({ asset, url: signed });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not sign private asset URL.',
      });
    }
  };

  const handleCopyId = (id: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(id).catch(() => {});
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
          Media &amp; Document Library
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Magic-byte validated uploads to <span className="font-mono-tabular">portfolio-media</span>{' '}
          (public) or <span className="font-mono-tabular">portfolio-private</span> (admin 60s
          signed URLs). Active references are checked before deletion.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
              : feedback.kind === 'warn'
                ? 'border-amber-300 bg-amber-50/80 text-amber-900'
                : 'border-rose-200 bg-rose-50/70 text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Upload Form */}
      <form
        onSubmit={handleUpload}
        className="p-5 rounded-2xl border border-slate-200/90 bg-white space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
          <Upload size={15} className="text-[#2563EB]" />
          <span>Upload Validated Asset</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              File (JPEG, PNG, WebP, GIF, or Private PDF)
            </label>
            <input
              type="file"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                setFile(picked);
                if (picked && !uploadTitle) {
                  setUploadTitle(picked.name.replace(/\.[^/.]+$/, ''));
                }
              }}
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-medium file:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Asset Title</label>
            <input
              type="text"
              required
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="Descriptive title"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Storage Visibility
            </label>
            <select
              value={uploadVisibility}
              onChange={(e) => setUploadVisibility(e.target.value as 'public' | 'private')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
            >
              <option value="public">Public (portfolio-media · max 10 MB)</option>
              <option value="private">Private (portfolio-private · max 20 MB)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Alt Text</label>
            <input
              type="text"
              value={uploadAlt}
              onChange={(e) => setUploadAlt(e.target.value)}
              placeholder="Accessible image description"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Caption</label>
            <input
              type="text"
              value={uploadCaption}
              onChange={(e) => setUploadCaption(e.target.value)}
              placeholder="Optional monograph caption"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Aspect Ratio</label>
            <select
              value={uploadAspect}
              onChange={(e) =>
                setUploadAspect(e.target.value as MediaAssetRecord['aspectRatio'])
              }
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
            >
              <option value="auto">Auto</option>
              <option value="16:9">16:9 Widescreen</option>
              <option value="4:3">4:3 Standard</option>
              <option value="1:1">1:1 Square</option>
              <option value="9:16">9:16 Vertical</option>
            </select>
          </div>
        </div>

        {uploadProgress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-600">
              <span>{uploadProgress.stage}</span>
              <span className="font-mono-tabular">{uploadProgress.percent}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#2563EB] transition-all duration-200"
                style={{ width: `${uploadProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={uploading || !file}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <Upload size={13} />
            <span>{uploading ? 'Validating & Uploading…' : 'Upload to Storage'}</span>
          </button>
        </div>
      </form>

      {/* Filter Toolbar */}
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
            placeholder="Search assets by title, ID, or MIME…"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'public', label: 'Public' },
              { id: 'private', label: 'Private' },
              { id: 'orphans', label: `Unreferenced (${orphanIds.size})` },
            ] as const
          ).map((vis) => (
            <button
              key={vis.id}
              type="button"
              onClick={() => setVisibilityFilter(vis.id)}
              className={`px-3 py-1 text-xs font-medium rounded-md ${
                visibilityFilter === vis.id
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {vis.label}
            </button>
          ))}
        </div>
      </div>

      {/* Edit Metadata Modal */}
      {editingAsset && (
        <form
          onSubmit={handleSaveMetadata}
          className="p-5 rounded-2xl border border-[#2563EB]/30 bg-white space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Edit Asset Metadata ({editingAsset.id})
            </h3>
            <button
              type="button"
              onClick={() => setEditingAsset(null)}
              className="text-slate-400 hover:text-[#0F172A]"
            >
              <X size={16} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={editingAsset.title}
              onChange={(e) =>
                setEditingAsset((a) => (a ? { ...a, title: e.target.value } : null))
              }
              placeholder="Title"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200"
            />
            <input
              type="text"
              value={editingAsset.alt}
              onChange={(e) =>
                setEditingAsset((a) => (a ? { ...a, alt: e.target.value } : null))
              }
              placeholder="Alt text"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200"
            />
            <input
              type="text"
              value={editingAsset.caption ?? ''}
              onChange={(e) =>
                setEditingAsset((a) => (a ? { ...a, caption: e.target.value } : null))
              }
              placeholder="Caption"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
            >
              Save Metadata
            </button>
          </div>
        </form>
      )}

      {/* Asset Grid */}
      {filteredAssets.length === 0 ? (
        <div className="p-8 rounded-2xl border border-dashed border-slate-300 bg-white text-center text-sm text-slate-500">
          No media assets match your filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAssets.map((asset) => {
            const isPrivate = asset.visibility === 'private';
            const refs = findAssetReferences(asset.id, snapshot);
            return (
              <article
                key={asset.id}
                className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden flex flex-col"
              >
                <div className="aspect-video bg-slate-100 flex items-center justify-center overflow-hidden">
                  {isPrivate ? (
                    <div className="flex flex-col items-center gap-1.5 text-slate-500">
                      <FileLock2 size={24} className="text-[#2563EB]" />
                      <span className="text-[11px] font-medium">Private Storage Asset</span>
                    </div>
                  ) : sanitizeMediaSrc(asset.url) ? (
                    <img
                      src={sanitizeMediaSrc(asset.url) ?? undefined}
                      alt={asset.alt}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-slate-400">
                      <span className="text-[11px] font-medium">Blocked invalid media URL</span>
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] truncate">
                        {asset.title}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular truncate">
                        {asset.mimeType} · {isPrivate ? 'private' : 'public'}
                        {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
                      </div>
                    </div>
                    <span
                      title={
                        refs.inUse
                          ? `Referenced by: ${refs.references.join(', ')}`
                          : 'No CMS references'
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded border shrink-0 ${
                        refs.inUse
                          ? 'bg-[#2563EB]/8 text-[#2563EB] border-[#2563EB]/25'
                          : 'bg-slate-50 text-slate-500 border-slate-200'
                      }`}
                    >
                      <Link2 size={10} />
                      <span>{refs.inUse ? `${refs.references.length} linked` : 'Unused'}</span>
                    </span>
                  </div>

                  <div className="mt-auto pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => handleCopyId(asset.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-slate-600 hover:text-[#2563EB]"
                    >
                      {copiedId === asset.id ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedId === asset.id ? 'Copied ID' : asset.id}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      {isPrivate && asset.storagePath && (
                        <button
                          type="button"
                          onClick={() => void handleOpenPrivate(asset)}
                          title="Preview via 60s Signed URL"
                          className="p-1.5 rounded-md border border-slate-200 text-[#2563EB] hover:bg-slate-50"
                        >
                          <ExternalLink size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingAsset({ ...asset })}
                        title="Edit metadata"
                        className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-[#0F172A]"
                      >
                        <Edit3 size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(asset)}
                        title="Delete asset"
                        className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Ephemeral 60s Signed URL Preview Modal */}
      {signedPreview && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSignedPreview(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-[#0F172A]">
                  {signedPreview.asset.title}
                </div>
                <div className="text-[11px] text-slate-500">
                  Private bucket preview · ephemeral 60-second signed URL
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSignedPreview(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 bg-slate-50 flex flex-col items-center gap-4">
              {signedPreview.asset.mimeType.startsWith('image/') ? (
                sanitizeMediaSrc(signedPreview.url) ? (
                  <img
                    src={sanitizeMediaSrc(signedPreview.url) ?? undefined}
                    alt={signedPreview.asset.alt}
                    referrerPolicy="no-referrer"
                    className="max-h-[55vh] w-auto rounded-lg object-contain"
                  />
                ) : (
                  <p className="text-xs text-rose-600">Blocked invalid signed preview URL.</p>
                )
              ) : (
                <div className="p-6 text-center space-y-3">
                  <FileLock2 size={32} className="mx-auto text-[#2563EB]" />
                  <p className="text-xs text-slate-600">
                    Document verified ({signedPreview.asset.mimeType}). Open in a secure tab before
                    the 60s signature expires:
                  </p>
                  {sanitizeHttpUrl(signedPreview.url) && (
                    <a
                      href={sanitizeHttpUrl(signedPreview.url) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
                    >
                      <ExternalLink size={13} />
                      <span>Open Signed Document</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full p-6 rounded-2xl bg-white border border-slate-200 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#0F172A]">
              Confirm Safe Asset Deletion
            </h3>
            <p className="text-sm text-slate-600">
              Attempt to delete{' '}
              <span className="font-semibold text-[#0F172A]">{confirmDelete.title}</span>. Deletion
              will be blocked automatically if any profile, project, or documentation record still
              references this asset.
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
                onClick={() => void handleSafeDelete()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                Verify &amp; Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
