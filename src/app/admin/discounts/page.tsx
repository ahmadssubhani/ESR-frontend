import DiscountActivity from '@/components/workspace/DiscountActivity'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'
import { getPreviewClaims, PREVIEW_RESTAURANTS } from '@/lib/workspace-preview'

type ClaimRow = {
  id: string
  voucher_code: string | null
  status: string
  bill_amount: number | null
  saving_amount: number | null
  used_at: string
  profiles: { full_name: string | null } | null
  coupons: { code: string | null } | null
  offers: { restaurants: { name: string } | null } | null
}

function currentTimestamp() {
  return Date.now()
}

export default async function AdminDiscountsPage() {
  const ctx = await getAdminWorkspaceContext()

  if (ctx.mode === 'preview') {
    const records = getPreviewClaims(currentTimestamp()).map((c) => ({
      id: c.id,
      diner: c.diner,
      code: c.code,
      restaurant: c.restaurant,
      status: c.status,
      bill: c.bill,
      saving: c.saving,
      issued: c.issued,
    }))
    return (
      <DiscountActivity
        records={records}
        admin
        restaurants={PREVIEW_RESTAURANTS.map((r) => ({ id: r.id, name: r.name }))}
      />
    )
  }

  const [{ data: claims }, { data: restaurants }] = await Promise.all([
    ctx.supabase
      .from('user_coupons')
      .select('id, voucher_code, status, bill_amount, saving_amount, used_at, profiles(full_name), coupons(code), offers(restaurants(name))')
      .order('used_at', { ascending: false })
      .limit(1000),
    ctx.supabase.from('restaurants').select('id, name').order('name'),
  ])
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
  return <DiscountActivity records={records} admin restaurants={restaurants || []} />
}
