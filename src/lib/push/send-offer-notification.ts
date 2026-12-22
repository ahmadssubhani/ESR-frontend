import 'server-only'
import { randomInt } from 'node:crypto'
import { sendNotification, setVapidDetails } from 'web-push'
import { createServiceClient } from '@/lib/supabase/server'
import { isPubliclyVisible } from '@/lib/restaurant-visibility'
import { vapidSubject } from '@/lib/push/vapid-subject'
import type { Database } from '@/types/database'

type PushSubscriptionRow = Database['public']['Tables']['push_subscriptions']['Row']

type OfferNotificationData = {
  id: string
  restaurant_id: string
  name: string
  description: string | null
  discount_percent: number | null
  original_price: number
  discounted_price: number
  valid_from: string
  valid_till: string
  status: string
  approval_status: boolean
}

function configureVapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = vapidSubject(process.env.VAPID_SUBJECT)
  if (!publicKey || !privateKey || !subject) {
    throw new Error('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT (an email address) are required.')
  }
  setVapidDetails(subject, publicKey, privateKey)
}

async function loadOffer(offerId: string): Promise<OfferNotificationData | null> {
  const admin = createServiceClient()
  const { data: offer, error } = await admin
    .from('offers')
    .select('id, restaurant_id, name, description, discount_percent, original_price, discounted_price, valid_from, valid_till, status, approval_status')
    .eq('id', offerId)
    .maybeSingle()
  if (error) throw error
  return offer
}

async function loadRestaurantName(restaurantId: string): Promise<string> {
  const admin = createServiceClient()
  const { data, error } = await admin.from('restaurants').select('name').eq('id', restaurantId).single()
  if (error) throw error
  return data.name
}

async function claimOffer(offerId: string, marker: 'notified_at' | 'ending_soon_notified_at') {
  const admin = createServiceClient()
  const timestamp = new Date().toISOString()
  const query = marker === 'notified_at'
    ? admin.from('offers').update({ notified_at: timestamp })
    : admin.from('offers').update({ ending_soon_notified_at: timestamp })
  const { data, error } = await query
    .eq('id', offerId)
    .eq('status', 'active')
    .eq('approval_status', true)
    .is(marker, null)
    .select('id')
  if (error) throw error
  return Boolean(data?.length)
}

function percentOff(offer: OfferNotificationData) {
  if (offer.discount_percent != null) return Math.round(offer.discount_percent)
  if (offer.original_price <= 0) return 0
  return Math.round((offer.original_price - offer.discounted_price) / offer.original_price * 100)
}

function failureStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object' || !('statusCode' in error)) return undefined
  const statusCode = error.statusCode
  return typeof statusCode === 'number' ? statusCode : undefined
}

async function sendToFollowers(offer: OfferNotificationData, endingSoon: boolean) {
  const admin = createServiceClient()
  const { data: follows, error: followError } = await admin
    .from('restaurant_follows')
    .select('user_id')
    .eq('restaurant_id', offer.restaurant_id)
  if (followError) throw followError
  const followedUserIds = [...new Set((follows ?? []).map((follow) => follow.user_id))]
  if (!followedUserIds.length) return

  const { data: settings, error: settingsError } = await admin
    .from('notification_settings')
    .select('user_id, offers_enabled')
    .in('user_id', followedUserIds)
  if (settingsError) throw settingsError
  const disabledUsers = new Set((settings ?? []).filter((setting) => !setting.offers_enabled).map((setting) => setting.user_id))
  const recipientIds = followedUserIds.filter((userId) => !disabledUsers.has(userId))
  if (!recipientIds.length) return

  const { data: subscriptions, error: subscriptionError } = await admin
    .from('push_subscriptions')
    .select('*')
    .in('user_id', recipientIds)
  if (subscriptionError) throw subscriptionError
  if (!subscriptions?.length) return

  const restaurantName = await loadRestaurantName(offer.restaurant_id)
  const description = offer.description?.trim() || (endingSoon ? 'This offer ends within 24 hours.' : 'A new offer is waiting for you.')
  const payload = JSON.stringify({
    title: `${percentOff(offer)}% off at ${restaurantName}`,
    body: endingSoon ? `${description.slice(0, 130)}${description.length > 130 ? '…' : ''} Ends within 24 hours.` : description.slice(0, 160),
    url: `/offers/${offer.id}`,
    icon: '/icon.svg',
  })

  await deliver(subscriptions, payload)
}

