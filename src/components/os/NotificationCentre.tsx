import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Info,
  Trash2,
  X,
} from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { NotificationSeverity, OSNotification } from '../../os/notificationStore';
import { useSystem } from '../../os/SystemContext';
import { useWindowManager } from '../../os/WindowManagerContext';

function SeverityIcon({ type }: { type: NotificationSeverity }) {
  switch (type) {
    case 'success':
      return <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />;
    case 'error':
      return <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />;
    case 'warning':
      return <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />;
    case 'background':
    case 'info':
    default:
      return <Info size={15} className="text-[#2563EB] shrink-0 mt-0.5" />;
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const NotificationToastStack: React.FC = () => {
  const { retry: retryCms } = useContent();
  const { preferences, openSettingsTab } = useWindowManager();
  const { toasts, dismissToast, openWithIntent, refreshSystemStatus } = useSystem();

  if (toasts.length === 0) return null;

  const isTopBar = preferences.taskbarPosition === 'top';

  const handleAction = (item: OSNotification) => {
    if (!item.action) return;
    if (item.action.intent) {
      openWithIntent(item.action.intent);
    } else if (item.action.actionType === 'retry-sync') {
      retryCms();
    } else if (item.action.actionType === 'refresh-health') {
      void refreshSystemStatus(true);
    } else if (item.action.actionType === 'open-settings') {
      openSettingsTab('notifications');
    }
    dismissToast(item.id);
  };

  return (
    <div
      aria-live="polite"
      className={`fixed right-4 z-[65] w-[min(360px,calc(100vw-2rem))] flex flex-col gap-2 pointer-events-none ${
        isTopBar ? 'top-16' : 'bottom-16'
      }`}
    >
      <AnimatePresence initial={false}>
        {toasts.map((item) => (
          <motion.div
            key={item.id}
            initial={preferences.reducedMotion ? { opacity: 1 } : { opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={preferences.reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="pointer-events-auto rounded-xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)] p-3.5 flex items-start gap-2.5"
          >
            <SeverityIcon type={item.type} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#0F172A] truncate">{item.title}</div>
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  aria-label="Dismiss notification"
                  className="text-slate-400 hover:text-slate-700 p-0.5 rounded"
                >
                  <X size={13} />
                </button>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{item.message}</p>
              {item.action && (
                <button
                  type="button"
                  onClick={() => handleAction(item)}
                  className="mt-2 text-[11px] font-semibold text-[#2563EB] hover:underline"
                >
                  {item.action.label}
                </button>
              )}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

export const NotificationCentrePopover: React.FC = () => {
  const { retry: retryCms } = useContent();
  const { preferences, openSettingsTab } = useWindowManager();
  const {
    notifications,
    unreadCount,
    notificationCentreOpen,
    setNotificationCentreOpen,
    markRead,
    markAllRead,
    dismissNotification,
    clearNotifications,
    openWithIntent,
    refreshSystemStatus,
  } = useSystem();

  const panelRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const navigatedRef = useRef(false);

  useEffect(() => {
    if (!notificationCentreOpen) {
      if (!navigatedRef.current && prevFocusRef.current && document.contains(prevFocusRef.current)) {
        prevFocusRef.current.focus();
      }
      navigatedRef.current = false;
      return;
    }

    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    navigatedRef.current = false;
    const timer = window.setTimeout(() => {
      panelRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [notificationCentreOpen]);

  if (!notificationCentreOpen) return null;

  const isTopBar = preferences.taskbarPosition === 'top';
  const surfaceClass = preferences.elevatedGlassSurfaces
    ? 'bg-white/92 backdrop-blur-2xl'
    : 'bg-white';

  const handleAction = (item: OSNotification) => {
    markRead(item.id);
    if (!item.action) return;
    navigatedRef.current = true;
    if (item.action.intent) {
      openWithIntent(item.action.intent);
    } else if (item.action.actionType === 'retry-sync') {
      retryCms();
    } else if (item.action.actionType === 'refresh-health') {
      void refreshSystemStatus(true);
    } else if (item.action.actionType === 'open-settings') {
      openSettingsTab('notifications');
    }
    setNotificationCentreOpen(false);
  };

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Notification Centre"
      onClick={(e) => e.stopPropagation()}
      className={`fixed right-3 z-50 w-[min(368px,calc(100vw-1.5rem))] rounded-2xl border border-slate-200/90 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${surfaceClass} ${
        isTopBar ? 'top-16' : 'bottom-16'
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-white/70">
        <div className="flex items-center gap-2">
          <Bell size={14} className="text-[#2563EB]" />
          <span className="text-xs font-semibold text-[#0F172A]">Notification Centre</span>
          {unreadCount > 0 && (
            <span className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded bg-[#2563EB]/10 text-[#2563EB]">
              {unreadCount} new
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              title="Mark all read"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 hover:text-[#2563EB] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
            >
              <CheckCheck size={12} />
              <span>Read all</span>
            </button>
          )}
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={clearNotifications}
              aria-label="Clear notifications"
              title="Clear notifications"
              className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="max-h-80 overflow-y-auto os-scroll divide-y divide-slate-100">
        {notifications.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-1.5">
            <Bell size={20} className="mx-auto text-slate-300" />
            <div className="text-xs font-semibold text-[#0F172A]">All caught up</div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              System events—such as content updates, connectivity changes, and confirmed enquiry
              submissions—appear here.
            </p>
          </div>
        ) : (
          notifications.map((item) => (
            <div
              key={item.id}
              onClick={() => markRead(item.id)}
              className={`px-4 py-3 flex items-start gap-2.5 transition-colors cursor-default ${
                item.read ? 'bg-transparent' : 'bg-[#2563EB]/[0.03]'
              }`}
            >
              <SeverityIcon type={item.type} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A] truncate">
                    {item.title}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono-tabular text-slate-400">
                      {formatTime(item.timestamp)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        dismissNotification(item.id);
                      }}
                      aria-label={`Dismiss ${item.title}`}
                      className="text-slate-400 hover:text-rose-600 p-0.5 rounded"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  {item.message}
                </p>
                {item.action && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAction(item);
                    }}
                    className="mt-1.5 text-[11px] font-semibold text-[#2563EB] hover:underline"
                  >
                    {item.action.label}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="px-4 py-2 border-t border-slate-200/80 bg-white/70 flex items-center justify-between text-[11px]">
        <span className="text-slate-500">
          {preferences.notificationsEnabled ? 'Alerts active' : 'Alerts muted'}
        </span>
        <button
          type="button"
          onClick={() => {
            navigatedRef.current = true;
            setNotificationCentreOpen(false);
            openSettingsTab('notifications');
          }}
          className="font-medium text-[#2563EB] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          Notification Settings
        </button>
      </div>
    </div>
  );
};
