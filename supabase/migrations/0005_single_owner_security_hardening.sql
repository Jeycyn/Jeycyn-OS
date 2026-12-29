-- ============================================================================
-- JEYCYN OS — Migration 0005 (REVISED): Single-Owner Security Hardening
-- Target: Supabase PostgreSQL 15+
-- Status: PREPARED FOR OWNER REVIEW — DO NOT AUTO-EXECUTE.
-- Run AFTER 0001-0004 in the Supabase SQL Editor inside a backup/staging pass
-- first. Does NOT modify migrations 0001-0004.
--
-- ============================================================================
-- PRE-FLIGHT CHECKS (run separately BEFORE executing this migration):
--
--   1. Inspect existing rows in public.admin_users (legacy 'admin'/'super_admin'
--      rows are EXPECTED here before migration 0005 converts them to 'owner'):
--      SELECT user_id, email, role, active, created_at
--      FROM public.admin_users
--      ORDER BY active DESC, created_at ASC;
--
--      Expected cases before running migration 0005:
--        - 1 active row (role 'admin', 'super_admin', or 'owner'): SAFE. Migrated
--          in-place to 'owner' without deleting, deactivating, or replacing it.
--        - 0 active rows: SAFE (emits a NOTICE; migration does NOT create or
--          activate an account automatically). Provision the owner manually after.
--        - > 1 active rows: ABORTS cleanly without altering any account. Resolve
--          manually first (do NOT leave two active accounts):
--          UPDATE public.admin_users SET active = false WHERE user_id = '<extra-uuid>';
--
--   2. Check public.cms_media_assets for any visibility/bucket/path/URL issues
--      (uses the EXACT same expressions as the constraints added below):
--      SELECT id, visibility, storage_bucket, storage_path, url
--      FROM public.cms_media_assets
--      WHERE (storage_bucket IS NULL AND storage_path IS NOT NULL)
--         OR (storage_bucket IS NOT NULL AND NOT (
--               (visibility = 'public'  AND storage_bucket = 'portfolio-media'   AND storage_path IS NOT NULL)
--               OR (visibility = 'private' AND storage_bucket = 'portfolio-private' AND storage_path IS NOT NULL)))
--         OR (visibility = 'private' AND url !~* '^private://portfolio-private/[^[:space:]]+$')
--         OR (visibility = 'public'  AND url !~* '^(https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?|/[^/[:space:]][^[:space:]]*)$');
--
--   3. Check scalar URL columns across CMS tables:
--      SELECT 'cms_projects' AS tbl, id, repository_url, live_url, demo_url
--      FROM public.cms_projects
--      WHERE (repository_url IS NOT NULL AND repository_url !~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
--         OR (live_url       IS NOT NULL AND live_url       !~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
--         OR (demo_url       IS NOT NULL AND demo_url       !~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$');
--
--      SELECT 'cms_project_documentation' AS tbl, id, repository_url, demo_url
--      FROM public.cms_project_documentation
--      WHERE (repository_url IS NOT NULL AND repository_url !~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
--         OR (demo_url       IS NOT NULL AND demo_url       !~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$');
--
--      SELECT 'cms_achievements' AS tbl, id, verification_url
--      FROM public.cms_achievements
--      WHERE verification_url IS NOT NULL AND verification_url !~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$';
--
--      SELECT 'cms_community_activities' AS tbl, id, external_url, status, published
--      FROM public.cms_community_activities
--      WHERE (external_url IS NOT NULL AND external_url !~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
--         OR (status <> 'published' AND published = true);
--
--   4. Check URL-bearing JSONB arrays after step 3 below creates the helper:
--      SELECT id FROM public.cms_project_documentation
--      WHERE NOT public.jsonb_array_urls_are_safe(diagrams, 'url', false)
--         OR NOT public.jsonb_array_urls_are_safe(references_list, 'url', false);
--      SELECT id FROM public.cms_profile
--      WHERE NOT public.jsonb_array_urls_are_safe(professional_links, 'url', false);
--      SELECT id FROM public.cms_contact_information
--      WHERE NOT public.jsonb_array_urls_are_safe(channels, 'href', true);
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden shared updated_at trigger (SEC-06)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Strict single-owner enforcement (SEC-10)
--    IMPORTANT: Runs BEFORE updating is_cms_admin() so legacy 'admin' and
--    'super_admin' rows are upgraded cleanly with zero intermediate lockout.
--    Does NOT silently delete, deactivate, or replace any existing account.
--
--    Execution order:
--      a) Abort cleanly if more than one active row exists.
--      b) Abort cleanly if any unexpected role value exists.
--      c) Emit NOTICE (do not fail or auto-create) if zero active rows exist.
--      d) Drop ONLY the exact role CHECK constraint created by 0001.
--      e) Migrate existing 'admin'/'super_admin' rows to 'owner'.
--      f) Add strict CHECK (role = 'owner') and SET DEFAULT 'owner'.
--      g) Create partial UNIQUE index capping active = true rows to at most ONE.
--
--    SAFE OWNER REPLACEMENT / RECOVERY PROCEDURE (run in Supabase SQL Editor):
--      BEGIN;
--        UPDATE public.admin_users SET active = false WHERE active = true;
--        INSERT INTO public.admin_users (user_id, email, role, active)
--        VALUES ('<new-auth-user-uuid>', '<new-owner-email>', 'owner', true);
--      COMMIT;
--    This transitions atomically without ever having two simultaneously active owners.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  active_count integer;
  unexpected_role_count integer;
  role_check_def text;
