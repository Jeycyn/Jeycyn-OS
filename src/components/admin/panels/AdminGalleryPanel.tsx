import React, { useCallback, useEffect, useState } from 'react';
import { MediaAssetRecord } from '../../../cms/schema';
import { getSupabaseClient } from '../../../lib/supabase/client';

interface Slide { id?: string; media_asset_id: string; caption: string; sort_order: number; published: boolean }

const blank: Slide = { media_asset_id: '', caption: '', sort_order: 0, published: false };
const field = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';

export const AdminGalleryPanel: React.FC<{ media: MediaAssetRecord[] }> = ({ media }) => {
  const images = media.filter((m) => m.visibility !== 'private' && m.mimeType.startsWith('image/'));
  const [slides, setSlides] = useState<Slide[]>([]);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return setMessage('Supabase is not connected.');
    const { data, error } = await client.from('cms_gallery_slides').select('*').order('sort_order');
    if (error) return setMessage(`Could not load slides. Run migration 0007. (${error.message})`);
    setSlides([...((data ?? []) as Slide[]), { ...blank, sort_order: data?.length ?? 0 }]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const change = (i: number, patch: Partial<Slide>) =>
    setSlides((all) => all.map((s, n) => (n === i ? { ...s, ...patch } : s)));

  const save = async ({ id, media_asset_id, caption, sort_order, published }: Slide) => {
    const text = caption.trim();
    if (!media_asset_id || !text) return setMessage('Choose an image and write a caption.');
    const client = getSupabaseClient();
    if (!client) return;
    const row = { media_asset_id, caption: text, sort_order, published };
    const table = client.from('cms_gallery_slides');
    const { error } = id ? await table.update(row).eq('id', id) : await table.insert(row);
    if (error) return setMessage(error.message);
    setMessage('Slide saved.');
    await load();
  };

  const remove = async (id: string) => {
    const client = getSupabaseClient();
    if (!client) return;
    const { error } = await client.from('cms_gallery_slides').delete().eq('id', id);
    if (error) return setMessage(error.message);
    setMessage('Slide removed.');
    await load();
  };

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Gallery</h2>
      <p className="text-sm text-slate-600">Upload images in Media first. The desktop shows up to 8 published slides.</p>
      {message && <p role="status" className="text-sm font-medium">{message}</p>}
      {slides.map((s, i) => (
        <div key={s.id ?? 'new'} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
          <select aria-label="Image" className={field} value={s.media_asset_id} onChange={(e) => change(i, { media_asset_id: e.target.value })}>
            <option value="">{s.id ? 'Choose image' : 'New slide: choose image'}</option>
            {images.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
          <input aria-label="Caption" placeholder="Caption" maxLength={140} className={`${field} min-w-[200px] flex-1`} value={s.caption} onChange={(e) => change(i, { caption: e.target.value })} />
          <input aria-label="Order" type="number" className={`${field} w-20`} value={s.sort_order} onChange={(e) => change(i, { sort_order: Math.trunc(Number(e.target.value)) || 0 })} />
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" checked={s.published} onChange={(e) => change(i, { published: e.target.checked })} /> Published
          </label>
          <button type="button" className={field} onClick={() => void save(s)}>{s.id ? 'Save' : 'Add slide'}</button>
          {s.id && <button type="button" className={field} onClick={() => void remove(s.id!)}>Remove</button>}
        </div>
      ))}
    </div>
  );
};
