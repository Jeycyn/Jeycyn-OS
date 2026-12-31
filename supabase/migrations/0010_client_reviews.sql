-- ============================================================================
-- JEYCYN OS — Migration 0010: Owner-Managed Client Reviews
-- Target: Supabase PostgreSQL 15+
-- Status: PREPARED FOR OWNER REVIEW — DO NOT AUTO-EXECUTE.
-- Run AFTER 0001-0009 in the Supabase SQL Editor. Safe to run more than once.
--
-- What this migration does:
--   1. Creates public.cms_reviews for owner-managed client reviews/testimonials.
--      No public review submission form or anonymous write access exists.
--   2. Enforces strict data constraints:
--      - Non-empty client_name and review_text with reasonable bounds.
--      - Nullable rating restricted to integers 1..5 when present.
--      - Status restricted to 'draft', 'approved', or 'archived'.
--      - Only 'approved' reviews may be marked featured = true.
--      - Partial unique index guarantees at most one featured approved review.
--   3. Adds atomic RPC public.set_featured_client_review(uuid, boolean)
--      restricted to the verified active owner (public.is_cms_admin()).
--   4. Attaches updated_at maintenance trigger (public.set_updated_at()) and
--      tamper-evident audit trigger (public.record_cms_audit_event()).
--   5. Applies least-privilege grants and strict Row-Level Security (RLS):
--      - Public visitors (anon) and non-admin sessions can SELECT only
--        rows where status = 'approved'.
--      - Only the verified active owner (public.is_cms_admin()) can read
--        draft/archived rows, create, edit, approve, unpublish, archive,
--        feature/unfeature, or delete reviews.
-- ============================================================================

-- 1. Create public.cms_reviews table.
CREATE TABLE IF NOT EXISTS public.cms_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_name text NOT NULL,
  organisation text,
  service_or_project text,
  review_text text NOT NULL,
  rating smallint,
  status text NOT NULL DEFAULT 'draft',
  featured boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_cms_reviews_client_name
    CHECK (char_length(btrim(client_name)) BETWEEN 2 AND 120),
  CONSTRAINT chk_cms_reviews_organisation
    CHECK (organisation IS NULL OR char_length(btrim(organisation)) <= 120),
  CONSTRAINT chk_cms_reviews_service_or_project
    CHECK (service_or_project IS NULL OR char_length(btrim(service_or_project)) <= 120),
  CONSTRAINT chk_cms_reviews_text
    CHECK (char_length(btrim(review_text)) BETWEEN 15 AND 2000),
  CONSTRAINT chk_cms_reviews_rating
    CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  CONSTRAINT chk_cms_reviews_status
    CHECK (status IN ('draft', 'approved', 'archived')),
  CONSTRAINT chk_cms_reviews_sort_order
    CHECK (sort_order BETWEEN 0 AND 9999),
  CONSTRAINT cms_reviews_featured_requires_approved
    CHECK (featured = false OR status = 'approved')
);

-- 2. Indexes for single-featured enforcement and deterministic public ordering.
CREATE UNIQUE INDEX IF NOT EXISTS idx_cms_reviews_single_featured_approved
  ON public.cms_reviews ((featured))
  WHERE featured = true AND status = 'approved';

CREATE INDEX IF NOT EXISTS idx_cms_reviews_public_order
  ON public.cms_reviews (featured DESC, sort_order ASC, approved_at DESC NULLS LAST, created_at DESC)
  WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS idx_cms_reviews_status_updated
  ON public.cms_reviews (status, updated_at DESC);

-- 3. Automatic updated_at maintenance trigger.
DROP TRIGGER IF EXISTS trg_cms_reviews_updated_at ON public.cms_reviews;
CREATE TRIGGER trg_cms_reviews_updated_at
  BEFORE UPDATE ON public.cms_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Automatic approved_at / featured consistency guard on INSERT/UPDATE.
CREATE OR REPLACE FUNCTION public.normalize_cms_review_state()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.client_name := btrim(NEW.client_name);
  NEW.review_text := btrim(NEW.review_text);
  NEW.organisation := nullif(btrim(coalesce(NEW.organisation, '')), '');
  NEW.service_or_project := nullif(btrim(coalesce(NEW.service_or_project, '')), '');

  IF NEW.status <> 'approved' THEN
    NEW.featured := false;
    IF NEW.status = 'draft' THEN
      NEW.approved_at := NULL;
    END IF;
  ELSIF NEW.approved_at IS NULL THEN
    NEW.approved_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cms_reviews_normalize_state ON public.cms_reviews;
