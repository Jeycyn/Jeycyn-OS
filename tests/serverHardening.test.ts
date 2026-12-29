import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  isAllowedRequestOrigin,
  normalizeConfiguredAppUrl,
  parseIntEnv,
  resolveSiteOrigin,
  sanitizeHeaderText,
} from '../server/contactApi.ts';

test('parseIntEnv bounds numeric settings and ignores malformed input', () => {
  assert.equal(parseIntEnv('3000', 3000, { min: 1, max: 65535 }), 3000);
  assert.equal(parseIntEnv('0', 3000, { min: 1, max: 65535 }), 3000);
  assert.equal(parseIntEnv('99999', 3000, { min: 1, max: 65535 }), 3000);
  assert.equal(parseIntEnv('abc', 2, { min: 0, max: 10 }), 2);
  assert.equal(parseIntEnv('-1', 1, { min: 0, max: 10 }), 1);
  assert.equal(parseIntEnv('10', 1, { min: 0, max: 10 }), 10);
});

test('normalizeConfiguredAppUrl and resolveSiteOrigin avoid untrusted Host reflection in production', () => {
  assert.equal(normalizeConfiguredAppUrl('https://jeycyn.example.com/'), 'https://jeycyn.example.com');
  assert.equal(normalizeConfiguredAppUrl('https://jeycyn.example.com/subpath'), '');
  assert.equal(normalizeConfiguredAppUrl('javascript:alert(1)'), '');
  assert.equal(normalizeConfiguredAppUrl('https://user:pass@jeycyn.example.com'), '');

  assert.equal(
    resolveSiteOrigin({
      appUrl: 'https://jeycyn.example.com',
      isProduction: true,
      host: 'attacker.example',
      protocol: 'https',
    }),
    'https://jeycyn.example.com'
  );
  assert.equal(
    resolveSiteOrigin({
      appUrl: undefined,
      isProduction: true,
      host: 'attacker.example',
      protocol: 'https',
    }),
    ''
  );
  assert.equal(
    resolveSiteOrigin({
      appUrl: undefined,
      isProduction: false,
      host: 'localhost:3000',
      protocol: 'http',
    }),
    'http://localhost:3000'
  );
});

test('isAllowedRequestOrigin enforces configured origins and same-host fallback', () => {
  assert.equal(
    isAllowedRequestOrigin({
      origin: undefined,
      appUrl: 'https://jeycyn.example.com',
      isProduction: true,
    }),
    true
  );
  assert.equal(
    isAllowedRequestOrigin({
      origin: 'https://jeycyn.example.com',
      appUrl: 'https://jeycyn.example.com',
      isProduction: true,
    }),
    true
  );
  assert.equal(
    isAllowedRequestOrigin({
      origin: 'https://evil.example',
      appUrl: 'https://jeycyn.example.com',
      isProduction: true,
    }),
    false
  );
  assert.equal(
    isAllowedRequestOrigin({
      origin: 'http://jeycyn.example.com',
      requestHost: 'jeycyn.example.com',
      isProduction: true,
    }),
    false
  );
  assert.equal(
    isAllowedRequestOrigin({
      origin: 'https://jeycyn.example.com',
      requestHost: 'jeycyn.example.com',
      isProduction: true,
    }),
    true
  );
});

test('sanitizeHeaderText removes CRLF and ASCII control characters', () => {
  const dirty = 'Hello\r\nBcc: evil@example.com\x00\x07  World';
  assert.equal(sanitizeHeaderText(dirty), 'Hello Bcc: evil@example.com World');
  assert.equal(sanitizeHeaderText('a'.repeat(200), 50).length, 50);
});

test('server.ts exposes minimal /api/health and protects /api/admin/status with Bearer verification', () => {
  const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');

  const healthBlock = serverSource.slice(
    serverSource.indexOf("app.get('/api/health'"),
    serverSource.indexOf("app.get('/api/admin/status'")
  );
  assert.ok(healthBlock.includes('ok: true'));
  assert.ok(healthBlock.includes('timestamp:'));
  assert.equal(healthBlock.includes('serverDbPersistenceConfigured'), false);
  assert.equal(healthBlock.includes('emailRelayConfigured'), false);

  assert.match(serverSource, /verifyOwnerBearerToken/);
  assert.match(serverSource, /isAllowedRequestOrigin/);
  assert.match(serverSource, /app\.use\('\/api'/);
  assert.match(serverSource, /verification\.reason === 'unauthenticated'/);
  assert.match(serverSource, /res\.status\(401\)/);
  assert.match(serverSource, /res\.status\(403\)/);
  assert.match(serverSource, /res\.status\(503\)/);
  assert.match(serverSource, /ownerAuthorizationVerified: true/);
  assert.match(serverSource, /adminUsersVerified: true/);
  assert.equal(serverSource.includes('databaseVerified'), false);
  assert.match(serverSource, /sanitizeServerLogDetail\(err instanceof Error/);
});

test('UI auth, dashboard, and error boundary enforce single-owner accuracy without raw error leaks', () => {
  const authSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/cms/admin/AdminAuthContext.tsx'),
    'utf8'
  );
  assert.doesNotMatch(authSource, /super_admin/);
  assert.match(authSource, /\.eq\('role', 'owner'\)/);
  assert.match(authSource, /rows\.length !== 1/);

  const dashboardSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/panels/AdminDashboardPanel.tsx'),
    'utf8'
  );
  assert.equal(dashboardSource.includes('Connected (RLS Active)'), false);
  assert.equal(dashboardSource.includes('Verified (Owner RLS)'), false);
  assert.match(dashboardSource, /ownerAuthorizationVerified/);
  assert.match(dashboardSource, /adminUsersVerified/);
  assert.match(dashboardSource, /Owner Verified \(admin_users\)/);
  assert.match(dashboardSource, /Authorized Owner/);
  assert.match(dashboardSource, /Advisory/);

  const boundarySource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/os/AppErrorBoundary.tsx'),
    'utf8'
  );
  assert.equal(boundarySource.includes('error.message'), false);
});
