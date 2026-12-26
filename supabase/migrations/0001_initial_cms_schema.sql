-- ============================================================================
-- JEYCYN OS — Milestone 4: Private CMS Initial Schema & Row-Level Security
-- Target: Supabase PostgreSQL 15+
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Shared updated_at Trigger
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Trusted Admin Provisioning Registry (No Public Self-Registration)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'super_admin')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_admin_users_updated_at
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- SECURITY DEFINER helper used across all RLS policies.
-- Explicit search_path prevents search_path hijacking.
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
  );
$$;

REVOKE ALL ON FUNCTION public.is_cms_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_cms_admin() TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Media Assets Library
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_media_assets (
  id text PRIMARY KEY,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  storage_bucket text CHECK (storage_bucket IN ('portfolio-media', 'portfolio-private') OR storage_bucket IS NULL),
  storage_path text,
  url text NOT NULL,
  alt text NOT NULL DEFAULT '',
  mime_type text NOT NULL,
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  aspect_ratio text NOT NULL DEFAULT 'auto' CHECK (aspect_ratio IN ('1:1', '4:3', '16:9', '9:16', 'auto')),
  width integer,
  height integer,
  caption text,
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_media_visibility ON public.cms_media_assets(visibility);
CREATE INDEX IF NOT EXISTS idx_cms_media_updated ON public.cms_media_assets(updated_at DESC);

CREATE TRIGGER trg_cms_media_assets_updated_at
  BEFORE UPDATE ON public.cms_media_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Owner Profile
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_profile (
  id text PRIMARY KEY DEFAULT 'profile-primary',
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 160),
  alias text NOT NULL CHECK (char_length(alias) BETWEEN 1 AND 120),
  headline text NOT NULL,
  philosophy text NOT NULL,
  summary text NOT NULL,
  biography text,
  avatar_asset_id text REFERENCES public.cms_media_assets(id) ON DELETE SET NULL,
  location_label text,
  professional_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  media_asset_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_cms_profile_updated_at
  BEFORE UPDATE ON public.cms_profile
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Specialties
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_specialties (
  id text PRIMARY KEY,
  app_id text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  summary text NOT NULL,
  focus_areas jsonb NOT NULL DEFAULT '[]'::jsonb,
  categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  published boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_specialties_order ON public.cms_specialties(sort_order ASC);

CREATE TRIGGER trg_cms_specialties_updated_at
  BEFORE UPDATE ON public.cms_specialties
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Projects & Experiments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_projects (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  summary text NOT NULL,
  specialty_id text NOT NULL REFERENCES public.cms_specialties(id) ON DELETE RESTRICT,
  app_id text NOT NULL,
  kind text NOT NULL DEFAULT 'project' CHECK (kind IN ('project', 'experiment', 'research', 'investigation')),
  category text,
  experiment_status text CHECK (experiment_status IS NULL OR experiment_status IN ('active', 'prototype', 'paused', 'completed')),
  technical_notes text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  featured boolean NOT NULL DEFAULT false,
  cover_asset_id text REFERENCES public.cms_media_assets(id) ON DELETE SET NULL,
  gallery_asset_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  technologies jsonb NOT NULL DEFAULT '[]'::jsonb,
  repository_url text,
  live_url text,
  demo_url text,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_projects_status ON public.cms_projects(status);
CREATE INDEX IF NOT EXISTS idx_cms_projects_specialty ON public.cms_projects(specialty_id);
CREATE INDEX IF NOT EXISTS idx_cms_projects_app_id ON public.cms_projects(app_id);

CREATE TRIGGER trg_cms_projects_updated_at
  BEFORE UPDATE ON public.cms_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Project Documentation Monographs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_project_documentation (
  id text PRIMARY KEY,
  project_id text NOT NULL UNIQUE REFERENCES public.cms_projects(id) ON DELETE CASCADE,
  overview text NOT NULL DEFAULT '',
  problem text,
  objectives jsonb NOT NULL DEFAULT '[]'::jsonb,
  technologies jsonb NOT NULL DEFAULT '[]'::jsonb,
  architecture text,
  architecture_notes text NOT NULL DEFAULT '',
  implementation text,
  challenges text,
  results text,
  lessons text,
  diagrams jsonb NOT NULL DEFAULT '[]'::jsonb,
  references_list jsonb NOT NULL DEFAULT '[]'::jsonb,
  code_highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
  hardware_components jsonb NOT NULL DEFAULT '[]'::jsonb,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  media_asset_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  gallery_asset_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  repository_url text,
  demo_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_cms_project_documentation_updated_at
  BEFORE UPDATE ON public.cms_project_documentation
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Experience Timeline
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_experience (
  id text PRIMARY KEY,
  role text NOT NULL CHECK (char_length(role) BETWEEN 1 AND 180),
  organization text NOT NULL CHECK (char_length(organization) BETWEEN 1 AND 180),
  period_label text NOT NULL,
  start_date date,
  end_date date,
  is_current boolean NOT NULL DEFAULT false,
  summary text NOT NULL,
  highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_experience_order ON public.cms_experience(sort_order ASC);

CREATE TRIGGER trg_cms_experience_updated_at
  BEFORE UPDATE ON public.cms_experience
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. Achievements
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_achievements (
  id text PRIMARY KEY,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  issuer_or_context text,
  date_label text,
  summary text NOT NULL,
  verification_url text,
  sort_order integer NOT NULL DEFAULT 0,
  published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_cms_achievements_updated_at
  BEFORE UPDATE ON public.cms_achievements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. Community Activities
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_community_activities (
  id text PRIMARY KEY,
  activity_type text NOT NULL CHECK (activity_type IN ('education', 'event', 'collaboration', 'mentorship', 'talk', 'open-source', 'writing')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  organization_or_venue text,
  role_label text,
  date_label text NOT NULL,
  summary text NOT NULL,
  impact_notes text,
  participants_or_reach text,
  media_asset_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  external_url text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_community_status ON public.cms_community_activities(status, published);

CREATE TRIGGER trg_cms_community_activities_updated_at
  BEFORE UPDATE ON public.cms_community_activities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. Contact Information
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_contact_information (
  id text PRIMARY KEY DEFAULT 'contact-primary',
  primary_email text NOT NULL,
  inquiry_topics jsonb NOT NULL DEFAULT '[]'::jsonb,
  availability_note text NOT NULL,
  channels jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_cms_contact_information_updated_at
  BEFORE UPDATE ON public.cms_contact_information
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 12. Desktop Application Configuration
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_desktop_app_config (
  app_id text PRIMARY KEY,
  title text NOT NULL,
  short_label text NOT NULL,
  subtitle text NOT NULL,
  icon_key text NOT NULL,
  category text NOT NULL CHECK (category IN ('identity', 'specialty', 'archive', 'communication', 'system')),
  sort_order integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  show_on_desktop boolean NOT NULL DEFAULT true,
  pinned_to_taskbar boolean NOT NULL DEFAULT false,
  pinned_to_start boolean NOT NULL DEFAULT false,
  default_size jsonb NOT NULL,
  default_position_offset jsonb NOT NULL,
  cms_collection_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_desktop_apps_order ON public.cms_desktop_app_config(sort_order ASC);

CREATE TRIGGER trg_cms_desktop_app_config_updated_at
  BEFORE UPDATE ON public.cms_desktop_app_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 13. Admin Audit Log (Private to Admins Only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  collection text NOT NULL,
  record_id text NOT NULL,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_audit_created ON public.cms_audit_log(created_at DESC);

-- ============================================================================
-- 14. ENABLE ROW-LEVEL SECURITY ON EVERY TABLE (Zero Implicit Public Access)
-- ============================================================================
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_specialties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_project_documentation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_experience ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_community_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_contact_information ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_desktop_app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_audit_log ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- admin_users Policies:
-- Authenticated user may check their OWN active admin row; super_admin/trusted
-- SQL console handles provisioning. NO client INSERT policy (no self-signup).
-- ----------------------------------------------------------------------------
CREATE POLICY "admin_users_self_select"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND active = true);

-- ----------------------------------------------------------------------------
-- Public Read-Only Policies (Strict Published & Public Isolation)
-- ----------------------------------------------------------------------------
CREATE POLICY "public_read_profile"
  ON public.cms_profile
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "public_read_published_specialties"
  ON public.cms_specialties
  FOR SELECT
  TO anon, authenticated
  USING (published = true);

CREATE POLICY "public_read_published_projects"
  ON public.cms_projects
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

CREATE POLICY "public_read_published_documentation"
  ON public.cms_project_documentation
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.cms_projects p
      WHERE p.id = project_id
        AND p.status = 'published'
    )
  );

CREATE POLICY "public_read_public_media"
  ON public.cms_media_assets
  FOR SELECT
  TO anon, authenticated
  USING (visibility = 'public');

CREATE POLICY "public_read_published_experience"
  ON public.cms_experience
  FOR SELECT
  TO anon, authenticated
  USING (published = true);

CREATE POLICY "public_read_published_achievements"
  ON public.cms_achievements
  FOR SELECT
  TO anon, authenticated
  USING (published = true);

CREATE POLICY "public_read_published_community"
  ON public.cms_community_activities
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published' AND published = true);

CREATE POLICY "public_read_contact"
  ON public.cms_contact_information
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "public_read_enabled_desktop_apps"
  ON public.cms_desktop_app_config
  FOR SELECT
  TO anon, authenticated
  USING (enabled = true);

-- ----------------------------------------------------------------------------
-- Admin Full-Access Policies (Enforced Database-Side via is_cms_admin())
-- ----------------------------------------------------------------------------
CREATE POLICY "admin_all_profile"
  ON public.cms_profile FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_specialties"
  ON public.cms_specialties FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_projects"
  ON public.cms_projects FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_documentation"
  ON public.cms_project_documentation FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_media"
  ON public.cms_media_assets FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_experience"
  ON public.cms_experience FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_achievements"
  ON public.cms_achievements FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_community"
  ON public.cms_community_activities FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_contact"
  ON public.cms_contact_information FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_desktop_apps"
  ON public.cms_desktop_app_config FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

CREATE POLICY "admin_all_audit_log"
  ON public.cms_audit_log FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());
