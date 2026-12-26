-- ============================================================================
-- JEYCYN OS — Milestone 4: Supabase Storage Buckets & Media Security RLS
-- ============================================================================

-- 1. Public portfolio media bucket (publicly readable, strictly admin-writable)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'portfolio-media',
  'portfolio-media',
  true,
  10485760, -- 10 MB max per asset
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Private documents & draft media bucket (signed URLs, strictly admin-only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'portfolio-private',
  'portfolio-private',
  false,
  20971520, -- 20 MB max per document
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- 3. Storage Object RLS Policies
-- ----------------------------------------------------------------------------

-- Public read access ONLY for portfolio-media bucket
CREATE POLICY "public_read_portfolio_media"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'portfolio-media');

-- Admin-only read access for portfolio-private bucket
CREATE POLICY "admin_read_portfolio_private"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'portfolio-private' AND public.is_cms_admin());

-- Admin-only uploads to both buckets (never publicly writable)
CREATE POLICY "admin_insert_portfolio_storage"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('portfolio-media', 'portfolio-private')
    AND public.is_cms_admin()
  );

-- Admin-only updates
CREATE POLICY "admin_update_portfolio_storage"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('portfolio-media', 'portfolio-private')
    AND public.is_cms_admin()
  )
  WITH CHECK (
    bucket_id IN ('portfolio-media', 'portfolio-private')
    AND public.is_cms_admin()
  );

-- Admin-only deletions
CREATE POLICY "admin_delete_portfolio_storage"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('portfolio-media', 'portfolio-private')
    AND public.is_cms_admin()
  );
