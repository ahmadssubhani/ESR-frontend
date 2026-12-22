import type { SupabaseClient } from '@supabase/supabase-js'

export type RestaurantSearchOptions = {
  query: string
  city?: string | null
  lat?: number | null
  lng?: number | null
  radiusM?: number | null
  limit?: number
}

export type RestaurantSearchMatch = {
  restaurant_id: string
  match_rank: number
  distance_m: number | null
}

export function normalizeRestaurantQuery(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

export function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

function words(value: string): string[] {
  return normalizeRestaurantQuery(value).split(' ').filter(Boolean)
}

function isWordStartMatch(name: string, query: string): boolean {
  const normalizedName = normalizeRestaurantQuery(name)
  return words(normalizedName).some((word) => word.startsWith(query))
}

function similarity(left: string, right: string): number {
  const trigrams = (value: string) => {
    const padded = `  ${value} `
    return new Set(Array.from({ length: Math.max(0, padded.length - 2) }, (_, index) => padded.slice(index, index + 3)))
  }
  const a = trigrams(left)
  const b = trigrams(right)
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const gram of a) if (b.has(gram)) shared++
  return (2 * shared) / (a.size + b.size)
}

export function restaurantMatchesQuery(
  restaurant: { name: string; cuisine?: string | null; category?: string | null; category_names?: string[] | null; area?: string | null; tags?: string[] | null },
  rawQuery: string
): boolean {
  const query = normalizeRestaurantQuery(rawQuery)
  if (!query) return true
  if (query.length === 1) return words(restaurant.name).some((word) => word.startsWith(query))
  const fields = [restaurant.name, restaurant.cuisine, restaurant.category, restaurant.area, ...(restaurant.category_names || []), ...(restaurant.tags || [])]
    .filter(Boolean)
    .map((field) => normalizeRestaurantQuery(field || ''))
  const haystack = fields.join(' ')
  return words(query).every((word) =>
    haystack.includes(word) || (word.length >= 3 && similarity(normalizeRestaurantQuery(restaurant.name), word) >= 0.3)
  )
}

export function rankRestaurantMatches<T extends { name: string; lat?: number | null; lng?: number | null; rating?: number | null }>(
  candidates: T[],
  rawQuery: string,
  origin?: { lat: number; lng: number } | null
): T[] {
  const query = normalizeRestaurantQuery(rawQuery)
  const ranked = [...candidates]
  const rank = (name: string) => {
    const normalized = normalizeRestaurantQuery(name)
    if (normalized.startsWith(query)) return 0
    if (isWordStartMatch(normalized, query)) return 1
    if (normalized.includes(query)) return 2
    return 3
  }
  const distance = (item: T) => {
    if (!origin || item.lat == null || item.lng == null) return null
    const toRadians = (degrees: number) => (degrees * Math.PI) / 180
    const dLat = toRadians(item.lat - origin.lat)
    const dLng = toRadians(item.lng - origin.lng)
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(origin.lat)) * Math.cos(toRadians(item.lat)) * Math.sin(dLng / 2) ** 2
    return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  }
  return ranked.sort((a, b) => {
    const rankDifference = rank(a.name) - rank(b.name)
    if (rankDifference) return rankDifference
    const distanceA = distance(a)
    const distanceB = distance(b)
    if (distanceA !== null && distanceB !== null && distanceA !== distanceB) return distanceA - distanceB
    return (b.rating || 0) - (a.rating || 0) || a.name.localeCompare(b.name)
  })
}

const ID_BATCH_SIZE = 150

export async function loadRestaurantSearchRows<T>(
  supabase: SupabaseClient,
  select: string,
  options: RestaurantSearchOptions
): Promise<{ rows: T[]; error: string | null }> {
  const query = normalizeRestaurantQuery(options.query)
  if (!query) return { rows: [], error: null }
  const { data: matches, error: matchError } = await supabase.rpc('search_restaurants_ranked', {
    p_query: query,
    p_city: options.city || null,
    p_lat: options.lat ?? null,
    p_lng: options.lng ?? null,
    p_radius_m: options.radiusM ?? null,
    p_limit: options.limit ?? 2000,
  })
  if (matchError) return { rows: [], error: matchError.message }
  const ranked = (matches || []) as RestaurantSearchMatch[]
  if (!ranked.length) return { rows: [], error: null }
  // Fetch rows in small batches: thousands of IDs in one `in()` filter exceed URL length limits.
  const ids = ranked.map((row) => row.restaurant_id)
  const batches: string[][] = []
  for (let i = 0; i < ids.length; i += ID_BATCH_SIZE) batches.push(ids.slice(i, i + ID_BATCH_SIZE))
  const results = await Promise.all(batches.map((batch) =>
    supabase.from('restaurants').select(select).eq('is_active', true).or('needs_review.is.null,needs_review.eq.false').in('id', batch)
  ))
  const failed = results.find((result) => result.error)
  if (failed?.error) return { rows: [], error: failed.error.message }
  const data = results.flatMap((result) => (result.data || []) as unknown[])
  const byId = new Map((data as Array<T & { id: string }>).map((row) => [String(row.id), row]))
  return { rows: ranked.flatMap((match) => {
    const row = byId.get(match.restaurant_id)
    return row ? [row as T] : []
  }), error: null }
}
