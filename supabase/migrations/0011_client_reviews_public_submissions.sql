-- ============================================================================
-- JEYCYN OS — Migration 0011: Public Client Review Submissions & Consent
-- Target: Supabase PostgreSQL 15+
-- Status: PREPARED FOR OWNER REVIEW — DO NOT AUTO-EXECUTE.
-- Run AFTER 0001-0010 in the Supabase SQL Editor. Safe to run more than once.
--
-- What this migration does:
--   1. Extends public.cms_reviews with source, bilingual publication consent
--      metadata (consent_given, consent_language, consent_version, consent_at),
--      moderation status values ('pending', 'rejected'), rejected_at, spam_score,
--      and privacy-preserving ip_hash (SHA-256 prefix, never raw IP).
--   2. Enforces consent and status invariants at the database layer:
--      - Public submissions MUST record explicit consent, language ('en'/'sw'),
--        wording version, and server-side consent timestamp.
--      - Only 'approved' reviews may be marked featured = true.
--   3. Blocks silent rewriting of client-submitted feedback via trigger
--      public.guard_cms_review_client_integrity().
--   4. Preserves owner-only write access and approved-only public reads:
--      - Public submissions are inserted ONLY by the server-side /api/reviews
--        handler using the service-role key, always as status = 'pending'.
--      - Anonymous visitors (anon) can SELECT only public display columns of
--        rows where status = 'approved' (never pending/rejected/draft/archived,
--        and never consent metadata, ip_hash, or spam_score).
-- ============================================================================

-- 1. Extend public.cms_reviews with submission source, consent, and moderation fields.
ALTER TABLE public.cms_reviews
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'owner',
  ADD COLUMN IF NOT EXISTS consent_given boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS consent_language text,
  ADD COLUMN IF NOT EXISTS consent_version text,
  ADD COLUMN IF NOT EXISTS consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS ip_hash text,
  ADD COLUMN IF NOT EXISTS spam_score integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rejected_at timestamptz;

-- 2. Upgrade status CHECK constraint to include 'pending' and 'rejected' idempotently.
DO $$
DECLARE
  existing_status_def text;
BEGIN
  SELECT pg_catalog.pg_get_constraintdef(oid)
    INTO existing_status_def
    FROM pg_catalog.pg_constraint
   WHERE conname = 'chk_cms_reviews_status'
     AND conrelid = 'public.cms_reviews'::regclass
     AND contype = 'c';

  IF existing_status_def IS NOT NULL AND existing_status_def NOT LIKE '%pending%' THEN
    ALTER TABLE public.cms_reviews DROP CONSTRAINT chk_cms_reviews_status;
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_status'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_status
      CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'archived'));
  END IF;
END $$;

