import React from 'react';
import {
  Accessibility,
  AppWindow,
  Bell,
  Check,
  ChevronRight,
  Info,
  LayoutGrid,
  Lock,
  Palette,
  PanelBottom,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Trash2,
} from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { BUNDLED_WALLPAPERS } from '../../os/assets';
import {
  formatContentSourceBadge,
  formatNetworkStatus,
  formatServerStatus,
} from '../../os/statusLabels';
import { useSystem } from '../../os/SystemContext';
import {
  DesktopArrangementMode,
  DesktopIconSize,
  OSAccentColor,
  OSInterfaceDensity,
  OSPreferences,
  OSTaskbarPosition,
  OSTextScale,
  OSThemeMode,
  OSWindowLaunchBehavior,
  SettingsTabId,
} from '../../os/types';
import { useWindowManager } from '../../os/WindowManagerContext';

interface SettingsAppProps {
  preferences: OSPreferences;
  activeSettingsTab?: SettingsTabId;
  onChangeSettingsTab?: (tab: SettingsTabId) => void;
  onUpdatePreferences: (patch: Partial<OSPreferences>) => void;
  onResetDesktopLayout?: () => void;
  onResetAllPreferences?: () => void;
  onReplayBoot: () => void;
}

const SETTINGS_CATEGORIES: Array<{
  id: SettingsTabId;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
}> = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'desktop', label: 'Desktop', icon: LayoutGrid },
  { id: 'taskbar', label: 'Taskbar & Start', icon: PanelBottom },
  { id: 'windows', label: 'Windows', icon: AppWindow },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
  { id: 'privacy', label: 'Privacy & Data', icon: Shield },
  { id: 'about', label: 'About JEYCYN OS', icon: Info },
];