BEGIN
  SELECT count(*) INTO active_count
  FROM public.admin_users
  WHERE active = true;

  IF active_count > 1 THEN
    RAISE EXCEPTION
      'Single-owner invariant violated: % rows in public.admin_users have active = true. Resolve manually before applying migration 0005; no rows were modified.',
      active_count;
  END IF;

  SELECT count(*) INTO unexpected_role_count
  FROM public.admin_users
  WHERE role NOT IN ('admin', 'super_admin', 'owner');

  IF unexpected_role_count > 0 THEN
    RAISE EXCEPTION
      'Unexpected role values found in public.admin_users (% row(s)). Inspect and resolve manually before applying migration 0005.',
      unexpected_role_count;
  END IF;

  IF active_count = 0 THEN
    RAISE NOTICE
      'Zero active rows found in public.admin_users. Migration 0005 will proceed without creating or activating an account; provision the sole owner manually after migration.';
  END IF;

  -- Drop ONLY the exact role CHECK constraint by name + definition verification
  -- so no unrelated CHECK constraint can ever be removed accidentally.
  SELECT pg_get_constraintdef(oid) INTO role_check_def
  FROM pg_constraint
  WHERE conname = 'admin_users_role_check'
    AND conrelid = 'public.admin_users'::regclass
    AND contype = 'c';

  IF role_check_def IS NOT NULL AND (
    role_check_def ILIKE '%admin%' OR role_check_def ILIKE '%owner%'
  ) THEN
    ALTER TABLE public.admin_users DROP CONSTRAINT admin_users_role_check;
  END IF;

  -- Update existing rows ONLY AFTER old CHECK constraint has been dropped.
  UPDATE public.admin_users
  SET role = 'owner'
  WHERE role IN ('admin', 'super_admin');

  ALTER TABLE public.admin_users
    ADD CONSTRAINT admin_users_role_check
    CHECK (role = 'owner');
END $$;

ALTER TABLE public.admin_users ALTER COLUMN role SET DEFAULT 'owner';

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_single_active_owner
  ON public.admin_users ((active))
  WHERE active = true;

-- ----------------------------------------------------------------------------
-- 2b. Upgrade authorization helper & self-select policy AFTER role migration
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_cms_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
      AND active = true
      AND role = 'owner'
  );
$$;

REVOKE ALL ON FUNCTION public.is_cms_admin() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_cms_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_cms_admin() TO authenticated, service_role;

-- Keep self-select policy aligned strictly with role = 'owner'.
DROP POLICY IF EXISTS "admin_users_self_select" ON public.admin_users;
CREATE POLICY "admin_users_self_select"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND active = true AND role = 'owner');