-- 3. Add strict source, consent, spam, and hash CHECK constraints idempotently.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_source'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_source
      CHECK (source IN ('owner', 'public'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_consent_language'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_consent_language
      CHECK (consent_language IS NULL OR consent_language IN ('en', 'sw'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_consent_version'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_consent_version
      CHECK (
        consent_version IS NULL
        OR pg_catalog.char_length(pg_catalog.btrim(consent_version)) BETWEEN 1 AND 40
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_spam_score'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_spam_score
      CHECK (spam_score BETWEEN 0 AND 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_ip_hash'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_ip_hash
      CHECK (ip_hash IS NULL OR pg_catalog.char_length(ip_hash) <= 64);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_consent_consistency'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_consent_consistency
      CHECK (
        consent_given = false
        OR (
          consent_language IN ('en', 'sw')
          AND consent_version IS NOT NULL
          AND consent_at IS NOT NULL
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_public_requires_consent'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_public_requires_consent
      CHECK (
        source <> 'public'
        OR (
          consent_given = true
          AND consent_language IN ('en', 'sw')
          AND consent_version IS NOT NULL
          AND pg_catalog.char_length(pg_catalog.btrim(consent_version)) BETWEEN 1 AND 40
          AND consent_at IS NOT NULL
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conname = 'chk_cms_reviews_public_requires_service'
       AND conrelid = 'public.cms_reviews'::regclass
  ) THEN
    ALTER TABLE public.cms_reviews
      ADD CONSTRAINT chk_cms_reviews_public_requires_service
      CHECK (
        source <> 'public'
        OR (
          service_or_project IS NOT NULL
          AND pg_catalog.char_length(pg_catalog.btrim(service_or_project)) BETWEEN 2 AND 120
        )
      );
  END IF;
END $$;

-- 4. Index for fast pending moderation queue lookups.
CREATE INDEX IF NOT EXISTS idx_cms_reviews_pending_queue
  ON public.cms_reviews (created_at DESC)
  WHERE status = 'pending';

-- 5. Update state normalization trigger to handle 'pending' and 'rejected' cleanly.
CREATE OR REPLACE FUNCTION public.normalize_cms_review_state()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.client_name := pg_catalog.btrim(NEW.client_name);
  NEW.review_text := pg_catalog.btrim(NEW.review_text);
  NEW.organisation := pg_catalog.nullif(pg_catalog.btrim(coalesce(NEW.organisation, '')), '');
  NEW.service_or_project := pg_catalog.nullif(pg_catalog.btrim(coalesce(NEW.service_or_project, '')), '');
  NEW.consent_version := pg_catalog.nullif(pg_catalog.btrim(coalesce(NEW.consent_version, '')), '');

  IF NEW.status <> 'approved' THEN
    NEW.featured := false;
    IF NEW.status IN ('draft', 'pending', 'rejected') THEN
      NEW.approved_at := NULL;
    END IF;
  ELSIF NEW.approved_at IS NULL THEN
    NEW.approved_at := pg_catalog.now();
  END IF;

  IF NEW.status = 'rejected' THEN
    IF NEW.rejected_at IS NULL THEN
      NEW.rejected_at := pg_catalog.now();
    END IF;
  ELSE
    NEW.rejected_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cms_reviews_normalize_state ON public.cms_reviews;
CREATE TRIGGER trg_cms_reviews_normalize_state
  BEFORE INSERT OR UPDATE ON public.cms_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_cms_review_state();

-- 6. Prevent silent rewriting of client-submitted feedback or consent records.
CREATE OR REPLACE FUNCTION public.guard_cms_review_client_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.source = 'public' THEN
    IF NEW.source IS DISTINCT FROM OLD.source
      OR NEW.client_name IS DISTINCT FROM OLD.client_name
      OR NEW.organisation IS DISTINCT FROM OLD.organisation
      OR NEW.service_or_project IS DISTINCT FROM OLD.service_or_project
      OR NEW.review_text IS DISTINCT FROM OLD.review_text
      OR NEW.rating IS DISTINCT FROM OLD.rating
      OR NEW.consent_given IS DISTINCT FROM OLD.consent_given
      OR NEW.consent_language IS DISTINCT FROM OLD.consent_language
      OR NEW.consent_version IS DISTINCT FROM OLD.consent_version
      OR NEW.consent_at IS DISTINCT FROM OLD.consent_at
      OR NEW.ip_hash IS DISTINCT FROM OLD.ip_hash
    THEN
      RAISE EXCEPTION 'Client-submitted review text and consent metadata cannot be modified.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_cms_review_client_integrity ON public.cms_reviews;
CREATE TRIGGER trg_guard_cms_review_client_integrity
  BEFORE UPDATE ON public.cms_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_cms_review_client_integrity();

-- 7. Restrict anon SELECT strictly to public display columns (exclude consent, ip_hash, spam_score).
--    RLS remains enabled with public_read_approved_reviews (status = 'approved') and
--    admin_all_reviews (public.is_cms_admin()). No anon INSERT/UPDATE/DELETE exists.
ALTER TABLE public.cms_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.cms_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  client_name,
  organisation,
  service_or_project,
  review_text,
  rating,
  status,
  featured,
  sort_order,
  approved_at,
  created_at,
  updated_at
) ON public.cms_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_reviews TO authenticated;

-- Re-confirm RLS policies explicitly (idempotent).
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
--   1. Confirm new columns and CHECK constraints exist:
--      SELECT column_name, data_type, is_nullable, column_default
--      FROM information_schema.columns
--      WHERE table_schema = 'public' AND table_name = 'cms_reviews'
--      ORDER BY ordinal_position;
--
--   2. Confirm anon cannot read private/consent columns or write rows:
--      SELECT has_column_privilege('anon', 'public.cms_reviews', 'client_name', 'SELECT') AS anon_name,
--             has_column_privilege('anon', 'public.cms_reviews', 'ip_hash', 'SELECT') AS anon_ip_hash,
--             has_column_privilege('anon', 'public.cms_reviews', 'consent_at', 'SELECT') AS anon_consent_at,
--             has_table_privilege('anon', 'public.cms_reviews', 'INSERT') AS anon_insert,
--             has_table_privilege('anon', 'public.cms_reviews', 'UPDATE') AS anon_update,
--             has_table_privilege('anon', 'public.cms_reviews', 'DELETE') AS anon_delete;
--      Expected: true, false, false, false, false, false.
--
--   3. Confirm integrity & audit triggers exist:
--      SELECT trigger_name FROM information_schema.triggers
--      WHERE trigger_schema = 'public' AND event_object_table = 'cms_reviews'
--      ORDER BY trigger_name;
--      Expected: trg_audit_cms_reviews, trg_cms_reviews_normalize_state,
--                trg_cms_reviews_updated_at, trg_guard_cms_review_client_integrity.
-- ============================================================================
