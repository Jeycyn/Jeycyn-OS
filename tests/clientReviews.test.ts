import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { filterApprovedReviews, selectFeaturedReview, sortApprovedReviews } from '../src/cms/reviews';
import { ClientReviewRecord, PortfolioContentSnapshot } from '../src/cms/schema';
import { SnapshotContentRepository } from '../src/cms/SnapshotContentRepository';
import { clientReviewSchema } from '../src/cms/validation';
import { mapReviewRow } from '../src/lib/supabase/mappers';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

function makeReview(overrides: Partial<ClientReviewRecord> = {}): ClientReviewRecord {
  return {
    id: overrides.id ?? '00000000-0000-4000-8000-000000000001',
    clientName: overrides.clientName ?? 'Sample Client',
    organisation: overrides.organisation,
    serviceOrProject: overrides.serviceOrProject,
    reviewText:
      overrides.reviewText ?? 'Clear delivery, thoughtful engineering, and dependable communication.',
    rating: overrides.rating === undefined ? null : overrides.rating,
    status: overrides.status ?? 'approved',
    featured: overrides.featured ?? false,
    order: overrides.order ?? 0,
    approvedAt: overrides.approvedAt ?? '2026-10-01T10:00:00Z',
    createdAt: overrides.createdAt ?? '2026-10-01T09:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-10-01T10:00:00Z',
  };
}

function makeSnapshot(reviews: ClientReviewRecord[]): PortfolioContentSnapshot {
  return {
    profile: {
      id: 'profile-primary',
      fullName: 'Test Owner',
      alias: 'Owner',
      headline: 'Headline',
      philosophy: 'Philosophy',
      summary: 'Summary',
      avatarAssetId: 'avatar-default',
      updatedAt: '2026-10-01T00:00:00Z',
    },
    specialties: [],
    projects: [],
    projectDocumentation: [],
    mediaAssets: {},
    experience: [],
    achievements: [],
    communityActivities: [],
    contactInformation: {
      id: 'contact-primary',
      primaryEmail: 'owner@example.com',
      inquiryTopics: [],
      availabilityNote: '',
      channels: [],
      updatedAt: '2026-10-01T00:00:00Z',
    },
    desktopApps: [],
    reviews,
  };
}

test('migration 0010 enforces owner-only RLS, single-featured uniqueness, audit logging, and safe RPC', () => {
  const sql = readText('supabase/migrations/0010_client_reviews.sql');

  // Table and constraints
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.cms_reviews/);
  assert.match(sql, /CHECK \(status IN \('draft', 'approved', 'archived'\)\)/);
  assert.match(sql, /CHECK \(rating IS NULL OR rating BETWEEN 1 AND 5\)/);
  assert.match(sql, /CONSTRAINT cms_reviews_featured_requires_approved/);
  assert.match(sql, /CHECK \(featured = false OR status = 'approved'\)/);

  // Single featured approved partial unique index
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS idx_cms_reviews_single_featured_approved/);
  assert.match(sql, /WHERE featured = true AND status = 'approved'/);

  // Triggers: updated_at, state normalization, tamper-evident audit log
  assert.match(sql, /trg_cms_reviews_updated_at[\s\S]*?public\.set_updated_at\(\)/);
  assert.match(sql, /trg_cms_reviews_normalize_state[\s\S]*?public\.normalize_cms_review_state\(\)/);
  assert.match(sql, /trg_audit_cms_reviews[\s\S]*?public\.record_cms_audit_event\(\)/);

  // Atomic owner-only featuring RPC
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.set_featured_client_review/);
  assert.match(sql, /SECURITY DEFINER\s+SET search_path = ''/);
  assert.match(
    sql,
    /IF NOT public\.is_cms_admin\(\) THEN[\s\S]*?PERFORM pg_catalog\.pg_advisory_xact_lock\(10010, 1\);[\s\S]*?FROM public\.cms_reviews/
  );
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.set_featured_client_review\(uuid, boolean\) FROM PUBLIC, anon, service_role;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.set_featured_client_review\(uuid, boolean\) TO authenticated;/
  );
  assert.doesNotMatch(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.set_featured_client_review\(uuid, boolean\) TO .*service_role/
  );

  // Strict RLS & least-privilege grants (no anon write access)
  assert.match(sql, /ALTER TABLE public\.cms_reviews ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /REVOKE ALL ON public\.cms_reviews FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT SELECT ON public\.cms_reviews TO anon, authenticated;/);
  assert.match(sql, /GRANT INSERT, UPDATE, DELETE ON public\.cms_reviews TO authenticated;/);
  assert.match(sql, /CREATE POLICY "public_read_approved_reviews"[\s\S]*?FOR SELECT[\s\S]*?USING \(status = 'approved'\);/);
  assert.match(sql, /CREATE POLICY "admin_all_reviews"[\s\S]*?FOR ALL[\s\S]*?USING \(public\.is_cms_admin\(\)\)[\s\S]*?WITH CHECK \(public\.is_cms_admin\(\)\);/);
  assert.doesNotMatch(sql, /GRANT (INSERT|UPDATE|DELETE) ON public\.cms_reviews TO anon/i);
});

