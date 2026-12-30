-- ============================================================================
-- JEYCYN OS — Migration 0009: Events & Achievements Story Mode Support
-- Target: Supabase PostgreSQL 15+
-- Status: PREPARED FOR OWNER REVIEW — DO NOT AUTO-EXECUTE.
-- Run AFTER 0001-0008 in the Supabase SQL Editor. Safe to run more than once.
--
-- What this migration does:
--   1. Extends public.cms_achievements with poster/video media support
--      (media_asset_ids, video_url) and desktop widget ordering (featured).
--   2. Extends public.cms_community_activities (Events) with story video
--      support (video_url) and widget ordering (sort_order, featured).
--   3. Enforces safe HTTPS .mp4 URL checks, JSONB array bounds, and clean
--      public ordering indexes for fast desktop widget queries.
--   4. Re-confirms strict Row-Level Security (RLS):
--      - Public visitors (anon) can SELECT only published events/achievements.
--      - Only the verified active owner (public.is_cms_admin()) can create,
--        edit, publish, reorder, delete, or view draft records.
-- ============================================================================

-- 1. Extend cms_achievements for poster images, story videos, and featuring.
ALTER TABLE public.cms_achievements
  ADD COLUMN IF NOT EXISTS media_asset_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS video_url text,
  ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;

-- 2. Extend cms_community_activities (Events) for sorting, videos, and featuring.
ALTER TABLE public.cms_community_activities
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_url text,
  ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;

-- 3. Strict validation constraints (idempotent, NOT VALID for safe rollout).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_achievements_media_ids_array'
      AND conrelid = 'public.cms_achievements'::regclass
  ) THEN
    ALTER TABLE public.cms_achievements
      ADD CONSTRAINT chk_cms_achievements_media_ids_array
      CHECK (
        jsonb_typeof(media_asset_ids) = 'array'
        AND jsonb_array_length(media_asset_ids) <= 20
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_achievements_video_url_safe'
      AND conrelid = 'public.cms_achievements'::regclass
  ) THEN
    ALTER TABLE public.cms_achievements
      ADD CONSTRAINT chk_cms_achievements_video_url_safe
      CHECK (
        video_url IS NULL
        OR (
          char_length(video_url) <= 500
          AND video_url !~ '[[:space:][:cntrl:]]'
          AND video_url !~* '^https://[^/?#]*@'
          AND video_url ~* '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?/[^?#]*\.mp4([?#].*)?$'
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_community_sort_order'
      AND conrelid = 'public.cms_community_activities'::regclass
  ) THEN
    ALTER TABLE public.cms_community_activities
      ADD CONSTRAINT chk_cms_community_sort_order
      CHECK (sort_order BETWEEN 0 AND 999) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_community_video_url_safe'
      AND conrelid = 'public.cms_community_activities'::regclass
  ) THEN
    ALTER TABLE public.cms_community_activities
      ADD CONSTRAINT chk_cms_community_video_url_safe
      CHECK (
        video_url IS NULL
        OR (
          char_length(video_url) <= 500
          AND video_url !~ '[[:space:][:cntrl:]]'
          AND video_url !~* '^https://[^/?#]*@'
          AND video_url ~* '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?/[^?#]*\.mp4([?#].*)?$'
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_community_media_ids_array'
      AND conrelid = 'public.cms_community_activities'::regclass
  ) THEN
    ALTER TABLE public.cms_community_activities
      ADD CONSTRAINT chk_cms_community_media_ids_array
      CHECK (
        jsonb_typeof(media_asset_ids) = 'array'
        AND jsonb_array_length(media_asset_ids) <= 20
      ) NOT VALID;
  END IF;
END $$;

-- 4. Partial indexes for fast Events & Achievements desktop widget ordering.
CREATE INDEX IF NOT EXISTS idx_cms_achievements_public_order
  ON public.cms_achievements (featured DESC, sort_order ASC, updated_at DESC)
  WHERE published = true;

CREATE INDEX IF NOT EXISTS idx_cms_community_public_order
  ON public.cms_community_activities (featured DESC, sort_order ASC, updated_at DESC)
  WHERE status = 'published' AND published = true;

-- 5. Confirm Row-Level Security & least-privilege grants on both tables.
ALTER TABLE public.cms_achievements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cms_achievements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_achievements TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_achievements TO authenticated;

DROP POLICY IF EXISTS "public_read_achievements" ON public.cms_achievements;
CREATE POLICY "public_read_achievements"
  ON public.cms_achievements
  FOR SELECT
  TO anon, authenticated
  USING (published = true);

DROP POLICY IF EXISTS "admin_all_achievements" ON public.cms_achievements;
CREATE POLICY "admin_all_achievements"
  ON public.cms_achievements
  FOR ALL
  TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

ALTER TABLE public.cms_community_activities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cms_community_activities FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_community_activities TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_community_activities TO authenticated;

DROP POLICY IF EXISTS "public_read_community" ON public.cms_community_activities;
CREATE POLICY "public_read_community"
  ON public.cms_community_activities
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published' AND published = true);

DROP POLICY IF EXISTS "admin_all_community" ON public.cms_community_activities;
CREATE POLICY "admin_all_community"
  ON public.cms_community_activities
  FOR ALL
  TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

-- ============================================================================
-- POST-MIGRATION VERIFICATION (run manually in Supabase SQL Editor):
--
--   1. Validate new constraints after checking existing rows:
--      ALTER TABLE public.cms_achievements         VALIDATE CONSTRAINT chk_cms_achievements_media_ids_array;
--      ALTER TABLE public.cms_achievements         VALIDATE CONSTRAINT chk_cms_achievements_video_url_safe;
--      ALTER TABLE public.cms_community_activities VALIDATE CONSTRAINT chk_cms_community_sort_order;
--      ALTER TABLE public.cms_community_activities VALIDATE CONSTRAINT chk_cms_community_video_url_safe;
--      ALTER TABLE public.cms_community_activities VALIDATE CONSTRAINT chk_cms_community_media_ids_array;
--
--   2. Confirm RLS policies:
--      SELECT tablename, policyname, roles, cmd
--      FROM pg_policies
--      WHERE schemaname = 'public'
--        AND tablename IN ('cms_achievements', 'cms_community_activities')
--      ORDER BY tablename, policyname;
-- ============================================================================
