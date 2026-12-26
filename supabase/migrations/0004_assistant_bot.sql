-- ============================================================================
-- JEYCYN OS - Migration 0004: CMS-driven assistant bot
-- Run AFTER 0001-0003 in the Supabase SQL Editor. Safe to run more than once.
-- Stores the bot's name, greeting and common questions so they are editable from /admin.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cms_assistant (
  id text PRIMARY KEY DEFAULT 'assistant-primary',
  enabled boolean NOT NULL DEFAULT true,
  name text NOT NULL DEFAULT 'Jey' CHECK (char_length(name) BETWEEN 1 AND 40),
  greeting text NOT NULL DEFAULT 'Hi! I can help you find your way around. What are you looking for?'
    CHECK (char_length(greeting) BETWEEN 1 AND 400),
  faqs jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(faqs) = 'array' AND jsonb_array_length(faqs) <= 12),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_cms_assistant_updated_at ON public.cms_assistant;
CREATE TRIGGER trg_cms_assistant_updated_at
  BEFORE UPDATE ON public.cms_assistant
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cms_assistant ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_assistant" ON public.cms_assistant;
CREATE POLICY "public_read_assistant"
  ON public.cms_assistant
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "admin_all_assistant" ON public.cms_assistant;
CREATE POLICY "admin_all_assistant"
  ON public.cms_assistant FOR ALL TO authenticated
  USING (public.is_cms_admin())
  WITH CHECK (public.is_cms_admin());

INSERT INTO public.cms_assistant (id, enabled, name, greeting, faqs)
VALUES (
  'assistant-primary',
  true,
  'Jey',
  'Hi! I can help you find your way around. What are you looking for?',
  '[]'::jsonb
)
ON CONFLICT (id) DO NOTHING;
