import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Edit3, FolderOutput, Trash2, X } from 'lucide-react';
import { DesktopFolderItem, DesktopShortcutItem, OSAppId } from '../../os/types';
import { AppIconGlyph, FolderIconGlyph } from './AppIconGlyph';
import { ContextMenuState } from './ContextMenu';

interface DesktopFolderModalProps {
  folder: DesktopFolderItem;
  items: DesktopShortcutItem[];
  elevatedGlass: boolean;
  onClose: () => void;
  onOpenApp: (id: OSAppId) => void;
  onRenameFolder: (folderId: string, nextLabel: string) => void;
  onMoveOutToDesktop: (shortcutId: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onItemContextMenu: (menu: ContextMenuState) => void;
}

export const DesktopFolderModal: React.FC<DesktopFolderModalProps> = ({
  folder,
  items,
  elevatedGlass,
  onClose,
  onOpenApp,
  onRenameFolder,
  onMoveOutToDesktop,
  onDeleteFolder,
  onItemContextMenu,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(folder.label);
  const dialogRef = useRef<HTMLElement>(null);
  const renameBtnRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const launchedAppRef = useRef(false);

  useEffect(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => {
      dialogRef.current?.focus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (
        !launchedAppRef.current &&
        prevFocusRef.current &&
        document.contains(prevFocusRef.current)
      ) {
        prevFocusRef.current.focus();
      }
    };
  }, []);

  const commitTitle = () => {
    setEditingTitle(false);
    if (draftTitle.trim() && draftTitle.trim() !== folder.label) {
      onRenameFolder(folder.id, draftTitle.trim());
    } else {
      setDraftTitle(folder.label);
    }
  };

  return (
    <motion.section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label={`${folder.label} folder`}
      initial={{ opacity: 0, scale: 0.96, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 8 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      onClick={(e) => e.stopPropagation()}
      className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-[440px] max-w-[calc(100vw-32px)] rounded-2xl border border-slate-200/90 shadow-[0_28px_70px_-18px_rgba(15,23,42,0.22)] overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
        elevatedGlass
          ? 'bg-white/88 backdrop-blur-2xl'
          : 'bg-white/97 backdrop-blur-md'
      }`}
    >
      <div className="flex items-center justify-between gap-3 px-4 h-12 border-b border-slate-200/80 bg-white/70">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <FolderIconGlyph size="sm" itemCount={items.length} />
          {editingTitle ? (
            <input
              type="text"
              autoFocus
              aria-label="Folder name"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTitle();
                  window.setTimeout(() => renameBtnRef.current?.focus(), 0);
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  e.nativeEvent.stopPropagation();
                  setDraftTitle(folder.label);
                  setEditingTitle(false);
                  window.setTimeout(() => renameBtnRef.current?.focus(), 0);
                }
              }}
              className="px-2 py-1 text-sm font-semibold text-[#0F172A] rounded-md border border-[#2563EB] bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 w-full"
            />
          ) : (
            <button
              ref={renameBtnRef}
              type="button"
              onClick={() => {
                setDraftTitle(folder.label);
                setEditingTitle(true);
              }}
              aria-label={`Rename folder ${folder.label}`}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#0F172A] hover:text-[#2563EB] truncate rounded-md px-1 -ml-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
              title="Click to rename folder"
            >
              <span className="truncate">{folder.label}</span>
              <Edit3 size={12} className="text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onDeleteFolder(folder.id)}
            title="Delete folder (returns shortcuts to desktop)"
            aria-label="Delete folder"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
          >
            <Trash2 size={14} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close folder"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-200/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="p-5 max-h-[min(340px,65dvh)] overflow-y-auto os-scroll">
        {items.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <div className="text-sm font-medium text-[#0F172A]">Folder is empty</div>
            <p className="text-xs text-slate-500">
              Drag any desktop shortcut onto this folder, or right-click a shortcut and choose
              Move to Folder.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {items.map((shortcut) => (
              <div
                key={shortcut.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onItemContextMenu({
                    kind: 'item',
                    x: e.clientX,
                    y: e.clientY,
                    item: shortcut,
                    insideFolder: true,
                  });
                }}
                className="group relative flex flex-col items-center gap-2 p-2.5 rounded-xl border border-transparent hover:border-slate-200/90 hover:bg-white/90 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    launchedAppRef.current = true;
                    onOpenApp(shortcut.appId);
                    onClose();
                  }}
                  className="flex flex-col items-center gap-2 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded-lg"
                >
                  <AppIconGlyph appId={shortcut.appId} size="md" />
                  <span className="text-xs font-medium text-[#0F172A] text-center line-clamp-2">
                    {shortcut.label}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onMoveOutToDesktop(shortcut.id)}
                  title="Move back to Desktop"
                  aria-label={`Move ${shortcut.label} to Desktop`}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-500 hover:text-[#2563EB] transition-opacity shadow-xs"
                >
                  <FolderOutput size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.section>
  );
};
