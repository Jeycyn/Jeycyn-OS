import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  extractBearerToken,
  handleContactEnquirySubmission,
  SlidingWindowRateLimiter,
} from '../server/contactApi.ts';
import {
  executeAuditInsert,
  executeMediaDeletion,
  resetAuditTriggerDetection,
} from '../src/cms/admin/adminReliability.ts';
import { findAssetReferences } from '../src/cms/mediaSecurity.ts';
import type { PortfolioContentSnapshot } from '../src/cms/schema.ts';

test('SlidingWindowRateLimiter enforces limit, expires old entries, and blocks repeat email floods', async () => {
  const limiter = new SlidingWindowRateLimiter({ maxRequests: 2, windowMs: 10_000 });
  assert.equal(limiter.check('ip-1', 1000).allowed, true);
  assert.equal(limiter.check('ip-1', 2000).allowed, true);
  const blocked = limiter.check('ip-1', 3000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // After window elapses, requests are allowed again
  assert.equal(limiter.check('ip-1', 12_000).allowed, true);

  // Cross-IP abuse protection: rotating attacker IPs hitting victim's email must NOT lock out
  // the victim from a legitimate IP under the composite IP+email limiter, while same-IP floods block.
  const ipLimiter = new SlidingWindowRateLimiter({ maxRequests: 10, windowMs: 60_000 });
  const emailLimiter = new SlidingWindowRateLimiter({ maxRequests: 1, windowMs: 60_000 });
  const baseBody = {
    senderName: 'Ada Lovelace',
    senderEmail: 'Ada@Example.com',
    topic: 'General',
    message: 'Checking dual IP and email rate limiting enforcement cleanly.',
    website: '',
    formLoadedAtMs: 1_000_000,
  };

  const first = await handleContactEnquirySubmission({
    body: baseBody,
    ip: '203.0.113.1',
    nowMs: 1_005_000,
    rateLimiter: ipLimiter,
    emailRateLimiter: emailLimiter,
    persistFn: async () => ({ configured: true, persisted: true, enquiryId: 'e1' }),
    emailFn: async () => ({ configured: false, sent: false }),
  });
  assert.equal(first.httpStatus, 201);

  // Same IP + same email is immediately blocked by composite limiter
  const sameIpFlood = await handleContactEnquirySubmission({
    body: { ...baseBody, senderEmail: 'ada@example.com' },
    ip: '203.0.113.1',
    nowMs: 1_006_000,
    rateLimiter: ipLimiter,
    emailRateLimiter: emailLimiter,
    persistFn: async () => ({ configured: true, persisted: true, enquiryId: 'e-blocked' }),
    emailFn: async () => ({ configured: false, sent: false }),
  });
  assert.equal(sameIpFlood.httpStatus, 429);
  assert.equal(sameIpFlood.body.code, 'RATE_LIMITED');

  // Different legitimate IP with the same email is NOT locked out
  const differentIp = await handleContactEnquirySubmission({
    body: { ...baseBody, senderEmail: 'ada@example.com' },
    ip: '203.0.113.2',
    nowMs: 1_007_000,
    rateLimiter: ipLimiter,
    emailRateLimiter: emailLimiter,
    persistFn: async () => ({ configured: true, persisted: true, enquiryId: 'e2' }),
    emailFn: async () => ({ configured: false, sent: false }),
  });
  assert.equal(differentIp.httpStatus, 201);
});

test('extractBearerToken parses valid Bearer tokens and rejects malformed headers', () => {
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken('bearer abc.def.ghi'), null);
  assert.equal(extractBearerToken('Basic dXNlcjpwYXNz'), null);
  assert.equal(extractBearerToken('Bearer bad token with spaces'), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('findAssetReferences detects links across profile, projects, documentation, and community', () => {
  const ts = '2026-01-01T00:00:00.000Z';
  const snapshot: PortfolioContentSnapshot = {
    profile: {
      id: 'p1',
      fullName: 'Owner',
      alias: 'Jeycyn',
      headline: 'Engineer',
      philosophy: 'Simple',
      summary: 'Summary long enough.',
      avatarAssetId: 'a-avatar',
      professionalLinks: [],
      mediaAssetIds: [],
      updatedAt: ts,
    },
    specialties: [],
    projects: [
      {
        id: 'proj-1',
        slug: 'proj-1',
        title: 'Demo',
        summary: 'Demo project summary.',
        specialtyId: 's1',
        appId: 'projects',
        kind: 'project',
        status: 'published',
        featured: false,
        coverAssetId: 'a-shared',
        galleryAssetIds: [],
        technologies: [],
        updatedAt: ts,
      },
    ],
    projectDocumentation: [
      {
        id: 'doc-1',
        projectId: 'proj-1',
        overview: '',
        objectives: [],
        technologies: [],
        architectureNotes: '',
        mediaAssetIds: ['a-shared'],
        sections: [],
        updatedAt: ts,
      },
    ],
    mediaAssets: {},
    experience: [],
    achievements: [],
    communityActivities: [
      {
        id: 'com-1',
        activityType: 'talk',
        title: 'Talk',
        dateLabel: '2026',
        summary: 'Summary text.',
        mediaAssetIds: ['a-shared'],
        published: true,
        updatedAt: ts,
      },
    ],
    contactInformation: {
      id: 'c1',
      primaryEmail: 'owner@example.com',
      inquiryTopics: ['General'],
      availabilityNote: 'Open',
      channels: [],
      updatedAt: ts,
    },
    desktopApps: [],
  };

  const avatarRefs = findAssetReferences('a-avatar', snapshot);
  assert.equal(avatarRefs.inUse, true);
  assert.deepEqual(avatarRefs.references, ['Profile Avatar']);

  const sharedRefs = findAssetReferences('a-shared', snapshot);
  assert.equal(sharedRefs.references.length, 3);
  assert.equal(findAssetReferences('a-unused', snapshot).inUse, false);
});

test('migration 0005 enforces strict single-owner order, active unique index, media URL parity, and created_at lock', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0005_single_owner_security_hardening.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  assert.match(sql, /SET search_path = public/);
  assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.is_cms_admin\(\) FROM anon;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.is_cms_admin\(\) TO authenticated, service_role;/);

  // Verify safe role migration order in executable SQL (not header comments):
  // drop old constraint -> update rows -> add CHECK (role = 'owner') -> unique index -> is_cms_admin()
  const execSql = sql.slice(sql.indexOf('DO $$'));
  const dropIdx = execSql.indexOf('DROP CONSTRAINT admin_users_role_check;');
  const updateIdx = execSql.indexOf("SET role = 'owner'");
  const addCheckIdx = execSql.indexOf("CHECK (role = 'owner')");
  const uniqueIdx = execSql.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_single_active_owner');
  const isAdminFnIdx = execSql.indexOf('CREATE OR REPLACE FUNCTION public.is_cms_admin()');
  assert.ok(
    dropIdx > 0 &&
      updateIdx > dropIdx &&
      addCheckIdx > updateIdx &&
      uniqueIdx > addCheckIdx &&
      isAdminFnIdx > uniqueIdx
  );
  // Unique index must NOT be commented out
  assert.match(sql, /^CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_single_active_owner/m);
  // Pre-flight #1 documents legacy roles before migration (does not require 'owner' beforehand)
  assert.match(sql, /legacy 'admin'\/'super_admin'[\s\S]*EXPECTED here before migration 0005/);
  // Pre-check handles >1 active (abort), unexpected roles (abort), and 0 active (NOTICE, no auto-create)
  assert.match(sql, /IF active_count > 1 THEN[\s\S]*RAISE EXCEPTION/);
  assert.match(sql, /unexpected_role_count[\s\S]*RAISE EXCEPTION/);
  assert.match(sql, /IF active_count = 0 THEN[\s\S]*RAISE NOTICE/);
  // Recovery transaction documented
  assert.match(sql, /UPDATE public\.admin_users SET active = false WHERE active = true;/);

  // Audit hardening: server-controlled timestamp + privilege revocation
  assert.match(sql, /NEW\.created_at := now\(\);/);
  assert.match(sql, /enforce_audit_log_actor/);
  assert.match(sql, /DROP POLICY IF EXISTS "admin_all_audit_log" ON public\.cms_audit_log;/);
  assert.match(sql, /CREATE POLICY "admin_insert_audit_log"/);
  assert.match(sql, /REVOKE UPDATE, DELETE, TRUNCATE ON public\.cms_audit_log FROM PUBLIC, anon, authenticated;/);
  assert.doesNotMatch(sql, /FOR UPDATE[\s\S]{0,80}cms_audit_log/);
  assert.doesNotMatch(sql, /FOR DELETE[\s\S]{0,80}cms_audit_log/);

  // Tightened media constraints + JSONB URL helper + exact pre-flight parity
  const publicUrlRegex = "'^(https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]]*)?|/[^/[:space:]][^[:space:]]*)$'";
  const privateUrlRegex = "'^private://portfolio-private/[^[:space:]]+$'";
  assert.ok(sql.includes(`visibility = 'public'  AND url !~* ${publicUrlRegex}`));
  assert.ok(sql.includes(`visibility = 'public' AND url ~* ${publicUrlRegex}`));
  assert.ok(sql.includes(`visibility = 'private' AND url !~* ${privateUrlRegex}`));
  assert.ok(sql.includes(`visibility = 'private' AND url ~* ${privateUrlRegex}`));
  assert.ok(sql.includes('chk_cms_media_visibility_bucket_path'));
  assert.ok(sql.includes('chk_cms_media_url_visibility_scheme'));
  assert.ok(sql.includes('storage_bucket IS NULL AND storage_path IS NULL'));
  assert.ok(sql.includes('jsonb_array_urls_are_safe'));
  assert.ok(sql.includes('chk_cms_docs_jsonb_urls_safe'));
  assert.ok(sql.includes('chk_cms_profile_links_urls_safe'));
  assert.ok(sql.includes('chk_cms_contact_channels_urls_safe'));
  assert.ok(sql.includes('chk_cms_projects_urls_scheme'));
  assert.ok(sql.includes('chk_cms_docs_urls_scheme'));
  assert.ok(sql.includes('chk_cms_achievements_url_scheme'));
  assert.ok(sql.includes('chk_cms_community_url_scheme'));
  assert.match(sql, /chk_cms_contact_email_format/);
  assert.match(sql, /chk_cms_enquiries_email_format/);
  assert.match(sql, /chk_cms_enquiries_spam_score_range/);

  // is_cms_admin() and admin_users_self_select enforce role = 'owner'
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.is_cms_admin\(\)[\s\S]*AND role = 'owner'/);
  assert.match(sql, /CREATE POLICY "admin_users_self_select"[\s\S]*role = 'owner'/);

  // jsonb_array_urls_are_safe strictly rejects NULL / non-array / non-object elements
  assert.match(sql, /IF arr IS NULL OR jsonb_typeof\(arr\) <> 'array' THEN\s+RETURN false;/);
  assert.match(sql, /IF jsonb_typeof\(elem\) <> 'object' THEN\s+RETURN false;/);

  // Bidirectional atomic DB-level media lock across cms_media_assets and all 4 reference tables
  const lockMatches = execSql.match(/PERFORM pg_advisory_xact_lock\(hashtext\('cms_media_ref_guard'\)\);/g) ?? [];
  assert.equal(lockMatches.length, 2);
  assert.match(sql, /CREATE TRIGGER trg_guard_cms_media_delete\s+BEFORE DELETE OR UPDATE OF url, storage_path ON public\.cms_media_assets/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.guard_cms_media_references\(\)/);
  assert.match(sql, /CREATE TRIGGER trg_guard_media_refs_profile\s+BEFORE INSERT OR UPDATE ON public\.cms_profile/);
  assert.match(sql, /CREATE TRIGGER trg_guard_media_refs_projects\s+BEFORE INSERT OR UPDATE ON public\.cms_projects/);
  assert.match(sql, /CREATE TRIGGER trg_guard_media_refs_docs\s+BEFORE INSERT OR UPDATE ON public\.cms_project_documentation/);
  assert.match(sql, /CREATE TRIGGER trg_guard_media_refs_community\s+BEFORE INSERT OR UPDATE ON public\.cms_community_activities/);
  assert.match(sql, /position\(OLD\.storage_path in coalesce\(diag ->> 'url', ''\)\) > 0/);
});