-- ----------------------------------------------------------------------------
-- 3. Immutable helper for validating URL fields inside JSONB arrays (SEC-05)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jsonb_array_urls_are_safe(
  arr jsonb,
  key_name text,
  allow_mailto boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  elem jsonb;
  raw_val text;
  email_part text;
BEGIN
  -- All target columns are NOT NULL JSONB arrays; reject NULL and non-array payloads.
  IF arr IS NULL OR jsonb_typeof(arr) <> 'array' THEN
    RETURN false;
  END IF;

  FOR elem IN SELECT * FROM jsonb_array_elements(arr) LOOP
    IF jsonb_typeof(elem) <> 'object' THEN
      RETURN false;
    END IF;
    IF elem ? key_name AND jsonb_typeof(elem -> key_name) NOT IN ('string', 'null') THEN
      RETURN false;
    END IF;

    raw_val := btrim(coalesce(elem ->> key_name, ''));
    IF raw_val = '' THEN
      -- Reject empty string on required URL fields; optional channel href (allow_mailto) may be empty/null.
      IF NOT allow_mailto AND elem ? key_name AND jsonb_typeof(elem -> key_name) = 'string' THEN
        RETURN false;
      END IF;
      CONTINUE;
    END IF;

    IF allow_mailto AND raw_val ~* '^mailto:' THEN
      email_part := btrim(substring(raw_val FROM 8));
      IF email_part !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
        RETURN false;
      END IF;
    ELSIF raw_val !~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$' THEN
      RETURN false;
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.jsonb_array_urls_are_safe(jsonb, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jsonb_array_urls_are_safe(jsonb, text, boolean) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Make cms_audit_log append-only with DB-enforced actor_id & created_at (SEC-01)
--    NOTE: For fully tamper-evident DB-side audit events (revoking client INSERT
--    completely), apply migration 0006_db_triggered_audit_log.sql after 0005.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_audit_log_actor()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Always enforce server-controlled timestamp so clients cannot backdate/future-date entries.
  NEW.created_at := now();
  -- Always bind actor_id to the verified JWT subject for client-originated inserts.
  -- Allows NULL only for trusted SQL console / service-role maintenance jobs.
  IF auth.uid() IS NOT NULL THEN
    NEW.actor_id := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_audit_log_actor() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_cms_audit_log_actor ON public.cms_audit_log;
CREATE TRIGGER trg_cms_audit_log_actor
  BEFORE INSERT ON public.cms_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.enforce_audit_log_actor();

DROP POLICY IF EXISTS "admin_all_audit_log" ON public.cms_audit_log;
DROP POLICY IF EXISTS "admin_select_audit_log" ON public.cms_audit_log;
DROP POLICY IF EXISTS "admin_insert_audit_log" ON public.cms_audit_log;

CREATE POLICY "admin_select_audit_log"
  ON public.cms_audit_log
  FOR SELECT
  TO authenticated
  USING (public.is_cms_admin());

CREATE POLICY "admin_insert_audit_log"
  ON public.cms_audit_log
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_cms_admin()
    AND actor_id = auth.uid()
  );

-- Defense-in-depth privilege hardening in addition to omitting UPDATE/DELETE RLS policies.
REVOKE UPDATE, DELETE, TRUNCATE ON public.cms_audit_log FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Media visibility <-> bucket <-> path <-> URL consistency (SEC-05, SEC-07)
--    Added with NOT VALID so existing rows can be inspected cleanly first.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_media_visibility_bucket_path'
      AND conrelid = 'public.cms_media_assets'::regclass
  ) THEN
    ALTER TABLE public.cms_media_assets
      ADD CONSTRAINT chk_cms_media_visibility_bucket_path
      CHECK (
        (storage_bucket IS NULL AND storage_path IS NULL)
        OR (visibility = 'public'  AND storage_bucket = 'portfolio-media'   AND storage_path IS NOT NULL)
        OR (visibility = 'private' AND storage_bucket = 'portfolio-private' AND storage_path IS NOT NULL)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_media_url_visibility_scheme'
      AND conrelid = 'public.cms_media_assets'::regclass
  ) THEN
    ALTER TABLE public.cms_media_assets
      ADD CONSTRAINT chk_cms_media_url_visibility_scheme
      CHECK (
        (visibility = 'private' AND url ~* '^private://portfolio-private/[^[:space:]]+$')
        OR (visibility = 'public' AND url ~* '^(https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?|/[^/[:space:]][^[:space:]]*)$')
      ) NOT VALID;
  END IF;

  -- Scalar URL columns (block empty hosts, whitespace/CRLF, javascript:/data:/vbscript:/protocol-relative //)
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_projects_urls_scheme'
      AND conrelid = 'public.cms_projects'::regclass
  ) THEN
    ALTER TABLE public.cms_projects
      ADD CONSTRAINT chk_cms_projects_urls_scheme
      CHECK (
        (repository_url IS NULL OR repository_url ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
        AND (live_url   IS NULL OR live_url       ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
        AND (demo_url   IS NULL OR demo_url       ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_docs_urls_scheme'
      AND conrelid = 'public.cms_project_documentation'::regclass
  ) THEN
    ALTER TABLE public.cms_project_documentation
      ADD CONSTRAINT chk_cms_docs_urls_scheme
      CHECK (
        (repository_url IS NULL OR repository_url ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
        AND (demo_url   IS NULL OR demo_url       ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$')
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_achievements_url_scheme'
      AND conrelid = 'public.cms_achievements'::regclass
  ) THEN
    ALTER TABLE public.cms_achievements
      ADD CONSTRAINT chk_cms_achievements_url_scheme
      CHECK (
        verification_url IS NULL
        OR verification_url ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$'
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_community_url_scheme'
      AND conrelid = 'public.cms_community_activities'::regclass
  ) THEN
    ALTER TABLE public.cms_community_activities
      ADD CONSTRAINT chk_cms_community_url_scheme
      CHECK (
        external_url IS NULL
        OR external_url ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?$'
      ) NOT VALID;
  END IF;

  -- JSONB URL array validation
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_docs_jsonb_urls_safe'
      AND conrelid = 'public.cms_project_documentation'::regclass
  ) THEN
    ALTER TABLE public.cms_project_documentation
      ADD CONSTRAINT chk_cms_docs_jsonb_urls_safe
      CHECK (
        public.jsonb_array_urls_are_safe(diagrams, 'url', false)
        AND public.jsonb_array_urls_are_safe(references_list, 'url', false)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_profile_links_urls_safe'
      AND conrelid = 'public.cms_profile'::regclass
  ) THEN
    ALTER TABLE public.cms_profile
      ADD CONSTRAINT chk_cms_profile_links_urls_safe
      CHECK (public.jsonb_array_urls_are_safe(professional_links, 'url', false)) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_contact_channels_urls_safe'
      AND conrelid = 'public.cms_contact_information'::regclass
  ) THEN
    ALTER TABLE public.cms_contact_information
      ADD CONSTRAINT chk_cms_contact_channels_urls_safe
      CHECK (public.jsonb_array_urls_are_safe(channels, 'href', true)) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_community_publish_sync'
      AND conrelid = 'public.cms_community_activities'::regclass
  ) THEN
    ALTER TABLE public.cms_community_activities
      ADD CONSTRAINT chk_cms_community_publish_sync
      CHECK (status = 'published' OR published = false) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_contact_email_format'
      AND conrelid = 'public.cms_contact_information'::regclass
  ) THEN
    ALTER TABLE public.cms_contact_information
      ADD CONSTRAINT chk_cms_contact_email_format
      CHECK (primary_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_enquiries_email_format'
      AND conrelid = 'public.cms_contact_enquiries'::regclass
  ) THEN
    ALTER TABLE public.cms_contact_enquiries
      ADD CONSTRAINT chk_cms_enquiries_email_format
      CHECK (sender_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_enquiries_spam_score_range'
      AND conrelid = 'public.cms_contact_enquiries'::regclass
  ) THEN
    ALTER TABLE public.cms_contact_enquiries
      ADD CONSTRAINT chk_cms_enquiries_spam_score_range
      CHECK (spam_score BETWEEN 0 AND 100) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_cms_experience_date_order'
      AND conrelid = 'public.cms_experience'::regclass
  ) THEN
    ALTER TABLE public.cms_experience
      ADD CONSTRAINT chk_cms_experience_date_order
      CHECK (start_date IS NULL OR end_date IS NULL OR start_date <= end_date) NOT VALID;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5b. Atomic DB-level media reference & deletion concurrency guard