test('clientReviewSchema validates required fields, optional rating bounds, and forbids featuring unapproved reviews', () => {
  const validDraft = clientReviewSchema.safeParse({
    clientName: '  Test Person  ',
    organisation: '   ',
    serviceOrProject: 'Cloud Architecture',
    reviewText: 'Delivered a reliable platform ahead of our launch milestone.',
    rating: null,
    status: 'draft',
    featured: false,
    order: 2,
  });
  assert.equal(validDraft.success, true);
  if (validDraft.success) {
    assert.equal(validDraft.data.clientName, 'Test Person');
    assert.equal(validDraft.data.organisation, undefined);
    assert.equal(validDraft.data.rating, null);
    assert.equal(validDraft.data.order, 2);
  }

  const validFeaturedApproved = clientReviewSchema.safeParse({
    clientName: 'Approved Client',
    reviewText: 'Thoughtful systems architecture and responsive follow-through throughout.',
    rating: 5,
    status: 'approved',
    featured: true,
    order: 0,
  });
  assert.equal(validFeaturedApproved.success, true);

  // Reject featuring drafts or archived items
  assert.equal(
    clientReviewSchema.safeParse({
      clientName: 'Draft Client',
      reviewText: 'This review should not be allowed to be featured yet.',
      status: 'draft',
      featured: true,
    }).success,
    false
  );
  assert.equal(
    clientReviewSchema.safeParse({
      clientName: 'Archived Client',
      reviewText: 'This archived review should not be allowed to be featured.',
      status: 'archived',
      featured: true,
    }).success,
    false
  );

  // Reject invalid ratings
  for (const badRating of [0, 6, 4.5, -1]) {
    assert.equal(
      clientReviewSchema.safeParse({
        clientName: 'Rating Test',
        reviewText: 'Testing numeric rating validation bounds cleanly.',
        rating: badRating,
        status: 'draft',
        featured: false,
      }).success,
      false
    );
  }

  // Reject missing/too-short name or review text
  assert.equal(
    clientReviewSchema.safeParse({
      clientName: 'A',
      reviewText: 'Valid long enough review text content.',
    }).success,
    false
  );
  assert.equal(
    clientReviewSchema.safeParse({
      clientName: 'Valid Client',
      reviewText: 'Too short',
    }).success,
    false
  );
});

test('mapReviewRow safely normalises status, optional rating, and featured invariants', () => {
  const mappedDraft = mapReviewRow({
    id: 'r-1',
    client_name: 'Draft Name',
    review_text: 'Draft review content long enough for display.',
    rating: 9,
    status: 'unknown-status',
    featured: true,
    sort_order: 3,
  });
  assert.equal(mappedDraft.status, 'draft');
  assert.equal(mappedDraft.featured, false);
  assert.equal(mappedDraft.rating, null);
  assert.equal(mappedDraft.order, 3);

  const mappedApproved = mapReviewRow({
    id: 'r-2',
    client_name: 'Approved Name',
    organisation: 'Example Org',
    service_or_project: 'Web Build',
    review_text: 'Verified approved review content.',
    rating: 4,
    status: 'approved',
    featured: true,
    sort_order: 1,
    approved_at: '2026-10-12T10:00:00Z',
  });
  assert.equal(mappedApproved.status, 'approved');
  assert.equal(mappedApproved.featured, true);
  assert.equal(mappedApproved.rating, 4);
  assert.equal(mappedApproved.organisation, 'Example Org');
  assert.equal(mappedApproved.serviceOrProject, 'Web Build');
});

test('SnapshotContentRepository and review helpers expose only approved reviews with deterministic featured fallback', () => {
  // Baseline contains zero fabricated reviews
  const defaultStoreSource = readText('src/cms/defaultStore.ts');
  assert.match(defaultStoreSource, /reviews:\s*\[\]/);

  const draft = makeReview({
    id: 'd1',
    clientName: 'Private Draft',
    status: 'draft',
    featured: true,
    approvedAt: '2026-12-01T00:00:00Z',
  });
  const archived = makeReview({
    id: 'a1',
    clientName: 'Archived Item',
    status: 'archived',
    featured: false,
    approvedAt: '2026-11-25T00:00:00Z',
  });
  const olderApproved = makeReview({
    id: 'ok1',
    clientName: 'Earlier Approved',
    status: 'approved',
    featured: false,
    order: 2,
    approvedAt: '2026-10-05T00:00:00Z',
  });
  const latestApproved = makeReview({
    id: 'ok2',
    clientName: 'Latest Approved',
    status: 'approved',
    featured: false,
    order: 1,
    approvedAt: '2026-11-01T00:00:00Z',
  });
  const featuredApproved = makeReview({
    id: 'ok3',
    clientName: 'Featured Approved',
    status: 'approved',
    featured: true,
    order: 5,
    approvedAt: '2026-09-01T00:00:00Z',
  });

  // Only approved reviews pass public sanitisation
  assert.deepEqual(
    filterApprovedReviews([draft, archived, olderApproved, latestApproved]).map((r) => r.id),
    ['ok1', 'ok2']
  );

  // Fallback to latest approved when none is featured
  assert.equal(selectFeaturedReview([draft, archived, olderApproved, latestApproved])?.id, 'ok2');

  // Explicit featured approved wins over newer non-featured approved
  assert.equal(
    selectFeaturedReview([draft, archived, olderApproved, latestApproved, featuredApproved])?.id,
    'ok3'
  );

  // Empty state returns undefined
  assert.equal(selectFeaturedReview([draft, archived]), undefined);
  assert.deepEqual(sortApprovedReviews([draft, archived]), []);

  const repo = new SnapshotContentRepository(
    makeSnapshot([draft, archived, olderApproved, latestApproved, featuredApproved])
  );
  assert.deepEqual(repo.getReviews().map((r) => r.id), ['ok3', 'ok2', 'ok1']);
  assert.equal(repo.getFeaturedReview()?.id, 'ok3');
});

