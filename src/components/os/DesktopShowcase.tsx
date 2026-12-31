import React, { useEffect, useState } from 'react';
import { useContent } from '../../cms/ContentContext';
import { sanitizeChannelHref, sanitizeMailtoHref, sanitizeMediaSrc } from '../../cms/urlSanitizers';
import { getSupabaseClient } from '../../lib/supabase/client';
import { OSAppId } from '../../os/types';

interface Row { id: string; media_asset_id: string; caption: string }

/** Desktop gallery and contact card. Renders nothing for parts that have no content. */
export const DesktopShowcase: React.FC<{ reducedMotion: boolean; onOpenApp: (id: OSAppId) => void }> = ({
  reducedMotion,
  onOpenApp,
}) => {
  const { repository } = useContent();
  const [rows, setRows] = useState<Row[]>([]);
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let active = true;
    const client = getSupabaseClient();
    if (!client) return;
    client
      .from('cms_gallery_slides')
      .select('id, media_asset_id, caption')
      .eq('published', true)
      .order('sort_order')
      .limit(8)
      .then(({ data, error }) => {
        if (active && !error) setRows((data ?? []) as Row[]);
      });
    return () => { active = false; };
  }, [repository]);

  const slides = rows.flatMap((row) => {
    const asset = repository.getMediaAsset(row.media_asset_id);
    const src = sanitizeMediaSrc(asset?.url);
    return asset && src && asset.mimeType.startsWith('image/')
      ? [{ ...row, src, alt: asset.alt || row.caption }]
      : [];
  });
  const count = slides.length;
  const current = count ? index % count : 0;
  const still = reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (still || paused || hovered || count < 2) return;
    const timer = window.setTimeout(() => setIndex(current + 1), 6000);
    return () => window.clearTimeout(timer);
  }, [still, paused, hovered, count, current]);

  const contact = repository.getContactInformation();
  const links = [
    { id: 'email', label: 'Email', href: sanitizeMailtoHref(contact.primaryEmail) },
    ...contact.channels
      .filter((c) => !c.href?.startsWith('mailto:'))
      .map((c) => ({ id: c.id, label: c.label, href: sanitizeChannelHref(c.href) })),
  ].filter((l) => l.href);

  const button = 'rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-[#0F172A] hover:border-[#2563EB]';

  return (
    <div className="hidden lg:flex fixed left-[260px] right-[340px] top-16 bottom-20 z-[4] flex-col items-center justify-center gap-3 pointer-events-none">
      {count > 0 && (
        <section
          aria-label="Gallery of my work"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto flex min-h-0 w-full max-w-[720px] flex-1 max-h-[460px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="relative min-h-0 flex-1 bg-slate-100">
            {slides.map((s, i) => (
              <img
                key={s.id}
                src={s.src}
                alt={s.alt}
                aria-hidden={i !== current}
                className={`absolute inset-0 h-full w-full object-contain ${still ? '' : 'transition-opacity duration-1000'} ${i === current ? 'opacity-100' : 'opacity-0'}`}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 p-3">
            <p className="min-w-0 flex-1 text-base font-semibold text-[#0F172A]">{slides[current].caption}</p>
            {count > 1 && (
              <>
                <button type="button" className={button} onClick={() => setIndex((current - 1 + count) % count)}>Back</button>
                <button type="button" className={button} onClick={() => setIndex(current + 1)}>Next</button>
                {!still && (
                  <button type="button" className={button} onClick={() => setPaused(!paused)}>{paused ? 'Play' : 'Pause'}</button>
                )}
              </>
            )}
            <button type="button" className={button} onClick={() => onOpenApp('projects')}>See my work</button>
          </div>
        </section>
      )}
      {links.length > 0 && (
        <nav aria-label="Contact me" onClick={(e) => e.stopPropagation()} className="pointer-events-auto flex max-w-[720px] flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg">
          <span className="mr-1 text-sm font-semibold text-[#0F172A]">Contact me</span>
          {links.map((l) => (
            <a key={l.id} href={l.href} target="_blank" rel="noopener noreferrer" className={button}>{l.label}</a>
          ))}
        </nav>
      )}
    </div>
  );
};
