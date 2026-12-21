export const FSQ_SEARCH_URL = 'https://places-api.foursquare.com/places/search'
export const FSQ_API_VERSION = '2025-06-17'
export const FSQ_FOOD_CATEGORY_ID = '4d4b7105d754a06374d81259'
export const FSQ_MAX_LIMIT = 50

export type FsqCategory = {
  fsq_category_id?: string
  name?: string
  short_name?: string
  plural_name?: string
}

export type FsqLocation = {
  address?: string
  formatted_address?: string
  locality?: string
  region?: string
  postcode?: string
  country?: string
}

export type FsqPlace = {
  fsq_place_id: string
  name?: string
  latitude?: number
  longitude?: number
  distance?: number
  categories?: FsqCategory[]
  location?: FsqLocation
  tel?: string
  website?: string
  email?: string
}

export type FsqCategoryQuery = {
  fsqCategoryIds: string[]
  query?: string
}

const CATEGORY_MAP: Record<string, FsqCategoryQuery> = {
  burger: { fsqCategoryIds: ['4bf58dd8d48988d16c941735'] },
  pizza: { fsqCategoryIds: ['4bf58dd8d48988d1ca941735'] },
  bbq: { fsqCategoryIds: ['4bf58dd8d48988d1df931735'] },
  biryani: { fsqCategoryIds: [FSQ_FOOD_CATEGORY_ID], query: 'biryani' },
  karahi: { fsqCategoryIds: [FSQ_FOOD_CATEGORY_ID], query: 'karahi' },
  chinese: { fsqCategoryIds: ['4bf58dd8d48988d145941735'] },
  'fast-food': { fsqCategoryIds: ['4bf58dd8d48988d16e941735'] },
  cafe: { fsqCategoryIds: ['4bf58dd8d48988d16d941735', '4bf58dd8d48988d1e0931735'] },
  desserts: {
    fsqCategoryIds: [
      '4bf58dd8d48988d16a941735',
      '4bf58dd8d48988d1c9941735',
      '4bf58dd8d48988d1d0941735',
    ],
  },
  breakfast: { fsqCategoryIds: ['4bf58dd8d48988d143941735'] },
}

export function getRestaurantFinderKey(): string | null {
  return (
    process.env['restaurant-finder-key'] ||
    process.env.RESTAURANT_FINDER_KEY ||
    process.env.FOURSQUARE_API_KEY ||
    null
  )
}

export function fsqCategoryFilterForSlug(slug: string | null | undefined): FsqCategoryQuery {
  const normalized = (slug || '').trim().toLowerCase()
  return CATEGORY_MAP[normalized] ?? { fsqCategoryIds: [FSQ_FOOD_CATEGORY_ID] }
}

export function parseNextCursor(linkHeader: string | null): string | null {
  if (!linkHeader) return null
  for (const part of linkHeader.split(',')) {
    if (!/rel=["']?next["']?/i.test(part)) continue
    const match = part.match(/<([^>]+)>/)
    if (!match) continue
    try {
      const nextUrl = new URL(match[1])
      const cursor = nextUrl.searchParams.get('cursor')
      if (cursor) return cursor
    } catch {
      // ignore malformed Link header URL
    }
  }
  return null
}

export function formatFsqAddress(location: FsqLocation | undefined): string {
  if (!location) return ''
  const parts = [location.formatted_address, location.address, location.locality, location.region]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
  return parts[0] || ''
}

export function primaryFsqCategoryLabel(categories: FsqCategory[] | undefined): string {
  const first = categories?.[0]
  return first?.short_name?.trim() || first?.name?.trim() || 'Restaurant'
}

export function fsqCuisineLabel(categories: FsqCategory[] | undefined): string | null {
  if (!categories || categories.length === 0) return null
  const label = categories[0]?.name?.trim() || categories[0]?.short_name?.trim()
  return label || null
}

export type FsqSearchOptions = {
  apiKey: string
  lat?: number
  lng?: number
  radiusM?: number
  near?: string
  query?: string
  fsqCategoryIds?: string[]
  limit?: number
  sort?: 'RELEVANCE' | 'DISTANCE' | 'RATING' | 'POPULARITY'
  cursor?: string | null
  timeoutMs?: number
}

export async function searchFoursquarePlaces(
  options: FsqSearchOptions
): Promise<{ ok: true; results: FsqPlace[]; nextCursor: string | null } | { ok: false; status: number }> {
  const params = new URLSearchParams()
  if (typeof options.lat === 'number' && typeof options.lng === 'number') {
    params.set('ll', `${options.lat},${options.lng}`)
    if (typeof options.radiusM === 'number') {
      params.set('radius', String(Math.round(options.radiusM)))
    }
  } else if (options.near) {
    params.set('near', options.near)
  }

  const categoryIds =
    options.fsqCategoryIds && options.fsqCategoryIds.length > 0
      ? options.fsqCategoryIds
      : [FSQ_FOOD_CATEGORY_ID]
  params.set('fsq_category_ids', categoryIds.join(','))

  if (options.query) params.set('query', options.query)
  params.set('limit', String(Math.min(FSQ_MAX_LIMIT, Math.max(1, options.limit ?? FSQ_MAX_LIMIT))))
  if (options.sort) params.set('sort', options.sort)
  if (options.cursor) params.set('cursor', options.cursor)

  try {
    const res = await fetch(`${FSQ_SEARCH_URL}?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        Accept: 'application/json',
        'X-Places-Api-Version': FSQ_API_VERSION,
      },
      signal: options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : undefined,
    })

    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      console.error('Foursquare places failed', res.status, detail.slice(0, 300))
      return { ok: false, status: res.status }
    }

    const data = (await res.json()) as { results?: FsqPlace[] }
    const nextCursor = parseNextCursor(res.headers.get('link'))
    return { ok: true, results: data.results || [], nextCursor }
  } catch (err) {
    console.error('Foursquare places request error:', err)
    return { ok: false, status: 502 }
  }
}
