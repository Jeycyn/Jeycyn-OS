export const CANONICAL_SITE_ORIGIN = 'https://jeffbyron.vercel.app';

export const SITE_METADATA = {
  siteName: 'JEYCYN OS',
  title: 'JEYCYN OS — Jeycyn Solutions | Jeffbyron Onyango',
  description:
    'Jeycyn Solutions (Jeffbyron Onyango) offers web development, IT support, CCTV, access control and design across Kenya, plus remote services internationally.',
  socialTitle: 'Jeycyn Solutions — Jeffbyron Onyango | JEYCYN OS',
  ogImagePath: '/og-image.png',
  ogImageAlt: 'Jeycyn Solutions — Jeffbyron Onyango interactive portfolio on JEYCYN OS',
  reviewTitle: 'Share a Client Review — Jeycyn Solutions | JEYCYN OS',
  reviewDescription:
    'Submit a genuine client review for Jeycyn Solutions. All submissions are reviewed by Jeffbyron Onyango before appearing on JEYCYN OS.',
  adminTitle: 'Admin CMS — JEYCYN OS',
  notFoundTitle: 'Page Not Found — JEYCYN OS',
} as const;

export const SERVICE_AREA = {
  countryName: 'Kenya',
  countryCode: 'KE',
  internationalRemoteLabel: 'International (remote services)',
  internationalRemoteSupportLabel: 'International (remote software troubleshooting where practical)',
  summary:
    'Available across Kenya, with remote web development, software and graphic design for international clients.',
  onsiteNote:
    'On-site installation and hardware support are arranged where practical, subject to location and project requirements. Jeycyn Solutions does not operate branch offices or nationwide installation teams.',
} as const;

export const SERVICE_PATHS = [
  '/services/web-development',
  '/services/computer-repair',
  '/services/cctv-installation',
  '/services/access-control',
  '/services/graphic-design',
] as const;

export const INDEXABLE_PUBLIC_PATHS = [
  '/',
  '/about',
  '/contact',
  ...SERVICE_PATHS,
] as const;

export type IndexablePublicPath = (typeof INDEXABLE_PUBLIC_PATHS)[number];

export function buildCanonicalUrl(pathname: string, origin: string = CANONICAL_SITE_ORIGIN): string {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${normalizedOrigin}${normalizedPath}`;
}
