import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

function readPngDimensions(relPath: string): { width: number; height: number } {
  const buf = fs.readFileSync(path.join(rootDir, relPath));
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${relPath} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('site.webmanifest meets standalone PWA metadata and icon dimension requirements', () => {
  const manifest = JSON.parse(readText('public/site.webmanifest')) as {
    id: string;
    name: string;
    short_name: string;
    description: string;
    start_url: string;
    scope: string;
    display: string;
    background_color: string;
    theme_color: string;
    icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  };

  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.short_name.length > 0 && manifest.short_name.length <= 12);
  assert.match(manifest.theme_color, /^#[0-9A-Fa-f]{6}$/);
  assert.match(manifest.background_color, /^#[0-9A-Fa-f]{6}$/);

  const icon192 = manifest.icons.find((i) => i.sizes === '192x192' && i.type === 'image/png');
  const icon512 = manifest.icons.find((i) => i.sizes === '512x512' && i.type === 'image/png');
  assert.ok(icon192, 'Expected 192x192 PNG icon');
  assert.ok(icon512, 'Expected 512x512 PNG icon');

  assert.deepEqual(readPngDimensions('public/icon-192.png'), { width: 192, height: 192 });
  assert.deepEqual(readPngDimensions('public/icon-512.png'), { width: 512, height: 512 });
  assert.deepEqual(readPngDimensions('public/apple-touch-icon.png'), { width: 180, height: 180 });

  for (const icon of manifest.icons) {
    assert.equal(icon.purpose, 'any');
    assert.equal(fs.existsSync(path.join(rootDir, 'public', icon.src.replace(/^\/+/, ''))), true);
  }
});

test('index.html declares standalone mobile/iOS PWA tags and valid apple-touch-icon', () => {
  const html = readText('index.html');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /<meta name="theme-color" content="#2563EB" \/>/);
  assert.match(html, /<meta name="mobile-web-app-capable" content="yes" \/>/);
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes" \/>/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="default" \/>/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="JEYCYN OS" \/>/);
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png" \/>/);
  assert.match(html, /<link rel="manifest" href="\/site\.webmanifest" \/>/);
});

test('vercel.json rewrites /admin for standalone refreshes and disables caching for /admin and /api/*', () => {
  const config = JSON.parse(readText('vercel.json')) as {
    rewrites: Array<{ source: string; destination: string }>;
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };

  assert.ok(config.rewrites.some((r) => r.source === '/admin' && r.destination === '/index.html'));
  assert.ok(config.rewrites.some((r) => r.source === '/admin/(.*)' && r.destination === '/index.html'));

  const hasHeader = (source: string, key: string, value: string) =>
    config.headers.some(
      (entry) =>
        entry.source === source &&
        entry.headers.some((h) => h.key === key && h.value === value)
    );

  for (const route of ['/admin', '/admin/(.*)', '/api/(.*)']) {
    assert.equal(hasHeader(route, 'Cache-Control', 'no-store'), true, `Missing no-store on ${route}`);
    assert.equal(
      hasHeader(route, 'X-Robots-Tag', 'noindex, nofollow, noarchive'),
      true,
      `Missing X-Robots-Tag on ${route}`
    );
  }
});

test('no unnecessary service worker is registered or shipped', () => {
  assert.equal(fs.existsSync(path.join(rootDir, 'public/sw.js')), false);
  const mainSource = readText('src/main.tsx');
  const appSource = readText('src/App.tsx');
  assert.doesNotMatch(mainSource, /serviceWorker/);
  assert.doesNotMatch(appSource, /serviceWorker/);
});

test('Owner Access is discreetly exposed in shared SettingsApp for desktop, mobile, and standalone PWA', () => {
  const settingsSource = readText('src/components/apps/SettingsApp.tsx');
  const contentSource = readText('src/components/apps/AppWindowContent.tsx');
  const mobileSource = readText('src/components/mobile/MobileOSShell.tsx');
  const appSource = readText('src/App.tsx');
  const loginSource = readText('src/components/admin/AdminLoginScreen.tsx');
  const portalSource = readText('src/components/admin/AdminPortal.tsx');

  // Shared SettingsApp rendered on both desktop and mobile
  assert.match(contentSource, /case 'settings':[\s\S]*?<SettingsApp/);
  assert.match(mobileSource, /<AppWindowContent[\s\S]*?activeSettingsTab=\{activeSettingsTab\}/);

  // Discreet Owner Access entry inside About JEYCYN OS tab
  assert.match(settingsSource, /activeSettingsTab === 'about'/);
  assert.match(settingsSource, /href="\/admin"/);
  assert.match(settingsSource, /Owner Access/);
  assert.match(settingsSource, /Private content management/);
  assert.match(settingsSource, /<Lock size=\{14\} \/>/);
  assert.match(settingsSource, /window\.history\.pushState\(\{\}, '', '\/admin'\)/);
  assert.match(settingsSource, /new PopStateEvent\('popstate'\)/);

  // Preserves modifier clicks for standard desktop browsers
  assert.match(settingsSource, /e\.metaKey \|\| e\.ctrlKey \|\| e\.shiftKey \|\| e\.altKey/);

  // App handles /admin navigation, back button popstate, and returning to /
  assert.match(appSource, /window\.addEventListener\('popstate', handlePopState\)/);
  assert.match(appSource, /isAdminPath\(pathname\)/);
  assert.match(appSource, /<AdminPortal onExitToOS=\{navigateToOS\} \/>/);

  // Safe-area padding on AdminLoginScreen for standalone mode
  assert.match(loginSource, /env\(safe-area-inset-top/);
  assert.match(loginSource, /env\(safe-area-inset-bottom/);

  // Existing auth gating remains intact
  assert.match(portalSource, /if \(status !== 'authenticated' \|\| !adminProfile\)/);
});
