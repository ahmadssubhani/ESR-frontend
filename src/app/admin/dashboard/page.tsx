import AdminOverview, { type ActivityPoint, type PeriodStats, type RecentActivity } from '@/components/admin/AdminOverview'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'
import { getPreviewClaims, PREVIEW_OFFERS, PREVIEW_RESTAURANTS, PREVIEW_REVIEWS } from '@/lib/workspace-preview'

type ClaimRow = {
  id: string
  status: string
  used_at: string
  bill_amount: number | null
  saving_amount: number | null
  profiles: { full_name: string | null } | null
  offers: { name: string; restaurants: { name: string } | null } | null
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

export default async function AdminDashboard() {
  const ctx = await getAdminWorkspaceContext()
  const now = currentTimestamp()
  const since = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString()

  let restaurantsCount = 0
  let liveOffersCount = 0
  let reviewTimestamps: string[] = []
  let claimEntries: { id: string; diner: string; restaurant: string; status: string; used_at: string; saving_amount: number | null }[] = []

  if (ctx.mode === 'preview') {
    restaurantsCount = PREVIEW_RESTAURANTS.filter((r) => r.is_active).length
    liveOffersCount = PREVIEW_OFFERS.filter((o) => o.status === 'active').length
    reviewTimestamps = PREVIEW_REVIEWS.map((r) => r.created_at)
    claimEntries = getPreviewClaims(now).map((c) => ({
      id: c.id,
      diner: c.diner,
      restaurant: c.restaurant,
      status: c.rawStatus,
      used_at: c.issued,
      saving_amount: c.saving,
    }))
  } else {
    const [
      { count: restaurants },
      { count: liveOffers },
      { data: reviews },
      { data: claims },
    ] = await Promise.all([
      ctx.supabase.from('restaurants').select('*', { count: 'exact', head: true }).eq('is_active', true),
      ctx.supabase.from('offers').select('*', { count: 'exact', head: true }).eq('approval_status', true).eq('status', 'active'),
      ctx.supabase.from('reviews').select('created_at').gte('created_at', since),
      ctx.supabase
        .from('user_coupons')
        .select('id, status, used_at, bill_amount, saving_amount, profiles(full_name), offers(name, restaurants(name))')
        .gte('used_at', since)
        .order('used_at', { ascending: false })
        .limit(1000),
    ])
    restaurantsCount = restaurants || 0
    liveOffersCount = liveOffers || 0
    reviewTimestamps = (reviews || []).map((row) => row.created_at)
    claimEntries = ((claims || []) as unknown as ClaimRow[]).map((row) => ({
      id: row.id,
      diner: row.profiles?.full_name || 'Diner',
      restaurant: row.offers?.restaurants?.name || 'Restaurant',
      status: row.status,
      used_at: row.used_at,
      saving_amount: row.saving_amount,
    }))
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

  function statsForDays(days: 7 | 30 | 90): PeriodStats {
    const cutoff = now - days * 86400000
    const windowClaims = claimEntries.filter((row) => new Date(row.used_at).getTime() >= cutoff)
    const windowReviews = reviewTimestamps.filter((ts) => new Date(ts).getTime() >= cutoff)
    return {
      restaurants: restaurantsCount,
      claims: windowClaims.length,
      verified: windowClaims.filter((row) => row.status === 'verified').length,
      savings: windowClaims.reduce((total, row) => total + Number(row.saving_amount || 0), 0),
      reviews: windowReviews.length,
      offers: liveOffersCount,
    }
  }

  const statsByPeriod: Record<7 | 30 | 90, PeriodStats> = {
    7: statsForDays(7),
    30: statsForDays(30),
    90: statsForDays(90),
  }

  const recent: RecentActivity[] = claimEntries.slice(0, 20).map((row) => ({
    id: row.id,
    diner: row.diner,
    restaurant: row.restaurant,
    status: row.status === 'verified' ? 'Verified' : row.status === 'expired' ? 'Expired' : 'Awaiting verification',
    date: pkShortDate(row.used_at),
    amount: row.saving_amount ? `PKR ${Number(row.saving_amount).toLocaleString('en-PK')}` : '—',
    daysAgo: (now - new Date(row.used_at).getTime()) / 86400000,
  }))

  return (
    <AdminOverview
      name={ctx.fullName.split(/\s+/)[0] || 'Admin'}
      statsByPeriod={statsByPeriod}
      activity={dates}
      recent={recent}
    />
  )
}
