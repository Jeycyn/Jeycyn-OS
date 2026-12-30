import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

const ITEM_FOCUS_CLASS =
  'focus-visible:outline-none focus-visible:bg-slate-100/95 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]/40';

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
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const actionInvokedRef = useRef(false);
  const pendingSubmenuFocusRef = useRef<'view' | 'sort' | 'move' | null>(null);
  const [subMenu, setSubMenu] = useState<'view' | 'sort' | 'move' | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>({
    left: Math.max(12, menu.x),
    top: Math.max(12, menu.y),
  });
  const [flipSubmenuLeft, setFlipSubmenuLeft] = useState(false);

  const closeAfterAction = () => {
    actionInvokedRef.current = true;
    onClose();
  };

  // Capture trigger focus on mount, focus first menuitem, restore focus if dismissed without action
  useEffect(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    actionInvokedRef.current = false;

    const timer = window.setTimeout(() => {
      const first = menuRef.current?.querySelector<HTMLElement>('[data-root-menuitem="true"]');
      first?.focus();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      if (
        !actionInvokedRef.current &&
        prevFocusRef.current &&
        document.contains(prevFocusRef.current)
      ) {
        prevFocusRef.current.focus();
      }
    };
  }, [menu]);

  // Measure actual menu dimensions and clamp inside viewport dynamically
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const pad = 12;
    const nextLeft = Math.max(pad, Math.min(menu.x, window.innerWidth - rect.width - pad));
    const nextTop = Math.max(pad, Math.min(menu.y, window.innerHeight - rect.height - pad));
    setPosition({ left: nextLeft, top: nextTop });
    setFlipSubmenuLeft(nextLeft + rect.width + 200 > window.innerWidth - pad);
  }, [menu]);

  // Focus first item when submenu is opened via keyboard
  useEffect(() => {
    if (!subMenu || pendingSubmenuFocusRef.current !== subMenu) return;
    pendingSubmenuFocusRef.current = null;
    const timer = window.setTimeout(() => {
      const firstSub = menuRef.current?.querySelector<HTMLElement>(
        `[data-submenu="${subMenu}"] [role="menuitem"]`
      );
      firstSub?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [subMenu]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const root = menuRef.current;
      if (!root) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (subMenu) {
          const closing = subMenu;
          setSubMenu(null);
          window.setTimeout(() => {
            root
              .querySelector<HTMLElement>(`[data-submenu-trigger="${closing}"]`)
              ?.focus();
          }, 0);
        } else {
          onClose();
        }
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      const inSubmenuEl = active?.closest<HTMLElement>('[data-submenu]');
      const activeSubmenuName = inSubmenuEl?.dataset.submenu as
        | 'view'
        | 'sort'
        | 'move'
        | undefined;

      const items = activeSubmenuName
        ? Array.from(
            root.querySelectorAll<HTMLElement>(
              `[data-submenu="${activeSubmenuName}"] [role="menuitem"]`
            )
          )
        : Array.from(root.querySelectorAll<HTMLElement>('[data-root-menuitem="true"]'));

      if (items.length === 0) return;
      const currentIdx = active ? items.indexOf(active) : -1;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
        items[nextIdx].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx =
          currentIdx < 0 ? items.length - 1 : (currentIdx - 1 + items.length) % items.length;
        items[prevIdx].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'ArrowRight' && active && !activeSubmenuName) {
        const triggerName = active.dataset.submenuTrigger as
          | 'view'
          | 'sort'
          | 'move'
          | undefined;
        if (triggerName) {
          e.preventDefault();
          pendingSubmenuFocusRef.current = triggerName;
          setSubMenu(triggerName);
        }
      } else if (e.key === 'ArrowLeft' && activeSubmenuName) {
        e.preventDefault();
        const closing = activeSubmenuName;
        setSubMenu(null);
        window.setTimeout(() => {
          root
            .querySelector<HTMLElement>(`[data-submenu-trigger="${closing}"]`)
            ?.focus();
        }, 0);
      }
    };

    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onClose, subMenu]);

  const anyWidgetsVisible = Object.values(preferences.widgets).some(Boolean);
  const subMenuPosClass = flipSubmenuLeft ? 'right-full mr-1' : 'left-full ml-1';

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={menu.kind === 'desktop' ? 'Desktop context menu' : `${menu.item.label} options`}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: position.left, top: position.top }}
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
              data-root-menuitem="true"
              data-submenu-trigger="view"
              aria-haspopup="menu"
              aria-expanded={subMenu === 'view'}
              onClick={() => {
                if (subMenu === 'view') {
                  setSubMenu(null);
                } else {
                  pendingSubmenuFocusRef.current = 'view';
                  setSubMenu('view');
                }
              }}
              className={`w-full flex items-center justify-between px-3 py-2 hover:bg-slate-100/90 transition-colors ${ITEM_FOCUS_CLASS}`}
            >
              <span className="flex items-center gap-2.5 font-medium">
                <LayoutGrid size={14} className="text-slate-500" />
                View
              </span>
              <ChevronRight size={13} className="text-slate-400" />
            </button>

            {subMenu === 'view' && (
              <div
                role="menu"
                aria-label="View options"
                data-submenu="view"
                className={`absolute ${subMenuPosClass} top-0 w-48 rounded-xl border border-slate-200/90 bg-white/96 backdrop-blur-2xl shadow-xl py-1.5`}
              >
                {(['small', 'medium', 'large'] as DesktopIconSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onUpdatePreferences({ iconSize: sz });
                      closeAfterAction();
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90 capitalize ${ITEM_FOCUS_CLASS}`}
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
                  role="menuitem"
                  onClick={() => {
                    onUpdatePreferences({
                      iconArrangement:
                        preferences.iconArrangement === 'auto-arrange'
                          ? 'snap-grid'
                          : 'auto-arrange',
                    });
                    closeAfterAction();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90 ${ITEM_FOCUS_CLASS}`}
                >
                  <span>Auto-arrange icons</span>
                  {preferences.iconArrangement === 'auto-arrange' && (
                    <Check size={13} className="text-[#2563EB]" />
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onUpdatePreferences({
                      showDesktopGridGuides: !preferences.showDesktopGridGuides,
                    });
                    closeAfterAction();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90 ${ITEM_FOCUS_CLASS}`}
                >
                  <span>Grid alignment guides</span>
                  {preferences.showDesktopGridGuides && (
                    <Check size={13} className="text-[#2563EB]" />
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onUpdatePreferences({
                      showDesktopIcons: !preferences.showDesktopIcons,
                    });
                    closeAfterAction();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90 ${ITEM_FOCUS_CLASS}`}
                >
                  <span>Show desktop icons</span>
                  {preferences.showDesktopIcons && (
                    <Check size={13} className="text-[#2563EB]" />
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const nextVal = !anyWidgetsVisible;
                    onUpdatePreferences({
                      widgets: {
                        clockDate: nextVal,
                        eventsAchievements: nextVal,
                        quickLauncher: nextVal,
                      },
                    });
                    closeAfterAction();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-slate-100/90 ${ITEM_FOCUS_CLASS}`}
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
              data-root-menuitem="true"
              data-submenu-trigger="sort"
              aria-haspopup="menu"
              aria-expanded={subMenu === 'sort'}
              onClick={() => {
                if (subMenu === 'sort') {
                  setSubMenu(null);
                } else {
                  pendingSubmenuFocusRef.current = 'sort';
                  setSubMenu('sort');
                }
              }}
              className={`w-full flex items-center justify-between px-3 py-2 hover:bg-slate-100/90 transition-colors ${ITEM_FOCUS_CLASS}`}
            >
              <span className="flex items-center gap-2.5 font-medium">
                <ArrowDownAZ size={14} className="text-slate-500" />
                Sort by
              </span>
              <ChevronRight size={13} className="text-slate-400" />
            </button>

            {subMenu === 'sort' && (
              <div
                role="menu"
                aria-label="Sort options"
                data-submenu="sort"
                className={`absolute ${subMenuPosClass} top-0 w-44 rounded-xl border border-slate-200/90 bg-white/96 backdrop-blur-2xl shadow-xl py-1.5`}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSortDesktop('name');
                    closeAfterAction();
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-slate-100/90 ${ITEM_FOCUS_CLASS}`}
                >
                  Name (A–Z)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSortDesktop('category');
                    closeAfterAction();
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-slate-100/90 ${ITEM_FOCUS_CLASS}`}
                >
                  Category
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSortDesktop('default');
                    closeAfterAction();
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-slate-100/90 ${ITEM_FOCUS_CLASS}`}
                >
                  Default order
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            role="menuitem"
            data-root-menuitem="true"
            onClick={() => {
              onRefreshDesktop();
              closeAfterAction();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
          >
            <RefreshCw size={14} className="text-slate-500" />
            Refresh
          </button>

          <div className="my-1 h-px bg-slate-200/80" />

          <button
            type="button"
            role="menuitem"
            data-root-menuitem="true"
            onClick={() => {
              onNewFolder(menu.gridCell);
              closeAfterAction();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
          >
            <FolderPlus size={14} className="text-[#2563EB]" />
            New Folder
          </button>

          <div className="my-1 h-px bg-slate-200/80" />

          <button
            type="button"
            role="menuitem"
            data-root-menuitem="true"
            onClick={() => {
              onOpenSettingsTab('appearance');
              closeAfterAction();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
          >
            <Palette size={14} className="text-slate-500" />
            Personalize
          </button>

          <button
            type="button"
            role="menuitem"
            data-root-menuitem="true"
            onClick={() => {
              onOpenSettingsTab('taskbar');
              closeAfterAction();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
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
            data-root-menuitem="true"
            onClick={() => {
              onOpenItem(menu.item);
              closeAfterAction();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-semibold ${ITEM_FOCUS_CLASS}`}
          >
            <Grid size={14} className="text-[#2563EB]" />
            Open
          </button>

          <button
            type="button"
            role="menuitem"
            data-root-menuitem="true"
            onClick={() => {
              onStartRename(menu.item.id);
              closeAfterAction();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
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
                  data-root-menuitem="true"
                  onClick={() => {
                    onMoveShortcutToFolder(menu.item.id, null);
                    closeAfterAction();
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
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
                    data-root-menuitem="true"
                    data-submenu-trigger="move"
                    aria-haspopup="menu"
                    aria-expanded={subMenu === 'move'}
                    onClick={() => {
                      if (subMenu === 'move') {
                        setSubMenu(null);
                      } else {
                        pendingSubmenuFocusRef.current = 'move';
                        setSubMenu('move');
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
                  >
                    <span className="flex items-center gap-2.5">
                      <FolderInput size={14} className="text-slate-500" />
                      Move to Folder
                    </span>
                    <ChevronRight size={13} className="text-slate-400" />
                  </button>

                  {subMenu === 'move' && (
                    <div
                      role="menu"
                      aria-label="Destination folders"
                      data-submenu="move"
                      className={`absolute ${subMenuPosClass} top-0 w-48 rounded-xl border border-slate-200/90 bg-white/96 backdrop-blur-2xl shadow-xl py-1.5`}
                    >
                      {folders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onMoveShortcutToFolder(menu.item.id, folder.id);
                            closeAfterAction();
                          }}
                          className={`w-full text-left px-3 py-1.5 hover:bg-slate-100/90 truncate ${ITEM_FOCUS_CLASS}`}
                        >
                          {folder.label}
                        </button>
                      ))}
                      {folders.length > 0 && <div className="my-1 h-px bg-slate-200/80" />}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onCreateFolderAndMove(menu.item.id);
                          closeAfterAction();
                        }}
                        className={`w-full flex items-center gap-1.5 px-3 py-1.5 hover:bg-slate-100/90 text-[#2563EB] font-medium ${ITEM_FOCUS_CLASS}`}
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
                      data-root-menuitem="true"
                      onClick={() => {
                        onTogglePinTaskbar(appId);
                        closeAfterAction();
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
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
                      data-root-menuitem="true"
                      onClick={() => {
                        onTogglePinStart(appId);
                        closeAfterAction();
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-100/90 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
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
                data-root-menuitem="true"
                onClick={() => {
                  onDeleteFolder(menu.item.id);
                  closeAfterAction();
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 hover:bg-rose-50 text-rose-600 transition-colors font-medium ${ITEM_FOCUS_CLASS}`}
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