/** Sends one payload to each subscription; removes subscriptions the push service says are gone. */
async function deliver(subscriptions: PushSubscriptionRow[], payload: string) {
  const admin = createServiceClient()
  const results = await Promise.allSettled(subscriptions.map((subscription) =>
    sendNotification({
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    }, payload)
  ))

  const expiredSubscriptions: PushSubscriptionRow[] = []
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') return
    const subscription = subscriptions[index]
    const statusCode = failureStatus(result.reason)
    if (statusCode === 404 || statusCode === 410) {
      expiredSubscriptions.push(subscription)
    } else {
      console.error(`Push delivery failed for subscription ${subscription.id}:`, result.reason)
    }
  })

  const cleanupResults = await Promise.allSettled(expiredSubscriptions.map(async (subscription) => {
    const { error } = await admin.from('push_subscriptions').delete().eq('id', subscription.id)
    if (error) throw error
  }))
  cleanupResults.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.error(`Could not remove expired push subscription ${expiredSubscriptions[index].id}:`, result.reason)
    }
  })
  const delivered = results.filter((result) => result.status === 'fulfilled').length
  return { delivered, expired: expiredSubscriptions.length, failed: results.length - delivered - expiredSubscriptions.length }
}

/** A test push to the signed-in person's own devices only, so they can check notifications work. */
export async function sendTestNotification(userId: string) {
  configureVapid()
  const { data: subscriptions, error } = await createServiceClient().from('push_subscriptions').select('*').eq('user_id', userId)
  if (error) throw error
  if (!subscriptions?.length) return { delivered: 0, expired: 0, failed: 0, devices: 0 }
  const payload = JSON.stringify({
    title: 'ESR notifications are working',
    body: 'You will get a notification like this when a restaurant you follow publishes a new offer.',
    url: '/profile',
    icon: '/icon.svg',
  })
  return { ...(await deliver(subscriptions, payload)), devices: subscriptions.length }
}

export async function sendOfferNotification(offerId: string) {
  configureVapid()
  const offer = await loadOffer(offerId)
  if (!offer || offer.status !== 'active' || !offer.approval_status || new Date(offer.valid_till).getTime() <= Date.now()) return false
  // Never announce offers of a restaurant diners cannot see (paused or under ESR review).
  const { data: restaurant, error } = await createServiceClient().from('restaurants').select('is_active, needs_review').eq('id', offer.restaurant_id).single()
  if (error) throw error
  if (!isPubliclyVisible(restaurant)) return false
  if (!(await claimOffer(offer.id, 'notified_at'))) return false
  await sendToFollowers(offer, false)
  return true
}

export async function sendEndingSoonOfferNotifications() {
  configureVapid()
  const admin = createServiceClient()
  const now = new Date()
  const cutoff = new Date(now.getTime() + 24 * 60 * 60 * 1000)
  const { data: offers, error } = await admin
    .from('offers')
    .select('id')
    .eq('status', 'active')
    .eq('approval_status', true)
    .gt('valid_till', now.toISOString())
    .lte('valid_till', cutoff.toISOString())
    .is('ending_soon_notified_at', null)
  if (error) throw error

  const results = await Promise.allSettled((offers ?? []).map(async ({ id }) => {
    const offer = await loadOffer(id)
    if (!offer) return false
    // Hidden restaurants (paused or under ESR review) are never announced.
    const { data: restaurant, error: restaurantError } = await admin.from('restaurants').select('is_active, needs_review').eq('id', offer.restaurant_id).single()
    if (restaurantError) throw restaurantError
    if (!isPubliclyVisible(restaurant) || !(await claimOffer(id, 'ending_soon_notified_at'))) return false
    await sendToFollowers(offer, true)
    return true
  }))
  const failed = results.filter((result) => result.status === 'rejected')
  failed.forEach((result) => {
    if (result.status === 'rejected') console.error('Could not process an ending-soon offer:', result.reason)
  })
  if (failed.length) throw new Error(`${failed.length} ending-soon offer notification task(s) failed.`)
  return results.filter((result) => result.status === 'fulfilled' && result.value).length
}

