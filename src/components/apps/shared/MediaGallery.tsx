import React, { useState } from 'react';
import { Expand, X } from 'lucide-react';
import { MediaAssetRecord } from '../../../cms/schema';
import { sanitizeMediaSrc } from '../../../cms/validation';

interface MediaGalleryProps {
  assets: MediaAssetRecord[];
  columns?: 2 | 3;
}

export const MediaGallery: React.FC<MediaGalleryProps> = ({ assets, columns = 2 }) => {
  const [selectedAsset, setSelectedAsset] = useState<MediaAssetRecord | null>(null);

  const safeAssets = assets
    .map((asset) => ({ asset, src: sanitizeMediaSrc(asset.url) }))
    .filter((item): item is { asset: MediaAssetRecord; src: string } => Boolean(item.src));

  if (safeAssets.length === 0) return null;

  return (
    <div className="space-y-3">
      <div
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
              onClick={() => setSelectedAsset(asset)}
              className="relative w-full aspect-video bg-slate-100 overflow-hidden block text-left focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              aria-label={`Inspect ${asset.title}`}
            >
              <img
                src={src}
                alt={asset.alt}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
              <span className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-white/90 border border-slate-200/80 flex items-center justify-center text-slate-700 opacity-0 group-hover:opacity-100 transition-opacity shadow-xs">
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
          role="dialog"
          aria-modal="true"
          aria-label={selectedAsset.title}
          onClick={() => setSelectedAsset(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl border border-white/80 bg-white shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200/80">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#0F172A] truncate">
                  {selectedAsset.title}
                </div>
                {selectedAsset.caption && (
                  <div className="text-xs text-slate-500 truncate">{selectedAsset.caption}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedAsset(null)}
                aria-label="Close media preview"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            <div className="bg-slate-50 flex items-center justify-center max-h-[70vh] overflow-hidden p-4">
              {sanitizeMediaSrc(selectedAsset.url) && (
                <img
                  src={sanitizeMediaSrc(selectedAsset.url) ?? undefined}
                  alt={selectedAsset.alt}
                  referrerPolicy="no-referrer"
                  className="max-h-[64vh] w-auto object-contain rounded-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
