/**
 * Validation for the details a restaurant owner edits on "My restaurant".
 * Used by the form (as the user types) and by PUT /api/restaurants/[id] (authoritative).
 */
export const DETAIL_LIMITS = {
  name: 120,
  city: 60,
  area: 80,
  address: 250,
  phone_number: 20,
  email: 120,
  website: 200,
  opening_hours: 200,
  description: 1500,
  categories: 8,
  category: 40,
  amenities: 20,
  amenity: 40,
} as const

export type RestaurantDetails = {
  name: string
  city: string
  area: string
  address: string
  category_names: string[]
  lat: number | null
  lng: number | null
  phone_number: string
  email: string | null
  website: string | null
  average_spend: number | null
  opening_hours: string | null
  is_active: boolean
  amenities: string[]
  description: string | null
}

export type DetailField = keyof RestaurantDetails
export type DetailErrors = Partial<Record<DetailField, string>>

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE = /^\+?[0-9][0-9 ()-]{5,18}[0-9]$/

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function optionalNumber(value: unknown): number | null | 'invalid' {
  if (value === null || value === undefined || value === '') return null
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(number) ? number : 'invalid'
}

/** Trimmed, non-empty, de-duplicated (case-insensitive) list of short labels. */
export function cleanLabels(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const label = item.trim().replace(/\s+/g, ' ')
    const key = label.toLowerCase()
    if (!label || seen.has(key)) continue
    seen.add(key)
    result.push(label)
  }
  return result
}

export function parseRestaurantDetails(body: unknown): { details: RestaurantDetails } | { errors: DetailErrors } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { errors: { name: 'Invalid restaurant details.' } }
  const input = body as Record<string, unknown>
  const errors: DetailErrors = {}

  const name = text(input.name)
  const city = text(input.city)
  const area = text(input.area)
  const address = text(input.address)
  const phone = text(input.phone_number)
  const email = text(input.email)
  const website = text(input.website)
  const openingHours = text(input.opening_hours)
  const description = text(input.description)

  if (!name) errors.name = 'Enter the restaurant name.'
  else if (name.length > DETAIL_LIMITS.name) errors.name = `Use up to ${DETAIL_LIMITS.name} characters.`
  if (!city) errors.city = 'Choose a city.'
  else if (city.length > DETAIL_LIMITS.city) errors.city = `Use up to ${DETAIL_LIMITS.city} characters.`
  if (!area) errors.area = 'Enter the area or neighbourhood.'
  else if (area.length > DETAIL_LIMITS.area) errors.area = `Use up to ${DETAIL_LIMITS.area} characters.`
  if (!address) errors.address = 'Enter the full street address.'
  else if (address.length > DETAIL_LIMITS.address) errors.address = `Use up to ${DETAIL_LIMITS.address} characters.`
  if (!phone) errors.phone_number = 'Enter the restaurant phone number.'
  else if (!PHONE.test(phone)) errors.phone_number = 'Enter a valid phone number, e.g. +92 42 1234567.'
  if (email && (email.length > DETAIL_LIMITS.email || !EMAIL.test(email))) errors.email = 'Enter a valid email address.'
  if (website) {
    let valid = website.length <= DETAIL_LIMITS.website
    try {
      const url = new URL(website)
      valid = valid && (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.')
    } catch {
      valid = false
    }
    if (!valid) errors.website = 'Enter a full web address starting with https://'
  }
  if (openingHours.length > DETAIL_LIMITS.opening_hours) errors.opening_hours = `Use up to ${DETAIL_LIMITS.opening_hours} characters.`
  if (description.length > DETAIL_LIMITS.description) errors.description = `Use up to ${DETAIL_LIMITS.description} characters.`

  const lat = optionalNumber(input.lat)
  const lng = optionalNumber(input.lng)
  if (lat === 'invalid' || (lat !== null && (lat < -90 || lat > 90))) errors.lat = 'Latitude must be between -90 and 90.'
  if (lng === 'invalid' || (lng !== null && (lng < -180 || lng > 180))) errors.lng = 'Longitude must be between -180 and 180.'
  if (!errors.lat && !errors.lng && (lat === null) !== (lng === null)) {
    errors[lat === null ? 'lat' : 'lng'] = 'Enter both latitude and longitude, or leave both empty.'
  }

  const spend = optionalNumber(input.average_spend)
  if (spend === 'invalid' || (spend !== null && (spend < 0 || spend > 1_000_000))) {
    errors.average_spend = 'Enter an amount in PKR between 0 and 1,000,000.'
  }

  if (input.is_active !== undefined && typeof input.is_active !== 'boolean') errors.is_active = 'Choose Active or Paused.'

  const categories = cleanLabels(input.category_names)
  if (categories.length > DETAIL_LIMITS.categories) errors.category_names = `Choose up to ${DETAIL_LIMITS.categories} categories.`
  else if (categories.some((item) => item.length > DETAIL_LIMITS.category)) {
    errors.category_names = `Each category can be up to ${DETAIL_LIMITS.category} characters.`
  }

  const amenities = cleanLabels(input.amenities)
  if (amenities.length > DETAIL_LIMITS.amenities) errors.amenities = `Add up to ${DETAIL_LIMITS.amenities} amenities.`
  else if (amenities.some((item) => item.length > DETAIL_LIMITS.amenity)) {
    errors.amenities = `Each amenity can be up to ${DETAIL_LIMITS.amenity} characters.`
  }

  if (Object.keys(errors).length) return { errors }
  return {
    details: {
      name,
      city,
      area,
      address,
      category_names: categories,
      lat: lat as number | null,
      lng: lng as number | null,
      phone_number: phone,
      email: email || null,
      website: website || null,
      average_spend: spend === null ? null : Math.round(spend as number),
      opening_hours: openingHours || null,
      is_active: input.is_active !== false,
      amenities,
      description: description || null,
    },
  }
}
