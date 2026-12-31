import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Ban,
  CheckCircle2,
  EyeOff,
  Lock,
  MessageSquareQuote,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteClientReview,
  saveClientReview,
  setClientReviewStatus,
  setFeaturedClientReview,
} from '../../../cms/admin/adminService';
import { ClientReviewRecord, ClientReviewStatus } from '../../../cms/schema';
import { clientReviewSchema } from '../../../cms/validation';

interface AdminReviewsPanelProps {
  reviews: ClientReviewRecord[];
  schemaReady: boolean;
  onReload: () => Promise<void>;
}

const STATUS_TABS: Array<{ id: 'all' | ClientReviewStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'draft', label: 'Draft' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'archived', label: 'Archived' },
];

const STATUS_BADGE: Record<ClientReviewStatus, string> = {
  pending: 'bg-sky-50 text-sky-700 border-sky-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  draft: 'bg-amber-50 text-amber-800 border-amber-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  archived: 'bg-slate-100 text-slate-600 border-slate-200',
};

const STATUS_LABEL: Record<ClientReviewStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  draft: 'Draft',
  rejected: 'Rejected',
  archived: 'Archived',
};

interface FormState {
  id?: string;
  clientName: string;
  organisation: string;
  serviceOrProject: string;
  reviewText: string;
  rating: string;
  status: ClientReviewStatus;
  featured: boolean;
  order: string;
}

const EMPTY_FORM: FormState = {
  clientName: '',
  organisation: '',
  serviceOrProject: '',
  reviewText: '',
  rating: '',
  status: 'draft',
  featured: false,
  order: '0',
};

function recordToForm(review: ClientReviewRecord): FormState {
  return {
    id: review.id,
    clientName: review.clientName,
    organisation: review.organisation ?? '',
    serviceOrProject: review.serviceOrProject ?? '',
    reviewText: review.reviewText,
    rating: typeof review.rating === 'number' ? String(review.rating) : '',
    status: review.status,
    featured: review.featured,
    order: String(review.order ?? 0),
  };
}

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatConsentLanguage(lang?: 'en' | 'sw'): string {
  if (lang === 'sw') return 'Kiswahili';
  if (lang === 'en') return 'English';
  return 'Not recorded';
}

