import DiscountActivity from '@/components/workspace/DiscountActivity'
import { WorkspaceError } from '@/components/workspace/WorkspaceUI'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'

type ClaimRow = {
  id: string
  voucher_code: string | null
  status: string
  bill_amount: number | null
  saving_amount: number | null
  used_at: string
  profiles: { full_name: string | null } | null
  coupons: { code: string | null } | null
  offers: { id: string; restaurants: { name: string } | null } | null
}

export default async function RestaurantDiscountsPage() {
  const ctx = await getRestaurantWorkspaceContext()

  const { data: offers, error: offersError } = await ctx.db.from('offers').select('id').eq('restaurant_id', ctx.restaurantId)
  const offerIds = (offers || []).map((offer) => offer.id)
  const { data: claims, error: claimsError } = offerIds.length
    ? await ctx.db
        .from('user_coupons')
        .select('id, voucher_code, status, bill_amount, saving_amount, used_at, profiles!user_coupons_user_id_fkey(full_name), coupons(code), offers(id, restaurants(name))')
        .in('offer_id', offerIds)
        .order('used_at', { ascending: false })
        .limit(1000)
    : { data: [], error: null }
  if (offersError || claimsError) {
    return <WorkspaceError eyebrow="DISCOUNTS" title="Discounts" message="Your discount activity could not be loaded. Refresh the page to try again." />
  }
  const records = ((claims || []) as unknown as ClaimRow[]).map((claim) => ({
    id: claim.id,
    diner: claim.profiles?.full_name || 'Diner',
    code: claim.voucher_code || claim.coupons?.code || '—',
    restaurant: claim.offers?.restaurants?.name || '—',
    status: claim.status === 'verified' ? 'Verified' : claim.status === 'expired' ? 'Expired' : 'Awaiting verification',
    bill: claim.bill_amount,
    saving: claim.saving_amount,
    issued: claim.used_at,
  }))
  return <DiscountActivity records={records} />
}
