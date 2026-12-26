-- ============================================================================
-- JEYCYN OS — Milestone 5: Contact Enquiries, Performance Indexes & Health Check
-- Target: Supabase PostgreSQL 15+
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Contact Enquiries Table (Private to Admins, Server-Validated Inserts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_contact_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_name text NOT NULL CHECK (char_length(sender_name) BETWEEN 2 AND 140),
  sender_email text NOT NULL CHECK (char_length(sender_email) BETWEEN 5 AND 200),
  topic text NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 100),
  message text NOT NULL CHECK (char_length(message) BETWEEN 15 AND 5000),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'in_progress', 'replied', 'archived')),
  spam_score integer NOT NULL DEFAULT 0,
  ip_hash text,
  user_agent text,
  email_dispatch_status text NOT NULL DEFAULT 'not_configured' CHECK (email_dispatch_status IN ('not_configured', 'sent', 'failed')),
  email_provider_id text,
  admin_notes text,
  read_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_cms_contact_enquiries_updated_at
  BEFORE UPDATE ON public.cms_contact_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cms_contact_enquiries ENABLE ROW LEVEL SECURITY;

-- Strict PII isolation: NO public or non-admin SELECT / UPDATE / DELETE policies.
-- Only verified CMS admins may read, triage, update status, or delete enquiries.
CREATE POLICY "admin_all_contact_enquiries"
  ON public.cms_contact_enquiries
  FOR ALL
  TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

-- ----------------------------------------------------------------------------
-- 2. Performance Indexes for Querying, Filtering & Pagination
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_cms_projects_status_published_at
  ON public.cms_projects (status, published_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_cms_projects_featured_published
  ON public.cms_projects (featured)
  WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_cms_community_updated
  ON public.cms_community_activities (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_achievements_order
  ON public.cms_achievements (sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_cms_enquiries_status_created
  ON public.cms_contact_enquiries (status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Lightweight Connectivity & Readiness Health Check RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cms_health_check()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'ok', true,
    'timestamp', now(),
    'schema', 'jeycyn_os_cms'
  );
$$;

REVOKE ALL ON FUNCTION public.cms_health_check() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cms_health_check() TO anon, authenticated;
