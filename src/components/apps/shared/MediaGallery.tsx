import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Expand, X } from 'lucide-react';
import { MediaAssetRecord } from '../../../cms/schema';
import { sanitizeMediaSrc } from '../../../cms/urlSanitizers';

interface MediaGalleryProps {
  assets: MediaAssetRecord[];
  columns?: 2 | 3;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const MediaGallery: React.FC<MediaGalleryProps> = ({ assets, columns = 2 }) => {
  const [selectedAsset, setSelectedAsset] = useState<MediaAssetRecord | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const captionId = useId();

  const safeAssets = assets
    .map((asset) => ({ asset, src: sanitizeMediaSrc(asset.url) }))
    .filter((item): item is { asset: MediaAssetRecord; src: string } => Boolean(item.src));

  const closeModal = useCallback(() => {
    setSelectedAsset(null);
  }, []);

  useEffect(() => {
    const grid = gridRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (grid) {
      grid.inert = Boolean(selectedAsset);
    }
  }, [selectedAsset]);

  useEffect(() => {
    if (!selectedAsset) return;

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);

        if (focusable.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown, true);
      const trigger = lastTriggerRef.current;
      if (trigger && document.contains(trigger)) {
        trigger.focus();
      }
    };
  }, [selectedAsset, closeModal]);

  if (safeAssets.length === 0) return null;

  const selectedSrc = selectedAsset ? sanitizeMediaSrc(selectedAsset.url) : null;

  return (
    <div className="space-y-3">
      <div
        ref={gridRef}
        aria-hidden={selectedAsset ? true : undefined}
        className={`grid gap-3 ${
          columns === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {safeAssets.map(({ asset, src }) => (
          <figure
            key={asset.id}
            className="group rounded-xl border border-slate-200/90 bg-white overflow-hidden"
          >
            <button
              type="button"
              onClick={(e) => {
                lastTriggerRef.current = e.currentTarget;
                setSelectedAsset(asset);
              }}
              className="relative w-full aspect-video bg-slate-100 overflow-hidden block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-inset"
              aria-label={`Inspect ${asset.title}`}
            >
              <img
                src={src}
                alt={asset.alt || asset.title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
              <span
                aria-hidden="true"
                className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-white/90 border border-slate-200/80 flex items-center justify-center text-slate-700 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shadow-xs"
              >
                <Expand size={13} />
              </span>
            </button>
            <figcaption className="px-3.5 py-2.5 border-t border-slate-100">
              <div className="text-xs font-semibold text-[#0F172A] truncate">{asset.title}</div>
              {asset.caption && (
                <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2 select-text">
                  {asset.caption}
                </div>
              )}
            </figcaption>
          </figure>
        ))}
      </div>

      {selectedAsset && (
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={selectedAsset.caption ? captionId : undefined}
          onClick={closeModal}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl border border-white/80 bg-white shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200/80">
              <div className="min-w-0">
                <div id={titleId} className="text-sm font-semibold text-[#0F172A] truncate">
                  {selectedAsset.title}
                </div>
                {selectedAsset.caption && (
                  <div id={captionId} className="text-xs text-slate-500 truncate">
                    {selectedAsset.caption}
                  </div>
                )}
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={closeModal}
                aria-label="Close media preview"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <X size={16} />
              </button>
            </div>
            <div className="bg-slate-50 flex items-center justify-center max-h-[70dvh] overflow-hidden p-4">
              {selectedSrc && (
                <img
                  src={selectedSrc}
                  alt={selectedAsset.alt || selectedAsset.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[64dvh] w-auto object-contain rounded-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
