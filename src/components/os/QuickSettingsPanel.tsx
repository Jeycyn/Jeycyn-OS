import React, { useEffect, useRef } from 'react';
import {
  Activity,
  Bell,
  BellOff,
  CheckCircle2,
  EyeOff,
  LayoutGrid,
  Minimize2,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import {
  formatContentSourceStatus,
  formatNetworkStatus,
  formatServerStatus,
} from '../../os/statusLabels';
import { useSystem } from '../../os/SystemContext';
import { useWindowManager } from '../../os/WindowManagerContext';

interface QuickSettingsPanelProps {
  onMinimizeAll: () => void;
}

export const QuickSettingsPanel: React.FC<QuickSettingsPanelProps> = ({ onMinimizeAll }) => {
  const { connectionSource, status: contentStatus, lastSyncedAt } = useContent();
  const { preferences, updatePreferences, openSettingsTab } = useWindowManager();
  const {
    quickSettingsOpen,
    setQuickSettingsOpen,
    isBrowserOnline,
    backendHealthStatus,
    backendHealth,
    pendingOperationsCount,
    refreshSystemStatus,
  } = useSystem();

  const panelRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const navigatedRef = useRef(false);

  useEffect(() => {
    if (!quickSettingsOpen) {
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
  }, [quickSettingsOpen]);

  if (!quickSettingsOpen) return null;

  const isTopBar = preferences.taskbarPosition === 'top';
  const surfaceClass = preferences.elevatedGlassSurfaces
    ? 'bg-white/92 backdrop-blur-2xl'
    : 'bg-white';

  const contentSourceLabel = formatContentSourceStatus(connectionSource, contentStatus);
  const serverLabel = formatServerStatus(backendHealthStatus, backendHealth?.ok);
  const syncedTimeLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Not yet updated';

  const hasSystemIssue =
    !isBrowserOnline ||
    connectionSource === 'supabase-error' ||
    backendHealthStatus === 'unreachable';

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Quick Settings"
      onClick={(e) => e.stopPropagation()}
      className={`fixed right-3 z-50 w-[min(340px,calc(100vw-1.5rem))] rounded-2xl border border-slate-200/90 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] overflow-hidden text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${surfaceClass} ${
        isTopBar ? 'top-16' : 'bottom-16'
      }`}
    >
      {/* Inline issue alert only when offline or degraded so errors remain visible */}
      {hasSystemIssue && (
        <div className="p-3.5 border-b border-amber-200/80 bg-amber-50/55 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#0F172A] flex items-center gap-1.5">
              <Activity size={14} className="text-amber-600" />
              Connection Issue
            </span>
            <button
              type="button"
              onClick={() => void refreshSystemStatus(true)}
              disabled={pendingOperationsCount > 0}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:text-[#2563EB] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
            >
              <RefreshCw size={11} className={pendingOperationsCount > 0 ? 'animate-spin' : ''} />
              <span>Verify</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-1 text-[11px]">
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/90 border border-slate-200/70">
              <span className="flex items-center gap-1.5 text-slate-600">
                {isBrowserOnline ? (
                  <Wifi size={12} className="text-emerald-600" />
                ) : (
                  <WifiOff size={12} className="text-rose-600" />
                )}
                Network
              </span>
              <span className="font-medium text-[#0F172A]">
                {formatNetworkStatus(isBrowserOnline)}
              </span>
            </div>

            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/90 border border-slate-200/70">
              <span className="flex items-center gap-1.5 text-slate-600">
                <Server
                  size={12}
                  className={
                    backendHealthStatus === 'connected' && backendHealth?.ok !== false
                      ? 'text-emerald-600'
                      : backendHealthStatus === 'checking'
                        ? 'text-amber-500'
                        : 'text-rose-600'
                  }
                />
                Server Status
              </span>
              <span className="font-medium text-[#0F172A]">{serverLabel}</span>
            </div>

            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/90 border border-slate-200/70">
              <span className="flex items-center gap-1.5 text-slate-600">
                <CheckCircle2
                  size={12}
                  className={
                    contentStatus === 'loading'
                      ? 'text-amber-500'
                      : connectionSource === 'supabase-error'
                        ? 'text-rose-600'
                        : 'text-[#2563EB]'
                  }
                />
                Content Source
              </span>
              <span className="font-medium text-[#0F172A] truncate max-w-[165px]">
                {contentSourceLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end text-[11px] text-slate-500 font-mono-tabular px-0.5">
            <span>Updated {syncedTimeLabel}</span>
          </div>
        </div>
      )}

      {/* Real Quick Toggles */}
      <div className="p-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={preferences.elevatedGlassSurfaces}
          onClick={() =>
            updatePreferences({ elevatedGlassSurfaces: !preferences.elevatedGlassSurfaces })
          }
          className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
            preferences.elevatedGlassSurfaces
              ? 'border-[#2563EB]/40 bg-[#2563EB]/8 text-[#0F172A]'
              : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          <Sparkles size={13} className="text-[#2563EB] shrink-0" />
          <span className="text-[11px] font-medium truncate">Glass Surfaces</span>
        </button>

        <button
          type="button"
          aria-pressed={preferences.showDesktopIcons}
          onClick={() => updatePreferences({ showDesktopIcons: !preferences.showDesktopIcons })}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
            preferences.showDesktopIcons
              ? 'border-[#2563EB]/40 bg-[#2563EB]/8 text-[#0F172A]'
              : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          {preferences.showDesktopIcons ? (
            <LayoutGrid size={13} className="text-[#2563EB] shrink-0" />
          ) : (
            <EyeOff size={13} className="text-slate-500 shrink-0" />
          )}
          <span className="text-[11px] font-medium truncate">Desktop Icons</span>
        </button>

        <button
          type="button"
          aria-pressed={preferences.notificationsEnabled}
          onClick={() =>
            updatePreferences({ notificationsEnabled: !preferences.notificationsEnabled })
          }
          className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
            preferences.notificationsEnabled
              ? 'border-[#2563EB]/40 bg-[#2563EB]/8 text-[#0F172A]'
              : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          {preferences.notificationsEnabled ? (
            <Bell size={13} className="text-[#2563EB] shrink-0" />
          ) : (
            <BellOff size={13} className="text-slate-500 shrink-0" />
          )}
          <span className="text-[11px] font-medium truncate">
            {preferences.notificationsEnabled ? 'Alerts On' : 'Alerts Muted'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            navigatedRef.current = true;
            onMinimizeAll();
            setQuickSettingsOpen(false);
          }}
          className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-[#2563EB]/40 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          <Minimize2 size={13} className="text-slate-500 shrink-0" />
          <span className="text-[11px] font-medium truncate">Show Desktop</span>
        </button>
      </div>

      {/* Footer Settings & Secondary Diagnostics Links */}
      <div className="px-3 pb-3 pt-1 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            navigatedRef.current = true;
            setQuickSettingsOpen(false);
            openSettingsTab('appearance');
          }}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 hover:text-[#2563EB] text-xs font-medium text-[#0F172A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          <SlidersHorizontal size={13} />
          <span>Open Settings</span>
        </button>
        <button
          type="button"
          onClick={() => {
            navigatedRef.current = true;
            setQuickSettingsOpen(false);
            openSettingsTab('about');
          }}
          title="View network, server status, and replay startup sequence"
          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-white hover:border-[#2563EB]/40 hover:text-[#2563EB] text-[11px] font-medium text-slate-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          <Activity size={12} />
          <span>Status</span>
        </button>
      </div>
    </div>
  );
};