const ACCENT_SWATCHES: Array<{ id: OSAccentColor; label: string; hex: string }> = [
  { id: 'electric-blue', label: 'Electric Blue', hex: '#2563EB' },
  { id: 'indigo', label: 'Indigo', hex: '#4F46E5' },
  { id: 'teal', label: 'Precision Teal', hex: '#0D9488' },
  { id: 'slate', label: 'Graphite Slate', hex: '#334155' },
];

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  title,
  description,
  checked,
  onToggle,
}) => {
  const titleId = React.useId();
  const descriptionId = React.useId();

  return (
    <div className="os-density-row flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl border border-slate-200/90 bg-white">
      <div className="min-w-0">
        <div id={titleId} className="text-sm font-medium text-[#0F172A]">
          {title}
        </div>
        <div id={descriptionId} className="text-xs text-slate-500 mt-0.5 leading-relaxed">
          {description}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onClick={onToggle}
        className={`w-10 h-6 rounded-full transition-colors p-0.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${
          checked ? 'bg-[#2563EB]' : 'bg-slate-300'
        }`}
      >
        <span
          aria-hidden="true"
          className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
};

export const SettingsApp: React.FC<SettingsAppProps> = ({
  preferences,
  activeSettingsTab = 'appearance',
  onChangeSettingsTab,
  onUpdatePreferences,
  onResetDesktopLayout,
  onResetAllPreferences,
  onReplayBoot,
}) => {
  const { connectionSource, status: contentStatus, lastSyncedAt } = useContent();
  const { clearSavedWindowLayout } = useWindowManager();
  const {
    searchHistory,
    clearSearchHistory,
    notifications,
    clearNotifications,
    notify,
    isBrowserOnline,
    backendHealthStatus,
    backendHealth,
    pendingOperationsCount,
    refreshSystemStatus,
  } = useSystem();

  const handleClearWindowGeometry = () => {
    clearSavedWindowLayout();
    notify({
      dedupeKey: 'clear-window-geometry',
      category: 'system',
      type: 'info',
      title: 'Saved Window Positions Cleared',
      message: 'Future windows will open using your default launch placement.',
    });
  };

  const handleResetDesktop = () => {
    onResetDesktopLayout?.();
    notify({
      dedupeKey: 'reset-desktop-layout',
      category: 'system',
      type: 'info',
      title: 'Desktop Layout Restored',
      message: 'Icon positions and folders have been reset to default.',
    });
  };

  const handleResetAll = () => {
    onResetAllPreferences?.();
    notify({
      dedupeKey: 'reset-all-prefs',
      category: 'system',
      type: 'info',
      title: 'All Preferences Reset',
      message: 'System appearance, desktop, taskbar, and accessibility settings restored.',
    });
  };

  const handleOwnerAccessClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Preserve standard browser modifier clicks (new tab / window).
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== '/admin') {
        window.history.pushState({}, '', '/admin');
      }
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  return (
    <div className="flex flex-col md:flex-row h-full bg-white/75">
      {/* Category Navigation Sidebar */}
      <nav
        aria-label="System Settings Categories"
        className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-slate-200/80 bg-white/60 px-3 py-2.5 md:p-4 flex md:flex-col gap-1 overflow-x-auto os-scroll"
      >
        <div className="hidden md:block px-2.5 pb-2 mb-1 border-b border-slate-200/75">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            System Settings
          </div>
          <div className="text-xs font-medium text-[#0F172A] mt-0.5">JEYCYN OS Controls</div>
        </div>

        {SETTINGS_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const active = activeSettingsTab === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onChangeSettingsTab?.(cat.id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 text-left ${
                active
                  ? 'bg-[#2563EB]/10 text-[#2563EB]'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-[#0F172A]'
              }`}
            >
              <Icon size={14} className="shrink-0" />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Category Panel */}
      <div className="os-density-pad flex-1 min-w-0 overflow-y-auto os-scroll p-4 sm:p-6 md:p-8">
        <div className="os-density-stack max-w-2xl space-y-6">
          {activeSettingsTab === 'appearance' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">Appearance</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Theme surface polarity, accent highlight, density, and ice-white wallpaper.
                </p>
              </div>

              {/* Theme Mode */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Environment Surface
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: 'ice-light',
                        label: 'Ice White (Default)',
                        desc: 'Signature bright ice-white & silver depth',
                      },
                      {
                        id: 'slate-contrast',
                        label: 'Cool Slate Contrast',
                        desc: 'Stronger silver borders and slate tone',
                      },
                    ] as Array<{ id: OSThemeMode; label: string; desc: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ themeMode: mode.id })}
                      className={`p-3.5 rounded-xl border text-left transition-colors ${
                        preferences.themeMode === mode.id
                          ? 'border-[#2563EB] bg-[#2563EB]/5'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#0F172A]">{mode.label}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{mode.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Accent Color */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  System Accent Colour
                </h3>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {ACCENT_SWATCHES.map((swatch) => {
                    const selected = preferences.accentColor === swatch.id;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => onUpdatePreferences({ accentColor: swatch.id })}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                          selected
                            ? 'border-[#2563EB] bg-[#2563EB]/5'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-md shrink-0 flex items-center justify-center text-white"
                          style={{ backgroundColor: swatch.hex }}
                        >
                          {selected && <Check size={10} />}
                        </span>
                        <span className="text-xs font-medium text-[#0F172A] truncate">
                          {swatch.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Density */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Interface Density
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'comfortable', label: 'Comfortable (Default)', desc: 'Balanced editorial spacing' },
                      { id: 'compact', label: 'Compact', desc: 'Tighter workspace padding' },
                    ] as Array<{ id: OSInterfaceDensity; label: string; desc: string }>
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ interfaceDensity: d.id })}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        preferences.interfaceDensity === d.id
                          ? 'border-[#2563EB] bg-[#2563EB]/5'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#0F172A]">{d.label}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{d.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Wallpaper Selection */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Desktop Wallpaper
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {BUNDLED_WALLPAPERS.map((wp) => {
                    const selected = preferences.wallpaperId === wp.id;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        onClick={() => onUpdatePreferences({ wallpaperId: wp.id })}
                        className={`group rounded-xl overflow-hidden border text-left transition-all ${
                          selected
                            ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                          <img
                            src={wp.src}
                            alt={wp.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {selected && (
                            <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#2563EB] text-white flex items-center justify-center shadow">
                              <Check size={12} />
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 bg-white">
                          <div className="text-xs font-semibold text-[#0F172A] truncate">
                            {wp.label}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {wp.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <ToggleRow
                  title="Ambient Wallpaper Motion"
                  description="Slow subtle depth drift across desktop surfaces"
                  checked={preferences.ambientWallpaperMotion}
                  onToggle={() =>
                    onUpdatePreferences({
                      ambientWallpaperMotion: !preferences.ambientWallpaperMotion,
                    })
                  }
                />
                <ToggleRow
                  title="Elevated Translucent Surfaces"
                  description="Layered frosted glass clarity on windows, Start menu, and taskbar"
                  checked={preferences.elevatedGlassSurfaces}
                  onToggle={() =>
                    onUpdatePreferences({
                      elevatedGlassSurfaces: !preferences.elevatedGlassSurfaces,
                    })
                  }
                />
              </div>
            </>
          )}

          {activeSettingsTab === 'desktop' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">Desktop</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Manage icon visibility, grid behaviour, launch gestures, and desktop widgets.
                </p>
              </div>

              <ToggleRow
                title="Show Desktop Icons"
                description="Display application shortcuts and workspace folders on the desktop canvas"
                checked={preferences.showDesktopIcons}
                onToggle={() =>
                  onUpdatePreferences({ showDesktopIcons: !preferences.showDesktopIcons })
                }
              />

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Desktop Icon Size
                </h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {(['small', 'medium', 'large'] as DesktopIconSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onUpdatePreferences({ iconSize: sz })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-medium capitalize transition-colors ${
                        preferences.iconSize === sz
                          ? 'border-[#2563EB] bg-[#2563EB]/8 text-[#2563EB]'
                          : 'border-slate-200 bg-white text-[#0F172A] hover:border-slate-300'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Icon Arrangement
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: 'snap-grid',
                        label: 'Snap to Grid',
                        desc: 'Free placement aligned to clean cells',
                      },
                      {
                        id: 'auto-arrange',
                        label: 'Auto-Arrange',
                        desc: 'Automatically pack shortcuts top-to-bottom',
                      },
                    ] as Array<{ id: DesktopArrangementMode; label: string; desc: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ iconArrangement: mode.id })}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        preferences.iconArrangement === mode.id
                          ? 'border-[#2563EB] bg-[#2563EB]/5'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#0F172A]">{mode.label}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{mode.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <ToggleRow
                  title="Single-Click to Launch Desktop Items"
                  description="When off, single click selects and double-click opens"
                  checked={preferences.singleClickToOpen}
                  onToggle={() =>
                    onUpdatePreferences({ singleClickToOpen: !preferences.singleClickToOpen })
                  }
                />
                <ToggleRow
                  title="Desktop Alignment Grid Guides"
                  description="Display subtle cell guides over the wallpaper grid"
                  checked={preferences.showDesktopGridGuides}
                  onToggle={() =>
                    onUpdatePreferences({
                      showDesktopGridGuides: !preferences.showDesktopGridGuides,
                    })
                  }
                />
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Desktop Widgets
                </h3>
                <div className="space-y-2">
                  {(
                    [
                      { key: 'clockDate', label: 'Client Reviews Widget' },
                      { key: 'eventsAchievements', label: 'Events & Achievements' },
                      { key: 'quickLauncher', label: 'Contact & Social Links' },
                    ] as const
                  ).map((w) => (
                    <ToggleRow
                      key={w.key}
                      title={w.label}
                      description="Visible on desktop right rail"
                      checked={preferences.widgets[w.key]}
                      onToggle={() =>
                        onUpdatePreferences({
                          widgets: {
                            ...preferences.widgets,
                            [w.key]: !preferences.widgets[w.key],
                          },
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              {onResetDesktopLayout && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleResetDesktop}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40"
                  >
                    <RotateCcw size={13} />
                    Reset Desktop Icons &amp; Folders
                  </button>
                </div>
              )}
            </>
          )}

          {activeSettingsTab === 'taskbar' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                  Taskbar &amp; Start Menu
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Configure taskbar dock edge, density, clock precision, and Start Menu behaviour.
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Taskbar Position
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'bottom', label: 'Bottom Edge (Default)' },
                      { id: 'top', label: 'Top Edge' },
                    ] as Array<{ id: OSTaskbarPosition; label: string }>
                  ).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ taskbarPosition: pos.id })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-medium transition-colors ${
                        preferences.taskbarPosition === pos.id
                          ? 'border-[#2563EB] bg-[#2563EB]/8 text-[#2563EB]'
                          : 'border-slate-200 bg-white text-[#0F172A] hover:border-slate-300'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <ToggleRow
                  title="Compact Taskbar Height"
                  description="Reduce taskbar height from 56px to 48px"
                  checked={preferences.taskbarCompact}
                  onToggle={() =>
                    onUpdatePreferences({ taskbarCompact: !preferences.taskbarCompact })
                  }
                />
                <ToggleRow
                  title="Show Search Trigger"
                  description="Display quick Search JEYCYN OS pill beside Start"
                  checked={preferences.taskbarShowSearch}
                  onToggle={() =>
                    onUpdatePreferences({ taskbarShowSearch: !preferences.taskbarShowSearch })
                  }
                />
                <ToggleRow
                  title="Show Running Application Labels"
                  description="Display short titles next to running application icons"
                  checked={preferences.taskbarShowRunningLabels}
                  onToggle={() =>
                    onUpdatePreferences({
                      taskbarShowRunningLabels: !preferences.taskbarShowRunningLabels,
                    })
                  }
                />
                <ToggleRow
                  title="Show Seconds in System Clock"
                  description="Display live seconds on taskbar and desktop clock"
                  checked={preferences.taskbarShowClockSeconds}
                  onToggle={() =>
                    onUpdatePreferences({
                      taskbarShowClockSeconds: !preferences.taskbarShowClockSeconds,
                    })
                  }
                />
                <ToggleRow
                  title="Show Recent Apps in Start Menu"
                  description="Display recently launched applications inside the Start menu"
                  checked={preferences.startMenuShowRecent}
                  onToggle={() =>
                    onUpdatePreferences({
                      startMenuShowRecent: !preferences.startMenuShowRecent,
                    })
                  }
                />
              </div>
            </>
          )}

          {activeSettingsTab === 'windows' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">Windows</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Control default launch placement, geometry persistence, and window motion.
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Default Window Launch Behaviour
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'cascade', label: 'Cascade', desc: 'Offset staggered placement' },
                      { id: 'centered', label: 'Centred', desc: 'Open centred on screen' },
                      { id: 'maximized', label: 'Maximised', desc: 'Fill available workspace' },
                    ] as Array<{ id: OSWindowLaunchBehavior; label: string; desc: string }>
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ defaultWindowBehavior: b.id })}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        preferences.defaultWindowBehavior === b.id
                          ? 'border-[#2563EB] bg-[#2563EB]/5'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#0F172A]">{b.label}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{b.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <ToggleRow
                  title="Remember Window Positions & Sizes"
                  description="Persist each application's coordinates, size, and maximised state in this browser"
                  checked={preferences.rememberWindowPositions}
                  onToggle={() =>
                    onUpdatePreferences({
                      rememberWindowPositions: !preferences.rememberWindowPositions,
                    })
                  }
                />
                <ToggleRow
                  title="Window Open & Minimise Animations"
                  description="Animate window transitions smoothly when opening or minimising"
                  checked={preferences.windowAnimations}
                  onToggle={() =>
                    onUpdatePreferences({ windowAnimations: !preferences.windowAnimations })
                  }
                />
              </div>

              <div>
                <button
                  type="button"
                  onClick={handleClearWindowGeometry}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40"
                >
                  <Trash2 size={13} />
                  Clear Saved Window Positions
                </button>
              </div>
            </>
          )}

          {activeSettingsTab === 'notifications' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                  Notifications
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Configure OS-wide alert delivery, category filters, and session history.
                </p>
              </div>

              <ToggleRow
                title="Enable System Notifications"
                description="Show toast alerts and collect real events inside Notification Centre"
                checked={preferences.notificationsEnabled}
                onToggle={() =>
                  onUpdatePreferences({
                    notificationsEnabled: !preferences.notificationsEnabled,
                  })
                }
              />

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Category Filters
                </h3>
                <div className="space-y-2">
                  <ToggleRow
                    title="System & Connectivity Events"
                    description="Network offline/online transitions, health check alerts, preference actions"
                    checked={preferences.notifyCategories.system}
                    onToggle={() =>
                      onUpdatePreferences({
                        notifyCategories: {
                          ...preferences.notifyCategories,
                          system: !preferences.notifyCategories.system,
                        },
                      })
                    }
                  />
                  <ToggleRow
                    title="Content & Refresh Events"
                    description="Live catalogue refresh failures or manual check confirmations"
                    checked={preferences.notifyCategories.content}
                    onToggle={() =>
                      onUpdatePreferences({
                        notifyCategories: {
                          ...preferences.notifyCategories,
                          content: !preferences.notifyCategories.content,
                        },
                      })
                    }
                  />
                  <ToggleRow
                    title="Contact & Enquiry Confirmations"
                    description="Confirmed enquiry receipt and delivery notifications"
                    checked={preferences.notifyCategories.contact}
                    onToggle={() =>
                      onUpdatePreferences({
                        notifyCategories: {
                          ...preferences.notifyCategories,
                          contact: !preferences.notifyCategories.contact,
                        },
                      })
                    }
                  />
                </div>
              </div>

              <ToggleRow
                title="Persist Notification History"
                description="Save recent OS notifications locally across browser reloads"
                checked={preferences.persistNotificationHistory}
                onToggle={() =>
                  onUpdatePreferences({
                    persistNotificationHistory: !preferences.persistNotificationHistory,
                  })
                }
              />

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void refreshSystemStatus(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                >
                  <RefreshCw size={13} />
                  Run System Check Notification
                </button>
                <button
                  type="button"
                  onClick={clearNotifications}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:text-rose-700"
                >
                  <Trash2 size={13} />
                  Clear Notification History ({notifications.length})
                </button>
              </div>
            </>
          )}

          {activeSettingsTab === 'search' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">Search</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Control Search JEYCYN OS (Ctrl/Cmd + K) result limits and recent query history.
                </p>
              </div>

              <ToggleRow
                title="Save Recent Search History"
                description="Store recent queries in this browser for quick re-entry"
                checked={preferences.saveSearchHistory}
                onToggle={() =>
                  onUpdatePreferences({ saveSearchHistory: !preferences.saveSearchHistory })
                }
              />

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Max Results Per Category Group
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[3, 5, 8, 10].map((limit) => (
                    <button
                      key={limit}
                      type="button"
                      onClick={() => onUpdatePreferences({ searchMaxResultsPerGroup: limit })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-mono-tabular font-semibold transition-colors ${
                        preferences.searchMaxResultsPerGroup === limit
                          ? 'border-[#2563EB] bg-[#2563EB]/8 text-[#2563EB]'
                          : 'border-slate-200 bg-white text-[#0F172A] hover:border-slate-300'
                      }`}
                    >
                      Up to {limit}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/70 text-xs text-slate-600 leading-relaxed">
                Search Scope Notice: Search JEYCYN OS strictly covers available apps and
                published public content. Draft, archived, and private enquiries are never
                included on the public desktop.
              </div>

              <div>
                <button
                  type="button"
                  onClick={clearSearchHistory}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:text-rose-700"
                >
                  <Trash2 size={13} />
                  Clear Local Search History ({searchHistory.length})
                </button>
              </div>
            </>
          )}

          {activeSettingsTab === 'accessibility' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                  Accessibility
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Configure reduced motion, contrast borders, text scaling, and keyboard focus rings.
                </p>
              </div>

              <div className="space-y-2.5">
                <ToggleRow
                  title="Reduced Motion"
                  description="Minimize transitions, spring physics, and ambient wallpaper motion OS-wide"
                  checked={preferences.reducedMotion}
                  onToggle={() =>
                    onUpdatePreferences({ reducedMotion: !preferences.reducedMotion })
                  }
                />
                <ToggleRow
                  title="High Contrast Borders"
                  description="Increase structural hairline contrast across windows and surfaces"
                  checked={preferences.highContrast}
                  onToggle={() =>
                    onUpdatePreferences({ highContrast: !preferences.highContrast })
                  }
                />
                <ToggleRow
                  title="Persistent Keyboard Focus Outlines"
                  description="Render high-visibility accent focus rings on keyboard navigation"
                  checked={preferences.keyboardFocusOutlines}
                  onToggle={() =>
                    onUpdatePreferences({
                      keyboardFocusOutlines: !preferences.keyboardFocusOutlines,
                    })
                  }
                />
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Typography Scale
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'standard', label: 'Standard (100%)' },
                      { id: 'large', label: 'Large (108%)' },
                    ] as Array<{ id: OSTextScale; label: string }>
                  ).map((scale) => (
                    <button
                      key={scale.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ textScale: scale.id })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-medium transition-colors ${
                        preferences.textScale === scale.id
                          ? 'border-[#2563EB] bg-[#2563EB]/8 text-[#2563EB]'
                          : 'border-slate-200 bg-white text-[#0F172A] hover:border-slate-300'
                      }`}
                    >
                      {scale.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeSettingsTab === 'privacy' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                  Privacy &amp; Local Storage
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Transparent control over browser-stored workspace state and public content scope.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200/90 bg-white space-y-2 text-xs text-slate-600 leading-relaxed">
                <div className="font-semibold text-[#0F172A]">
                  What JEYCYN OS stores locally in this browser:
                </div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Workspace preferences (theme, taskbar, accessibility, desktop icon positions).</li>
                  <li>Optional recent search queries ({searchHistory.length} saved).</li>
                  <li>Optional OS notification log ({notifications.length} saved).</li>
                  <li>Optional saved window coordinates &amp; sizes.</li>
                </ul>
                <p className="pt-1 text-slate-500">
                  No tracking analytics, ad cookies, or private credentials are stored on the
                  public desktop.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={clearSearchHistory}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#0F172A] hover:border-rose-300 hover:text-rose-700"
                >
                  <Trash2 size={13} />
                  Clear Search History ({searchHistory.length})
                </button>
                <button
                  type="button"
                  onClick={clearNotifications}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#0F172A] hover:border-rose-300 hover:text-rose-700"
                >
                  <Trash2 size={13} />
                  Clear Notifications ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={handleClearWindowGeometry}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#0F172A] hover:border-rose-300 hover:text-rose-700"
                >
                  <Trash2 size={13} />
                  Clear Window Positions
                </button>
                {onResetAllPreferences && (
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50/70 text-xs font-semibold text-rose-700 hover:bg-rose-100/70"
                  >
                    <RotateCcw size={13} />
                    Reset All Preferences
                  </button>
                )}
              </div>
            </>
          )}

          {activeSettingsTab === 'about' && (
            <>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                  About JEYCYN OS
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Interactive personal portfolio operating environment belonging to Jeffbyron Onyango
                  (Jeycyn Jeff).
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/90 bg-white divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-slate-500">Environment</span>
                  <span className="font-semibold text-[#0F172A]">
                    JEYCYN OS · Portfolio Desktop
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-slate-500">Network</span>
                  <span className="font-medium text-[#0F172A]">
                    {formatNetworkStatus(isBrowserOnline)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-slate-500">Server Status</span>
                  <span className="font-medium text-[#0F172A]">
                    {formatServerStatus(backendHealthStatus, backendHealth?.ok)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-slate-500">Content Source</span>
                  <span className="font-medium text-[#0F172A]">
                    {formatContentSourceBadge(connectionSource, contentStatus)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-slate-500">Last Updated</span>
                  <span className="font-mono-tabular font-medium text-[#0F172A]">
                    {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString() : 'Not yet updated'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void refreshSystemStatus(true)}
                  disabled={pendingOperationsCount > 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <RefreshCw size={13} className={pendingOperationsCount > 0 ? 'animate-spin' : ''} />
                  Check Server &amp; Content Status
                </button>
                <button
                  type="button"
                  onClick={onReplayBoot}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40"
                >
                  Replay Startup Sequence
                </button>
              </div>

              <div className="pt-2 border-t border-slate-200/70">
                <a
                  href="/admin"
                  onClick={handleOwnerAccessClick}
                  className="group flex items-center justify-between gap-4 min-h-[44px] px-4 py-3.5 rounded-xl border border-slate-200/90 bg-white text-left transition-colors hover:border-[#2563EB]/40 hover:bg-slate-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-8 h-8 rounded-lg border border-slate-200/90 bg-slate-50 flex items-center justify-center text-slate-600 group-hover:text-[#2563EB] group-hover:border-[#2563EB]/30 transition-colors shrink-0"
                    >
                      <Lock size={14} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A]">Owner Access</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Private content management
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    size={15}
                    aria-hidden="true"
                    className="text-slate-400 group-hover:text-[#2563EB] transition-colors shrink-0"
                  />
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