--     BOTH reference-writing transactions (INSERT/UPDATE on profile, projects,
--     project documentation, community activities) AND media deletion/URL updates
--     on cms_media_assets acquire the SAME transaction-scoped advisory lock
--     `hashtext('cms_media_ref_guard')`, eliminating check-then-delete races.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_cms_media_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  ref_found boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT (
    OLD.url IS DISTINCT FROM NEW.url
    OR OLD.storage_path IS DISTINCT FROM NEW.storage_path
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('cms_media_ref_guard'));

  SELECT EXISTS (
    SELECT 1 FROM public.cms_profile
    WHERE avatar_asset_id = OLD.id
       OR (jsonb_typeof(media_asset_ids) = 'array' AND media_asset_ids ? OLD.id)
  ) INTO ref_found;
  IF ref_found THEN
    RAISE EXCEPTION 'Cannot delete/relink media asset %: still referenced by cms_profile.', OLD.id
      USING ERRCODE = '23503';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.cms_projects
    WHERE cover_asset_id = OLD.id
       OR (jsonb_typeof(gallery_asset_ids) = 'array' AND gallery_asset_ids ? OLD.id)
  ) INTO ref_found;
  IF ref_found THEN
    RAISE EXCEPTION 'Cannot delete/relink media asset %: still referenced by cms_projects.', OLD.id
      USING ERRCODE = '23503';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.cms_project_documentation d
    WHERE (jsonb_typeof(d.media_asset_ids) = 'array' AND d.media_asset_ids ? OLD.id)
       OR (jsonb_typeof(d.gallery_asset_ids) = 'array' AND d.gallery_asset_ids ? OLD.id)
       OR (
         jsonb_typeof(d.diagrams) = 'array'
         AND EXISTS (
           SELECT 1 FROM jsonb_array_elements(d.diagrams) diag
           WHERE (OLD.url <> '' AND btrim(coalesce(diag ->> 'url', '')) = btrim(OLD.url))
              OR (OLD.storage_path IS NOT NULL AND OLD.storage_path <> '' AND position(OLD.storage_path in coalesce(diag ->> 'url', '')) > 0)
         )
       )
  ) INTO ref_found;
  IF ref_found THEN
    RAISE EXCEPTION 'Cannot delete/relink media asset %: still referenced by cms_project_documentation.', OLD.id
      USING ERRCODE = '23503';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.cms_community_activities
    WHERE jsonb_typeof(media_asset_ids) = 'array' AND media_asset_ids ? OLD.id
  ) INTO ref_found;
  IF ref_found THEN
    RAISE EXCEPTION 'Cannot delete/relink media asset %: still referenced by cms_community_activities.', OLD.id
      USING ERRCODE = '23503';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_cms_media_delete() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_cms_media_delete ON public.cms_media_assets;
