import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Inbox,
  Mail,
  Search,
  Trash2,
} from 'lucide-react';
import {
  deleteContactEnquiry,
  updateContactEnquiry,
} from '../../../cms/admin/adminService';
import { ContactEnquiryRecord, ContactEnquiryStatus } from '../../../cms/schema';
import { sanitizeMailtoHref } from '../../../cms/validation';

interface AdminEnquiriesPanelProps {
  enquiries: ContactEnquiryRecord[];
  schemaReady: boolean;
  onReload: () => Promise<void>;
}

const STATUS_TABS: Array<{ id: 'all' | ContactEnquiryStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'read', label: 'Read' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'replied', label: 'Replied' },
  { id: 'archived', label: 'Archived' },
];

const STATUS_BADGE: Record<ContactEnquiryStatus, string> = {
  new: 'bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/30',
  read: 'bg-slate-100 text-slate-700 border-slate-200',
  in_progress: 'bg-amber-50 text-amber-800 border-amber-200',
  replied: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  archived: 'bg-slate-50 text-slate-500 border-slate-200',
};

export const AdminEnquiriesPanel: React.FC<AdminEnquiriesPanelProps> = ({
  enquiries,
  schemaReady,
  onReload,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | ContactEnquiryStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(enquiries[0]?.id ?? null);
  const [notesDraft, setNotesDraft] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ContactEnquiryRecord | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enquiries.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.senderName} ${item.senderEmail} ${item.topic} ${item.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enquiries, statusFilter, search]);

  const selected = useMemo(
    () => filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId]
  );

  const handleSelect = async (item: ContactEnquiryRecord) => {
    setSelectedId(item.id);
    setNotesDraft(item.adminNotes ?? '');
    setFeedback(null);

    if (item.status === 'new') {
      try {
        await updateContactEnquiry(item.id, {
          status: 'read',
          adminNotes: item.adminNotes,
          markReadNow: true,
        });
        await onReload();
      } catch {
        // Non-blocking auto-read transition; admin can still update explicitly
      }
    }
  };

  const handleStatusUpdate = async (status: ContactEnquiryStatus, notes?: string) => {
    if (!selected) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateContactEnquiry(selected.id, {
        status,
        adminNotes: notes ?? notesDraft,
        markReadNow: status === 'read' || !selected.readAt,
      });
      await onReload();
      setFeedback({ kind: 'ok', text: `Updated enquiry status to "${status}".` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to update enquiry.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setSaving(true);
    setFeedback(null);
    try {
      await deleteContactEnquiry(confirmDelete.id, confirmDelete.senderName);
      if (selectedId === confirmDelete.id) {
        setSelectedId(null);
      }
      setConfirmDelete(null);
      await onReload();
      setFeedback({ kind: 'ok', text: 'Enquiry permanently deleted.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Delete failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!schemaReady) {
    return (
      <div className="p-6 rounded-2xl border border-amber-200 bg-amber-50/70 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
          <AlertTriangle size={16} />
          <span>Migration 0003 Required for Enquiries Inbox</span>
        </div>
        <p className="text-xs text-amber-800 leading-relaxed">
          The <span className="font-mono-tabular">public.cms_contact_enquiries</span> table was not
          found in your Supabase database. Apply{' '}
          <span className="font-mono-tabular">
            supabase/migrations/0003_milestone5_enquiries_indexes_lifecycle.sql
          </span>{' '}
          to enable encrypted private storage, spam tracking, and CMS enquiry triage.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
          Contact Enquiries Inbox
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Private server-validated enquiries protected by admin-only PostgreSQL RLS.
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

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by sender, email, topic, or message…"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                statusFilter === tab.id
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-white text-center space-y-2">
          <Inbox size={22} className="mx-auto text-slate-400" />
          <div className="text-sm font-medium text-slate-700">No enquiries in this view</div>
          <p className="text-xs text-slate-500">
            Submitted messages from the Contact app will appear here once received.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Enquiry List */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100 overflow-hidden max-h-[620px] overflow-y-auto os-scroll">
            {filtered.map((item) => {
              const active = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleSelect(item)}
                  className={`w-full p-4 text-left transition-colors space-y-1.5 ${
                    active ? 'bg-[#2563EB]/6' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A] truncate">
                      {item.senderName}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-medium rounded border capitalize ${STATUS_BADGE[item.status]}`}
                    >
                      {item.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {item.topic} · {item.senderEmail}
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{item.message}</p>
                  <div className="text-[10px] font-mono-tabular text-slate-400">
                    {new Date(item.createdAt).toLocaleString()}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail & Triage Pane */}
          {selected && (
            <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                    {selected.senderName}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1">
                    {sanitizeMailtoHref(selected.senderEmail) ? (
                      <a
                        href={sanitizeMailtoHref(selected.senderEmail)}
                        className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                      >
                        <Mail size={12} />
                        <span>{selected.senderEmail}</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Mail size={12} />
                        <span>{selected.senderEmail}</span>
                      </span>
                    )}
                    <span>·</span>
                    <span>Topic: {selected.topic}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleStatusUpdate('archived')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:border-slate-300"
                  >
                    <Archive size={12} />
                    <span>Archive</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmDelete(selected)}
                    className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                    title="Delete enquiry"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-sm text-[#0F172A] whitespace-pre-line leading-relaxed select-text">
                {selected.message}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] text-slate-500 font-mono-tabular">
                <div>
                  <div className="text-slate-400">Received</div>
                  <div>{new Date(selected.createdAt).toLocaleDateString()}</div>
                </div>
                <div>
                  <div className="text-slate-400">Read At</div>
                  <div>{selected.readAt ? new Date(selected.readAt).toLocaleDateString() : 'Unread'}</div>
                </div>
                <div>
                  <div className="text-slate-400">Email Relay</div>
                  <div>{selected.emailDispatchStatus}</div>
                </div>
                <div>
                  <div className="text-slate-400">Spam Score</div>
                  <div>{selected.spamScore}/100</div>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Internal Admin Notes &amp; Status
                </label>
                <textarea
                  rows={3}
                  value={notesDraft || selected.adminNotes || ''}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Private follow-up notes (never visible publicly)…"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 resize-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['read', 'in_progress', 'replied', 'archived'] as ContactEnquiryStatus[]).map(
                      (nextStatus) => (
                        <button
                          key={nextStatus}
                          type="button"
                          disabled={saving}
                          onClick={() => void handleStatusUpdate(nextStatus, notesDraft || selected.adminNotes)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border capitalize transition-colors ${
                            selected.status === nextStatus
                              ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB]'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-[#2563EB]/40'
                          }`}
                        >
                          {nextStatus.replace('_', ' ')}
                        </button>
                      )
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void handleStatusUpdate(selected.status, notesDraft || selected.adminNotes)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                  >
                    <CheckCircle2 size={13} />
                    <span>Save Notes</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full p-6 rounded-2xl bg-white border border-slate-200 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <Clock size={16} className="text-rose-600" />
              <span>Confirm Enquiry Deletion</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Permanently delete the enquiry from{' '}
              <span className="font-semibold text-[#0F172A]">{confirmDelete.senderName}</span> (
              {confirmDelete.senderEmail})? This cannot be undone.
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
                onClick={() => void handleDelete()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                Delete Enquiry
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
