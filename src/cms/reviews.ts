import type { ClientReviewRecord } from './schema';

function parseTimestamp(value?: string): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Keeps only explicitly approved reviews for public display.
 * Acts as a defense-in-depth layer alongside PostgreSQL RLS.
 */
export function filterApprovedReviews(
  reviews?: ClientReviewRecord[] | null
): ClientReviewRecord[] {
  if (!Array.isArray(reviews)) return [];
  return reviews.filter((review) => review.status === 'approved');
}

/**
 * Deterministic ordering for approved public reviews:
 * featured first, then explicit sort order, then most recently approved,
 * then most recently created.
 */
export function sortApprovedReviews(reviews: ClientReviewRecord[]): ClientReviewRecord[] {
  return [...filterApprovedReviews(reviews)].sort((a, b) => {
    const featuredDiff = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
    if (featuredDiff !== 0) return featuredDiff;

    const orderDiff = (a.order ?? 0) - (b.order ?? 0);
    if (orderDiff !== 0) return orderDiff;

    const approvedDiff = parseTimestamp(b.approvedAt) - parseTimestamp(a.approvedAt);
    if (approvedDiff !== 0) return approvedDiff;

    return parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt);
  });
}

/**
 * Selects the single featured approved review for the homepage widget,
 * falling back to the latest approved review when none is marked featured.
 */
export function selectFeaturedReview(
  reviews?: ClientReviewRecord[] | null
): ClientReviewRecord | undefined {
  const approved = filterApprovedReviews(reviews);
  if (approved.length === 0) return undefined;

  const featured = approved.find((review) => review.featured);
  if (featured) return featured;

  return [...approved].sort((a, b) => {
    const approvedDiff = parseTimestamp(b.approvedAt) - parseTimestamp(a.approvedAt);
    if (approvedDiff !== 0) return approvedDiff;

    const createdDiff = parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt);
    if (createdDiff !== 0) return createdDiff;

    return (a.order ?? 0) - (b.order ?? 0);
  })[0];
}