CREATE TRIGGER trg_guard_cms_media_delete
  BEFORE DELETE OR UPDATE OF url, storage_path ON public.cms_media_assets
  FOR EACH ROW EXECUTE FUNCTION public.guard_cms_media_delete();

-- Shared trigger on all 4 reference-holding tables so concurrent INSERT/UPDATE
-- transactions serialize against media deletions under the exact same lock.
CREATE OR REPLACE FUNCTION public.guard_cms_media_references()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  row_new jsonb := to_jsonb(NEW);
  row_old jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  arr_col text;
  id_val text;
  diag jsonb;
  diag_url text;
  old_arr jsonb;
  new_arr jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cms_media_ref_guard'));

  -- Verify newly added or changed scalar media FK columns exist in cms_media_assets.
  IF TG_TABLE_NAME = 'cms_profile' THEN
    id_val := nullif(btrim(coalesce(row_new ->> 'avatar_asset_id', '')), '');
    IF id_val IS NOT NULL AND id_val IS DISTINCT FROM nullif(btrim(coalesce(row_old ->> 'avatar_asset_id', '')), '') THEN
      IF NOT EXISTS (SELECT 1 FROM public.cms_media_assets WHERE id = id_val) THEN
        RAISE EXCEPTION 'Referenced avatar_asset_id % does not exist in cms_media_assets.', id_val
          USING ERRCODE = '23503';
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'cms_projects' THEN
    id_val := nullif(btrim(coalesce(row_new ->> 'cover_asset_id', '')), '');
    IF id_val IS NOT NULL AND id_val IS DISTINCT FROM nullif(btrim(coalesce(row_old ->> 'cover_asset_id', '')), '') THEN
      IF NOT EXISTS (SELECT 1 FROM public.cms_media_assets WHERE id = id_val) THEN
        RAISE EXCEPTION 'Referenced cover_asset_id % does not exist in cms_media_assets.', id_val
          USING ERRCODE = '23503';
      END IF;
    END IF;
  END IF;

  -- Verify newly added asset IDs in JSONB arrays exist in cms_media_assets.
  FOREACH arr_col IN ARRAY ARRAY['media_asset_ids', 'gallery_asset_ids'] LOOP
    IF NOT (row_new ? arr_col) THEN
      CONTINUE;
    END IF;
    new_arr := row_new -> arr_col;
    old_arr := CASE WHEN row_old ? arr_col THEN row_old -> arr_col ELSE '[]'::jsonb END;
    IF jsonb_typeof(new_arr) <> 'array' THEN
      CONTINUE;
    END IF;
    FOR id_val IN SELECT jsonb_array_elements_text(new_arr) LOOP
      id_val := btrim(coalesce(id_val, ''));
      IF id_val = '' THEN
        CONTINUE;
      END IF;
      IF jsonb_typeof(old_arr) = 'array' AND old_arr ? id_val THEN
        CONTINUE;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.cms_media_assets WHERE id = id_val) THEN
        RAISE EXCEPTION 'Referenced % entry % does not exist in cms_media_assets.', arr_col, id_val
          USING ERRCODE = '23503';
      END IF;
    END LOOP;
  END LOOP;

  -- For documentation diagrams, validate newly added Supabase-managed URLs/paths
  -- still exist in cms_media_assets while allowing external diagram URLs.
  IF TG_TABLE_NAME = 'cms_project_documentation' AND jsonb_typeof(row_new -> 'diagrams') = 'array' THEN
    old_arr := CASE WHEN jsonb_typeof(row_old -> 'diagrams') = 'array' THEN row_old -> 'diagrams' ELSE '[]'::jsonb END;
    FOR diag IN SELECT * FROM jsonb_array_elements(row_new -> 'diagrams') LOOP
      IF jsonb_typeof(diag) <> 'object' THEN
        CONTINUE;
      END IF;
      diag_url := btrim(coalesce(diag ->> 'url', ''));
      IF diag_url = '' THEN
        CONTINUE;
      END IF;
      -- Skip unchanged diagram URLs on unrelated updates.
      IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(old_arr) prev
        WHERE jsonb_typeof(prev) = 'object' AND btrim(coalesce(prev ->> 'url', '')) = diag_url
      ) THEN
        CONTINUE;
      END IF;
      IF (
        position('/storage/v1/object/' in diag_url) > 0
        AND (position('/portfolio-media/' in diag_url) > 0 OR position('/portfolio-private/' in diag_url) > 0)
      ) OR diag_url ~* '^private://portfolio-private/' THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.cms_media_assets m
          WHERE (m.url <> '' AND btrim(m.url) = diag_url)
             OR (m.storage_path IS NOT NULL AND m.storage_path <> '' AND position(m.storage_path in diag_url) > 0)
        ) THEN
          RAISE EXCEPTION 'Referenced diagram media URL % does not match an existing row in cms_media_assets.', diag_url
            USING ERRCODE = '23503';
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_cms_media_references() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_media_refs_profile ON public.cms_profile;
CREATE TRIGGER trg_guard_media_refs_profile
  BEFORE INSERT OR UPDATE ON public.cms_profile
  FOR EACH ROW EXECUTE FUNCTION public.guard_cms_media_references();