CREATE TRIGGER trg_cms_reviews_normalize_state
  BEFORE INSERT OR UPDATE ON public.cms_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_cms_review_state();

-- 5. Tamper-evident audit trigger reusing migration 0006's record_cms_audit_event().
DROP TRIGGER IF EXISTS trg_audit_cms_reviews ON public.cms_reviews;
CREATE TRIGGER trg_audit_cms_reviews
  AFTER INSERT OR UPDATE OR DELETE ON public.cms_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.record_cms_audit_event();

-- 6. Atomic owner-only RPC to feature/unfeature a single approved review safely.
CREATE OR REPLACE FUNCTION public.set_featured_client_review(
  target_review_id uuid,
  should_feature boolean
)
RETURNS public.cms_reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_row public.cms_reviews;
  updated_row public.cms_reviews;
BEGIN
  IF NOT public.is_cms_admin() THEN
    RAISE EXCEPTION 'Forbidden: owner privileges required.'
      USING ERRCODE = '42501';
  END IF;

  -- Serialize concurrent featuring operations after owner verification and
  -- before reading or modifying featured state.
  PERFORM pg_catalog.pg_advisory_xact_lock(10010, 1);

  SELECT *
    INTO target_row
    FROM public.cms_reviews
   WHERE id = target_review_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client review not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF should_feature AND target_row.status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved client reviews can be featured.'
      USING ERRCODE = '23514';
  END IF;

  IF should_feature THEN
    UPDATE public.cms_reviews
       SET featured = false
     WHERE featured = true
       AND id <> target_review_id;
  END IF;

  UPDATE public.cms_reviews
     SET featured = should_feature
   WHERE id = target_review_id
   RETURNING * INTO updated_row;

  RETURN updated_row;
END;
$$;

REVOKE ALL ON FUNCTION public.set_featured_client_review(uuid, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_featured_client_review(uuid, boolean) TO authenticated;

-- 7. Strict Row-Level Security (RLS) and least-privilege grants.
ALTER TABLE public.cms_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.cms_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.cms_reviews TO authenticated;

DROP POLICY IF EXISTS "public_read_approved_reviews" ON public.cms_reviews;
CREATE POLICY "public_read_approved_reviews"
  ON public.cms_reviews
  FOR SELECT
  TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS "admin_all_reviews" ON public.cms_reviews;
CREATE POLICY "admin_all_reviews"
  ON public.cms_reviews
  FOR ALL
  TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

-- ============================================================================
-- POST-MIGRATION VERIFICATION (run manually in Supabase SQL Editor):
--
--   1. Confirm RLS is enabled and policies match owner-only writes:
--      SELECT tablename, policyname, roles, cmd, qual, with_check
--      FROM pg_policies
--      WHERE schemaname = 'public' AND tablename = 'cms_reviews'
--      ORDER BY policyname;
--      Expected: public_read_approved_reviews (SELECT, anon/authenticated)
--                admin_all_reviews (ALL, authenticated, public.is_cms_admin()).
--
--   2. Confirm anonymous role has SELECT only (no INSERT/UPDATE/DELETE):
--      SELECT has_table_privilege('anon', 'public.cms_reviews', 'SELECT') AS can_select,
--             has_table_privilege('anon', 'public.cms_reviews', 'INSERT') AS can_insert,
--             has_table_privilege('anon', 'public.cms_reviews', 'UPDATE') AS can_update,
--             has_table_privilege('anon', 'public.cms_reviews', 'DELETE') AS can_delete;
--      Expected: true, false, false, false.
--
--   3. Confirm triggers and single-featured unique index exist:
--      SELECT trigger_name FROM information_schema.triggers
--      WHERE trigger_schema = 'public' AND event_object_table = 'cms_reviews'
--      ORDER BY trigger_name;
--      SELECT indexname FROM pg_indexes
--      WHERE schemaname = 'public' AND tablename = 'cms_reviews'
--      ORDER BY indexname;
--
--   4. Confirm RPC execute privileges exclude PUBLIC, anon, and service_role:
--      SELECT has_function_privilege('anon', 'public.set_featured_client_review(uuid, boolean)', 'EXECUTE') AS anon_exec,
--             has_function_privilege('service_role', 'public.set_featured_client_review(uuid, boolean)', 'EXECUTE') AS service_role_exec,
--             has_function_privilege('authenticated', 'public.set_featured_client_review(uuid, boolean)', 'EXECUTE') AS auth_exec;
--      Expected: false, false, true.
-- ============================================================================
