import RestaurantOverview, { type ActivityPoint, type RecentActivity, type RestaurantPeriodStats } from '@/components/restaurant/RestaurantOverview'
import { WorkspaceError } from '@/components/workspace/WorkspaceUI'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'

type ClaimRow = {
  id: string
  status: string
  used_at: string
  verified_at: string | null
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

  const [restaurantResult, offersResult, menuResult, reviewsResult] = await Promise.all([
    ctx.db.from('restaurants').select('name').eq('id', ctx.restaurantId).single(),
    ctx.db.from('offers').select('id, status, approval_state, valid_till').eq('restaurant_id', ctx.restaurantId).eq('is_esr_default', false),
    ctx.db.from('menu_items').select('id', { count: 'exact', head: true }).eq('restaurant_id', ctx.restaurantId),
    ctx.db.from('reviews').select('created_at').eq('restaurant_id', ctx.restaurantId).neq('is_active', false).gte('created_at', since),
  ])
  const loadError = restaurantResult.error || offersResult.error || menuResult.error || reviewsResult.error
  if (loadError) {
    console.error('Overview load failed:', loadError.message)
    return <WorkspaceError eyebrow="OVERVIEW" title="Overview" message="Your overview could not be loaded. Refresh the page to try again." />
  }
  const restaurantName = restaurantResult.data?.name || 'Restaurant'
  const offers = offersResult.data || []
  // Live = what diners can claim right now: approved by ESR, active, not expired.
  const liveOffersCount = offers.filter((o) => o.status === 'active' && o.approval_state === 'approved' && new Date(o.valid_till).getTime() > now).length
  const menuItemsCount = menuResult.count || 0
  const reviewTimestamps = (reviewsResult.data || []).map((r) => r.created_at)

  let claimEntries: { id: string; diner: string; status: string; used_at: string; verified_at: string | null; saving_amount: number | null }[] = []
  const offerIds = offers.map((offer) => offer.id)
  if (offerIds.length) {
    // Claims made in the window, plus older claims verified in the window.
    const { data: claims, error: claimsError } = await ctx.db
      .from('user_coupons')
      .select('id, status, used_at, verified_at, saving_amount, profiles!user_coupons_user_id_fkey(full_name), offers(name)')
      .in('offer_id', offerIds)
      .or(`used_at.gte.${since},verified_at.gte.${since}`)
      .order('used_at', { ascending: false })
      .limit(2000)
    if (claimsError) {
      console.error('Overview claims load failed:', claimsError.message)
      return <WorkspaceError eyebrow="OVERVIEW" title="Overview" message="Your claims could not be loaded. Refresh the page to try again." />
    }
    claimEntries = ((claims || []) as unknown as ClaimRow[]).map((row) => ({
      id: row.id,
      diner: row.profiles?.full_name || 'Diner',
      status: row.status,
      used_at: row.used_at,
      verified_at: row.verified_at,
      saving_amount: row.saving_amount,
    }))
  }
  const verifiedEntries = claimEntries.filter((row) => row.status === 'verified' && row.verified_at)

  const dates: ActivityPoint[] = []
  for (let offset = 89; offset >= 0; offset -= 1) {
    const date = new Date(now - offset * 86400000)
    const day = pkDateKey(date)
    const verifiedThatDay = verifiedEntries.filter((row) => pkDateKey(row.verified_at!) === day)
    dates.push({
      date: pkShortDate(date),
      claims: claimEntries.filter((row) => new Date(row.used_at).getTime() >= Date.parse(since) && pkDateKey(row.used_at) === day).length,
      verified: verifiedThatDay.length,
      savings: verifiedThatDay.reduce((total, row) => total + Number(row.saving_amount || 0), 0),
    })
  }

  function statsForDays(days: 7 | 30 | 90): RestaurantPeriodStats {
    const cutoff = now - days * 86400000
    const windowClaims = claimEntries.filter((row) => new Date(row.used_at).getTime() >= cutoff)
    const windowVerified = verifiedEntries.filter((row) => new Date(row.verified_at!).getTime() >= cutoff)
    const windowReviews = reviewTimestamps.filter((ts) => new Date(ts).getTime() >= cutoff)
    return {
      claims: windowClaims.length,
      verified: windowVerified.length,
      savings: windowVerified.reduce((total, row) => total + Number(row.saving_amount || 0), 0),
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
