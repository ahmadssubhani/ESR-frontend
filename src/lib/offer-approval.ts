/**
 * Offer approval rules for restaurant owners (server side).
 *
 * Server routes write with the service-role key, which the database treats as trusted, so these
 * rules must be applied here as well as in the database trigger (which covers direct writes).
 *   - A new offer from an owner always starts as 'pending'.
 *   - Editing the name, description (terms), discount, minimum bill, maximum saving or dates of an
 *     approved or rejected offer sends it back to 'pending'.
 *   - Pausing or resuming does not change approval.
 * Keep the field list in step with esr_offers_guard() in
 * supabase/migrations/20261222120000_portal_hardening_part1.sql.
 */

export type ApprovalState = 'pending' | 'approved' | 'rejected'

export const APPROVAL_STATES: readonly ApprovalState[] = ['pending', 'approved', 'rejected']

export type OfferTerms = {
  name: string | null
  description: string | null
  discount_percent: number | string | null
  minimum_bill: number | string | null
  maximum_saving: number | string | null
  valid_from: string | null
  valid_till: string | null
}

export const REAPPROVAL_FIELDS = [
  'name',
  'description',
  'discount_percent',
  'minimum_bill',
  'maximum_saving',
  'valid_from',
  'valid_till',
] as const satisfies readonly (keyof OfferTerms)[]

export type PendingApproval = {
  approval_state: 'pending'
  approval_status: false
  approval_note: null
  reviewed_at: null
  reviewed_by: null
}

export const PENDING_APPROVAL: PendingApproval = {
  approval_state: 'pending',
  approval_status: false,
  approval_note: null,
  reviewed_at: null,
  reviewed_by: null,
}

const DATE_FIELDS = new Set<keyof OfferTerms>(['valid_from', 'valid_till'])
const NUMBER_FIELDS = new Set<keyof OfferTerms>(['discount_percent', 'minimum_bill', 'maximum_saving'])

function normalise(field: keyof OfferTerms, value: unknown): string | number | null {
  if (value === null || value === undefined || value === '') return null
  if (DATE_FIELDS.has(field)) {
    // The portal edits dates to the minute, so seconds are ignored when comparing.
    const time = new Date(String(value)).getTime()
    return Number.isNaN(time) ? String(value) : Math.floor(time / 60_000)
  }
  if (NUMBER_FIELDS.has(field)) {
    const number = Number(value)
    return Number.isFinite(number) ? number : String(value)
  }
  return String(value).trim()
}

/** Fields whose value differs between the stored offer and the owner's submitted version. */
export function changedTermFields(before: OfferTerms, after: OfferTerms): (keyof OfferTerms)[] {
  return REAPPROVAL_FIELDS.filter((field) => normalise(field, before[field]) !== normalise(field, after[field]))
}

export function isApprovalState(value: unknown): value is ApprovalState {
  return typeof value === 'string' && (APPROVAL_STATES as readonly string[]).includes(value)
}

/**
 * Approval columns to write when an owner saves an offer, or null to leave approval untouched.
 * `existing` is null for a new offer.
 */
export function approvalForOwnerSave(
  existing: (OfferTerms & { approval_state: ApprovalState | string | null }) | null,
  next: OfferTerms
): PendingApproval | null {
  if (!existing) return PENDING_APPROVAL
  if (existing.approval_state === 'pending') return null
  return changedTermFields(existing, next).length > 0 ? PENDING_APPROVAL : null
}