test('migration 0006 creates DB-triggered audit events, extracts admin_users user_id, and revokes client INSERT/UPDATE/DELETE', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/0006_db_triggered_audit_log.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.record_cms_audit_event\(\)/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path = public/);
  assert.match(sql, /nullif\(row_data ->> 'user_id', ''\)/);
  assert.match(sql, /DROP POLICY IF EXISTS "admin_insert_audit_log" ON public\.cms_audit_log;/);
  assert.match(sql, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.cms_audit_log FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT SELECT ON public\.cms_audit_log TO authenticated;/);
  assert.match(sql, /'admin_users'/);
  assert.match(sql, /'cms_contact_enquiries'/);
});

test('executeAuditInsert reports Supabase errors, gracefully skips 42501, and caches DB-trigger mode', async () => {
  resetAuditTriggerDetection();
  const logs: Array<{ level: string; event: string }> = [];

  const failed = await executeAuditInsert({
    collection: 'projects',
    action: 'upsert',
    insertFn: async () => ({ error: { code: '23505', message: 'duplicate key' } }),
    onLog: (level, _scope, event) => logs.push({ level, event }),
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.skippedByDbTrigger, undefined);
  assert.deepEqual(logs, [{ level: 'warn', event: 'audit_log_insert_failed' }]);

  const triggerOwned = await executeAuditInsert({
    collection: 'projects',
    action: 'upsert',
    insertFn: async () => ({ error: { code: '42501', message: 'permission denied' } }),
    onLog: (level, _scope, event) => logs.push({ level, event }),
  });
  assert.equal(triggerOwned.ok, false);
  assert.equal(triggerOwned.skippedByDbTrigger, true);
  assert.deepEqual(logs[1], {
    level: 'info',
    event: 'client_audit_insert_disabled_by_db_triggers',
  });

  // Subsequent call must short-circuit without calling insertFn again
  let insertCalled = false;
  const cachedSkip = await executeAuditInsert({
    collection: 'projects',
    action: 'upsert',
    insertFn: async () => {
      insertCalled = true;
      return { error: null };
    },
  });
  assert.equal(insertCalled, false);
  assert.equal(cachedSkip.skippedByDbTrigger, true);
  resetAuditTriggerDetection();
});

test('executeMediaDeletion blocks stale refs, aborts before storage on DB error, handles missing objects, and surfaces cleanup warnings', async () => {
  const asset = {
    id: 'asset-1',
    title: 'Diagram',
    storageBucket: 'portfolio-media' as const,
    storagePath: 'library/2026/01/uuid-diagram.png',
  };

  // 1. Live reference check blocks delete even if caller snapshot was stale
  let storageCalled = false;
  let dbCalled = false;
  await assert.rejects(
    () =>
      executeMediaDeletion({
        asset,
        checkReferences: async () => ({ inUse: true, references: ['Documentation Diagram (proj-1)'] }),
        deleteDbRow: async () => {
          dbCalled = true;
          return { error: null };
        },
        removeStorageObject: async () => {
          storageCalled = true;
          return { removedCount: 1, error: null };
        },
      }),
    /Documentation Diagram/
  );
  assert.equal(dbCalled, false);
  assert.equal(storageCalled, false);

  // 2. DB error leaves storage untouched
  await assert.rejects(
    () =>
      executeMediaDeletion({
        asset,
        checkReferences: async () => ({ inUse: false, references: [] }),
        deleteDbRow: async () => ({ error: { message: 'FK violation' } }),
        removeStorageObject: async () => {
          storageCalled = true;
          return { removedCount: 1, error: null };
        },
      }),
    /FK violation/
  );
  assert.equal(storageCalled, false);

  // 3. Already-missing storage object is handled cleanly without warning
  const missing = await executeMediaDeletion({
    asset,
    checkReferences: async () => ({ inUse: false, references: [] }),
    deleteDbRow: async () => ({ error: null }),
    removeStorageObject: async () => ({ removedCount: 0, error: { message: 'Object not found (404)' } }),
  });
  assert.equal(missing.storageAlreadyMissing, true);
  assert.equal(missing.storageCleanupFailed, false);

  // 4. Storage failure returns warning and logs structured event (never silent success)
  const warnEvents: string[] = [];
  const cleanupFail = await executeMediaDeletion({
    asset,
    checkReferences: async () => ({ inUse: false, references: [] }),
    deleteDbRow: async () => ({ error: null }),
    removeStorageObject: async () => ({ removedCount: 0, error: { message: 'Storage 500 timeout' } }),
    onLog: (_level, _scope, event) => warnEvents.push(event),
  });
  assert.equal(cleanupFail.deletedFromDb, true);
  assert.equal(cleanupFail.storageCleanupFailed, true);
  assert.ok(cleanupFail.warning?.includes('portfolio-media/library/2026/01/uuid-diagram.png'));
  assert.deepEqual(warnEvents, ['storage_cleanup_failed_after_db_delete']);
});

test('findAssetReferences detects documentation diagram references by URL and storagePath', () => {
  const ts = '2026-01-01T00:00:00.000Z';
  const snapshot: PortfolioContentSnapshot = {
    profile: {
      id: 'p1',
      fullName: 'Owner',
      alias: 'Jeycyn',
      headline: 'Engineer',
      philosophy: 'Simple',
      summary: 'Summary long enough.',
      avatarAssetId: '',
      professionalLinks: [],
      mediaAssetIds: [],
      updatedAt: ts,
    },
    specialties: [],
    projects: [],
    projectDocumentation: [
      {
        id: 'doc-diag',
        projectId: 'proj-arch',
        overview: '',
        objectives: [],
        technologies: [],
        architectureNotes: '',
        mediaAssetIds: [],
        diagrams: [
          {
            id: 'd1',
            title: 'System Map',
            url: 'https://cdn.example.com/storage/v1/object/public/portfolio-media/diagrams/2026/01/arch.png',
          },
        ],
        sections: [],
        updatedAt: ts,
      },
    ],
    mediaAssets: {
      'diag-asset': {
        id: 'diag-asset',
        title: 'Arch Diagram',
        alt: 'Diagram',
        url: 'https://cdn.example.com/storage/v1/object/public/portfolio-media/diagrams/2026/01/arch.png',
        mimeType: 'image/png',
        aspectRatio: '16:9',
        visibility: 'public',
        storageBucket: 'portfolio-media',
        storagePath: 'diagrams/2026/01/arch.png',
        updatedAt: ts,
      },
    },
    experience: [],
    achievements: [],
    communityActivities: [],
    contactInformation: {
      id: 'c1',
      primaryEmail: 'owner@example.com',
      inquiryTopics: ['General'],
      availabilityNote: 'Open',
      channels: [],
      updatedAt: ts,
    },
    desktopApps: [],
  };

  const refs = findAssetReferences('diag-asset', snapshot);
  assert.equal(refs.inUse, true);
  assert.deepEqual(refs.references, ['Documentation Diagram (proj-arch)']);
});

test('SEC-14 compatibility: all is_cms_admin() policies across 0001-0005 are strictly TO authenticated and public tables allow anon SELECT', () => {
  const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
  const files = [
    '0001_initial_cms_schema.sql',
    '0002_storage_and_media_security.sql',
    '0003_milestone5_enquiries_indexes_lifecycle.sql',
    '0004_assistant_bot.sql',
    '0005_single_owner_security_hardening.sql',
  ];

  const allSql = files
    .map((file) => fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
    .join('\n\n');

  // Parse CREATE POLICY blocks across all migrations
  const policyRegex = /CREATE\s+POLICY\s+"([^"]+)"([\s\S]*?);/gi;
  const policies: Array<{ name: string; body: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = policyRegex.exec(allSql)) !== null) {
    policies.push({ name: match[1], body: match[2] });
  }

  assert.ok(policies.length >= 25, `Expected >= 25 policies, parsed ${policies.length}`);

  const adminFuncPolicies = policies.filter((p) => p.body.includes('is_cms_admin()'));
  assert.ok(adminFuncPolicies.length >= 16, 'Expected at least 16 policies calling is_cms_admin()');

  for (const policy of adminFuncPolicies) {
    assert.match(
      policy.body,
      /\bTO\s+authenticated\b/i,
      `Policy "${policy.name}" calls is_cms_admin() without being restricted TO authenticated`
    );
    assert.doesNotMatch(
      policy.body,
      /\bTO\s+(anon|public)\b/i,
      `Policy "${policy.name}" exposes is_cms_admin() to anon/public`
    );
  }

  // Confirm every public portfolio resource has a SELECT policy for anon that does not invoke is_cms_admin()
  const publicTables = [
    'public.cms_profile',
    'public.cms_specialties',
    'public.cms_projects',
    'public.cms_project_documentation',
    'public.cms_media_assets',
    'public.cms_experience',
    'public.cms_achievements',
    'public.cms_community_activities',
    'public.cms_contact_information',
    'public.cms_desktop_app_config',
    'public.cms_assistant',
  ];

  for (const table of publicTables) {
    const tablePolicies = policies.filter((p) => p.body.includes(`ON ${table}`));
    const anonSelect = tablePolicies.find(
      (p) => /\bFOR\s+SELECT\b/i.test(p.body) && /\bTO\s+anon\b/i.test(p.body)
    );
    assert.ok(anonSelect, `Missing anon SELECT policy on ${table}`);
    assert.equal(
      anonSelect.body.includes('is_cms_admin()'),
      false,
      `Anon SELECT policy on ${table} must not call is_cms_admin()`
    );
  }

  // Verify RLS is enabled on all 14 application tables in public schema
  const expectedRlsTables = [
    ...publicTables,
    'public.admin_users',
    'public.cms_audit_log',
    'public.cms_contact_enquiries',
  ];
  for (const table of expectedRlsTables) {
    assert.match(
      allSql,
      new RegExp(`ALTER\\s+TABLE\\s+${table.replace('.', '\\.')}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY;`, 'i'),
      `Missing ENABLE ROW LEVEL SECURITY on ${table}`
    );
  }
});

