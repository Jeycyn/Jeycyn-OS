import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { getAllCommercialPagesHtml, renderCommercialRouteHtml } from '../src/config/commercialHtml.ts';
import { ABOUT_PAGE, CONTACT_PAGE, SERVICE_PAGES } from '../src/config/commercialPages.ts';
import {
  CANONICAL_SITE_ORIGIN,
  INDEXABLE_PUBLIC_PATHS,
  SERVICE_AREA,
  SERVICE_PATHS,
  buildCanonicalUrl,
} from '../src/config/site.ts';
import { buildHomeJsonLd } from '../src/config/structuredData.ts';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

function extractJsonLd(html: string): { '@context': string; '@graph': Array<Record<string, unknown>> } {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match, 'Expected JSON-LD script block');
  return JSON.parse(match[1]) as { '@context': string; '@graph': Array<Record<string, unknown>> };
}

test('all 7 commercial routes have unique titles, descriptions, canonicals, single H1, OG/Twitter tags, and zero inline executable scripts', () => {
  const pages = getAllCommercialPagesHtml(CANONICAL_SITE_ORIGIN);
  assert.equal(pages.length, 7);

  const titles = new Set<string>();
  const descriptions = new Set<string>();
  const canonicals = new Set<string>();
  const h1s = new Set<string>();

  for (const page of pages) {
    assert.match(page.html, /<html lang="en-GB">/);
    assert.match(page.html, /<meta name="robots" content="index, follow" \/>/);

    const titleMatch = page.html.match(/<title>([^<]+)<\/title>/);
    const descMatch = page.html.match(/<meta name="description" content="([^"]+)" \/>/);
    const canonicalMatch = page.html.match(/<link rel="canonical" href="([^"]+)" \/>/);
    const h1Matches = [...page.html.matchAll(/<h1[^>]*>([^<]+)<\/h1>/g)];

    assert.ok(titleMatch, `Missing title on ${page.path}`);
    assert.ok(descMatch, `Missing description on ${page.path}`);
    assert.ok(canonicalMatch, `Missing canonical on ${page.path}`);
    assert.equal(h1Matches.length, 1, `Expected exactly one H1 on ${page.path}`);

    assert.equal(canonicalMatch[1], buildCanonicalUrl(page.path));
    assert.match(page.html, /<meta property="og:title"/);
    assert.match(page.html, /<meta property="og:description"/);
    assert.match(page.html, /<meta property="og:url"/);
    assert.match(page.html, /<meta name="twitter:card" content="summary_large_image" \/>/);

    titles.add(titleMatch[1]);
    descriptions.add(descMatch[1]);
    canonicals.add(canonicalMatch[1]);
    h1s.add(h1Matches[0][1]);

    // Ensure no inline executable JavaScript violates CSP script-src 'self'
    const executableScripts = [...page.html.matchAll(/<script(?![^>]*type="application\/ld\+json")([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (const s of executableScripts) {
      assert.match(s[1], /\bsrc="\//, `Expected external same-origin script on ${page.path}`);
      assert.equal(s[2].trim(), '', `Expected empty body on external script tag in ${page.path}`);
    }

    // Direct lookup helper matches built HTML
    assert.equal(renderCommercialRouteHtml(page.path), page.html);
    assert.equal(renderCommercialRouteHtml(`${page.path}/`), page.html);
  }

  assert.equal(titles.size, 7);
  assert.equal(descriptions.size, 7);
  assert.equal(canonicals.size, 7);
  assert.equal(h1s.size, 7);
});

test('structured data across homepage and commercial pages links Jeycyn Solutions and Jeffbyron Onyango without fabricated fields', () => {
  const indexHtml = readText('index.html');
  const indexLd = extractJsonLd(indexHtml);
  assert.deepEqual(indexLd, buildHomeJsonLd(CANONICAL_SITE_ORIGIN));

  const docs: Array<{ label: string; ld: { '@context': string; '@graph': Array<Record<string, unknown>> } }> = [
    { label: '/', ld: indexLd },
    ...getAllCommercialPagesHtml(CANONICAL_SITE_ORIGIN).map((p) => ({
      label: p.path,
      ld: extractJsonLd(p.html),
    })),
  ];

  for (const { label, ld } of docs) {
    assert.equal(ld['@context'], 'https://schema.org');
    const serialized = JSON.stringify(ld);
    // Forbidden unsubstantiated schema fields / types
    for (const forbidden of [
      '"LocalBusiness"',
      '"AggregateRating"',
      '"aggregateRating"',
      '"reviewCount"',
      '"streetAddress"',
      '"openingHours"',
      '"sameAs"',
    ]) {
      assert.equal(serialized.includes(forbidden), false, `Forbidden schema token ${forbidden} on ${label}`);
    }

    const org = ld['@graph'].find((item) => item['@type'] === 'Organization');
    const person = ld['@graph'].find((item) => item['@type'] === 'Person');
    assert.ok(org, `Missing Organization on ${label}`);
    assert.ok(person, `Missing Person on ${label}`);
    assert.equal(org.name, 'Jeycyn Solutions');
    assert.equal(person.name, 'Jeffbyron Onyango');
    assert.deepEqual(org.founder, { '@id': person['@id'] });
    assert.deepEqual(person.worksFor, { '@id': org['@id'] });
    assert.deepEqual(org.areaServed, [
      { '@type': 'Country', name: SERVICE_AREA.countryName },
      SERVICE_AREA.internationalRemoteLabel,
    ]);
  }

  // Homepage includes WebSite
  assert.ok(indexLd['@graph'].some((item) => item['@type'] === 'WebSite'));

  // /about includes AboutPage + BreadcrumbList
  const aboutLd = extractJsonLd(renderCommercialRouteHtml(ABOUT_PAGE.path)!);
  assert.ok(aboutLd['@graph'].some((item) => item['@type'] === 'AboutPage'));
  assert.ok(aboutLd['@graph'].some((item) => item['@type'] === 'BreadcrumbList'));

  // /contact includes ContactPage + ContactPoint areaServed + BreadcrumbList
  const contactLd = extractJsonLd(renderCommercialRouteHtml(CONTACT_PAGE.path)!);
  assert.ok(contactLd['@graph'].some((item) => item['@type'] === 'ContactPage'));
  assert.ok(contactLd['@graph'].some((item) => item['@type'] === 'BreadcrumbList'));
  const contactOrg = contactLd['@graph'].find((item) => item['@type'] === 'Organization');
  assert.ok(contactOrg && Array.isArray(contactOrg.contactPoint));
  assert.deepEqual((contactOrg.contactPoint as Array<Record<string, unknown>>)[0].areaServed, [
    { '@type': 'Country', name: SERVICE_AREA.countryName },
    SERVICE_AREA.internationalRemoteLabel,
  ]);

  // Each service page includes Service + provider + accurate delivery-mode areaServed + BreadcrumbList
  const kenyaCountry = { '@type': 'Country', name: SERVICE_AREA.countryName };
  const expectedAreaByPath: Record<string, unknown> = {
    '/services/web-development': [kenyaCountry, SERVICE_AREA.internationalRemoteLabel],
    '/services/graphic-design': [kenyaCountry, SERVICE_AREA.internationalRemoteLabel],
    '/services/computer-repair': [kenyaCountry, SERVICE_AREA.internationalRemoteSupportLabel],
    '/services/cctv-installation': kenyaCountry,
    '/services/access-control': kenyaCountry,
  };
  for (const svc of SERVICE_PAGES) {
    const svcLd = extractJsonLd(renderCommercialRouteHtml(svc.path)!);
    const serviceNode = svcLd['@graph'].find((item) => item['@type'] === 'Service');
    const orgNode = svcLd['@graph'].find((item) => item['@type'] === 'Organization');
    assert.ok(serviceNode, `Missing Service JSON-LD on ${svc.path}`);
    assert.ok(orgNode);
    assert.deepEqual(serviceNode.provider, { '@id': orgNode['@id'] });
    assert.deepEqual(serviceNode.areaServed, expectedAreaByPath[svc.path]);
    assert.ok(svcLd['@graph'].some((item) => item['@type'] === 'BreadcrumbList'));
  }
});

test('internal linking connects JEYCYN OS, /about, /contact, and all five services cleanly', () => {
  const indexHtml = readText('index.html');
  const startMenu = readText('src/components/os/StartMenu.tsx');
  const mobileShell = readText('src/components/mobile/MobileOSShell.tsx');
  const aboutHtml = renderCommercialRouteHtml('/about')!;
  const contactHtml = renderCommercialRouteHtml('/contact')!;

  for (const p of ['/about', '/contact', ...SERVICE_PATHS]) {
    assert.ok(indexHtml.includes(`href="${p}"`), `index.html missing link to ${p}`);
    assert.ok(startMenu.includes(`href="${p}"`), `StartMenu missing link to ${p}`);
    assert.ok(mobileShell.includes(`href="${p}"`), `MobileOSShell missing link to ${p}`);
    assert.ok(aboutHtml.includes(`href="${p}"`) || p === '/about', `/about missing link to ${p}`);
  }

  // Every service page links back to /, /about, /contact, and at least one related service
  for (const svc of SERVICE_PAGES) {
    const html = renderCommercialRouteHtml(svc.path)!;
    assert.ok(html.includes('href="/"'), `${svc.path} missing link back to /`);
    assert.ok(html.includes('href="/about"'), `${svc.path} missing link to /about`);
    assert.ok(html.includes('href="/contact'), `${svc.path} missing link to /contact`);
    assert.ok(svc.relatedServices.length >= 1);
    for (const rel of svc.relatedServices) {
      assert.ok(html.includes(`href="${rel.href}"`), `${svc.path} missing related link to ${rel.href}`);
    }
  }

  assert.ok(contactHtml.includes('jeffjeycyn@gmail.com'));
  assert.match(contactHtml, /Information Not Yet Supplied/);
  assert.match(contactHtml, /Telephone and WhatsApp numbers/);
  assert.match(contactHtml, /Physical street or office address/);
  assert.match(contactHtml, /Fixed opening hours/);
  assert.ok(contactHtml.includes('src="/contact-form.js"'));
});

test('contact-form.js preserves /api/contact contract and security safeguards', () => {
  const script = readText('public/contact-form.js');
  assert.match(script, /fetch\('\/api\/contact'/);
  assert.match(script, /formLoadedAtMs/);
  assert.match(script, /idempotencyKey/);
  assert.match(script, /website/);
  assert.match(script, /BACKEND_UNCONFIGURED/);
  assert.match(script, /RATE_LIMITED/);
});

test('vercel.json, server.ts, and sitemap.xml cover all commercial routes and preserve /review and /admin exclusions', () => {
  const vercelConfig = JSON.parse(readText('vercel.json')) as {
    rewrites: Array<{ source: string; destination: string }>;
  };
  const catchAll = vercelConfig.rewrites.find((r) => r.source === '/(.*)' || r.source === '/*');
  assert.equal(catchAll, undefined);

  for (const p of ['/about', '/contact', ...SERVICE_PATHS]) {
    const expectedDest = `${p}/index.html`;
    assert.ok(
      vercelConfig.rewrites.some((r) => r.source === p && r.destination === expectedDest),
      `vercel.json missing rewrite for ${p}`
    );
    assert.ok(
      vercelConfig.rewrites.some((r) => r.source === `${p}/` && r.destination === expectedDest),
      `vercel.json missing trailing-slash rewrite for ${p}/`
    );
  }

  const serverSource = readText('server.ts');
  assert.match(serverSource, /renderCommercialRouteHtml/);
  assert.match(serverSource, /SERVICE_PATHS/);

  const sitemap = readText('public/sitemap.xml');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(
    locs,
    INDEXABLE_PUBLIC_PATHS.map((p) => buildCanonicalUrl(p))
  );
  assert.equal(locs.some((u) => u.includes('/review') || u.includes('/admin') || u.includes('/api')), false);
});

test('commercial pages avoid invented prices, phone numbers, guarantees, and legal registration claims', () => {
  for (const page of getAllCommercialPagesHtml(CANONICAL_SITE_ORIGIN)) {
    assert.doesNotMatch(page.html, /\+\d{2,3}\s?\d{3}/);
    assert.doesNotMatch(page.html, /KSh\s?\d|\$\d{2,}/i);
    assert.doesNotMatch(page.html, /Ltd\.|Limited|P\.O\. Box/i);
  }
});

test('service-area copy stays truthful across homepage, About, Contact, and all five services', () => {
  const indexHtml = readText('index.html');
  assert.match(indexHtml, /across Kenya/);
  assert.match(indexHtml, /remote/i);
  assert.doesNotMatch(indexHtml, /Eldoret/i);

  const pages = getAllCommercialPagesHtml(CANONICAL_SITE_ORIGIN);
  for (const page of pages) {
    assert.match(page.html, /Kenya/, `Expected Kenya wording on ${page.path}`);
    assert.doesNotMatch(page.html, /Eldoret/i, `Unverified Eldoret reference on ${page.path}`);
    assert.doesNotMatch(page.html, /branch offices throughout|offices across Kenya|offices worldwide/i);
  }

  const aboutHtml = renderCommercialRouteHtml('/about')!;
  assert.match(aboutHtml, /Service Area &amp; Delivery Model/);
  assert.match(aboutHtml, /does not operate branch offices or nationwide installation teams/);

  const contactHtml = renderCommercialRouteHtml('/contact')!;
  assert.match(contactHtml, /Service area/);
  assert.match(contactHtml, /general town or area in Kenya/);

  for (const onSitePath of ['/services/cctv-installation', '/services/access-control'] as const) {
    const html = renderCommercialRouteHtml(onSitePath)!;
    assert.match(html, /in Kenya only/);
    assert.match(html, /does not operate branch offices or nationwide installation teams/);
  }
  for (const remotePath of ['/services/web-development', '/services/graphic-design'] as const) {
    const html = renderCommercialRouteHtml(remotePath)!;
    assert.match(html, /Available across Kenya and remotely for international clients\./);
  }
  const repairHtml = renderCommercialRouteHtml('/services/computer-repair')!;
  assert.match(repairHtml, /remote software troubleshooting offered internationally where practical/);
});
