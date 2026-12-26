import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { saveAssistantConfig } from '../../../cms/admin/adminService';
import { AssistantConfigRecord, AssistantFaqRecord } from '../../../cms/schema';

interface PanelProps {
  assistant: AssistantConfigRecord;
  schemaReady: boolean;
  onReload: () => Promise<void>;
}

const MAX_FAQS = 12;

const ACTION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'No button' },
  { value: 'projects', label: 'Open Projects' },
  { value: 'contact', label: 'Open Contact' },
  { value: 'profile', label: 'Open My Profile' },
  { value: 'software-lab', label: 'Open Software Lab' },
  { value: 'cloud-studio', label: 'Open Cloud Studio' },
  { value: 'ai-lab', label: 'Open AI Lab' },
  { value: 'robotics-lab', label: 'Open Robotics Lab' },
  { value: 'security-centre', label: 'Open Security Centre' },
  { value: 'experiments', label: 'Open Experiments' },
  { value: 'community', label: 'Open Community' },
];

export const AdminAssistantPanel: React.FC<PanelProps> = ({ assistant, schemaReady, onReload }) => {
  const [enabled, setEnabled] = useState(assistant.enabled);
  const [name, setName] = useState(assistant.name);
  const [greeting, setGreeting] = useState(assistant.greeting);
  const [faqs, setFaqs] = useState<AssistantFaqRecord[]>(() => assistant.faqs.map((f) => ({ ...f })));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const updateFaq = (index: number, patch: Partial<AssistantFaqRecord>) =>
    setFaqs((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));

  const moveFaq = (index: number, delta: -1 | 1) =>
    setFaqs((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await saveAssistantConfig({
        id: assistant.id,
        enabled,
        name,
        greeting,
        faqs,
        updatedAt: assistant.updatedAt,
      });
      await onReload();
      setFeedback({ kind: 'ok', text: 'Assistant saved. Visitors see the changes after a refresh.' });
    } catch (err) {
      const issue = (err as { issues?: Array<{ message: string }> })?.issues?.[0]?.message;
      setFeedback({
        kind: 'error',
        text: issue ?? (err instanceof Error ? err.message : 'Unable to save the assistant.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#0F172A]">Assistant Bot</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          The small bot that drifts around your site and helps visitors find things. Its search,
          quick links and featured work come from your content automatically. Here you control its
          name, greeting and common questions.
        </p>
      </div>

      {!schemaReady && (
        <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 text-xs text-amber-800">
          One-time setup needed: run <code>supabase/migrations/0004_assistant_bot.sql</code> in the
          Supabase SQL Editor, then reload this page. Until then the bot shows default text and
          saving is not possible.
        </div>
      )}

      {feedback && (
        <div
          role="status"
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
        <label className="flex items-center gap-2 text-sm font-medium text-[#0F172A]">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Show the assistant on the site
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Bot name</label>
            <input
              type="text"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Greeting</label>
            <textarea
              rows={2}
              value={greeting}
              maxLength={400}
              onChange={(e) => setGreeting(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>
      </div>

      <div className="p-6 rounded-2xl border border-slate-200/90 bg-white space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#0F172A]">Common questions</div>
            <p className="text-xs text-slate-500 mt-0.5">
              Answers visitors can open in the bot, and that its search also finds. Good ones: "Are you
              available for new projects?", "What do you charge?", "Where are you based?".
            </p>
          </div>
          <button
            type="button"
            disabled={faqs.length >= MAX_FAQS}
            onClick={() =>
              setFaqs((prev) => [
                ...prev,
                { id: `faq-${crypto.randomUUID().slice(0, 8)}`, question: '', answer: '' },
              ])
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:border-[#2563EB]/40 disabled:opacity-40 shrink-0"
          >
            <Plus size={13} />
            <span>Add question</span>
          </button>
        </div>

        {faqs.length === 0 && (
          <p className="text-xs text-slate-500">No questions yet. The bot still searches your whole site.</p>
        )}

        {faqs.map((faq, idx) => (
          <div key={faq.id} className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Question"
                value={faq.question}
                maxLength={160}
                onChange={(e) => updateFaq(idx, { question: e.target.value })}
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
              <button
                type="button"
                aria-label="Move question up"
                disabled={idx === 0}
                onClick={() => moveFaq(idx, -1)}
                className="p-2 rounded-lg border border-slate-200 disabled:opacity-30"
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                aria-label="Move question down"
                disabled={idx === faqs.length - 1}
                onClick={() => moveFaq(idx, 1)}
                className="p-2 rounded-lg border border-slate-200 disabled:opacity-30"
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                aria-label="Delete question"
                onClick={() => setFaqs((prev) => prev.filter((_, i) => i !== idx))}
                className="p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
              >
                <Trash2 size={13} />
              </button>
            </div>
            <textarea
              rows={3}
              placeholder="Answer (plain text)"
              value={faq.answer}
              maxLength={1200}
              onChange={(e) => updateFaq(idx, { answer: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={faq.actionAppId ?? ''}
                onChange={(e) =>
                  updateFaq(idx, {
                    actionAppId: (e.target.value || undefined) as AssistantFaqRecord['actionAppId'],
                  })
                }
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
              >
                {ACTION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Button text (optional, e.g. See my projects)"
                value={faq.actionLabel ?? ''}
                maxLength={40}
                disabled={!faq.actionAppId}
                onChange={(e) => updateFaq(idx, { actionLabel: e.target.value })}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 disabled:opacity-50"
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving || !schemaReady}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#0F172A] text-white disabled:opacity-40"
        >
          <Save size={14} />
          <span>{saving ? 'Saving…' : 'Save assistant'}</span>
        </button>
      </div>
    </form>
  );
};
