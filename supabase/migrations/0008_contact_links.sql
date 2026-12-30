-- ============================================================================
-- JEYCYN OS — Migration 0008: Dedicated CMS Contact & Social Links Table
-- Target: Supabase PostgreSQL 15+
-- Status: PREPARED FOR OWNER REVIEW — DO NOT AUTO-EXECUTE.
-- Run AFTER 0001-0007 in the Supabase SQL Editor. Safe to run more than once.
--
-- What this migration does:
--   1. Creates public.cms_contact_links to store desktop Contact widget &
--      social links (LinkedIn, WhatsApp, Instagram, GitHub, X, YouTube,
--      Facebook, TikTok, Telegram, Email, Website) with strict validation.
--   2. Locks down access with Row-Level Security (RLS) and minimal grants:
--      - Public visitors (anon) can SELECT only published links.
--      - Only the verified active owner (public.is_cms_admin()) can manage
--        all rows (including unpublished drafts) and write changes.
--   3. Preserves immutable created_at timestamps, auto-updates updated_at,
--      and attaches the DB-triggered audit log (if migration 0006 is applied).
--   4. Safely backfills existing valid links from cms_contact_information
--      and cms_profile without failing on duplicate or malformed entries.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_contact_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL DEFAULT 'website'
    CONSTRAINT chk_cms_contact_links_platform CHECK (
      platform IN (
        'linkedin',
        'whatsapp',
        'instagram',
        'github',
        'x',
        'youtube',
        'facebook',
        'tiktok',
        'telegram',
        'email',
        'website'
      )
    ),
  label text NOT NULL
    CONSTRAINT chk_cms_contact_links_label_len CHECK (char_length(btrim(label)) BETWEEN 1 AND 60),
  href text NOT NULL
    CONSTRAINT chk_cms_contact_links_href_safe CHECK (
      char_length(href) BETWEEN 5 AND 500
      AND href !~ '[[:space:][:cntrl:]]'
      AND (
        (
          href ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#].*)?$'
          AND href !~* '^https?://[^/?#]*@'
        )
        OR href ~* '^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
      )
    ),
  handle_or_value text
    CONSTRAINT chk_cms_contact_links_handle_len CHECK (
      handle_or_value IS NULL OR char_length(btrim(handle_or_value)) BETWEEN 1 AND 120
    ),
  sort_order integer NOT NULL DEFAULT 0
    CONSTRAINT chk_cms_contact_links_sort_order CHECK (sort_order BETWEEN 0 AND 999),
  published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Fast deterministic ordering for public widget reads.
CREATE INDEX IF NOT EXISTS idx_cms_contact_links_public_order
  ON public.cms_contact_links (sort_order ASC, created_at ASC)
  WHERE published = true;

-- Prevent duplicate links differing only by casing or trailing spaces.
CREATE UNIQUE INDEX IF NOT EXISTS idx_cms_contact_links_unique_href
  ON public.cms_contact_links (lower(btrim(href)));

-- Prevent tampering with created_at after insert.
CREATE OR REPLACE FUNCTION public.prevent_contact_link_created_at_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cms_contact_links_lock_created_at ON public.cms_contact_links;
CREATE TRIGGER trg_cms_contact_links_lock_created_at
  BEFORE UPDATE ON public.cms_contact_links
  FOR EACH ROW EXECUTE FUNCTION public.prevent_contact_link_created_at_change();

