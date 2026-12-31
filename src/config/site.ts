export const CANONICAL_SITE_ORIGIN = 'https://jeffbyron.vercel.app';

export const SITE_METADATA = {
  siteName: 'JEYCYN OS',
  title: 'JEYCYN OS — Jeffbyron Onyango Portfolio',
  description:
    'Jeffbyron Onyango (Jeycyn Jeff) designs and builds software, cloud systems and intelligent hardware. Explore his portfolio or get in touch.',
  socialTitle: 'Jeffbyron Onyango — Software, Cloud & Intelligent Hardware',
  socialDescription:
    'I design and build software, cloud systems and intelligent hardware. Explore my work or get in touch.',
  ogImagePath: '/og-image.png',
  ogImageAlt: 'Jeffbyron Onyango — software, cloud systems and intelligent hardware',
  adminTitle: 'Admin CMS — JEYCYN OS',
  notFoundTitle: 'Page Not Found — JEYCYN OS',
} as const;

export const INDEXABLE_PUBLIC_PATHS = ['/'] as const;

export function buildCanonicalUrl(pathname: string, origin: string = CANONICAL_SITE_ORIGIN): string {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${normalizedOrigin}${normalizedPath}`;
}
