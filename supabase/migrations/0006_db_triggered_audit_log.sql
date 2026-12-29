-- ============================================================================
-- JEYCYN OS — Migration 0006: Database-Triggered Tamper-Evident Audit Log
-- Target: Supabase PostgreSQL 15+
-- Status: PREPARED FOR OWNER REVIEW — DO NOT AUTO-EXECUTE.
-- Run AFTER 0001-0005 once migration 0005 is applied and verified.
-- Safe to run more than once (idempotent).
--
-- What this migration does:
--   1. Adds a SECURITY DEFINER trigger function public.record_cms_audit_event()
--      that writes directly to public.cms_audit_log using the ACTUAL database
--      operation (TG_OP, TG_TABLE_NAME, row primary key, auth.uid(), now()).
--      Never trusts client-supplied descriptions and never copies PII (such as
--      enquiry email addresses or message bodies) into the audit summary.
--   2. Attaches AFTER INSERT / UPDATE / DELETE triggers to all CMS tables.
--   3. Drops client INSERT policy "admin_insert_audit_log" and revokes INSERT,
--      UPDATE, DELETE, TRUNCATE privileges on public.cms_audit_log from PUBLIC,
--      anon, and authenticated — leaving SELECT-only access for the owner.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_cms_audit_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  row_data jsonb;
  rec_id text;
  action_label text;
  summary_text text;
BEGIN
  row_data := CASE
    WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD)
    ELSE to_jsonb(NEW)
  END;

  rec_id := coalesce(
    nullif(row_data ->> 'id', ''),
    nullif(row_data ->> 'app_id', ''),
    nullif(row_data ->> 'user_id', ''),
    'unknown'
  );

  action_label := lower(TG_OP);
  -- Server-generated summary: records operation, table, and key without copying PII or client text.
  summary_text := format('%s on %s (%s)', TG_OP, TG_TABLE_NAME, rec_id);

  -- auth.uid() is NULL only for privileged SQL-console or service-role operations.
  INSERT INTO public.cms_audit_log (actor_id, action, collection, record_id, summary, created_at)
  VALUES (auth.uid(), action_label, TG_TABLE_NAME, rec_id, summary_text, now());

  RETURN CASE
    WHEN TG_OP = 'DELETE' THEN OLD
    ELSE NEW
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.record_cms_audit_event() FROM PUBLIC;

-- Attach triggers to every critical CMS table (including admin_users for owner-change auditing).
DO $$
DECLARE
  tbl text;
  target_tables text[] := ARRAY[
    'admin_users',
    'cms_profile',
    'cms_specialties',
    'cms_projects',
    'cms_project_documentation',
    'cms_media_assets',
    'cms_experience',
    'cms_achievements',
    'cms_community_activities',
    'cms_contact_information',
    'cms_desktop_app_config',
    'cms_assistant',
    'cms_contact_enquiries'
  ];
BEGIN
  FOREACH tbl IN ARRAY target_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%I ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.record_cms_audit_event()',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- Lock down public.cms_audit_log so clients (including the authenticated owner session)
-- can ONLY read audit events — never insert, forge, modify, or delete them.
DROP POLICY IF EXISTS "admin_insert_audit_log" ON public.cms_audit_log;
DROP POLICY IF EXISTS "admin_all_audit_log" ON public.cms_audit_log;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.cms_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_audit_log TO authenticated;

-- Keep SELECT strictly restricted to the verified active owner.
DROP POLICY IF EXISTS "admin_select_audit_log" ON public.cms_audit_log;
CREATE POLICY "admin_select_audit_log"
  ON public.cms_audit_log
  FOR SELECT
  TO authenticated
  USING (public.is_cms_admin());

-- ============================================================================
-- POST-MIGRATION VERIFICATION:
--
--   1. Confirm triggers exist on all 13 target tables:
--      SELECT event_object_table, trigger_name
--      FROM information_schema.triggers
--      WHERE trigger_schema = 'public' AND trigger_name LIKE 'trg_audit_%'
--      ORDER BY event_object_table;
--
--   2. Confirm authenticated cannot INSERT/UPDATE/DELETE cms_audit_log directly:
--      SELECT has_table_privilege('authenticated', 'public.cms_audit_log', 'SELECT') AS can_select,
--             has_table_privilege('authenticated', 'public.cms_audit_log', 'INSERT') AS can_insert,
--             has_table_privilege('authenticated', 'public.cms_audit_log', 'UPDATE') AS can_update,
--             has_table_privilege('authenticated', 'public.cms_audit_log', 'DELETE') AS can_delete;
--      Expected: can_select = true, can_insert = false, can_update = false, can_delete = false.
-- ============================================================================