test('CMS AdminPortal and AdminReviewsPanel provide full owner-only lifecycle without native dialogs', () => {
  const portal = readText('src/components/admin/AdminPortal.tsx');
  const panel = readText('src/components/admin/panels/AdminReviewsPanel.tsx');
  const adminService = readText('src/cms/admin/adminService.ts');
  const publicRepo = readText('src/cms/SupabaseContentRepository.ts');

  assert.match(portal, /'reviews'/);
  assert.match(portal, /label: 'Client Reviews'/);
  assert.match(portal, /<AdminReviewsPanel/);

  assert.match(panel, /Approve &amp; Publish/);
  assert.match(panel, /Unpublish/);
  assert.match(panel, /Archive/);
  assert.match(panel, /Feature/);
  assert.match(panel, /Unfeature/);
  assert.match(panel, /Delete Review/);
  assert.match(panel, /role="alertdialog"/);
  assert.match(panel, /supabase\/migrations\/0010_client_reviews\.sql/);
  assert.doesNotMatch(panel, /window\.(confirm|alert|open)/);
  assert.doesNotMatch(panel, /dangerouslySetInnerHTML/);

  assert.match(adminService, /export async function saveClientReview/);
  assert.match(adminService, /export async function setClientReviewStatus/);
  assert.match(adminService, /export async function setFeaturedClientReview/);
  assert.match(adminService, /client\.rpc\('set_featured_client_review'/);
  assert.match(adminService, /export async function deleteClientReview/);
  assert.match(adminService, /clearPublicContentCache\(\)/);

  // Public Supabase fetch explicitly filters status = approved, selects only public display columns, and degrades gracefully
  assert.match(publicRepo, /\.from\('cms_reviews'\)[\s\S]*?\.eq\('status', 'approved'\)/);
  assert.doesNotMatch(publicRepo, /\.from\('cms_reviews'\)\s*\.select\('\*'\)/);
  assert.doesNotMatch(publicRepo, /\.from\('cms_reviews'\)[\s\S]*?(ip_hash|spam_score|consent_at|consent_version|consent_language)/);
});

test('ClientReviewsWidget replaces top-right clock card, keeps configure button, stays accessible, and preserves widgets.clockDate compatibility', () => {
  const desktopWidgets = readText('src/components/os/DesktopWidgets.tsx');
  const widget = readText('src/components/os/ClientReviewsWidget.tsx');
  const settings = readText('src/components/apps/SettingsApp.tsx');
  const osTypes = readText('src/os/types.ts');

  assert.match(desktopWidgets, /widgets\.clockDate && \(\s*<ClientReviewsWidget/);
  assert.doesNotMatch(desktopWidgets, /Clock and Date Widget/);
  assert.doesNotMatch(desktopWidgets, /setInterval/);

  assert.match(widget, /aria-label="Configure widgets"/);
  assert.match(widget, /line-clamp-3/);
  assert.match(widget, /No client reviews published yet/);
  assert.match(widget, /typeof featured\.rating === 'number'/);
  assert.match(widget, /role="dialog"/);
  assert.match(widget, /aria-modal="true"/);
  assert.match(widget, /event\.key === 'Escape'/);
  assert.match(widget, /createPortal\(/);
  assert.doesNotMatch(widget, /dangerouslySetInnerHTML/);

  // Backwards-compatible key retained with updated label
  assert.match(osTypes, /clockDate: boolean;/);
  assert.match(settings, /\{ key: 'clockDate', label: 'Client Reviews Widget' \}/);

  // Public submission lives on its dedicated /review page and /api/reviews endpoint, never embedded as a form inside the widget
  assert.equal(fs.existsSync(path.join(rootDir, 'api/reviews.ts')), true);
  assert.match(widget, /href="\/review"/);
  assert.doesNotMatch(widget, /<form/i);
});

test('taskbar clock remains untouched and protected modules were not altered to add review submission logic', () => {
  const taskbar = readText('src/components/os/Taskbar.tsx');
  assert.match(taskbar, /timeString/);
  assert.match(taskbar, /dateString/);
  assert.doesNotMatch(taskbar, /ClientReviewsWidget/);

  const mobile = readText('src/components/mobile/MobileOSShell.tsx');
  assert.doesNotMatch(mobile, /ClientReviewsWidget/);
});
