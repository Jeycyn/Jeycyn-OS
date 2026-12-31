import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ClientReviewRecord, PortfolioContentSnapshot } from '../src/cms/schema';
import { SnapshotContentRepository } from '../src/cms/SnapshotContentRepository';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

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

test('MobileOSShell forwards isMobile to AppWindowContent and ProfileApp without embedding reviews on unrelated mobile tabs', () => {
  const mobile = readText('src/components/mobile/MobileOSShell.tsx');
  const appWindow = readText('src/components/apps/AppWindowContent.tsx');

  // MobileOSShell forwards isMobile cleanly and never embeds reviews directly on home/search/labs/alerts tabs
  assert.match(mobile, /<AppWindowContent[\s\S]*?\bisMobile\b[\s\S]*?\/>/);
  assert.doesNotMatch(
    mobile,
    /ClientReviewsWidget|ContactLinksWidget|EventsAchievementsWidget|DesktopWidgets/
  );
  assert.doesNotMatch(mobile, /Client Reviews/);

  // Mobile navigation dock stays intact
  assert.match(mobile, /aria-label="Mobile OS Dock"/);
  assert.match(mobile, /onOpenApp\('profile'\)/);

  // AppWindowContent forwards isMobile strictly to ProfileApp
  assert.match(appWindow, /isMobile\?: boolean;/);
  assert.match(appWindow, /<ProfileApp onOpenApp=\{onOpenApp\} isMobile=\{isMobile\} \/>/);
});

test('ProfileApp renders native Client Reviews section on mobile using existing repository and shared modal helpers', () => {
  const profileApp = readText('src/components/apps/ProfileApp.tsx');
  const widget = readText('src/components/os/ClientReviewsWidget.tsx');

  // Reuses shared exports from ClientReviewsWidget (zero duplicated modal or star helper)
  assert.match(widget, /export const ClientReviewsModal/);
  assert.match(widget, /export const ReviewStars/);
  assert.match(widget, /export function formatReviewAttributionMeta/);
  assert.match(widget, /export function handleNavigateToReview/);

  assert.match(
    profileApp,
    /import \{\s*ClientReviewsModal,\s*ReviewStars,\s*formatReviewAttributionMeta,\s*handleNavigateToReview,\s*\} from '\.\.\/os\/ClientReviewsWidget';/
  );

  // Uses existing ContentContext loading/error states and repository methods (no duplicate fetching)
  assert.match(profileApp, /ContentLoadingState label="Loading profile…"/);
  assert.match(profileApp, /ContentErrorState/);
  assert.match(profileApp, /repository\.getReviews\(\)/);
  assert.match(profileApp, /repository\.getFeaturedReview\(\)/);
  assert.doesNotMatch(profileApp, /supabase|fetch\(/i);

  // Section only renders on mobile Profile overview tab, below existing profile content
  const featuredWorkIndex = profileApp.indexOf('Featured Work');
  const reviewsHeadingIndex = profileApp.indexOf('id="profile-client-reviews-heading"');
  assert.ok(featuredWorkIndex > -1);
  assert.ok(reviewsHeadingIndex > featuredWorkIndex, 'Client Reviews must sit below Featured Work');
  assert.match(profileApp, /\{isMobile && \(\(\) => \{/);

  // Displays heading, actual rating only when supplied, truncated quote, View all reviews, and discreet empty state
  assert.match(profileApp, />[\s\S]*?Client Reviews[\s\S]*?<\/h3>/);
  assert.match(profileApp, /typeof featuredReview\.rating === 'number' &&[\s\S]*?featuredReview\.rating >= 1 &&[\s\S]*?featuredReview\.rating <= 5/);
  assert.match(profileApp, /line-clamp-4/);
  assert.match(profileApp, /View all reviews \(\{approvedReviews\.length\}\)/);
  assert.match(profileApp, /View review/);
  assert.match(profileApp, /No client reviews published yet/);
  assert.match(profileApp, /href="\/review"/);

  // Reuses shared accessible modal with focus return & >=44px mobile touch targets
  assert.match(profileApp, /<ClientReviewsModal/);
  assert.match(profileApp, /reviewsTriggerRef\.current\?\.focus\(\)/);
  assert.match(profileApp, /min-h-\[44px\]/);
  assert.doesNotMatch(profileApp, /dangerouslySetInnerHTML|window\.(alert|confirm|open)/);

  // Desktop ClientReviewsWidget keeps its own rail/modal behavior untouched
  assert.match(widget, /aria-label="Configure widgets"/);
  assert.match(widget, /<ClientReviewsModal open=\{modalOpen\} reviews=\{reviews\} onClose=\{closeModal\} \/>/);
});

test('mobile Profile review source strictly hides pending, draft, rejected, and archived reviews and honours featured priority', () => {
  const repo = new SnapshotContentRepository(
    makeSnapshot([
      {
        id: 'pending-1',
        clientName: 'Pending Reviewer',
        reviewText: 'Should never appear on mobile Profile.',
        rating: 5,
        status: 'pending',
        featured: true,
        order: 0,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'draft-1',
        clientName: 'Draft Reviewer',
        reviewText: 'Draft review must stay private.',
        rating: 5,
        status: 'draft',
        featured: false,
        order: 0,
        createdAt: '2026-12-02T00:00:00Z',
        updatedAt: '2026-12-02T00:00:00Z',
      },
      {
        id: 'rejected-1',
        clientName: 'Rejected Reviewer',
        reviewText: 'Rejected review must stay private.',
        rating: 1,
        status: 'rejected',
        featured: false,
        order: 0,
        createdAt: '2026-12-03T00:00:00Z',
        updatedAt: '2026-12-03T00:00:00Z',
      },
      {
        id: 'archived-1',
        clientName: 'Archived Reviewer',
        reviewText: 'Archived review must stay hidden.',
        rating: 4,
        status: 'archived',
        featured: false,
        order: 0,
        createdAt: '2026-12-04T00:00:00Z',
        updatedAt: '2026-12-04T00:00:00Z',
      },
      {
        id: 'approved-newer',
        clientName: 'Approved Newer',
        organisation: 'Studio One',
        reviewText: 'Approved newer review without featured flag.',
        rating: null,
        status: 'approved',
        featured: false,
        order: 1,
        approvedAt: '2026-12-10T00:00:00Z',
        createdAt: '2026-12-05T00:00:00Z',
        updatedAt: '2026-12-10T00:00:00Z',
      },
      {
        id: 'approved-featured',
        clientName: 'Approved Featured',
        organisation: 'Acme Co',
        reviewText: 'Featured approved review should lead on mobile Profile.',
        rating: 5,
        status: 'approved',
        featured: true,
        order: 2,
        approvedAt: '2026-11-15T00:00:00Z',
        createdAt: '2026-11-10T00:00:00Z',
        updatedAt: '2026-11-15T00:00:00Z',
      },
    ])
  );

  assert.deepEqual(
    repo.getReviews().map((r) => r.id),
    ['approved-featured', 'approved-newer']
  );
  assert.equal(repo.getFeaturedReview()?.id, 'approved-featured');

  const emptyRepo = new SnapshotContentRepository(makeSnapshot([]));
  assert.deepEqual(emptyRepo.getReviews(), []);
  assert.equal(emptyRepo.getFeaturedReview(), undefined);
});
