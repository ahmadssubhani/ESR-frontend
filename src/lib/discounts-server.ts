import 'server-only'
import { randomInt } from 'node:crypto'
import { createServiceClient } from '@/lib/supabase/server'
import { DEFAULT_OFFER_NAME, mintShortCode, rulesFromSettings, type DiscountRules } from '@/lib/discounts'

type Db = ReturnType<typeof createServiceClient>

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function secureRandom() {
  return randomInt(0, 1_000_000_000) / 1_000_000_000
}

export async function loadDiscountRules(db: Db): Promise<DiscountRules> {
  const { data, error } = await db
    .from('esr_settings')
    .select('default_min_percent, default_max_percent, default_coupon_minutes, claim_cooldown_hours')
    .eq('id', true)
    .maybeSingle()
  if (error) console.error('Could not load ESR discount settings; using defaults:', error.message)
  return rulesFromSettings(data)
}

/** The restaurant's ESR default offer, created (approved, quietly) the first time it is needed. */
export async function ensureDefaultOffer(db: Db, restaurantId: string) {
  const fields = 'id, name, restaurant_id, valid_till'
  const existing = await db.from('offers').select(fields).eq('restaurant_id', restaurantId).eq('is_esr_default', true).maybeSingle()
  if (existing.error) throw existing.error
  if (existing.data) return existing.data
  const created = await db
    .from('offers')
    .insert({
      restaurant_id: restaurantId,
      name: DEFAULT_OFFER_NAME,
      description: 'A discount on your total bill, unlocked by reviewing your visit.',
      original_price: 0,
      discounted_price: 0,
      image_url: null,
      valid_from: new Date().toISOString(),
      valid_till: '2099-12-31T23:59:59Z',
      status: 'active',
      approval_status: true,
      is_redeemable: true,
      is_bumper: false,
      is_esr_default: true,
    })
    .select(fields)
    .single()
  if (!created.error) return created.data
  // Another request created it at the same moment.
  if (created.error.code === '23505') {
    const again = await db.from('offers').select(fields).eq('restaurant_id', restaurantId).eq('is_esr_default', true).single()
    if (again.error) throw again.error
    return again.data
  }
  throw created.error
}

export type ExternalPlace = { name?: unknown; address?: unknown; city?: unknown; area?: unknown; lat?: unknown; lng?: unknown; category?: unknown }

/**
 * A Discover place from Foursquare that is not in the database yet: find it (by Foursquare id,
 * then by name and area) or save it, and return its restaurant id.
 */
export async function importExternalRestaurant(db: Db, fsqId: string, place: ExternalPlace | null): Promise<{ id: string } | { error: string; status: number }> {
  const { data: fsqMatch, error: lookupError } = await db.from('restaurants').select('id').eq('fsq_place_id', fsqId).maybeSingle()
  if (lookupError) return { error: lookupError.message, status: 500 }
  if (fsqMatch) return { id: fsqMatch.id }
  if (typeof place?.name !== 'string' || !place.name.trim()) {
    return { error: 'Restaurant details are required to save this place.', status: 400 }
  }
  const values = {
    fsq_place_id: fsqId,
    name: place.name.trim(),
    address: typeof place.address === 'string' ? place.address : null,
    city: typeof place.city === 'string' ? place.city : null,
    area: typeof place.area === 'string' ? place.area : '',
    lat: typeof place.lat === 'number' ? place.lat : null,
    lng: typeof place.lng === 'number' ? place.lng : null,
    category_names: typeof place.category === 'string' ? [place.category] : [],
    is_active: true,
    source: 'foursquare',
  }
  let nameMatchQuery = db.from('restaurants').select('id').eq('name', values.name).eq('area', values.area)
  nameMatchQuery = values.city ? nameMatchQuery.eq('city', values.city) : nameMatchQuery.is('city', null)
  const { data: nameMatch, error: nameLookupError } = await nameMatchQuery.maybeSingle()
  if (nameLookupError) return { error: nameLookupError.message, status: 500 }
  if (nameMatch) {
    const { data, error } = await db.from('restaurants').update(values).eq('id', nameMatch.id).select('id').single()
    if (error || !data) return { error: error?.message || 'Could not save this restaurant.', status: 500 }
    return { id: data.id }
  }
  const { data, error } = await db.from('restaurants').insert(values).select('id').single()
  if (error || !data) return { error: error?.message || 'Could not save this restaurant.', status: 500 }
  return { id: data.id }
}

/** A short code that no claim at this restaurant used in the last 30 days. */
export async function freshVoucherCode(db: Db, restaurantId: string) {
  const since = new Date(Date.now() - 30 * 24 * 3_600_000).toISOString()
  for (let round = 0; round < 3; round += 1) {
    const candidates = [...new Set(Array.from({ length: 8 }, () => mintShortCode(secureRandom)))]
    const { data, error } = await db
      .from('user_coupons')
      .select('voucher_code')
      .eq('restaurant_id', restaurantId)
      .in('voucher_code', candidates)
      .gte('used_at', since)
    if (error) throw error
    const taken = new Set((data || []).map((row) => row.voucher_code))
    const code = candidates.find((candidate) => !taken.has(candidate))
    if (code) return code
  }
  throw new Error('Could not find a free voucher code.')
}
