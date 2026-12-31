import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { applySeoHtml } from '../src/config/routeHtml.ts';
import {
  CANONICAL_SITE_ORIGIN,
  INDEXABLE_PUBLIC_PATHS,
  SITE_METADATA,
  buildCanonicalUrl,
} from '../src/config/site.ts';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

test('site config centralises canonical production origin without trailing slash or unused socialDescription', () => {
  assert.equal(CANONICAL_SITE_ORIGIN, 'https://jeffbyron.vercel.app');
  assert.deepEqual([...INDEXABLE_PUBLIC_PATHS], [
    '/',
    '/about',
    '/contact',
    '/services/web-development',
    '/services/computer-repair',
    '/services/cctv-installation',
    '/services/access-control',
    '/services/graphic-design',
  ]);
  assert.equal(buildCanonicalUrl('/'), 'https://jeffbyron.vercel.app/');
  assert.equal(buildCanonicalUrl('admin', 'https://example.com/'), 'https://example.com/admin');
  assert.equal('socialDescription' in SITE_METADATA, false);
  assert.match(SITE_METADATA.title, /Jeycyn Solutions/);
  assert.match(SITE_METADATA.title, /Jeffbyron Onyango/);
  assert.match(SITE_METADATA.reviewTitle, /Share a Client Review/);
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
  assert.deepEqual(
    locs,
    INDEXABLE_PUBLIC_PATHS.map((p) => buildCanonicalUrl(p))
  );
  assert.doesNotMatch(sitemap, /\/admin/);
  assert.doesNotMatch(sitemap, /\/review/);
  assert.doesNotMatch(sitemap, /\/api/);
});

test('index.html has clean non-duplicate metadata, crawlable initial HTML fallback, noscript fallback, and valid local assets', () => {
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

  const rootFallbackMatch = html.match(
    /<!--APP_ROOT_FALLBACK_START-->([\s\S]*?)<!--APP_ROOT_FALLBACK_END-->/
  );
  assert.ok(rootFallbackMatch, 'Expected crawlable pre-hydration HTML inside #root');
  const rootFallback = rootFallbackMatch[1];
  assert.match(rootFallback, /<h1[^>]*>Jeycyn Solutions — Jeffbyron Onyango<\/h1>/);
  assert.match(rootFallback, /JEYCYN OS/);
  assert.match(rootFallback, /Software Lab/);
  assert.match(rootFallback, /Cloud Studio/);
  assert.match(rootFallback, /AI Lab/);
  assert.match(rootFallback, /Robotics Lab/);
  assert.match(rootFallback, /Security Centre/);
  assert.doesNotMatch(rootFallback, /mailto:|@/);

  for (const assetPath of [
    'public/favicon.svg',
    'public/apple-touch-icon.png',
    'public/og-image.png',
    'public/site.webmanifest',
  ]) {
    assert.equal(fs.existsSync(path.join(rootDir, assetPath)), true, `Missing asset: ${assetPath}`);
  }
});

