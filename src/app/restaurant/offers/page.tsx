import WorkspaceOffers from '@/components/workspace/WorkspaceOffers'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'
import { PREVIEW_OFFERS, PREVIEW_RESTAURANT } from '@/lib/workspace-preview'

type OfferRow = {
  id: string
  name: string
  restaurant_id: string
  discount_percent: number | null
  minimum_bill: number | null
  maximum_saving: number | null
  valid_from: string
  valid_till: string
  description: string | null
  status: string
  approval_status: boolean
  restaurants: { name: string } | null
}

function currentTimestamp() {
  return Date.now()
}

export default async function RestaurantOffersPage() {
  const ctx = await getRestaurantWorkspaceContext()
  const now = currentTimestamp()

  if (ctx.mode === 'preview') {
    return (
      <WorkspaceOffers
        offers={PREVIEW_OFFERS.filter((o) => o.restaurant_id === ctx.restaurantId)}
        restaurants={[{ id: PREVIEW_RESTAURANT.id, name: PREVIEW_RESTAURANT.name }]}
        restaurantId={ctx.restaurantId}
        previewMode
      />
    )
  }

  const [{ data: offers }, { data: restaurant }] = await Promise.all([
    ctx.supabase
      .from('offers')
      .select('id, name, restaurant_id, discount_percent, minimum_bill, maximum_saving, valid_from, valid_till, description, status, approval_status, restaurants(name)')
      .eq('restaurant_id', ctx.restaurantId)
      .order('created_at', { ascending: false }),
    ctx.supabase.from('restaurants').select('id, name').eq('id', ctx.restaurantId).single(),
  ])

  const mapped = ((offers || []) as unknown as OfferRow[]).map((offer) => ({
    id: offer.id,
    name: offer.name,
    restaurant_id: offer.restaurant_id,
    restaurant_name: offer.restaurants?.name || '—',
    discount_percent: offer.discount_percent,
    minimum_bill: offer.minimum_bill,
    maximum_saving: offer.maximum_saving,
    valid_from: offer.valid_from,
    valid_till: offer.valid_till,
    description: offer.description,
    status: offer.status,
    approval_status: offer.approval_status,
    expired: new Date(offer.valid_till).getTime() < now,
  }))
  return <WorkspaceOffers offers={mapped} restaurants={restaurant ? [restaurant] : []} restaurantId={ctx.restaurantId} />
}
