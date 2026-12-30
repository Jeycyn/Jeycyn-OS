import React from 'react';
import { AlertCircle, Database, RefreshCw } from 'lucide-react';
import { CMSCollectionName } from '../../../cms/schema';

export const ContentLoadingState: React.FC<{ label?: string }> = ({
  label = 'Loading content…',
}) => (
  <div className="space-y-4 animate-pulse" aria-busy="true" aria-label={label}>
    <div className="h-5 w-48 rounded-md bg-slate-200/80" />
    <div className="p-5 rounded-xl border border-slate-200/80 bg-white space-y-3">
      <div className="h-4 w-2/3 rounded bg-slate-200/75" />
      <div className="h-3.5 w-full rounded bg-slate-100" />
      <div className="h-3.5 w-5/6 rounded bg-slate-100" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="h-24 rounded-xl border border-slate-200/80 bg-white/80" />
      <div className="h-24 rounded-xl border border-slate-200/80 bg-white/80" />
    </div>
  </div>
);

interface ContentErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ContentErrorState: React.FC<ContentErrorStateProps> = ({
  title = 'Unable to load content',
  message,
  onRetry,
}) => (
  <div
    role="alert"
    className="p-5 sm:p-6 rounded-xl border border-rose-200/90 bg-rose-50/45 space-y-3"
  >
    <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
      <AlertCircle size={16} className="text-rose-600 shrink-0" />
      <span>{title}</span>
    </div>
    <p className="text-sm text-slate-600 leading-relaxed max-w-[62ch] select-text">{message}</p>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
      >
        <RefreshCw size={13} />
        Try again
      </button>
    )}
  </div>
);

interface ContentEmptyStateProps {
  title: string;
  description: string;
  collectionKey?: CMSCollectionName | string;
  schemaFields?: string[];
  actionLabel?: string;
  onAction?: () => void;
}

export const ContentEmptyState: React.FC<ContentEmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div className="p-5 sm:p-6 rounded-2xl border border-dashed border-slate-300/90 bg-white/80 space-y-4">
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
        <Database size={15} className="text-[#2563EB] shrink-0" />
        <span>{title}</span>
      </div>
      <p className="text-sm text-slate-600 leading-relaxed max-w-[62ch] select-text">
        {description}
      </p>
    </div>

    {actionLabel && onAction && (
      <div>
        <button
          type="button"
          onClick={onAction}
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
        >
          {actionLabel}
        </button>
      </div>
    )}
  </div>
);