test('applySeoHtml produces consistent raw HTML metadata for /, /review, /admin, and preview origins', () => {
  const baseHtml = readText('index.html');

  const homeHtml = applySeoHtml(baseHtml, { route: 'home' });
  assert.match(homeHtml, /<meta name="robots" content="index, follow" \/>/);
  assert.match(homeHtml, /<link rel="canonical" href="https:\/\/jeffbyron\.vercel\.app\/" \/>/);

  const previewHomeHtml = applySeoHtml(baseHtml, {
    route: 'home',
    siteOrigin: 'https://preview.example.com/',
  });
  assert.match(previewHomeHtml, /<link rel="canonical" href="https:\/\/preview\.example\.com\/" \/>/);
  assert.match(previewHomeHtml, /<meta property="og:url" content="https:\/\/preview\.example\.com\/" \/>/);

  const reviewHtml = applySeoHtml(baseHtml, { route: 'review' });
  assert.match(reviewHtml, new RegExp(`<title>${SITE_METADATA.reviewTitle.replace(/[|]/g, '\\|')}</title>`));
  assert.match(reviewHtml, /<meta name="robots" content="noindex, follow" \/>/);
  assert.doesNotMatch(reviewHtml, /rel="canonical"/);
  assert.doesNotMatch(reviewHtml, /property="og:url"/);
  assert.doesNotMatch(reviewHtml, /application\/ld\+json/);
  assert.match(reviewHtml, /<h1[^>]*>Share a Client Review<\/h1>/);
  assert.match(reviewHtml, /Jeycyn Solutions/);
  assert.match(reviewHtml, /href="\/"/);

  const adminHtml = applySeoHtml(baseHtml, { route: 'admin' });
  assert.match(adminHtml, /<meta name="robots" content="noindex, nofollow, noarchive" \/>/);
  assert.doesNotMatch(adminHtml, /rel="canonical"/);
  assert.doesNotMatch(adminHtml, /property="og:url"/);
  assert.doesNotMatch(adminHtml, /application\/ld\+json/);
  assert.match(adminHtml, /Admin CMS — JEYCYN OS/);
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

test('vercel.json sets redirects, security headers, safe CSP, /review noindex, follow, /admin noindex, and avoids catch-all rewrite', () => {
  const config = JSON.parse(readText('vercel.json')) as {
    redirects?: Array<{ source: string; destination: string; permanent?: boolean }>;
    rewrites: Array<{ source: string; destination: string }>;
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const catchAll = config.rewrites.find((r) => r.source === '/(.*)' || r.source === '/*');
  assert.equal(catchAll, undefined);
  assert.ok(
    (config.redirects ?? []).some(
      (r) => r.source === '/index.html' && r.destination === '/' && r.permanent === true
    )
  );
  assert.ok(config.rewrites.some((r) => r.source === '/review' && r.destination === '/review/index.html'));
  assert.ok(config.rewrites.some((r) => r.source === '/review/' && r.destination === '/review/index.html'));
  assert.ok(config.rewrites.some((r) => r.source === '/admin' && r.destination === '/index.html'));
  assert.ok(config.rewrites.some((r) => r.source === '/admin/(.*)' && r.destination === '/index.html'));

  const getHeader = (source: string, key: string) =>
    config.headers
      .find((entry) => entry.source === source)
      ?.headers.find((h) => h.key === key)?.value;

  assert.equal(getHeader('/(.*)', 'X-Content-Type-Options'), 'nosniff');
  assert.equal(getHeader('/(.*)', 'Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(getHeader('/(.*)', 'Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');
  assert.equal(getHeader('/(.*)', 'Cross-Origin-Opener-Policy'), 'same-origin');
  assert.equal(getHeader('/(.*)', 'Strict-Transport-Security'), 'max-age=31536000; includeSubDomains');
  const csp = getHeader('/(.*)', 'Content-Security-Policy') ?? '';
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /https:\/\/\*\.supabase\.co/);
  assert.match(csp, /wss:\/\/\*\.supabase\.co/);
  assert.match(csp, /https:\/\/fonts\.googleapis\.com/);
  assert.match(csp, /https:\/\/fonts\.gstatic\.com/);
  assert.match(csp, /img-src 'self' data: blob: https:/);
  assert.equal(getHeader('/(.*)', 'X-Robots-Tag'), undefined);

  assert.equal(getHeader('/review', 'X-Robots-Tag'), 'noindex, follow');
  assert.equal(getHeader('/review/', 'X-Robots-Tag'), 'noindex, follow');
  assert.equal(getHeader('/review/index.html', 'X-Robots-Tag'), 'noindex, follow');
  assert.equal(getHeader('/404.html', 'X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(getHeader('/admin', 'X-Robots-Tag'), 'noindex, nofollow, noarchive');
  assert.equal(getHeader('/admin/(.*)', 'X-Robots-Tag'), 'noindex, nofollow, noarchive');
  assert.equal(getHeader('/api/(.*)', 'X-Robots-Tag'), 'noindex, nofollow, noarchive');
  assert.equal(getHeader('/robots.txt', 'Content-Type'), 'text/plain; charset=utf-8');
  assert.equal(getHeader('/sitemap.xml', 'Content-Type'), 'application/xml; charset=utf-8');
  assert.equal(getHeader('/site.webmanifest', 'Content-Type'), 'application/manifest+json; charset=utf-8');
});

test('server.ts uses shared routeHtml helper without __SITE_ORIGIN__, applies /review and /admin X-Robots-Tag, redirects /index.html, and returns 404', () => {
  const serverSource = readText('server.ts');
  assert.match(serverSource, /from '\.\/src\/config\/routeHtml\.ts'/);
  assert.equal(serverSource.includes('__SITE_ORIGIN__'), false);
  assert.match(serverSource, /serveExplicitTextAsset\('\/robots\.txt', 'robots\.txt', 'text\/plain; charset=utf-8'\)/);
  assert.match(serverSource, /serveExplicitTextAsset\('\/sitemap\.xml', 'sitemap\.xml', 'application\/xml; charset=utf-8'\)/);
  assert.match(serverSource, /app\.get\('\/index\.html'/);
  assert.match(serverSource, /res\.redirect\(301, '\/'\)/);
  assert.match(serverSource, /app\.get\(\['\/review', '\/review\/'\]/);
  assert.match(serverSource, /X-Robots-Tag', 'noindex, follow'/);
  assert.match(serverSource, /app\.get\(\['\/admin', '\/admin\/\*'\]/);
  assert.match(serverSource, /X-Robots-Tag', 'noindex, nofollow, noarchive'/);
  assert.match(serverSource, /res\.status\(404\)/);
  assert.doesNotMatch(serverSource, /app\.get\('\*'/);
});

test('App mounts OS content immediately under BootScreen overlay and aligns /review robots directive', () => {
  const appSource = readText('src/App.tsx');
  assert.doesNotMatch(appSource, /\{bootComplete && isMobileViewport &&/);
  assert.doesNotMatch(appSource, /\{bootComplete && !isMobileViewport &&/);
  assert.match(appSource, /inert=\{!bootComplete\}/);
  assert.match(appSource, /'noindex, follow'/);
});

test('public components import pure urlSanitizers instead of Zod validation module', () => {
  const publicDirs = [
    'src/components/os',
    'src/components/mobile',
    'src/components/assistant',
    'src/components/apps',
  ];
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(rootDir, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(rel);
      } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        const content = readText(rel);
        if (/from ['"][^'"]*cms\/validation['"]/.test(content)) {
          offenders.push(rel);
        }
      }
    }
  };
  publicDirs.forEach(walk);
  assert.deepEqual(offenders, []);
});
