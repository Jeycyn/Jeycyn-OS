-- JEYCYN OS - optional: plain-language window subtitles for an already-seeded database.
-- Run once in the Supabase SQL Editor. Safe to run again. Only changes the small grey text under each app title.

UPDATE public.cms_desktop_app_config SET subtitle = 'About me, my story and what I do' WHERE app_id = 'profile';
UPDATE public.cms_desktop_app_config SET subtitle = 'Software projects and how I build them' WHERE app_id = 'software-lab';
UPDATE public.cms_desktop_app_config SET subtitle = 'Cloud and AWS projects' WHERE app_id = 'cloud-studio';
UPDATE public.cms_desktop_app_config SET subtitle = 'AI projects and experiments' WHERE app_id = 'ai-lab';
UPDATE public.cms_desktop_app_config SET subtitle = 'Robotics, Arduino and hardware builds' WHERE app_id = 'robotics-lab';
UPDATE public.cms_desktop_app_config SET subtitle = 'Security projects and research' WHERE app_id = 'security-centre';
UPDATE public.cms_desktop_app_config SET subtitle = 'Everything I have built' WHERE app_id = 'projects';
UPDATE public.cms_desktop_app_config SET subtitle = 'Prototypes and things I am trying out' WHERE app_id = 'experiments';
UPDATE public.cms_desktop_app_config SET subtitle = 'Teaching, mentoring and events' WHERE app_id = 'community';
UPDATE public.cms_desktop_app_config SET subtitle = 'Message me or find me online' WHERE app_id = 'contact';
