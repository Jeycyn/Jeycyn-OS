import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { CANONICAL_SITE_ORIGIN, INDEXABLE_PUBLIC_PATHS, buildCanonicalUrl } from '../src/config/site.ts';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

test('site config centralises canonical production origin without trailing slash', () => {
  assert.equal(CANONICAL_SITE_ORIGIN, 'https://jeffbyron.vercel.app');
  assert.deepEqual([...INDEXABLE_PUBLIC_PATHS], ['/']);
  assert.equal(buildCanonicalUrl('/'), 'https://jeffbyron.vercel.app/');
  assert.equal(buildCanonicalUrl('admin', 'https://example.com/'), 'https://example.com/admin');
});

test('public/robots.txt allows crawlers to inspect /admin noindex, disallows /api/, and links sitemap', () => {
  const robots = readText('public/robots.txt');
  assert.match(robots, /^User-agent:\s*\*/m);
  assert.match(robots, /^Allow:\s*\/$/m);
  assert.doesNotMatch(robots, /^Disallow:\s*\/admin\/?$/m);
  assert.match(robots, /^Disallow:\s*\/api\/$/m);
  assert.match(robots, /^Sitemap:\s*https:\/\/jeffbyron\.vercel\.app\/sitemap\.xml$/m);
});

test('public/sitemap.xml contains only the verified canonical public URL', () => {
  const sitemap = readText('public/sitemap.xml');
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/);

  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(locs, ['https://jeffbyron.vercel.app/']);
  assert.doesNotMatch(sitemap, /\/admin/);
  assert.doesNotMatch(sitemap, /\/api/);
});

test('index.html has clean non-duplicate metadata, canonical URL, noscript fallback, and valid local assets', () => {
  const html = readText('index.html');
  assert.match(html, /<html lang="en">/);
  assert.equal(html.includes('__SITE_ORIGIN__'), false);
  assert.equal((html.match(/<title>/g) ?? []).length, 1);
  assert.equal((html.match(/<meta\s+name="description"/g) ?? []).length, 1);
  assert.equal((html.match(/<link\s+rel="canonical"/g) ?? []).length, 1);
  assert.equal((html.match(/<meta\s+name="robots"/g) ?? []).length, 1);

  assert.match(html, /<link rel="canonical" href="https:\/\/jeffbyron\.vercel\.app\/" \/>/);
  assert.match(html, /<meta name="robots" content="index, follow" \/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/jeffbyron\.vercel\.app\/" \/>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/jeffbyron\.vercel\.app\/og-image\.png" \/>/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/jeffbyron\.vercel\.app\/og-image\.png" \/>/);
  const noscriptMatch = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
  assert.ok(noscriptMatch, 'Expected <noscript> fallback');
  assert.match(noscriptMatch[1], /JavaScript is required/);
  assert.doesNotMatch(noscriptMatch[1], /mailto:|@/);

  for (const assetPath of [
    'public/favicon.svg',
    'public/apple-touch-icon.png',
    'public/og-image.png',
    'public/site.webmanifest',
  ]) {
    assert.equal(fs.existsSync(path.join(rootDir, assetPath)), true, `Missing asset: ${assetPath}`);
  }
});

test('public/site.webmanifest is valid JSON and all referenced icons exist in public/', () => {
  const manifest = JSON.parse(readText('public/site.webmanifest')) as {
    start_url: string;
    icons: Array<{ src: string; sizes: string; type: string }>;
  };
  assert.equal(manifest.start_url, '/');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('/'));
    const diskPath = path.join(rootDir, 'public', icon.src.replace(/^\/+/, ''));
    assert.equal(fs.existsSync(diskPath), true, `Missing manifest icon: ${icon.src}`);
  }
});

test('public/404.html prevents indexing and avoids canonicalising to homepage', () => {
  const notFound = readText('public/404.html');
  assert.match(notFound, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.doesNotMatch(notFound, /rel="canonical"/);
});

test('vercel.json preserves /admin with noindex headers and avoids catch-all SPA rewrite', () => {
  const config = JSON.parse(readText('vercel.json')) as {
    rewrites: Array<{ source: string; destination: string }>;
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const catchAll = config.rewrites.find((r) => r.source === '/(.*)' || r.source === '/*');
  assert.equal(catchAll, undefined);
  assert.ok(config.rewrites.some((r) => r.source === '/admin' && r.destination === '/index.html'));
  assert.ok(config.rewrites.some((r) => r.source === '/admin/(.*)' && r.destination === '/index.html'));

  const hasHeader = (source: string, key: string, value: string) =>
    config.headers.some(
      (entry) =>
        entry.source === source &&
        entry.headers.some((h) => h.key === key && h.value === value)
    );

  assert.equal(hasHeader('/admin', 'X-Robots-Tag', 'noindex, nofollow, noarchive'), true);
  assert.equal(hasHeader('/admin/(.*)', 'X-Robots-Tag', 'noindex, nofollow, noarchive'), true);
  assert.equal(hasHeader('/api/(.*)', 'X-Robots-Tag', 'noindex, nofollow, noarchive'), true);
  assert.equal(hasHeader('/robots.txt', 'Content-Type', 'text/plain; charset=utf-8'), true);
  assert.equal(hasHeader('/sitemap.xml', 'Content-Type', 'application/xml; charset=utf-8'), true);
});

test('server.ts serves SEO files explicitly, applies admin noindex, redirects /index.html, and returns 404 on unknown routes', () => {
  const serverSource = readText('server.ts');
  assert.match(serverSource, /serveExplicitTextAsset\('\/robots\.txt', 'robots\.txt', 'text\/plain; charset=utf-8'\)/);
  assert.match(serverSource, /serveExplicitTextAsset\('\/sitemap\.xml', 'sitemap\.xml', 'application\/xml; charset=utf-8'\)/);
  assert.match(serverSource, /app\.get\('\/index\.html'/);
  assert.match(serverSource, /res\.redirect\(301, '\/'\)/);
  assert.match(serverSource, /app\.get\(\['\/admin', '\/admin\/\*'\]/);
  assert.match(serverSource, /X-Robots-Tag', 'noindex, nofollow, noarchive'/);
  assert.match(serverSource, /res\.status\(404\)/);
  assert.doesNotMatch(serverSource, /app\.get\('\*'/);
});