DROP TRIGGER IF EXISTS trg_guard_media_refs_projects ON public.cms_projects;
CREATE TRIGGER trg_guard_media_refs_projects
  BEFORE INSERT OR UPDATE ON public.cms_projects
  FOR EACH ROW EXECUTE FUNCTION public.guard_cms_media_references();

DROP TRIGGER IF EXISTS trg_guard_media_refs_docs ON public.cms_project_documentation;
CREATE TRIGGER trg_guard_media_refs_docs
  BEFORE INSERT OR UPDATE ON public.cms_project_documentation
  FOR EACH ROW EXECUTE FUNCTION public.guard_cms_media_references();

DROP TRIGGER IF EXISTS trg_guard_media_refs_community ON public.cms_community_activities;
CREATE TRIGGER trg_guard_media_refs_community
  BEFORE INSERT OR UPDATE ON public.cms_community_activities
  FOR EACH ROW EXECUTE FUNCTION public.guard_cms_media_references();

-- ----------------------------------------------------------------------------
-- 6. Optional MFA (AAL2) enforcement note (SEC-03)
--    Do NOT enable until TOTP MFA is enrolled and verified on the owner account.
--
--    CREATE OR REPLACE FUNCTION public.is_cms_admin()
--    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
--      SELECT EXISTS (
--        SELECT 1 FROM public.admin_users
--        WHERE user_id = auth.uid() AND active = true AND role = 'owner'
--      ) AND coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
--    $$;
-- ----------------------------------------------------------------------------