const PROMO_MIN_GAP_MS = 60 * 60 * 1000

/**
 * Promo push to everyone with offer notifications on: "Up to 25% off at <restaurant>". The
 * restaurant is the one given, or a random visible restaurant with a photo. At most one promo
 * per hour (admin) and one automatic promo a day (cron). Returns what was sent.
 */
export async function sendPromoNotification(options: { restaurantId?: string | null; automatic?: boolean } = {}) {
  configureVapid()
  const admin = createServiceClient()
  const { data: settings, error: settingsError } = await admin
    .from('esr_settings')
    .select('default_min_percent, default_max_percent, daily_promo_push, last_promo_push_at')
    .eq('id', true)
    .single()
  if (settingsError) throw settingsError
  const lastAt = settings.last_promo_push_at ? new Date(settings.last_promo_push_at).getTime() : 0
  if (options.automatic) {
    if (!settings.daily_promo_push) return { sent: false as const, reason: 'Daily promo notifications are off.' }
    if (Date.now() - lastAt < 20 * 60 * 60 * 1000) return { sent: false as const, reason: 'A promo was already sent today.' }
  } else if (Date.now() - lastAt < PROMO_MIN_GAP_MS) {
    return { sent: false as const, reason: 'A promo was sent less than an hour ago. Try again later.' }
  }

  let restaurant: { id: string; name: string; is_active: boolean; needs_review: boolean | null } | null = null
  if (options.restaurantId) {
    const { data, error } = await admin.from('restaurants').select('id, name, is_active, needs_review').eq('id', options.restaurantId).maybeSingle()
    if (error) throw error
    if (!data || !isPubliclyVisible(data)) return { sent: false as const, reason: 'That restaurant is not visible to diners.' }
    restaurant = data
  } else {
    const visible = () => admin.from('restaurants').select('id, name, is_active, needs_review', { count: 'exact' }).eq('is_active', true).or('needs_review.is.null,needs_review.eq.false').not('cover_url', 'is', null)
    const { count, error: countError } = await visible().range(0, 0)
    if (countError) throw countError
    if (!count) return { sent: false as const, reason: 'No visible restaurant with a photo to promote.' }
    const offset = randomInt(0, count)
    const { data, error } = await visible().order('id').range(offset, offset)
    if (error) throw error
    restaurant = data?.[0] ?? null
    if (!restaurant) return { sent: false as const, reason: 'No visible restaurant to promote.' }
  }

  const { data: subscriptions, error: subscriptionError } = await admin.from('push_subscriptions').select('*')
  if (subscriptionError) throw subscriptionError
  const { data: optedOut, error: optOutError } = await admin.from('notification_settings').select('user_id').eq('offers_enabled', false)
  if (optOutError) throw optOutError
  const off = new Set((optedOut ?? []).map((row) => row.user_id))
  const recipients = (subscriptions ?? []).filter((subscription) => !off.has(subscription.user_id))

  // Recorded before sending, so two clicks cannot send twice.
  const { error: stampError } = await admin.from('esr_settings').update({ last_promo_push_at: new Date().toISOString() }).eq('id', true)
  if (stampError) throw stampError
  if (!recipients.length) return { sent: true as const, restaurant: restaurant.name, devices: 0, delivered: 0 }

  const min = Math.round(Number(settings.default_min_percent))
  const max = Math.round(Number(settings.default_max_percent))
  const payload = JSON.stringify({
    title: `Up to ${max}% off at ${restaurant.name}`,
    body: `Review your meal there to unlock a surprise discount of ${min}–${max}% off your bill.`,
    url: `/restaurants/${restaurant.id}`,
    icon: '/icon.svg',
  })
  const result = await deliver(recipients, payload)
  return { sent: true as const, restaurant: restaurant.name, devices: recipients.length, delivered: result.delivered }
}
