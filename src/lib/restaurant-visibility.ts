/**
 * Who sees a restaurant. The owner controls `is_active` (Active / Paused);
 * only ESR admins control `needs_review` (hidden while under review).
 */
export type VisibilityFields = { is_active?: boolean | null; needs_review?: boolean | null }

export function isPubliclyVisible(restaurant: VisibilityFields | null | undefined): boolean {
  return Boolean(restaurant && restaurant.is_active !== false && restaurant.needs_review !== true)
}

/** Owner-facing explanation of why the public page is hidden, or null when it is live. */
export function hiddenReason(restaurant: VisibilityFields): string | null {
  if (restaurant.needs_review === true) {
    return 'ESR is reviewing this restaurant, so diners cannot see it yet. You can keep editing; ESR will make it visible once the review is done.'
  }
  if (restaurant.is_active === false) {
    return 'Your restaurant is paused, so diners cannot see it or its offers. Set Status to Active and save to show it again.'
  }
  return null
}

/**
 * PostgREST filter for "not under ESR review". For a query on offers with `restaurants!inner(...)`:
 *   .eq('restaurants.is_active', true).or(NOT_UNDER_REVIEW, { referencedTable: 'restaurants' })
 */
export const NOT_UNDER_REVIEW = 'needs_review.is.null,needs_review.eq.false'
