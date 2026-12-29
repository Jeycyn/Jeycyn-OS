-- Desktop gallery slides. Safe to run more than once. Requires 0001-0006.
CREATE TABLE IF NOT EXISTS public.cms_gallery_slides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  media_asset_id text NOT NULL REFERENCES public.cms_media_assets(id) ON DELETE RESTRICT,
  caption text NOT NULL CHECK (char_length(caption) BETWEEN 1 AND 140),
  sort_order integer NOT NULL DEFAULT 0,
  published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_cms_gallery_slides_updated_at ON public.cms_gallery_slides;
CREATE TRIGGER trg_cms_gallery_slides_updated_at BEFORE UPDATE ON public.cms_gallery_slides
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_audit_cms_gallery_slides ON public.cms_gallery_slides;
CREATE TRIGGER trg_audit_cms_gallery_slides AFTER INSERT OR UPDATE OR DELETE ON public.cms_gallery_slides
  FOR EACH ROW EXECUTE FUNCTION public.record_cms_audit_event();

ALTER TABLE public.cms_gallery_slides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cms_gallery_slides FROM anon, authenticated;
GRANT SELECT ON public.cms_gallery_slides TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_gallery_slides TO authenticated;

DROP POLICY IF EXISTS "public_read_gallery" ON public.cms_gallery_slides;
CREATE POLICY "public_read_gallery" ON public.cms_gallery_slides
  FOR SELECT TO anon, authenticated USING (published);

DROP POLICY IF EXISTS "admin_all_gallery" ON public.cms_gallery_slides;
CREATE POLICY "admin_all_gallery" ON public.cms_gallery_slides
  FOR ALL TO authenticated USING (public.is_cms_admin()) WITH CHECK (public.is_cms_admin());