export const AdminReviewsPanel: React.FC<AdminReviewsPanelProps> = ({
  reviews,
  schemaReady,
  onReload,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | ClientReviewStatus>('all');
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ClientReviewRecord | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const counts = useMemo(() => {
    const pending = reviews.filter((r) => r.status === 'pending').length;
    const approved = reviews.filter((r) => r.status === 'approved').length;
    const draft = reviews.filter((r) => r.status === 'draft').length;
    const rejected = reviews.filter((r) => r.status === 'rejected').length;
    const archived = reviews.filter((r) => r.status === 'archived').length;
    return { all: reviews.length, pending, approved, draft, rejected, archived };
  }, [reviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((review) => {
      if (statusFilter !== 'all' && review.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        review.clientName,
        review.organisation ?? '',
        review.serviceOrProject ?? '',
        review.reviewText,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [reviews, statusFilter, search]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFeedback(null);
    setEditorOpen(true);
  };

  const openEdit = (review: ClientReviewRecord) => {
    if (review.source === 'public') return;
    setForm(recordToForm(review));
    setFieldErrors({});
    setFeedback(null);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditorOpen(false);
    setFieldErrors({});
  };

  const submitForm = async (overrideStatus?: ClientReviewStatus) => {
    const nextStatus = overrideStatus ?? form.status;
    const nextFeatured = nextStatus === 'approved' ? form.featured : false;
    const parsedOrder = Number.parseInt(form.order, 10);
    const parsedRating = form.rating === '' ? null : Number.parseInt(form.rating, 10);

    const validation = clientReviewSchema.safeParse({
      id: form.id,
      clientName: form.clientName,
      organisation: form.organisation,
      serviceOrProject: form.serviceOrProject,
      reviewText: form.reviewText,
      rating: Number.isNaN(parsedRating as number) ? undefined : parsedRating,
      status: nextStatus,
      featured: nextFeatured,
      order: Number.isNaN(parsedOrder) ? 0 : parsedOrder,
    });

    if (!validation.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of validation.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setFeedback({
        kind: 'error',
        text: validation.error.issues[0]?.message ?? 'Please review the highlighted fields.',
      });
      return;
    }

    setFieldErrors({});
    setSaving(true);
    setFeedback(null);
    try {
      await saveClientReview(validation.data);
      await onReload();
      setEditorOpen(false);
      setForm(EMPTY_FORM);
      setFeedback({
        kind: 'ok',
        text:
          nextStatus === 'approved'
            ? 'Review saved and approved for public display.'
            : nextStatus === 'archived'
              ? 'Review saved and archived.'
              : 'Review saved as a private draft.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save review.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (review: ClientReviewRecord, status: ClientReviewStatus) => {
    setBusyId(review.id);
    setFeedback(null);
    try {
      await setClientReviewStatus(review.id, status);
      await onReload();
      setFeedback({
        kind: 'ok',
        text:
          status === 'approved'
            ? `"${review.clientName}" is now approved and visible publicly.`
            : status === 'rejected'
              ? `"${review.clientName}" has been rejected and kept private.`
              : status === 'archived'
                ? `"${review.clientName}" has been archived and removed from public view.`
                : status === 'pending'
                  ? `"${review.clientName}" has been returned to the pending queue.`
                  : `"${review.clientName}" has been unpublished and returned to drafts.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to update review status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFeatured = async (review: ClientReviewRecord) => {
    setBusyId(review.id);
    setFeedback(null);
    try {
      await setFeaturedClientReview(review.id, !review.featured);
      await onReload();
      setFeedback({
        kind: 'ok',
        text: !review.featured
          ? `"${review.clientName}" is now featured on the homepage widget.`
          : `"${review.clientName}" is no longer featured.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to update featured review.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    setFeedback(null);
    try {
      await deleteClientReview(confirmDelete.id, confirmDelete.clientName);
      setConfirmDelete(null);
      await onReload();
      setFeedback({
        kind: 'ok',
        text: 'Client review permanently deleted.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete review.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F172A]">
            Client Reviews
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review owner entries and client submissions from <code className="font-mono text-xs">/review</code>. Only approved reviews appear publicly.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={!schemaReady}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
        >
          <Plus size={15} />
          <span>Add Review</span>
        </button>
      </div>

      {!schemaReady && (
        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/80 flex items-start gap-3">
          <AlertTriangle size={18} className="text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-amber-900">
            <div className="font-semibold">Database migration required</div>
            <p>
              The <code className="font-mono">public.cms_reviews</code> table is not available yet.
              Apply <code className="font-mono">supabase/migrations/0010_client_reviews.sql</code>{' '}
              and{' '}
              <code className="font-mono">
                supabase/migrations/0011_client_reviews_public_submissions.sql
              </code>{' '}
              in the Supabase SQL Editor, then refresh this page.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="opacity-70 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter reviews by status">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#2563EB]/10 text-[#2563EB]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.label}{' '}
                <span className="font-mono-tabular text-[11px] opacity-75">
                  ({counts[tab.id]})
                </span>
              </button>
            );
          })}
        </div>

        <label className="relative flex items-center w-full md:w-64">
          <Search size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reviews…"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
        </label>
      </div>

      {/* Reviews list */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <MessageSquareQuote size={18} />
          </div>
          <div className="text-sm font-semibold text-[#0F172A]">
            {reviews.length === 0 ? 'No client reviews yet' : 'No reviews match this filter'}
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {reviews.length === 0
              ? 'Add verified client feedback here. Only reviews you approve will appear on the public desktop widget.'
              : 'Try switching status tabs or clearing your search query.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {filtered.map((review) => {
            const busy = busyId === review.id;
            const isPublicSubmission = review.source === 'public';
            return (
              <article
                key={review.id}
                className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-sm flex flex-col gap-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-[#0F172A]">
                        {review.clientName}
                      </h2>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${STATUS_BADGE[review.status]}`}
                      >
                        {STATUS_LABEL[review.status]}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${
                          isPublicSubmission
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {isPublicSubmission ? 'Client Submission' : 'Owner Entry'}
                      </span>
                      {review.featured && review.status === 'approved' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border border-[#2563EB]/30 bg-[#2563EB]/10 text-[#2563EB]">
                          <Star size={11} className="fill-current" aria-hidden="true" />
                          <span>Featured</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      {review.organisation && <span>{review.organisation}</span>}
                      {review.serviceOrProject && (
                        <span className="text-slate-600 font-medium">
                          {review.serviceOrProject}
                        </span>
                      )}
                      <span className="font-mono-tabular">Order: {review.order}</span>
                      <span>Updated {formatDate(review.updatedAt)}</span>
                    </div>
                  </div>

                  {typeof review.rating === 'number' && (
                    <div
                      aria-label={`Rated ${review.rating} out of 5`}
                      className="flex items-center gap-0.5 text-amber-500 shrink-0"
                    >
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Star
                          key={index}
                          size={13}
                          className={
                            index < review.rating!
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-200'
                          }
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                  )}
                </div>

                <blockquote className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  “{review.reviewText}”
                </blockquote>

                {(isPublicSubmission || review.consentGiven) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-slate-50 border border-slate-200/75 px-3 py-2 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <ShieldCheck size={12} aria-hidden="true" />
                      <span>{review.consentGiven ? 'Consent recorded' : 'Consent not recorded'}</span>
                    </span>
                    <span>Language: {formatConsentLanguage(review.consentLanguage)}</span>
                    {review.consentAt && <span>At: {formatDateTime(review.consentAt)}</span>}
                    {review.consentVersion && (
                      <span className="font-mono">Version: {review.consentVersion}</span>
                    )}
                    {typeof review.spamScore === 'number' && review.spamScore > 0 && (
                      <span className="font-mono text-amber-700">
                        Spam score: {review.spamScore}
                      </span>
                    )}
                  </div>
                )}

                {isPublicSubmission && (
                  <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Lock size={11} aria-hidden="true" />
                    <span>
                      Client-submitted feedback is read-only to preserve the original wording.
                    </span>
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    {!isPublicSubmission && (
                      <button
                        type="button"
                        onClick={() => openEdit(review)}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] disabled:opacity-50"
                      >
                        <Pencil size={12} />
                        <span>Edit</span>
                      </button>
                    )}

                    {review.status !== 'approved' ? (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(review, 'approved')}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <CheckCircle2 size={12} />
                        <span>Approve &amp; Publish</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleToggleFeatured(review)}
                          disabled={busy}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium disabled:opacity-50 ${
                            review.featured
                              ? 'border-[#2563EB]/40 bg-[#2563EB]/10 text-[#2563EB] hover:bg-[#2563EB]/15'
                              : 'border-slate-200 text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB]'
                          }`}
                        >
                          <Star size={12} className={review.featured ? 'fill-current' : ''} />
                          <span>{review.featured ? 'Unfeature' : 'Feature'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleStatusChange(review, isPublicSubmission ? 'pending' : 'draft')
                          }
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <EyeOff size={12} />
                          <span>Unpublish</span>
                        </button>
                      </>
                    )}

                    {review.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(review, 'rejected')}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Ban size={12} />
                        <span>Reject</span>
                      </button>
                    )}

                    {review.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(review, 'archived')}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Archive size={12} />
                        <span>Archive</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setConfirmDelete(review)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 size={12} />
                    <span>Delete</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-editor-title"
          onClick={closeEditor}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="review-editor-title" className="font-display text-lg font-semibold text-[#0F172A]">
                {form.id ? 'Edit Client Review' : 'Add Client Review'}
              </h2>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Close editor"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Client Name *</span>
                <input
                  type="text"
                  value={form.clientName}
                  onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))}
                  maxLength={120}
                  placeholder="Full name or approved attribution"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
                {fieldErrors.clientName && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.clientName}</p>
                )}
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Organisation (optional)</span>
                <input
                  type="text"
                  value={form.organisation}
                  onChange={(e) => setForm((f) => ({ ...f, organisation: e.target.value }))}
                  maxLength={120}
                  placeholder="Company or team"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
                {fieldErrors.organisation && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.organisation}</p>
                )}
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  Service or Project (optional)
                </span>
                <input
                  type="text"
                  value={form.serviceOrProject}
                  onChange={(e) => setForm((f) => ({ ...f, serviceOrProject: e.target.value }))}
                  maxLength={120}
                  placeholder="e.g. Web Platform Build"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
                {fieldErrors.serviceOrProject && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.serviceOrProject}</p>
                )}
              </label>

              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Review Text *</span>
                <textarea
                  value={form.reviewText}
                  onChange={(e) => setForm((f) => ({ ...f, reviewText: e.target.value }))}
                  rows={5}
                  maxLength={2000}
                  placeholder="Exact verified feedback from the client (15–2,000 characters)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="text-rose-600">{fieldErrors.reviewText ?? ''}</span>
                  <span className="font-mono-tabular">{form.reviewText.length}/2000</span>
                </div>
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Rating (optional)</span>
                <select
                  value={form.rating}
                  onChange={(e) => setForm((f) => ({ ...f, rating: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                >
                  <option value="">No rating provided</option>
                  <option value="5">5 / 5 stars</option>
                  <option value="4">4 / 5 stars</option>
                  <option value="3">3 / 5 stars</option>
                  <option value="2">2 / 5 stars</option>
                  <option value="1">1 / 5 stars</option>
                </select>
                {fieldErrors.rating && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.rating}</p>
                )}
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Display Order</span>
                <input
                  type="number"
                  min={0}
                  max={9999}
                  step={1}
                  value={form.order}
                  onChange={(e) => setForm((f) => ({ ...f, order: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
                {fieldErrors.order && (
                  <p className="text-[11px] text-rose-600">{fieldErrors.order}</p>
                )}
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Status</span>
                <select
                  value={form.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value as ClientReviewStatus;
                    setForm((f) => ({
                      ...f,
                      status: nextStatus,
                      featured: nextStatus === 'approved' ? f.featured : false,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                >
                  <option value="draft">Draft (private)</option>
                  <option value="approved">Approved (public)</option>
                  <option value="archived">Archived (hidden)</option>
                </select>
              </label>

              <label className="flex items-center gap-2.5 pt-6 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.status === 'approved' && form.featured}
                  disabled={form.status !== 'approved'}
                  onChange={(e) => setForm((f) => ({ ...f, featured: e.target.checked }))}
                  className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                />
                <span className="text-xs font-medium text-slate-700">
                  Feature on homepage widget
                </span>
              </label>
            </div>
            {fieldErrors.featured && (
              <p className="text-[11px] text-rose-600 -mt-2">{fieldErrors.featured}</p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void submitForm('draft')}
                disabled={saving}
                className="px-4 py-2 rounded-xl border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Draft'}
              </button>
              <button
                type="button"
                onClick={() => void submitForm('approved')}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save & Approve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-native Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-review-title"
          onClick={() => {
            if (!busyId) setConfirmDelete(null);
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-review-title" className="font-display text-base font-semibold text-[#0F172A]">
              Delete Client Review?
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently remove the review from{' '}
              <strong className="text-[#0F172A]">{confirmDelete.clientName}</strong>. This action
              cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={busyId === confirmDelete.id}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={busyId === confirmDelete.id}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
              >
                {busyId === confirmDelete.id ? 'Deleting…' : 'Delete Review'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
