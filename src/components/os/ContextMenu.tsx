import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownAZ,
  Check,
  ChevronRight,
  Edit3,
  FolderInput,
  FolderPlus,
  Grid,
  LayoutGrid,
  Monitor,
  Palette,
  Pin,
  PinOff,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  DesktopFolderItem,
  DesktopIconSize,
  DesktopItem,
  DesktopSortMode,
  OSAppId,
  OSPreferences,
  SettingsTabId,
} from '../../os/types';

export type ContextMenuState =
  | {
      kind: 'desktop';
      x: number;
      y: number;
      gridCell: { col: number; row: number };
    }
  | {
      kind: 'item';
      x: number;
      y: number;
      item: DesktopItem;
      insideFolder?: boolean;
    };

interface ContextMenuProps {
  menu: ContextMenuState;
  preferences: OSPreferences;
  folders: DesktopFolderItem[];
  onClose: () => void;
  onUpdatePreferences: (patch: Partial<OSPreferences>) => void;
  onSortDesktop: (mode: DesktopSortMode) => void;
  onRefreshDesktop: () => void;
  onNewFolder: (cell: { col: number; row: number }) => void;
  onOpenSettingsTab: (tab: SettingsTabId) => void;
  onOpenItem: (item: DesktopItem) => void;
  onStartRename: (itemId: string) => void;
  onMoveShortcutToFolder: (shortcutId: string, folderId: string | null) => void;
  onCreateFolderAndMove: (shortcutId: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onTogglePinTaskbar: (appId: OSAppId) => void;
  onTogglePinStart: (appId: OSAppId) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  menu,
  preferences,
  folders,
  onClose,
  onUpdatePreferences,
  onSortDesktop,
  onRefreshDesktop,
  onNewFolder,
  onOpenSettingsTab,
  onOpenItem,
  onStartRename,
  onMoveShortcutToFolder,
  onCreateFolderAndMove,
  onDeleteFolder,
  onTogglePinTaskbar,
  onTogglePinStart,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [subMenu, setSubMenu] = useState<'view' | 'sort' | 'move' | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  // Clamp menu cleanly inside viewport
  const clampedLeft =
    typeof window !== 'undefined' ? Math.min(menu.x, window.innerWidth - 252) : menu.x;
  const clampedTop =
    typeof window !== 'undefined' ? Math.min(menu.y, window.innerHeight - 320) : menu.y;

  const anyWidgetsVisible = Object.values(preferences.widgets).some(Boolean);

  return (
    <div
      ref={menuRef}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: Math.max(12, clampedLeft), top: Math.max(12, clampedTop) }}
      className="fixed z-50 w-56 rounded-xl border border-slate-200/90 bg-white/94 backdrop-blur-2xl shadow-[0_22px_50px_-14px_rgba(15,23,42,0.22)] py-1.5 text-xs text-[#0F172A] select-none"
    >
      {menu.kind === 'desktop' ? (
        <>
          {/* View submenu */}
          <div
            className="relative"
            onMouseEnter={() => setSubMenu('view')}
            onMouseLeave={() => setSubMenu(null)}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => setSubMenu((s) => (s === 'view' ? null : 'view'))}
              className="w-full flex items-center justify-between px-3 py-2 hover:bg-slate-100/90 transition-colors"
            >
              <span className="flex items-center gap-2.5 font-medium">
                <LayoutGrid size={14} className="text-slate-500" />
                View
              </span>
              <ChevronRight size={13} className="text-slate-400" />
            </button>

            {subMenu === 'view' && (
              <div className="absolute left-full top-0 ml-1 w-48 rounded-xl border border-slate-200/90 bg-white/96 backdrop-blur-2xl shadow-xl py-1.5">
                {(['small', 'medium', 'large'] as DesktopIconSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => {
                      onUpdatePreferences({ iconSize: sz });
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90 capitalize"
                  >
                    <span>{sz} icons</span>
                    {preferences.iconSize === sz && (
                      <Check size={13} className="text-[#2563EB]" />
                    )}
                  </button>
                ))}
                <div className="my-1 h-px bg-slate-200/80" />
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePreferences({
                      iconArrangement:
                        preferences.iconArrangement === 'auto-arrange'
                          ? 'snap-grid'
                          : 'auto-arrange',
                    });
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90"
                >
                  <span>Auto-arrange icons</span>
                  {preferences.iconArrangement === 'auto-arrange' && (
                    <Check size={13} className="text-[#2563EB]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePreferences({
                      showDesktopGridGuides: !preferences.showDesktopGridGuides,
                    });
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90"
                >
                  <span>Grid alignment guides</span>
                  {preferences.showDesktopGridGuides && (
                    <Check size={13} className="text-[#2563EB]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePreferences({
                      showDesktopIcons: !preferences.showDesktopIcons,
                    });
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90"
                >
                  <span>Show desktop icons</span>
                  {preferences.showDesktopIcons && (
                    <Check size={13} className="text-[#2563EB]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !anyWidgetsVisible;
                    onUpdatePreferences({
                      widgets: {
                        clockDate: nextVal,
                        welcomeProfile: nextVal,
                        featuredProject: nextVal,
                        quickLauncher: nextVal,
                      },
                    });
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90"
                >
                  <span>Show desktop widgets</span>
                  {anyWidgetsVisible && <Check size={13} className="text-[#2563EB]" />}
                </button>
              </div>
            )}
          </div>

          {/* Sort by submenu */}
          <div
            className="relative"
            onMouseEnter={() => setSubMenu('sort')}
            onMouseLeave={() => setSubMenu(null)}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => setSubMenu((s) => (s === 'sort' ? null : 'sort'))}
              className="w-full flex items-center justify-between px-3 py-2 hover:bg-slate-100/90 transition-colors"
            >
              <span className="flex items-center gap-2.5 font-medium">
                <ArrowDownAZ size={14} className="text-slate-500" />
                Sort by
              </span>
              <ChevronRight size={13} className="text-slate-400" />
            </button>

            {subMenu === 'sort' && (
              <div className="absolute left-full top-0 ml-1 w-44 rounded-xl border border-slate-200/90 bg-white/96 backdrop-blur-2xl shadow-xl py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSortDesktop('name');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-100/90"
                >
                  Name (A–Z)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSortDesktop('category');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-100/90"
                >
                  Category
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSortDesktop('default');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-100/90"
                >
                  Default order
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRefreshDesktop();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
          >
            <RefreshCw size={14} className="text-slate-500" />
            Refresh
          </button>

          <div className="my-1 h-px bg-slate-200/80" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewFolder(menu.gridCell);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
          >
            <FolderPlus size={14} className="text-[#2563EB]" />
            New Folder
          </button>

          <div className="my-1 h-px bg-slate-200/80" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenSettingsTab('appearance');
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
          >
            <Palette size={14} className="text-slate-500" />
            Personalize
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenSettingsTab('taskbar');
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
          >
            <Monitor size={14} className="text-slate-500" />
            Display &amp; Taskbar
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenItem(menu.item);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-semibold"
          >
            <Grid size={14} className="text-[#2563EB]" />
            Open
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onStartRename(menu.item.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
          >
            <Edit3 size={14} className="text-slate-500" />
            Rename
          </button>

          {menu.item.kind === 'shortcut' && (
            <>
              <div className="my-1 h-px bg-slate-200/80" />

              {menu.insideFolder ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onMoveShortcutToFolder(menu.item.id, null);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
                >
                  <FolderInput size={14} className="text-slate-500" />
                  Move to Desktop
                </button>
              ) : (
                <div
                  className="relative"
                  onMouseEnter={() => setSubMenu('move')}
                  onMouseLeave={() => setSubMenu(null)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setSubMenu((s) => (s === 'move' ? null : 'move'))}
                    className="w-full flex items-center justify-between px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
                  >
                    <span className="flex items-center gap-2.5">
                      <FolderInput size={14} className="text-slate-500" />
                      Move to Folder
                    </span>
                    <ChevronRight size={13} className="text-slate-400" />
                  </button>

                  {subMenu === 'move' && (
                    <div className="absolute left-full top-0 ml-1 w-48 rounded-xl border border-slate-200/90 bg-white/96 backdrop-blur-2xl shadow-xl py-1.5">
                      {folders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => {
                            onMoveShortcutToFolder(menu.item.id, folder.id);
                            onClose();
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-slate-100/90 truncate"
                        >
                          {folder.label}
                        </button>
                      ))}
                      {folders.length > 0 && <div className="my-1 h-px bg-slate-200/80" />}
                      <button
                        type="button"
                        onClick={() => {
                          onCreateFolderAndMove(menu.item.id);
                          onClose();
                        }}
                        className="w-full flex items-center gap-1.5 px-3 py-1.5 hover:bg-slate-100/90 text-[#2563EB] font-medium"
                      >
                        <FolderPlus size={13} />
                        New Folder &amp; Move
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="my-1 h-px bg-slate-200/80" />

              {(() => {
                const appId = menu.item.appId;
                const pinnedTaskbar = preferences.pinnedToTaskbarIds.includes(appId);
                const pinnedStart = preferences.pinnedToStartIds.includes(appId);
                return (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onTogglePinTaskbar(appId);
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
                    >
                      {pinnedTaskbar ? (
                        <PinOff size={14} className="text-slate-500" />
                      ) : (
                        <Pin size={14} className="text-slate-500" />
                      )}
                      {pinnedTaskbar ? 'Unpin from Taskbar' : 'Pin to Taskbar'}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onTogglePinStart(appId);
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium"
                    >
                      {pinnedStart ? (
                        <PinOff size={14} className="text-slate-500" />
                      ) : (
                        <Pin size={14} className="text-slate-500" />
                      )}
                      {pinnedStart ? 'Unpin from Start' : 'Pin to Start'}
                    </button>
                  </>
                );
              })()}
            </>
          )}

          {menu.item.kind === 'folder' && (
            <>
              <div className="my-1 h-px bg-slate-200/80" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onDeleteFolder(menu.item.id);
                  onClose();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-rose-50 text-rose-600 transition-colors font-medium"
              >
                <Trash2 size={14} />
                Delete Folder
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
};