-- Maintain updated_at automatically.
DROP TRIGGER IF EXISTS trg_cms_contact_links_updated_at ON public.cms_contact_links;
CREATE TRIGGER trg_cms_contact_links_updated_at
  BEFORE UPDATE ON public.cms_contact_links
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Attach tamper-evident audit trigger when migration 0006 is installed.
DO $$
BEGIN
  IF to_regprocedure('public.record_cms_audit_event()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_audit_cms_contact_links ON public.cms_contact_links;
    CREATE TRIGGER trg_audit_cms_contact_links
      AFTER INSERT OR UPDATE OR DELETE ON public.cms_contact_links
      FOR EACH ROW EXECUTE FUNCTION public.record_cms_audit_event();
  END IF;
END $$;

-- Row-Level Security & least-privilege grants.
ALTER TABLE public.cms_contact_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.cms_contact_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cms_contact_links TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_contact_links TO authenticated;

DROP POLICY IF EXISTS "public_read_contact_links" ON public.cms_contact_links;
CREATE POLICY "public_read_contact_links"
  ON public.cms_contact_links
  FOR SELECT
  TO anon, authenticated
  USING (published = true);

DROP POLICY IF EXISTS "admin_all_contact_links" ON public.cms_contact_links;
CREATE POLICY "admin_all_contact_links"
  ON public.cms_contact_links
  FOR ALL
  TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

-- ============================================================================
-- Optional safe backfill from existing CMS tables (idempotent, skips bad URLs)
-- ============================================================================
INSERT INTO public.cms_contact_links (platform, label, href, handle_or_value, sort_order, published)
SELECT
  CASE
    WHEN lower(btrim(ch ->> 'href')) LIKE 'mailto:%' OR lower(coalesce(ch ->> 'label', '')) ~ '\m(e-?mail)\M' THEN 'email'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ '(whatsapp|wa\.me)' THEN 'whatsapp'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ 'linkedin' THEN 'linkedin'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ 'instagram' THEN 'instagram'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ 'github' THEN 'github'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ '(twitter|x\.com/)' OR lower(btrim(coalesce(ch ->> 'label', ''))) = 'x' THEN 'x'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ '(youtube|youtu\.be)' THEN 'youtube'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ '(facebook|fb\.com)' THEN 'facebook'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ 'tiktok' THEN 'tiktok'
    WHEN lower(coalesce(ch ->> 'label', '') || ' ' || (ch ->> 'href')) ~ '(telegram|t\.me/)' THEN 'telegram'
    ELSE 'website'
  END AS platform,
  left(
    CASE
      WHEN lower(btrim(coalesce(ch ->> 'label', ''))) = 'primary email' THEN 'Email'
      ELSE btrim(coalesce(nullif(ch ->> 'label', ''), 'Link'))
    END,
    60
  ) AS label,
  btrim(ch ->> 'href') AS href,
  nullif(left(btrim(coalesce(ch ->> 'value', '')), 120), '') AS handle_or_value,
  least((ord - 1)::integer, 999) AS sort_order,
  true AS published
FROM public.cms_contact_information ci,
LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(ci.channels) = 'array' THEN ci.channels ELSE '[]'::jsonb END
) WITH ORDINALITY AS t(ch, ord)
WHERE jsonb_typeof(ch) = 'object'
  AND coalesce(ch ->> 'href', '') <> ''
  AND char_length(btrim(ch ->> 'href')) BETWEEN 5 AND 500
  AND btrim(ch ->> 'href') !~ '[[:space:][:cntrl:]]'
  AND (
    (
      btrim(ch ->> 'href') ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#].*)?$'
      AND btrim(ch ->> 'href') !~* '^https?://[^/?#]*@'
    )
    OR btrim(ch ->> 'href') ~* '^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
  )
ON CONFLICT ((lower(btrim(href)))) DO NOTHING;

-- Backfill any existing profile professional links that are not already present.
INSERT INTO public.cms_contact_links (platform, label, href, handle_or_value, sort_order, published)
SELECT
  CASE
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ '(whatsapp|wa\.me)' THEN 'whatsapp'
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ 'linkedin' THEN 'linkedin'
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ 'instagram' THEN 'instagram'
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ 'github' THEN 'github'
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ '(twitter|x\.com/)' OR lower(btrim(coalesce(lk ->> 'label', ''))) = 'x' THEN 'x'
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ '(youtube|youtu\.be)' THEN 'youtube'
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ '(facebook|fb\.com)' THEN 'facebook'
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ 'tiktok' THEN 'tiktok'
    WHEN lower(coalesce(lk ->> 'label', '') || ' ' || (lk ->> 'url')) ~ '(telegram|t\.me/)' THEN 'telegram'
    ELSE 'website'
  END AS platform,
  left(btrim(coalesce(nullif(lk ->> 'label', ''), 'Link')), 60) AS label,
  btrim(lk ->> 'url') AS href,
  nullif(left(btrim(coalesce(lk ->> 'handleOrDomain', '')), 120), '') AS handle_or_value,
  least((100 + ord - 1)::integer, 999) AS sort_order,
  true AS published
FROM public.cms_profile p,
LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(p.professional_links) = 'array' THEN p.professional_links ELSE '[]'::jsonb END
) WITH ORDINALITY AS t(lk, ord)
WHERE jsonb_typeof(lk) = 'object'
  AND coalesce(lk ->> 'url', '') <> ''
  AND char_length(btrim(lk ->> 'url')) BETWEEN 5 AND 500
  AND btrim(lk ->> 'url') !~ '[[:space:][:cntrl:]]'
  AND btrim(lk ->> 'url') ~* '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#].*)?$'
  AND btrim(lk ->> 'url') !~* '^https?://[^/?#]*@'
ON CONFLICT ((lower(btrim(href)))) DO NOTHING;

-- ============================================================================
-- POST-MIGRATION VERIFICATION (run manually in Supabase SQL Editor):
--
--   1. Check RLS is enabled and policies are in place:
--      SELECT tablename, rowsecurity FROM pg_tables
--      WHERE schemaname = 'public' AND tablename = 'cms_contact_links';
--      SELECT policyname, roles, cmd FROM pg_policies
--      WHERE schemaname = 'public' AND tablename = 'cms_contact_links';
--
--   2. Check table grants (expect anon = SELECT only):
--      SELECT has_table_privilege('anon', 'public.cms_contact_links', 'SELECT') AS anon_select,
--             has_table_privilege('anon', 'public.cms_contact_links', 'INSERT') AS anon_insert,
--             has_table_privilege('authenticated', 'public.cms_contact_links', 'INSERT') AS auth_insert;
--
--   3. Confirm migrated links:
--      SELECT platform, label, href, sort_order, published
--      FROM public.cms_contact_links
--      ORDER BY sort_order ASC, created_at ASC;
-- ============================================================================
