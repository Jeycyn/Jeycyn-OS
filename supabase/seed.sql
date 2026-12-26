-- ============================================================================
-- JEYCYN OS — Baseline Idempotent Seed Data
-- Seeds verified owner identity, structural specialties, contact baseline, and
-- desktop app configuration without fabricating personal history or projects.
-- ============================================================================

INSERT INTO public.cms_profile (
  id, full_name, alias, headline, philosophy, summary, avatar_asset_id, professional_links, media_asset_ids
)
VALUES (
  'profile-primary',
  'Jeffbyron Onyango',
  'Jeycyn Jeff',
  'Systems, Software & Intelligent Hardware Architect',
  'SEE BEYOND. BUILD TOMORROW.',
  'I design and build software, cloud systems and intelligent hardware. Take a look at my work, or get in touch to talk about your project.',
  NULL,
  '[]'::jsonb,
  '[]'::jsonb
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.cms_specialties (
  id, app_id, slug, title, summary, focus_areas, categories, sort_order, published
)
VALUES
  (
    'spec-software',
    'software-lab',
    'software-lab',
    'Software Lab',
    'Application architecture, developer tooling & precision systems engineering',
    '["Application Architecture","Full-Stack TypeScript","Developer Tooling","Systems Engineering"]'::jsonb,
    '["Frontend Systems","Backend Services","Developer Tooling","Systems Design"]'::jsonb,
    1,
    true
  ),
  (
    'spec-cloud',
    'cloud-studio',
    'cloud-studio',
    'Cloud Studio',
    'AWS infrastructure, distributed services, IaC & serverless engineering',
    '["AWS Architecture","Infrastructure as Code","Serverless Compute","Resilient Pipelines"]'::jsonb,
    '["AWS Workloads","Infrastructure as Code","Serverless","Observability"]'::jsonb,
    2,
    true
  ),
  (
    'spec-ai',
    'ai-lab',
    'ai-lab',
    'AI Lab',
    'Applied intelligence, agentic systems, evaluation & research prototypes',
    '["Intelligent Systems","Model-Backed Workflows","Applied Research","Evaluation Harnesses"]'::jsonb,
    '["Intelligent Systems","Agentic Workflows","Research","Evaluations"]'::jsonb,
    3,
    true
  ),
  (
    'spec-robotics',
    'robotics-lab',
    'robotics-lab',
    'Robotics Lab',
    'Autonomous hardware, embedded firmware, Arduino & physical actuation',
    '["Embedded Systems","Arduino & Microcontrollers","Sensor Fusion","Hardware Prototypes"]'::jsonb,
    '["Autonomous Robotics","Arduino & Firmware","PCB & Hardware","Telemetry"]'::jsonb,
    4,
    true
  ),
  (
    'spec-security',
    'security-centre',
    'security-centre',
    'Security Centre',
    'Cybersecurity engineering, threat research, hardening & investigations',
    '["Trust Architecture","Security Research","Defensive Hardening","Technical Investigations"]'::jsonb,
    '["Systems Hardening","Security Research","Investigations","Identity & Access"]'::jsonb,
    5,
    true
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.cms_contact_information (
  id, primary_email, inquiry_topics, availability_note, channels, preferences
)
VALUES (
  'contact-primary',
  'jeffjeycyn@gmail.com',
  '["Collaboration","Systems Architecture","Speaking","Research"]'::jsonb,
  'Direct correspondence channel for software systems, cloud architecture, robotics, and research collaborations.',
  '[{"id":"channel-email","label":"Primary Email","value":"jeffjeycyn@gmail.com","href":"mailto:jeffjeycyn@gmail.com"}]'::jsonb,
  '{"acceptInquiries":true,"preferredChannel":"Email","responseWindowNote":"Direct email correspondence"}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.cms_desktop_app_config (
  app_id, title, short_label, subtitle, icon_key, category, sort_order,
  enabled, show_on_desktop, pinned_to_taskbar, pinned_to_start,
  default_size, default_position_offset, cms_collection_key
)
VALUES
  ('profile', 'My Profile', 'My Profile', 'About me, my story and what I do', 'user', 'identity', 1, true, true, true, true, '{"width":760,"height":520}'::jsonb, '{"x":320,"y":48}'::jsonb, 'profile'),
  ('software-lab', 'Software Lab', 'Software Lab', 'Software projects and how I build them', 'code', 'specialty', 2, true, true, true, true, '{"width":780,"height":530}'::jsonb, '{"x":250,"y":78}'::jsonb, 'specialties'),
  ('cloud-studio', 'Cloud Studio', 'Cloud Studio', 'Cloud and AWS projects', 'cloud', 'specialty', 3, true, true, false, true, '{"width":780,"height":530}'::jsonb, '{"x":280,"y":70}'::jsonb, 'specialties'),
  ('ai-lab', 'AI Lab', 'AI Lab', 'AI projects and experiments', 'cpu', 'specialty', 4, true, true, true, true, '{"width":780,"height":530}'::jsonb, '{"x":300,"y":88}'::jsonb, 'specialties'),
  ('robotics-lab', 'Robotics Lab', 'Robotics Lab', 'Robotics, Arduino and hardware builds', 'bot', 'specialty', 5, true, true, false, true, '{"width":780,"height":530}'::jsonb, '{"x":320,"y":96}'::jsonb, 'specialties'),
  ('security-centre', 'Security Centre', 'Security Centre', 'Security projects and research', 'shield', 'specialty', 6, true, true, false, true, '{"width":760,"height":520}'::jsonb, '{"x":340,"y":64}'::jsonb, 'specialties'),
  ('projects', 'Projects', 'Projects', 'Everything I have built', 'folder', 'archive', 7, true, true, true, true, '{"width":840,"height":550}'::jsonb, '{"x":230,"y":54}'::jsonb, 'projects'),
  ('experiments', 'Experiments', 'Experiments', 'Prototypes and things I am trying out', 'flask', 'archive', 8, true, true, false, true, '{"width":780,"height":520}'::jsonb, '{"x":270,"y":84}'::jsonb, 'projects'),
  ('community', 'Community', 'Community', 'Teaching, mentoring and events', 'users', 'communication', 9, true, true, false, true, '{"width":760,"height":510}'::jsonb, '{"x":310,"y":78}'::jsonb, 'community_activities'),
  ('contact', 'Contact', 'Contact', 'Message me or find me online', 'mail', 'communication', 10, true, true, true, true, '{"width":740,"height":520}'::jsonb, '{"x":350,"y":72}'::jsonb, 'contact_information'),
  ('settings', 'OS Preferences', 'Preferences', 'Visual surface & desktop environment controls', 'settings', 'system', 11, true, false, false, false, '{"width":640,"height":480}'::jsonb, '{"x":390,"y":96}'::jsonb, 'desktop_app_config')
ON CONFLICT (app_id) DO NOTHING;
