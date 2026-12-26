import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  DESKTOP_GRID_PADDING,
  getGridCellMetrics,
} from '../../os/desktopStore';
import {
  DesktopIconSize,
  DesktopItem,
  DesktopShortcutItem,
  OSAppId,
  OSWindowState,
} from '../../os/types';
import { AppIconGlyph, FolderIconGlyph } from './AppIconGlyph';
import { ContextMenuState } from './ContextMenu';

interface DesktopIconGridProps {
  items: DesktopItem[];
  visible?: boolean;
  taskbarOffsetTop?: number;
  selectedItemId: string | null;
  renamingItemId: string | null;
  iconSize: DesktopIconSize;
  maxGridRows: number;
  singleClickToOpen: boolean;
  windows: Partial<Record<OSAppId, OSWindowState>>;
  onSelect: (itemId: string) => void;
  onOpenItem: (item: DesktopItem) => void;
  onMoveItem: (itemId: string, col: number, row: number) => void;
  onStartRename: (itemId: string) => void;
  onCommitRename: (itemId: string, label: string) => void;
  onCancelRename: () => void;
  onOpenContextMenu: (menu: ContextMenuState) => void;
}

const DRAG_THRESHOLD_PX = 6;

export const DesktopIconGrid: React.FC<DesktopIconGridProps> = ({
  items,
  visible = true,
  taskbarOffsetTop = 0,
  selectedItemId,
  renamingItemId,
  iconSize,
  maxGridRows,
  singleClickToOpen,
  windows,
  onSelect,
  onOpenItem,
  onMoveItem,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onOpenContextMenu,
}) => {
  const { cellWidth, cellHeight, gap } = getGridCellMetrics(iconSize);

  const topLevelItems = useMemo(
    () => (visible ? items.filter((item) => item.kind === 'folder' || item.folderId === null) : []),
    [items, visible]
  );

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      if (item.kind === 'shortcut' && item.folderId) {
        counts[item.folderId] = (counts[item.folderId] ?? 0) + 1;
      }
    }
    return counts;
  }, [items]);

  const [dragState, setDragState] = useState<{
    itemId: string;
    dx: number;
    dy: number;
    hoverCell: { col: number; row: number };
    hoverFolderId: string | null;
  } | null>(null);

  const pointerTrackerRef = useRef<{
    item: DesktopItem;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    activeDrag: boolean;
  } | null>(null);

  const suppressNextClickRef = useRef(false);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [renameDraft, setRenameDraft] = useState('');

  useEffect(() => {
    if (renamingItemId) {
      const target = items.find((i) => i.id === renamingItemId);
      setRenameDraft(target?.label ?? '');
    }
  }, [renamingItemId, items]);

  const glyphSize =
    iconSize === 'small' ? 'md' : iconSize === 'large' ? 'xl' : 'lg';

  const getCellCoordinates = (col: number, row: number) => ({
    left: DESKTOP_GRID_PADDING.x + col * (cellWidth + gap),
    top: DESKTOP_GRID_PADDING.y + row * (cellHeight + gap),
  });

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    item: DesktopItem
  ) => {
    if (e.button !== 0 || renamingItemId === item.id) return;
    e.stopPropagation();

    const { left, top } = getCellCoordinates(item.col, item.row);
    e.currentTarget.setPointerCapture(e.pointerId);

    pointerTrackerRef.current = {
      item,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: left,
      origTop: top,
      activeDrag: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const tracker = pointerTrackerRef.current;
    if (!tracker) return;

    const dx = e.clientX - tracker.startX;
    const dy = e.clientY - tracker.startY;

    if (!tracker.activeDrag) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      tracker.activeDrag = true;
      onSelect(tracker.item.id);
    }

    const nextCenterX = tracker.origLeft + dx + cellWidth / 2;
    const nextCenterY = tracker.origTop + dy + cellHeight / 2;

    const targetCol = Math.max(
      0,
      Math.round((nextCenterX - DESKTOP_GRID_PADDING.x - cellWidth / 2) / (cellWidth + gap))
    );
    const targetRow = Math.max(
      0,
      Math.min(
        maxGridRows - 1,
        Math.round((nextCenterY - DESKTOP_GRID_PADDING.y - cellHeight / 2) / (cellHeight + gap))
      )
    );

    const hoveredFolder =
      tracker.item.kind === 'shortcut'
        ? topLevelItems.find(
            (other) =>
              other.kind === 'folder' &&
              other.id !== tracker.item.id &&
              other.col === targetCol &&
              other.row === targetRow
          )
        : undefined;

    setDragState({
      itemId: tracker.item.id,
      dx,
      dy,
      hoverCell: { col: targetCol, row: targetRow },
      hoverFolderId: hoveredFolder?.id ?? null,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const tracker = pointerTrackerRef.current;
    if (!tracker) return;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released
    }

    if (tracker.activeDrag && dragState) {
      suppressNextClickRef.current = true;
      onMoveItem(
        tracker.item.id,
        dragState.hoverCell.col,
        dragState.hoverCell.row
      );
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    }

    pointerTrackerRef.current = null;
    setDragState(null);
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    item: DesktopItem
  ) => {
    if (renamingItemId === item.id) return;

    if (e.key === 'F2') {
      e.preventDefault();
      onStartRename(item.id);
      return;
    }

    if (
      e.key !== 'ArrowUp' &&
      e.key !== 'ArrowDown' &&
      e.key !== 'ArrowLeft' &&
      e.key !== 'ArrowRight'
    ) {
      return;
    }

    e.preventDefault();
    const sorted = [...topLevelItems].sort(
      (a, b) => a.col - b.col || a.row - b.row
    );
    const currentIndex = sorted.findIndex((i) => i.id === item.id);
    if (currentIndex === -1) return;

    let nextItem: DesktopItem | undefined;
    if (e.key === 'ArrowDown') {
      nextItem = sorted[(currentIndex + 1) % sorted.length];
    } else if (e.key === 'ArrowUp') {
      nextItem = sorted[(currentIndex - 1 + sorted.length) % sorted.length];
    } else if (e.key === 'ArrowRight') {
      nextItem =
        sorted.find((i) => i.col > item.col && i.row === item.row) ??
        sorted.find((i) => i.col > item.col);
    } else if (e.key === 'ArrowLeft') {
      const candidates = sorted.filter((i) => i.col < item.col);
      nextItem =
        candidates.find((i) => i.row === item.row) ??
        candidates[candidates.length - 1];
    }

    if (nextItem) {
      onSelect(nextItem.id);
      itemRefs.current[nextItem.id]?.focus();
    }
  };

  return (
    <nav
      aria-label="Desktop Applications and Folders"
      style={taskbarOffsetTop ? { marginTop: taskbarOffsetTop } : undefined}
      className="relative z-10 w-full h-[calc(100vh-56px)] pointer-events-none"
    >
      {/* Subtle drop-target cell indicator while dragging */}
      {dragState && !dragState.hoverFolderId && (
        <div
          aria-hidden="true"
          style={{
            ...getCellCoordinates(dragState.hoverCell.col, dragState.hoverCell.row),
            width: cellWidth,
            height: cellHeight,
          }}
          className="absolute rounded-2xl border-2 border-dashed border-[#2563EB]/45 bg-[#2563EB]/6 transition-all duration-75"
        />
      )}

      {topLevelItems.map((item, index) => {
        const isSelected = selectedItemId === item.id;
        const isRenaming = renamingItemId === item.id;
        const isDraggingThis = dragState?.itemId === item.id;
        const isFolderDropTarget = dragState?.hoverFolderId === item.id;
        const isRunning =
          item.kind === 'shortcut' && Boolean(windows[item.appId]?.isOpen);

        const coords = getCellCoordinates(item.col, item.row);

        return (
          <div
            key={item.id}
            style={{
              left: coords.left,
              top: coords.top,
              width: cellWidth,
              height: cellHeight,
              transform: isDraggingThis
                ? `translate3d(${dragState.dx}px, ${dragState.dy}px, 0)`
                : undefined,
              zIndex: isDraggingThis ? 45 : 10,
              willChange: isDraggingThis ? 'transform' : undefined,
            }}
            className={`absolute pointer-events-auto flex flex-col items-center ${
              isDraggingThis ? 'transition-none' : 'transition-[left,top] duration-200 ease-out'
            }`}
          >
            <motion.button
              ref={(el) => {
                itemRefs.current[item.id] = el;
              }}
              type="button"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.32,
                delay: Math.min(0.28, 0.03 * index),
                ease: [0.16, 1, 0.3, 1],
              }}
              onPointerDown={(e) => handlePointerDown(e, item)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onClick={(e) => {
                e.stopPropagation();
                if (suppressNextClickRef.current || isRenaming) return;
                onSelect(item.id);
                if (singleClickToOpen) {
                  onOpenItem(item);
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (suppressNextClickRef.current || isRenaming) return;
                onSelect(item.id);
                onOpenItem(item);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelect(item.id);
                onOpenContextMenu({
                  kind: 'item',
                  x: e.clientX,
                  y: e.clientY,
                  item,
                });
              }}
              onKeyDown={(e) => handleKeyDown(e, item)}
              aria-pressed={isSelected}
              aria-label={`${item.label}${item.kind === 'folder' ? ' folder' : ''}${
                isRunning ? ', running' : ''
              }`}
              className={`group relative w-full h-full flex flex-col items-center justify-center gap-1.5 px-1.5 py-2 rounded-2xl border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/50 ${
                isDraggingThis
                  ? 'bg-white/90 backdrop-blur-xl border-[#2563EB]/50 shadow-[0_18px_36px_-12px_rgba(15,23,42,0.28)] cursor-grabbing'
                  : isFolderDropTarget
                  ? 'bg-[#2563EB]/14 backdrop-blur-md border-[#2563EB] shadow-[0_12px_28px_-10px_rgba(37,99,235,0.3)] scale-[1.03]'
                  : isSelected
                  ? 'bg-white/80 backdrop-blur-md border-[#2563EB]/45 shadow-[0_10px_24px_-10px_rgba(37,99,235,0.22)]'
                  : 'bg-transparent border-transparent hover:bg-white/55 hover:backdrop-blur-md hover:border-white/75 hover:shadow-[0_8px_20px_-10px_rgba(15,23,42,0.12)]'
              }`}
            >
              <div className="relative transition-transform duration-150 group-hover:-translate-y-0.5">
                {item.kind === 'folder' ? (
                  <FolderIconGlyph
                    size={glyphSize}
                    active={isSelected || isFolderDropTarget}
                    itemCount={folderCounts[item.id] ?? 0}
                  />
                ) : (
                  <AppIconGlyph
                    appId={(item as DesktopShortcutItem).appId}
                    size={glyphSize}
                    active={isSelected}
                  />
                )}
                {isRunning && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#2563EB] ring-2 ring-white"
                  />
                )}
              </div>

              {isRenaming ? (
                <input
                  type="text"
                  autoFocus
                  value={renameDraft}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={() => onCommitRename(item.id, renameDraft)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      onCommitRename(item.id, renameDraft);
                    } else if (e.key === 'Escape') {
                      onCancelRename();
                    }
                  }}
                  aria-label={`Rename ${item.label}`}
                  className="w-full px-1.5 py-0.5 text-[11px] font-medium text-center rounded bg-white border border-[#2563EB] text-[#0F172A] focus:outline-none"
                />
              ) : (
                <span
                  className={`text-[12px] font-medium leading-tight text-center px-1 rounded transition-colors line-clamp-2 ${
                    isSelected
                      ? 'text-[#0F172A] font-semibold'
                      : 'text-[#0F172A]/90 group-hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </span>
              )}
            </motion.button>
          </div>
        );
      })}
    </nav>
  );
};
