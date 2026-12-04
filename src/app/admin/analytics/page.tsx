import AdminAnalytics, { type AnalyticsClaimSample, type AnalyticsPoint } from '@/components/admin/AdminAnalytics'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'
import { getPreviewClaims, PREVIEW_REVIEWS } from '@/lib/workspace-preview'

type ClaimRow = {
  id: string
  status: string
  used_at: string
  saving_amount: number | null
  offers: { name: string; restaurants: { name: string } | null } | null
}
type TimestampRow = { created_at: string; role: string }

function currentTimestamp() {
  return Date.now()
}

function dayInPakistan(value: string | Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))
}

function shortDatePakistan(value: string | Date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    day: 'numeric',
    month: 'short',
  }).format(new Date(value))
}

export default async function AnalyticsPage() {
  const ctx = await getAdminWorkspaceContext()
  const now = currentTimestamp()
  const since = new Date(now - 90 * 86400000).toISOString()

  let claimEntries: { used_at: string; status: string; saving_amount: number | null; restaurant: string; offer: string }[] = []
  let reviewTimestamps: string[] = []
  let dinerTimestamps: string[] = []

  if (ctx.mode === 'preview') {
    claimEntries = getPreviewClaims(now).map((c) => ({
      used_at: c.issued,
      status: c.rawStatus,
      saving_amount: c.saving,
      restaurant: c.restaurant,
      offer: c.offer_name,
    }))
    reviewTimestamps = PREVIEW_REVIEWS.map((r) => r.created_at)
    dinerTimestamps = [
      new Date(now - 2 * 86400000).toISOString(),
      new Date(now - 5 * 86400000).toISOString(),
      new Date(now - 9 * 86400000).toISOString(),
    ]
  } else {
    const [{ data: claims }, { data: reviews }, { data: diners }] = await Promise.all([
      ctx.supabase.from('user_coupons').select('id, status, used_at, saving_amount, offers(name, restaurants(name))').gte('used_at', since).order('used_at'),
      ctx.supabase.from('reviews').select('created_at').gte('created_at', since),
      ctx.supabase.from('profiles').select('created_at, role').in('role', ['customer', 'diner']).gte('created_at', since),
    ])
    claimEntries = ((claims || []) as unknown as ClaimRow[]).map((c) => ({
      used_at: c.used_at,
      status: c.status,
      saving_amount: c.saving_amount,
      restaurant: c.offers?.restaurants?.name || 'Restaurant',
      offer: c.offers?.name || 'Offer',
    }))
    reviewTimestamps = (reviews || []).map((item: { created_at: string }) => item.created_at)
    dinerTimestamps = ((diners || []) as TimestampRow[]).map((item) => item.created_at)
  }

  const points: AnalyticsPoint[] = []
  for (let offset = 89; offset >= 0; offset -= 1) {
    const date = new Date(now - offset * 86400000)
    const day = dayInPakistan(date)
    const dayClaims = claimEntries.filter((item) => dayInPakistan(item.used_at) === day)
    points.push({
      date: shortDatePakistan(date),
      claims: dayClaims.length,
      verified: dayClaims.filter((item) => item.status === 'verified').length,
      savings: dayClaims.reduce((total, item) => total + Number(item.saving_amount || 0), 0),
      reviews: reviewTimestamps.filter((ts) => dayInPakistan(ts) === day).length,
      newDiners: dinerTimestamps.filter((ts) => dayInPakistan(ts) === day).length,
    })
  }

  const claimSamples: AnalyticsClaimSample[] = claimEntries.map((c) => ({
    restaurant: c.restaurant,
    offer: c.offer,
    daysAgo: (now - new Date(c.used_at).getTime()) / 86400000,
  }))

  return <AdminAnalytics data={points} claimSamples={claimSamples} />
}
