import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  DesktopIconSize,
  DesktopItem,
  DesktopShortcutItem,
  OSAppId,
  OSWindowState,
} from '../../os/types';
import { getGridCellMetrics } from '../../os/desktopStore';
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
  showGridGuides?: boolean;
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
const DESKTOP_GRID_BASE_CLASSES =
  'grid grid-flow-col items-center justify-items-center pl-4 pr-1 py-2';

export const DesktopIconGrid: React.FC<DesktopIconGridProps> = ({
  items,
  visible = true,
  selectedItemId,
  renamingItemId,
  iconSize,
  maxGridRows,
  singleClickToOpen,
  showGridGuides = false,
  windows,
  onSelect,
  onOpenItem,
  onMoveItem,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onOpenContextMenu,
}) => {
  const orderedItems = useMemo(() => {
    if (!visible) return [];
    return items
      .filter((item) => item.kind === 'folder' || item.folderId === null)
      .sort((a, b) => a.col - b.col || a.row - b.row || a.order - b.order);
  }, [items, visible]);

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
    hoverItemId: string | null;
    hoverFolderId: string | null;
  } | null>(null);

  const pointerTrackerRef = useRef<{
    item: DesktopItem;
    startX: number;
    startY: number;
    activeDrag: boolean;
  } | null>(null);

  const suppressNextClickRef = useRef(false);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const navRef = useRef<HTMLElement | null>(null);
  const [gridDims, setGridDims] = useState<{ rows: number; cols: number }>({ rows: 0, cols: 0 });
  const [renameDraft, setRenameDraft] = useState('');

  useEffect(() => {
    if (renamingItemId) {
      const target = items.find((i) => i.id === renamingItemId);
      setRenameDraft(target?.label ?? '');
    }
  }, [renamingItemId, items]);

  useEffect(() => {
    if (!visible || !showGridGuides) return;
    const navEl = navRef.current;
    if (!navEl) return;

    const measure = () => {
      const styles = window.getComputedStyle(navEl);
      const parseTrackCount = (value: string) =>
        value && value !== 'none'
          ? value.trim().split(/\s+/).filter(Boolean).length
          : 0;
      const rows = Math.max(1, parseTrackCount(styles.gridTemplateRows) || maxGridRows);
      const measuredCols = parseTrackCount(styles.gridTemplateColumns);
      const neededCols =
        orderedItems.length > 0 && rows > 0
          ? Math.ceil(orderedItems.length / rows)
          : 0;
      const cols = Math.max(measuredCols, neededCols);
      setGridDims((prev) =>
        prev.rows === rows && prev.cols === cols ? prev : { rows, cols }
      );
    };

    measure();
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(navEl);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [visible, showGridGuides, orderedItems.length, iconSize, maxGridRows]);

  if (!visible) return null;

  const glyphSize =
    iconSize === 'small' ? 'md' : iconSize === 'large' ? 'xl' : 'lg';

  const findHoveredItem = (clientX: number, clientY: number, movingId: string) => {
    const hitElements = document.elementsFromPoint(clientX, clientY);
    for (const el of hitElements) {
      const targetBtn = el.closest('[data-desktop-item-id]') as HTMLElement | null;
      const targetId = targetBtn?.dataset.desktopItemId;
      if (targetId && targetId !== movingId) {
        return orderedItems.find((other) => other.id === targetId);
      }
    }
    return undefined;
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    item: DesktopItem
  ) => {
    if (e.button !== 0 || renamingItemId === item.id) return;
    e.stopPropagation();

    e.currentTarget.setPointerCapture(e.pointerId);
    pointerTrackerRef.current = {
      item,
      startX: e.clientX,
      startY: e.clientY,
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

    const hovered = findHoveredItem(e.clientX, e.clientY, tracker.item.id);
    const hoveredFolder =
      tracker.item.kind === 'shortcut' && hovered?.kind === 'folder' ? hovered : undefined;

    setDragState({
      itemId: tracker.item.id,
      dx,
      dy,
      hoverItemId: hovered?.id ?? null,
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
      const targetItem = dragState.hoverItemId
        ? orderedItems.find((other) => other.id === dragState.hoverItemId)
        : undefined;
      if (targetItem) {
        onMoveItem(tracker.item.id, targetItem.col, targetItem.row);
      }
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    }

    pointerTrackerRef.current = null;
    setDragState(null);
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    item: DesktopItem,
    index: number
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
    let nextItem: DesktopItem | undefined;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      nextItem = orderedItems[(index + 1) % orderedItems.length];
    } else {
      nextItem = orderedItems[(index - 1 + orderedItems.length) % orderedItems.length];
    }

    if (nextItem) {
      onSelect(nextItem.id);
      itemRefs.current[nextItem.id]?.focus();
    }
  };

  const { cellWidth, cellHeight, gap } = getGridCellMetrics(iconSize);
  const trackRows = Math.max(1, maxGridRows);
  const gridTrackStyle: React.CSSProperties = {
    gridAutoColumns: `${cellWidth}px`,
    gridTemplateRows: `repeat(${trackRows}, minmax(0, ${cellHeight}px))`,
    gap: `${gap}px`,
  };

  const guideCellCount =
    showGridGuides && gridDims.rows > 0 && gridDims.cols > 0
      ? gridDims.rows * gridDims.cols
      : 0;

  return (
    <nav
      ref={navRef}
      aria-label="Desktop Applications and Folders"
      style={gridTrackStyle}
      className={`relative z-10 max-h-full self-start ${DESKTOP_GRID_BASE_CLASSES} pointer-events-none`}
    >
      {guideCellCount > 0 && (
        <div
          aria-hidden="true"
          data-desktop-grid-guides="true"
          style={gridTrackStyle}
          className={`absolute inset-0 ${DESKTOP_GRID_BASE_CLASSES} pointer-events-none`}
        >
          {Array.from({ length: guideCellCount }, (_, idx) => (
            <div
              key={idx}
              className="w-full h-full rounded-2xl border border-dashed border-[#2563EB]/25 bg-[#2563EB]/[0.025]"
            />
          ))}
        </div>
      )}
      {orderedItems.map((item, index) => {
        const isSelected = selectedItemId === item.id;
        const isRenaming = renamingItemId === item.id;
        const isDraggingThis = dragState?.itemId === item.id;
        const isFolderDropTarget = dragState?.hoverFolderId === item.id;
        const isRunning =
          item.kind === 'shortcut' && Boolean(windows[item.appId]?.isOpen);

        return (
          <motion.button
            key={item.id}
            data-desktop-item-id={item.id}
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
            style={
              isDraggingThis
                ? {
                    transform: `translate3d(${dragState.dx}px, ${dragState.dy}px, 0)`,
                    zIndex: 45,
                    willChange: 'transform',
                  }
                : undefined
            }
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
            onKeyDown={(e) => handleKeyDown(e, item, index)}
            aria-pressed={isSelected}
            aria-label={`${item.label}${item.kind === 'folder' ? ' folder' : ''}${
              isRunning ? ', running' : ''
            }`}
            className={`group pointer-events-auto relative w-full h-full flex flex-col items-center justify-center gap-1.5 px-1 py-1.5 rounded-2xl border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/50 ${
              isDraggingThis
                ? 'bg-white/90 backdrop-blur-xl border-[#2563EB]/50 shadow-[0_18px_36px_-12px_rgba(15,23,42,0.28)] cursor-grabbing transition-none'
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
                className="w-full px-1 py-0.5 text-[11px] font-medium text-center rounded bg-white border border-[#2563EB] text-[#0F172A] focus:outline-none"
              />
            ) : (
              <span
                className={`text-[11px] font-medium leading-tight text-center px-0.5 w-full break-words line-clamp-2 transition-colors ${
                  isSelected
                    ? 'text-[#0F172A] font-semibold'
                    : 'text-[#0F172A]/90 group-hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </span>
            )}
          </motion.button>
        );
      })}
    </nav>
  );
};
