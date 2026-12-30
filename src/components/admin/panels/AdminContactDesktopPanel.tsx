import React, { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import {
  saveContactInformation,
  saveDesktopAppConfig,
} from '../../../cms/admin/adminService';
import {
  ContactChannel,
  ContactInformationRecord,
  DesktopAppConfigRecord,
  PortfolioContentSnapshot,
} from '../../../cms/schema';

interface PanelProps {
  snapshot: PortfolioContentSnapshot;
  onReload: () => Promise<void>;
}

export const AdminContactPanel: React.FC<PanelProps> = ({ snapshot, onReload }) => {
  const [form, setForm] = useState<ContactInformationRecord>(() => ({
    ...snapshot.contactInformation,
  }));
  const [topicsText, setTopicsText] = useState(
    snapshot.contactInformation.inquiryTopics.join(', ')
  );
  const [channels, setChannels] = useState<ContactChannel[]>(
    () => snapshot.contactInformation.channels
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [whatsappInput, setWhatsappInput] = useState('');

  const addWhatsApp = () => {
    // Accepts "+254 712 345 678", "254712345678" or a local Kenyan "0712 345 678".
    let digits = whatsappInput.replace(/\D/g, '');
    if (digits.length === 10 && digits.startsWith('0')) digits = `254${digits.slice(1)}`;
    if (digits.length < 9 || digits.length > 15) {
      setFeedback({
        kind: 'error',
        text: 'Enter a WhatsApp number with its country code, for example +254 712 345 678.',
      });
      return;
    }
    setFeedback(null);
    setChannels((prev) => [
      ...prev.filter((c) => !/wa\.me/i.test(c.href ?? '')),
      {
        id: `ch-${crypto.randomUUID().slice(0, 8)}`,
        label: 'WhatsApp',
        value: `+${digits}`,
        href: `https://wa.me/${digits}`,
      },
    ]);
    setWhatsappInput('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await saveContactInformation({
        ...form,
        inquiryTopics: topicsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        channels,
      });
      await onReload();
      setFeedback({ kind: 'ok', text: 'Contact configuration saved to Supabase.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
          Contact Information &amp; Channels
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Drives the desktop Contact widget, Contact app, email dispatch, and inquiry topic options.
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Primary Email
            </label>
            <input
              type="email"
              value={form.primaryEmail}
              onChange={(e) => setForm((f) => ({ ...f, primaryEmail: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Inquiry Topics (comma-separated)
            </label>
            <input
              type="text"
              value={topicsText}
              onChange={(e) => setTopicsText(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Availability Note
          </label>
          <textarea
            rows={2}
            value={form.availabilityNote}
            onChange={(e) => setForm((f) => ({ ...f, availabilityNote: e.target.value }))}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-200/80">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0F172A]">Public Channels</span>
            <button
              type="button"
              onClick={() =>
                setChannels((prev) => [
                  ...prev,
                  {
                    id: `ch-${crypto.randomUUID().slice(0, 8)}`,
                    label: '',
                    value: '',
                    href: '',
                  },
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200"
            >
              <Plus size={13} />
              <span>Add Channel</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-3">
            <span className="text-xs font-medium text-slate-700">Quick add WhatsApp</span>
            <input
              type="tel"
              placeholder="+254 712 345 678"
              value={whatsappInput}
              onChange={(e) => setWhatsappInput(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
            />
            <button
              type="button"
              onClick={addWhatsApp}
              disabled={!whatsappInput.trim()}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:border-[#2563EB]/40 disabled:opacity-40"
            >
              Add chat link
            </button>
            <span className="text-[11px] text-slate-500">Then press Save below. Appears in the desktop Contact widget, Contact app, and assistant.</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 mr-1">Quick add:</span>
            {[
              { label: 'LinkedIn', href: 'https://linkedin.com/in/', placeholder: 'linkedin.com/in/your-handle' },
              { label: 'Instagram', href: 'https://instagram.com/', placeholder: '@handle' },
              { label: 'GitHub', href: 'https://github.com/', placeholder: 'github.com/username' },
              { label: 'X', href: 'https://x.com/', placeholder: '@handle' },
              { label: 'YouTube', href: 'https://youtube.com/@', placeholder: '@channel' },
              { label: 'Telegram', href: 'https://t.me/', placeholder: '@username' },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  setChannels((prev) => [
                    ...prev,
                    {
                      id: `ch-${crypto.randomUUID().slice(0, 8)}`,
                      label: preset.label,
                      value: preset.placeholder,
                      href: preset.href,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
              >
                <Plus size={11} />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
          {channels.map((ch, idx) => (
            <div key={ch.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input
                type="text"
                placeholder="Label"
                value={ch.label}
                onChange={(e) =>
                  setChannels((prev) =>
                    prev.map((c, i) => (i === idx ? { ...c, label: e.target.value } : c))
                  )
                }
                className="sm:col-span-3 px-3 py-2 text-xs rounded-lg border border-slate-200"
              />
              <input
                type="text"
                placeholder="Value"
                value={ch.value}
                onChange={(e) =>
                  setChannels((prev) =>
                    prev.map((c, i) => (i === idx ? { ...c, value: e.target.value } : c))
                  )
                }
                className="sm:col-span-4 px-3 py-2 text-xs rounded-lg border border-slate-200"
              />
              <input
                type="text"
                placeholder="Link (https://... or mailto:...)"
                value={ch.href ?? ''}
                onChange={(e) =>
                  setChannels((prev) =>
                    prev.map((c, i) => (i === idx ? { ...c, href: e.target.value } : c))
                  )
                }
                className="sm:col-span-4 px-3 py-2 text-xs rounded-lg border border-slate-200"
              />
              <button
                type="button"
                onClick={() => setChannels((prev) => prev.filter((_, i) => i !== idx))}
                className="sm:col-span-1 p-2 rounded-lg border border-rose-200 text-rose-600 justify-self-end"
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
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
          >
            <Save size={14} />
            <span>{saving ? 'Saving…' : 'Save Contact Information'}</span>
          </button>
        </div>
      </div>
    </form>
  );
};

export const AdminDesktopConfigPanel: React.FC<PanelProps> = ({ snapshot, onReload }) => {
  const [editing, setEditing] = useState<DesktopAppConfigRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setFeedback(null);
    try {
      await saveDesktopAppConfig(editing);
      await onReload();
      setEditing(null);
      setFeedback({ kind: 'ok', text: `Updated "${editing.title}" configuration.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#0F172A]">
          Desktop Application Configuration
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Manage app labels, descriptions, icon keys, visibility, ordering, and pinned states.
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
              <label className="block text-xs font-medium text-slate-700 mb-1">App Title</label>
              <input
                type="text"
                value={editing.title}
                onChange={(e) => setEditing((a) => (a ? { ...a, title: e.target.value } : null))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Short Desktop Label
              </label>
              <input
                type="text"
                value={editing.shortLabel}
                onChange={(e) =>
                  setEditing((a) => (a ? { ...a, shortLabel: e.target.value } : null))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Order</label>
              <input
                type="number"
                value={editing.order}
                onChange={(e) =>
                  setEditing((a) => (a ? { ...a, order: Number(e.target.value) } : null))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Subtitle</label>
            <input
              type="text"
              value={editing.subtitle}
              onChange={(e) => setEditing((a) => (a ? { ...a, subtitle: e.target.value } : null))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            {(
              [
                { key: 'enabled', label: 'Enabled' },
                { key: 'showOnDesktop', label: 'Show on Desktop' },
                { key: 'pinnedToTaskbar', label: 'Default Taskbar Pin' },
                { key: 'pinnedToStart', label: 'Default Start Menu Pin' },
              ] as const
            ).map((opt) => (
              <label key={opt.key} className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing[opt.key]}
                  onChange={(e) =>
                    setEditing((a) => (a ? { ...a, [opt.key]: e.target.checked } : null))
                  }
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span>{opt.label}</span>
              </label>
            ))}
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
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] text-white"
            >
              {saving ? 'Saving…' : 'Save Configuration'}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100">
        {[...snapshot.desktopApps]
          .sort((a, b) => a.order - b.order)
          .map((app) => (
            <div
              key={app.appId}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-semibold text-[#0F172A]">
                  #{app.order} · {app.title}{' '}
                  <span className="font-mono-tabular text-[11px] font-normal text-slate-500">
                    ({app.appId})
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {app.enabled ? 'Enabled' : 'Disabled'} ·{' '}
                  {app.showOnDesktop ? 'Desktop' : 'Hidden'} ·{' '}
                  {app.pinnedToTaskbar ? 'Taskbar Pinned' : 'Not Pinned'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditing({ ...app })}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:border-[#2563EB]/40 shrink-0"
              >
                Configure
              </button>
            </div>
          ))}
      </div>
    </div>
  );
};