-- ============================================================================
-- POST-MIGRATION VALIDATION (run after confirming pre-flight checks are clean):
--
--   ALTER TABLE public.cms_media_assets          VALIDATE CONSTRAINT chk_cms_media_visibility_bucket_path;
--   ALTER TABLE public.cms_media_assets          VALIDATE CONSTRAINT chk_cms_media_url_visibility_scheme;
--   ALTER TABLE public.cms_projects              VALIDATE CONSTRAINT chk_cms_projects_urls_scheme;
--   ALTER TABLE public.cms_project_documentation VALIDATE CONSTRAINT chk_cms_docs_urls_scheme;
--   ALTER TABLE public.cms_project_documentation VALIDATE CONSTRAINT chk_cms_docs_jsonb_urls_safe;
--   ALTER TABLE public.cms_achievements          VALIDATE CONSTRAINT chk_cms_achievements_url_scheme;
--   ALTER TABLE public.cms_community_activities  VALIDATE CONSTRAINT chk_cms_community_url_scheme;
--   ALTER TABLE public.cms_community_activities  VALIDATE CONSTRAINT chk_cms_community_publish_sync;
--   ALTER TABLE public.cms_profile               VALIDATE CONSTRAINT chk_cms_profile_links_urls_safe;
--   ALTER TABLE public.cms_contact_information   VALIDATE CONSTRAINT chk_cms_contact_channels_urls_safe;
--   ALTER TABLE public.cms_contact_information   VALIDATE CONSTRAINT chk_cms_contact_email_format;
--   ALTER TABLE public.cms_contact_enquiries     VALIDATE CONSTRAINT chk_cms_enquiries_email_format;
--   ALTER TABLE public.cms_contact_enquiries     VALIDATE CONSTRAINT chk_cms_enquiries_spam_score_range;
--   ALTER TABLE public.cms_experience            VALIDATE CONSTRAINT chk_cms_experience_date_order;
--
-- Verify single-owner enforcement (expect 1 active row with role='owner' & unique index present):
--   SELECT user_id, email, role, active FROM public.admin_users;
--   SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'admin_users';
--
-- Verify media lock triggers exist on cms_media_assets and all 4 reference tables:
--   SELECT event_object_table, trigger_name, event_manipulation
--   FROM information_schema.triggers
--   WHERE trigger_schema = 'public' AND trigger_name LIKE 'trg_guard_%'
--   ORDER BY event_object_table, trigger_name;
--
-- Verify anon cannot execute is_cms_admin() (expect false for anon, true for authenticated):
--   SELECT has_function_privilege('anon', 'public.is_cms_admin()', 'EXECUTE') AS anon_exec,
--          has_function_privilege('authenticated', 'public.is_cms_admin()', 'EXECUTE') AS auth_exec;
-- ============================================================================