test('audit log actor trigger and adminService audit error-handling gaps are accurately characterized', () => {
  const migration0005 = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/0005_single_owner_security_hardening.sql'),
    'utf8'
  );
  // Actor binding is present for authenticated inserts
  assert.match(migration0005, /IF\s+auth\.uid\(\)\s+IS\s+NOT\s+NULL\s+THEN[\s\S]*NEW\.actor_id\s*:=\s*auth\.uid\(\);/i);
  assert.match(migration0005, /WITH\s+CHECK\s*\(\s*public\.is_cms_admin\(\)\s+AND\s+actor_id\s*=\s*auth\.uid\(\)\s*\)/i);

  // Storage cleanup delegates to executeMediaDeletion: checks live refs -> deletes DB first -> removes storage object
  const adminService = fs.readFileSync(
    path.resolve(process.cwd(), 'src/cms/admin/adminService.ts'),
    'utf8'
  );
  const deleteFn = adminService.slice(
    adminService.indexOf('export async function deleteMediaAsset'),
    adminService.indexOf('export async function createPrivateMediaSignedUrl')
  );
  assert.ok(deleteFn.includes('executeMediaDeletion('));
  assert.ok(deleteFn.includes('checkLiveAssetReferences('));

  const reliability = fs.readFileSync(
    path.resolve(process.cwd(), 'src/cms/admin/adminReliability.ts'),
    'utf8'
  );
  const execDeleteFn = reliability.slice(reliability.indexOf('export async function executeMediaDeletion'));
  const refCheckIdx = execDeleteFn.indexOf('await params.checkReferences()');
  const dbDeleteIdx = execDeleteFn.indexOf('await params.deleteDbRow(');
  const storageRemoveIdx = execDeleteFn.indexOf('await params.removeStorageObject(');
  assert.ok(refCheckIdx > 0 && dbDeleteIdx > refCheckIdx && storageRemoveIdx > dbDeleteIdx, 'Ref check -> DB delete -> storage remove ordering');
});
