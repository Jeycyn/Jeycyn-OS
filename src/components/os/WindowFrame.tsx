import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Maximize2, Minimize2, Minus, X } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { OSAppId, OSTaskbarPosition, OSWindowState } from '../../os/types';
import { MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH, TASKBAR_HEIGHT } from '../../os/windowManager';
import { AppIconGlyph } from './AppIconGlyph';

interface WindowFrameProps {
  windowState: OSWindowState;
  isFocused: boolean;
  elevatedGlass: boolean;
  windowAnimations?: boolean;
  taskbarPosition?: OSTaskbarPosition;
  taskbarHeight?: number;
  onFocus: (id: OSAppId) => void;
  onClose: (id: OSAppId) => void;
  onMinimize: (id: OSAppId) => void;
  onToggleMaximize: (id: OSAppId) => void;
  onUpdatePosition: (id: OSAppId, pos: { x: number; y: number }) => void;
  onUpdateSize: (id: OSAppId, size: { width: number; height: number }) => void;
  children: React.ReactNode;
}

export const WindowFrame: React.FC<WindowFrameProps> = ({
  windowState,
  isFocused,
  elevatedGlass,
  windowAnimations = true,
  taskbarPosition = 'bottom',
  taskbarHeight = TASKBAR_HEIGHT,
  onFocus,
  onClose,
  onMinimize,
  onToggleMaximize,
  onUpdatePosition,
  onUpdateSize,
  children,
}) => {
  const { repository } = useContent();
  const appConfig = repository.getAllDesktopApps().find((a) => a.appId === windowState.id);
  const titleId = useId();

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const resizeRef = useRef<{
    startX: number;
    startY: number;
    origWidth: number;
    origHeight: number;
  } | null>(null);

  const [viewport, setViewport] = useState(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 }
  );

  useEffect(() => {
    const handleResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!appConfig) return null;

  const topBoundary = taskbarPosition === 'top' ? taskbarHeight + 6 : 8;
  const bottomReserved = taskbarPosition === 'bottom' ? taskbarHeight : 0;

  const handlePointerDownTitleBar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (windowState.isMaximized) return;
    if ((e.target as HTMLElement).closest('button')) return;

    onFocus(windowState.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: windowState.position.x,
      origY: windowState.position.y,
    };
  };

  const handlePointerMoveTitleBar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const maxX = Math.max(80, window.innerWidth - 160);
    const maxY = Math.max(topBoundary + 20, window.innerHeight - bottomReserved - 64);
    const nextX = Math.min(Math.max(-windowState.size.width + 180, dragRef.current.origX + dx), maxX);
    const nextY = Math.min(Math.max(topBoundary, dragRef.current.origY + dy), maxY);
    onUpdatePosition(windowState.id, { x: nextX, y: nextY });
  };

  const handlePointerUpTitleBar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      dragRef.current = null;
    }
  };

  const handlePointerDownResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (windowState.isMaximized) return;
    e.stopPropagation();
    onFocus(windowState.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origWidth: windowState.size.width,
      origHeight: windowState.size.height,
    };
  };

  const handlePointerMoveResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    const dx = e.clientX - resizeRef.current.startX;
    const dy = e.clientY - resizeRef.current.startY;
    const maxW = Math.max(1, window.innerWidth - Math.max(0, windowState.position.x) - 12);
    const maxH = Math.max(1, window.innerHeight - bottomReserved - Math.max(topBoundary, windowState.position.y) - 12);
    const minW = Math.min(MIN_WINDOW_WIDTH, maxW);
    const minH = Math.min(MIN_WINDOW_HEIGHT, maxH);

    onUpdateSize(windowState.id, {
      width: Math.min(Math.max(minW, resizeRef.current.origWidth + dx), maxW),
      height: Math.min(Math.max(minH, resizeRef.current.origHeight + dy), maxH),
    });
  };

  const handlePointerUpResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (resizeRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      resizeRef.current = null;
    }
  };

  const isMax = windowState.isMaximized;
  const maxTop = taskbarPosition === 'top' ? taskbarHeight : 0;
  const floatingMaxWidth = Math.max(280, viewport.width - 24);
  const floatingMaxHeight = Math.max(220, viewport.height - taskbarHeight - 20);
  const effectiveWidth = Math.min(windowState.size.width, floatingMaxWidth);
  const effectiveHeight = Math.min(windowState.size.height, floatingMaxHeight);
  const maxFloatingLeft = Math.max(12, viewport.width - effectiveWidth - 12);
  const maxFloatingTop = Math.max(topBoundary, viewport.height - bottomReserved - effectiveHeight - 12);
  const floatingLeft = Math.min(Math.max(12, windowState.position.x), maxFloatingLeft);
  const floatingTop = Math.min(Math.max(topBoundary, windowState.position.y), maxFloatingTop);

  return (
    <motion.section
      role="dialog"
      aria-modal="false"
      aria-hidden={windowState.isMinimized}
      aria-labelledby={titleId}
      initial={windowAnimations ? { opacity: 0, scale: 0.96, y: 12 } : false}
      animate={{
        opacity: windowState.isMinimized ? 0 : 1,
        scale: windowAnimations && windowState.isMinimized ? 0.92 : 1,
        y: windowAnimations && windowState.isMinimized ? 28 : 0,
      }}
      exit={windowAnimations ? { opacity: 0, scale: 0.96, y: 10 } : { opacity: 0 }}
      transition={windowAnimations ? { duration: 0.2, ease: [0.16, 1, 0.3, 1] } : { duration: 0 }}
      onMouseDown={() => onFocus(windowState.id)}
      style={{
        zIndex: windowState.zIndex,
        left: isMax ? 0 : floatingLeft,
        top: isMax ? maxTop : floatingTop,
        width: isMax ? '100%' : effectiveWidth,
        height: isMax ? `calc(100dvh - ${taskbarHeight}px)` : effectiveHeight,
        maxWidth: isMax ? '100%' : 'calc(100vw - 24px)',
        maxHeight: isMax ? `calc(100dvh - ${taskbarHeight}px)` : `calc(100dvh - ${taskbarHeight + 20}px)`,
        pointerEvents: windowState.isMinimized ? 'none' : 'auto',
        visibility: windowState.isMinimized ? 'hidden' : 'visible',
      }}
      className={`fixed flex flex-col overflow-hidden transition-[border-radius,box-shadow] duration-200 ${
        isMax ? 'rounded-none border-b' : 'rounded-2xl border'
      } ${
        elevatedGlass
          ? 'bg-white/86 backdrop-blur-2xl'
          : 'bg-white/97 backdrop-blur-md'
      } ${
        isFocused
          ? 'border-slate-300/90 shadow-[0_28px_70px_-18px_rgba(15,23,42,0.22),0_0_0_1px_rgba(37,99,235,0.08)]'
          : 'border-slate-200/80 shadow-[0_14px_38px_-14px_rgba(15,23,42,0.12)]'
      }`}
    >
      {/* Window Title Bar */}
      <div
        onPointerDown={handlePointerDownTitleBar}
        onPointerMove={handlePointerMoveTitleBar}
        onPointerUp={handlePointerUpTitleBar}
        onDoubleClick={() => onToggleMaximize(windowState.id)}
        className={`os-density-titlebar flex items-center justify-between gap-4 px-4 h-12 shrink-0 border-b select-none ${
          isMax ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        } ${
          isFocused
            ? 'bg-white/80 border-slate-200/80'
            : 'bg-slate-50/75 border-slate-200/60'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <AppIconGlyph appId={windowState.id} size="sm" />
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 id={titleId} className="text-sm font-semibold text-[#0F172A] truncate">
              {appConfig.title}
            </h2>
            <span className="hidden sm:inline text-xs text-slate-400 truncate">
              {appConfig.appId === 'profile' &&
              (!appConfig.subtitle?.trim() ||
                /^(identity,\s*biography|about me,\s*my story)/i.test(appConfig.subtitle.trim()))
                ? 'About Jeffbyron'
                : appConfig.subtitle}
            </span>
          </div>
        </div>

        {/* Window Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onMinimize(windowState.id)}
            aria-label={`Minimize ${appConfig.title}`}
            title="Minimize"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-200/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
          >
            <Minus size={15} />
          </button>
          <button
            type="button"
            onClick={() => onToggleMaximize(windowState.id)}
            aria-label={isMax ? `Restore ${appConfig.title}` : `Maximize ${appConfig.title}`}
            title={isMax ? 'Restore' : 'Maximize'}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#2563EB] hover:bg-[#2563EB]/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
          >
            {isMax ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            type="button"
            onClick={() => onClose(windowState.id)}
            aria-label={`Close ${appConfig.title}`}
            title="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-500/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Window Content Area */}
      <div className="flex-1 min-h-0 overflow-hidden">{children}</div>

      {/* Corner Resize Affordance (Floating Mode Only) */}
      {!isMax && (
        <div
          onPointerDown={handlePointerDownResize}
          onPointerMove={handlePointerMoveResize}
          onPointerUp={handlePointerUpResize}
          aria-hidden="true"
          title="Drag to resize window"
          className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize flex items-end justify-end p-1 group"
        >
          <span className="w-2 h-2 border-r-2 border-b-2 border-slate-300 group-hover:border-[#2563EB] rounded-br-[2px] transition-colors" />
        </div>
      )}
    </motion.section>
  );
};
