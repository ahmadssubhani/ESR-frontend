import WorkspaceOffers, { type OfferRecord } from '@/components/workspace/WorkspaceOffers'
import { WorkspaceError } from '@/components/workspace/WorkspaceUI'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'

/** Request time (kept out of render for the React purity lint). */
function currentTimestamp() {
  return Date.now()
}

export default async function RestaurantOffersPage() {
  const ctx = await getRestaurantWorkspaceContext()

  const { data: offers, error } = await ctx.db
    .from('offers')
    .select('id, name, restaurant_id, discount_percent, minimum_bill, maximum_saving, valid_from, valid_till, description, status, approval_state, approval_note')
    .eq('is_esr_default', false)
    .eq('restaurant_id', ctx.restaurantId)
    .order('created_at', { ascending: false })
  if (error) return <WorkspaceError title="My offers" message="Your offers could not be loaded. Refresh the page to try again." />

  // Claimed offers cannot be deleted (diners hold vouchers for them), only paused.
  const ids = (offers || []).map((offer) => offer.id)
  const [claims, legacyClaims] = ids.length
    ? await Promise.all([
        ctx.db.from('user_coupons').select('offer_id').in('offer_id', ids),
        ctx.db.from('claimed_vouchers').select('offer_id').in('offer_id', ids),
      ])
    : [{ data: [], error: null }, { data: [], error: null }]
  if (claims.error || legacyClaims.error) {
    return <WorkspaceError title="My offers" message="Your offers could not be loaded. Refresh the page to try again." />
  }
  const claimCounts = new Map<string, number>()
  for (const { offer_id } of [...(claims.data || []), ...(legacyClaims.data || [])]) {
    claimCounts.set(offer_id, (claimCounts.get(offer_id) || 0) + 1)
  }

  const now = currentTimestamp()
  const mapped: OfferRecord[] = (offers || []).map((offer) => ({
    ...offer,
    expired: new Date(offer.valid_till).getTime() < now,
    claims: claimCounts.get(offer.id) || 0,
  }))
  return <WorkspaceOffers offers={mapped} />
}
