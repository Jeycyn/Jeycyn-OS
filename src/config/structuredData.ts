import { OWNER_IDENTITY } from '../os/registry.ts';
import { CANONICAL_SITE_ORIGIN, SERVICE_AREA, buildCanonicalUrl } from './site.ts';

export type ServiceDeliveryMode =
  | 'kenya-and-remote'
  | 'kenya-primary-remote-where-practical'
  | 'kenya-onsite';

export interface BreadcrumbEntry {
  name: string;
  path: string;
}

export interface JsonLdObject {
  [key: string]: unknown;
}

export function getOrgId(origin: string = CANONICAL_SITE_ORIGIN): string {
  return `${origin.replace(/\/+$/, '')}/#organization`;
}

export function getPersonId(origin: string = CANONICAL_SITE_ORIGIN): string {
  return `${origin.replace(/\/+$/, '')}/#person`;
}

export function getWebsiteId(origin: string = CANONICAL_SITE_ORIGIN): string {
  return `${origin.replace(/\/+$/, '')}/#website`;
}

function buildKenyaCountryArea(): JsonLdObject {
  return {
    '@type': 'Country',
    name: SERVICE_AREA.countryName,
  };
}

function buildAreaServedForMode(mode: ServiceDeliveryMode): JsonLdObject | Array<JsonLdObject | string> {
  if (mode === 'kenya-and-remote') {
    return [buildKenyaCountryArea(), SERVICE_AREA.internationalRemoteLabel];
  }
  if (mode === 'kenya-primary-remote-where-practical') {
    return [buildKenyaCountryArea(), SERVICE_AREA.internationalRemoteSupportLabel];
  }
  return buildKenyaCountryArea();
}

function buildCoreEntities(origin: string = CANONICAL_SITE_ORIGIN): JsonLdObject[] {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const orgId = getOrgId(cleanOrigin);
  const personId = getPersonId(cleanOrigin);

  const organization: JsonLdObject = {
    '@type': 'Organization',
    '@id': orgId,
    name: 'Jeycyn Solutions',
    url: `${cleanOrigin}/`,
    email: OWNER_IDENTITY.email,
    description:
      'Jeycyn Solutions is the commercial technology services brand operated by Jeffbyron Onyango, offering web development, computer repair and IT support, CCTV installation, access control installation and graphic design across Kenya, plus remote web, software and graphic design services internationally.',
    founder: { '@id': personId },
    areaServed: [buildKenyaCountryArea(), SERVICE_AREA.internationalRemoteLabel],
    knowsAbout: [
      'Website and web application development',
      'Computer repair and IT support',
      'CCTV installation',
      'Access control installation',
      'Graphic design',
    ],
  };

  const person: JsonLdObject = {
    '@type': 'Person',
    '@id': personId,
    name: OWNER_IDENTITY.fullName,
    alternateName: OWNER_IDENTITY.alias,
    jobTitle: OWNER_IDENTITY.role,
    email: OWNER_IDENTITY.email,
    url: `${cleanOrigin}/about`,
    worksFor: { '@id': orgId },
  };

  return [organization, person];
}

function buildBreadcrumbList(
  items: BreadcrumbEntry[],
  origin: string = CANONICAL_SITE_ORIGIN
): JsonLdObject {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path, origin),
    })),
  };
}

export function buildHomeJsonLd(origin: string = CANONICAL_SITE_ORIGIN): JsonLdObject {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': getWebsiteId(cleanOrigin),
        name: OWNER_IDENTITY.environmentName,
        alternateName: 'Jeycyn Solutions',
        url: `${cleanOrigin}/`,
        description:
          'Interactive portfolio platform for Jeycyn Solutions, operated by Jeffbyron Onyango (Jeycyn Jeff).',
        publisher: { '@id': getOrgId(cleanOrigin) },
        author: { '@id': getPersonId(cleanOrigin) },
        inLanguage: 'en-GB',
      },
      ...buildCoreEntities(cleanOrigin),
    ],
  };
}

export function buildAboutJsonLd(origin: string = CANONICAL_SITE_ORIGIN): JsonLdObject {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'AboutPage',
        '@id': `${buildCanonicalUrl('/about', cleanOrigin)}#webpage`,
        url: buildCanonicalUrl('/about', cleanOrigin),
        name: 'About Jeycyn Solutions — Operated by Jeffbyron Onyango',
        description:
          'How Jeycyn Solutions, operator Jeffbyron Onyango and JEYCYN OS fit together, serving Kenya and remote international clients.',
        isPartOf: { '@id': getWebsiteId(cleanOrigin) },
        about: { '@id': getOrgId(cleanOrigin) },
        mainEntity: { '@id': getOrgId(cleanOrigin) },
        inLanguage: 'en-GB',
      },
      ...buildCoreEntities(cleanOrigin),
      buildBreadcrumbList(
        [
          { name: 'JEYCYN OS', path: '/' },
          { name: 'About', path: '/about' },
        ],
        cleanOrigin
      ),
    ],
  };
}

export function buildContactJsonLd(origin: string = CANONICAL_SITE_ORIGIN): JsonLdObject {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const [organization, person] = buildCoreEntities(cleanOrigin);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ContactPage',
        '@id': `${buildCanonicalUrl('/contact', cleanOrigin)}#webpage`,
        url: buildCanonicalUrl('/contact', cleanOrigin),
        name: 'Contact Jeycyn Solutions — Enquiries & Confirmed Channels',
        description:
          'Send a direct enquiry to Jeycyn Solutions for services across Kenya or remote digital projects internationally.',
        isPartOf: { '@id': getWebsiteId(cleanOrigin) },
        mainEntity: { '@id': getOrgId(cleanOrigin) },
        inLanguage: 'en-GB',
      },
      {
        ...organization,
        contactPoint: [
          {
            '@type': 'ContactPoint',
            contactType: 'customer enquiries',
            email: OWNER_IDENTITY.email,
            url: buildCanonicalUrl('/contact', cleanOrigin),
            areaServed: [buildKenyaCountryArea(), SERVICE_AREA.internationalRemoteLabel],
          },
        ],
      },
      person,
      buildBreadcrumbList(
        [
          { name: 'JEYCYN OS', path: '/' },
          { name: 'Contact', path: '/contact' },
        ],
        cleanOrigin
      ),
    ],
  };
}

export function buildServiceJsonLd(
  options: {
    path: string;
    name: string;
    serviceType: string;
    description: string;
    breadcrumbLabel: string;
    deliveryMode: ServiceDeliveryMode;
  },
  origin: string = CANONICAL_SITE_ORIGIN
): JsonLdObject {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const pageUrl = buildCanonicalUrl(options.path, cleanOrigin);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        '@id': `${pageUrl}#service`,
        name: options.name,
        serviceType: options.serviceType,
        description: options.description,
        url: pageUrl,
        provider: { '@id': getOrgId(cleanOrigin) },
        areaServed: buildAreaServedForMode(options.deliveryMode),
      },
      ...buildCoreEntities(cleanOrigin),
      buildBreadcrumbList(
        [
          { name: 'JEYCYN OS', path: '/' },
          { name: 'About', path: '/about' },
          { name: options.breadcrumbLabel, path: options.path },
        ],
        cleanOrigin
      ),
    ],
  };
}

/**
 * Safely serializes JSON-LD so closing </script> sequences cannot break HTML parsing.
 */
export function serializeJsonLd(data: JsonLdObject): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
