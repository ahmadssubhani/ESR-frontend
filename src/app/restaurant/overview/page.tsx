import RestaurantOverview, { type RestaurantPeriodStats } from '@/components/restaurant/RestaurantOverview'
import type { ActivityPoint, RecentActivity } from '@/components/admin/AdminOverview'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'
import { getPreviewClaims, PREVIEW_OFFERS, PREVIEW_RESTAURANT, PREVIEW_REVIEWS } from '@/lib/workspace-preview'

type ClaimRow = {
  id: string
  status: string
  used_at: string
  saving_amount: number | null
  profiles: { full_name: string | null } | null
  offers: { name: string } | null
}

function currentTimestamp() {
  return Date.now()
}

function pkDateKey(value: string | Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))
}

function pkShortDate(value: string | Date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    day: 'numeric',
    month: 'short',
  }).format(new Date(value))
}

export default async function RestaurantOverviewPage() {
  const ctx = await getRestaurantWorkspaceContext()
  const now = currentTimestamp()
  const since = new Date(now - 90 * 86400000).toISOString()

  let restaurantName = PREVIEW_RESTAURANT.name
  let liveOffersCount = 0
  let menuItemsCount = 0
  let reviewTimestamps: string[] = []
  let claimEntries: { id: string; diner: string; status: string; used_at: string; saving_amount: number | null }[] = []

  if (ctx.mode === 'preview') {
    liveOffersCount = PREVIEW_OFFERS.filter((o) => o.restaurant_id === ctx.restaurantId && o.status === 'active').length
    menuItemsCount = 0
    reviewTimestamps = PREVIEW_REVIEWS.filter((r) => r.restaurant_id === ctx.restaurantId).map((r) => r.created_at)
    claimEntries = getPreviewClaims(now)
      .filter((c) => c.restaurant_id === ctx.restaurantId)
      .map((c) => ({
        id: c.id,
        diner: c.diner,
        status: c.rawStatus,
        used_at: c.issued,
        saving_amount: c.saving,
      }))
  } else {
    const [{ data: restaurant }, { data: offerRows }, { count: menuCount }, { data: reviews }] = await Promise.all([
      ctx.supabase.from('restaurants').select('name').eq('id', ctx.restaurantId).single(),
      ctx.supabase.from('offers').select('id, status, approval_status').eq('restaurant_id', ctx.restaurantId),
      ctx.supabase.from('menu_items').select('*', { count: 'exact', head: true }).eq('restaurant_id', ctx.restaurantId),
      ctx.supabase.from('reviews').select('created_at').eq('restaurant_id', ctx.restaurantId).gte('created_at', since),
    ])
    restaurantName = restaurant?.name || 'Restaurant'
    const offers = offerRows || []
    liveOffersCount = offers.filter((o) => o.status === 'active' && o.approval_status).length
    menuItemsCount = menuCount || 0
    reviewTimestamps = (reviews || []).map((r) => r.created_at)

    const offerIds = offers.map((o) => o.id)
    if (offerIds.length) {
      const { data: claims } = await ctx.supabase
        .from('user_coupons')
        .select('id, status, used_at, saving_amount, profiles(full_name), offers(name)')
        .in('offer_id', offerIds)
        .gte('used_at', since)
        .order('used_at', { ascending: false })
        .limit(1000)
      claimEntries = ((claims || []) as unknown as ClaimRow[]).map((row) => ({
        id: row.id,
        diner: row.profiles?.full_name || 'Diner',
        status: row.status,
        used_at: row.used_at,
        saving_amount: row.saving_amount,
      }))
    }
  }

  const dates: ActivityPoint[] = []
  for (let offset = 89; offset >= 0; offset -= 1) {
    const date = new Date(now - offset * 86400000)
    const day = pkDateKey(date)
    const rows = claimEntries.filter((row) => pkDateKey(row.used_at) === day)
    dates.push({
      date: pkShortDate(date),
      claims: rows.length,
      verified: rows.filter((row) => row.status === 'verified').length,
      savings: rows.reduce((total, row) => total + Number(row.saving_amount || 0), 0),
    })
  }

  function statsForDays(days: 7 | 30 | 90): RestaurantPeriodStats {
    const cutoff = now - days * 86400000
    const windowClaims = claimEntries.filter((row) => new Date(row.used_at).getTime() >= cutoff)
    const windowReviews = reviewTimestamps.filter((ts) => new Date(ts).getTime() >= cutoff)
    return {
      claims: windowClaims.length,
      verified: windowClaims.filter((row) => row.status === 'verified').length,
      savings: windowClaims.reduce((total, row) => total + Number(row.saving_amount || 0), 0),
      reviews: windowReviews.length,
      offers: liveOffersCount,
      menuItems: menuItemsCount,
    }
  }

  const recent: RecentActivity[] = claimEntries.slice(0, 20).map((row) => ({
    id: row.id,
    diner: row.diner,
    restaurant: restaurantName,
    status: row.status === 'verified' ? 'Verified' : row.status === 'expired' ? 'Expired' : 'Awaiting verification',
    date: pkShortDate(row.used_at),
    amount: row.saving_amount ? `PKR ${Number(row.saving_amount).toLocaleString('en-PK')}` : '—',
    daysAgo: (now - new Date(row.used_at).getTime()) / 86400000,
  }))

  return (
    <RestaurantOverview
      restaurantName={restaurantName}
      statsByPeriod={{
        7: statsForDays(7),
        30: statsForDays(30),
        90: statsForDays(90),
      }}
      activity={dates}
      recent={recent}
    />
  )
}
