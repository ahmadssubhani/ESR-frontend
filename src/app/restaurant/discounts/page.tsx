import DiscountActivity from '@/components/workspace/DiscountActivity'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'
import { getPreviewClaims } from '@/lib/workspace-preview'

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

function currentTimestamp() {
  return Date.now()
}

export default async function RestaurantDiscountsPage() {
  const ctx = await getRestaurantWorkspaceContext()

  if (ctx.mode === 'preview') {
    const records = getPreviewClaims(currentTimestamp())
      .filter((c) => c.restaurant_id === ctx.restaurantId)
      .map((c) => ({
        id: c.id,
        diner: c.diner,
        code: c.code,
        restaurant: c.restaurant,
        status: c.status,
        bill: c.bill,
        saving: c.saving,
        issued: c.issued,
      }))
    return <DiscountActivity records={records} admin={false} />
  }

  const { data: offers } = await ctx.supabase.from('offers').select('id').eq('restaurant_id', ctx.restaurantId)
  const offerIds = (offers || []).map((offer) => offer.id)
  const { data: claims } = offerIds.length
    ? await ctx.supabase
        .from('user_coupons')
        .select('id, voucher_code, status, bill_amount, saving_amount, used_at, profiles(full_name), coupons(code), offers(id, restaurants(name))')
        .in('offer_id', offerIds)
        .order('used_at', { ascending: false })
        .limit(1000)
    : { data: [] }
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
  return <DiscountActivity records={records} admin={false} />
}
