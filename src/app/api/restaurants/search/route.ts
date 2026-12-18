import { NextRequest, NextResponse } from 'next/server'
import { ALL_FOOD, getAreaGeo, getCategory, getCity, type City } from '@/lib/cities'
import {
  MATCH_RADIUS_M,
  WEBSITE_NEARBY_RADIUS_M,
  boundingBox,
  distanceMeters,
  normalizeRestaurantName,
  placeIdTag,
} from '@/lib/geo'
import { createServiceClient } from '@/lib/supabase/server'

/**
 * GET /api/restaurants/search
 *
 * City mode:  ?city=lahore&category=burger&q=&area=&pageToken=
 * Near me:    ?lat=24.86&lng=67.00&radius=800&category=&q=&pageToken=
 *
 * - city      required in city mode, slug from src/lib/cities.ts
 * - area      optional (city mode only). Known areas use fixed coordinates, others are geocoded.
 * - lat/lng   user position. When both are valid this mode wins over city.
 * - radius    metres, near-me mode only. Default 800, clamped to 100..5000.
 * - category  optional slug from CATEGORIES
 * - q         optional free text, wins over category
 * - pageToken optional, from the previous response's nextPageToken
 *
 * Nearby results combine Geoapify places with active restaurants in our own catalog.
 * Geoapify matches get their cover photo and REAL approved offers attached.
 *
 * Speed notes:
 * - Geoapify pages are fetched in parallel, never one after another.
 * - Our own database lookup runs at the same time and can never hold the response up for
 *   more than CATALOG_TIMEOUT_MS. If it is slow, catalog matches are skipped for that response
 *   and the response is cached only briefly.
 * - Foods Geoapify tags natively (see FAST_GEO) need only one call.
 * - The Server-Timing response header shows how long Geoapify and the database took.
 */

type GeoFeature = {
  properties?: {
    name?: string
    formatted?: string
    address_line1?: string
    address_line2?: string
    city?: string
    suburb?: string
    district?: string
    lat?: number
    lon?: number
    place_id?: string
    categories?: string[]
    datasource?: { raw?: Record<string, unknown> }
  }
}

type OfferRow = {
  id: string
  name: string
  description: string | null
  original_price: number | string
  discounted_price: number | string
  image_url: string | null
  valid_from: string
  valid_till: string
  minimum_bill: number | null
  maximum_saving: number | null
  approval_status: boolean
  is_redeemable: boolean
  is_bumper: boolean
  status: 'active' | 'paused'
  created_at: string
  updated_at: string
}

type CatalogRow = {
  id: string
  name: string
  address: string | null
  city: string | null
  area: string | null
  category_names: string[] | null
  lat: number | null
  lng: number | null
  geoapify_place_id: string | null
  cover_url: string | null
  tags: string[] | null
  offers: OfferRow[] | null
}

type ActiveOffer = {
  id: string
  name: string
  description: string | null
  original_price: number
  discounted_price: number
  discount_pct: number
  image_url: string | null
  valid_from: string
  valid_till: string
  minimum_bill: number | null
  maximum_saving: number | null
  created_at: string
  updated_at: string
}

type SearchResult = {
  id: string
  name: string
  address: string
  city: string | null
  area: string | null
  lat: number | null
  lng: number | null
  distanceM?: number
  rating: number | null
  ratingCount: number | null
  category: string
  cuisine: string | null
  photoUrl: string | null
  restaurantId: string | null
  offer: ActiveOffer | null
}

const PAGE_SIZE = 100
const MAX_OFFSET = 900 // if Geoapify rejects large offsets, set this back to 400
const MAX_PAGES = 3 // parallel Geoapify requests when a keyword filter is active
const MAX_NEARBY_PAGES = 5 // cap when fetching all places in an 800m circle
const AREA_RADIUS_M = 3000 // used only for geocoded (unlisted) areas
const DEFAULT_NEAR_RADIUS_M = WEBSITE_NEARBY_RADIUS_M
const GEO_TIMEOUT_MS = 8000
const CATALOG_TIMEOUT_MS = 2500
const ATTRIBUTION = 'Powered by Geoapify · © OpenStreetMap contributors'

/**
 * Geoapify categories that match a food type directly, so one call is enough and no
 * keyword filtering is needed. Only add a slug here after checking the category returns
 * results. If Geoapify rejects the categories (HTTP 400) the route falls back to the
 * broad food list plus keyword filter automatically.
 */
const FAST_GEO: Record<string, string[]> = {
  burger: ['catering.fast_food.burger', 'catering.restaurant.burger'],
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function geocodeArea(key: string, area: string, city: City) {
  const text = `${area}, ${city.name}, Pakistan`
  const url =
    `https://api.geoapify.com/v1/geocode/search` +
    `?text=${encodeURIComponent(text)}` +
    `&filter=countrycode:pk` +
    `&bias=proximity:${city.lng},${city.lat}` +
    `&limit=1&format=json&apiKey=${encodeURIComponent(key)}`
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) return null
    const data = (await res.json()) as { results?: { lat?: number; lon?: number }[] }
    const hit = data.results?.[0]
    if (typeof hit?.lat !== 'number' || typeof hit?.lon !== 'number') return null
    // Reject a geocode that landed in another city.
    if (distanceMeters(city.lat, city.lng, hit.lat, hit.lon) > city.radiusM * 1.5) return null
    return { lat: hit.lat, lng: hit.lon }
  } catch {
    return null
  }
}

function displayCategory(cats: string[]) {
  if (cats.includes('catering.cafe')) return 'cafe'
  if (cats.includes('catering.fast_food')) return 'fast food'
  return 'restaurant'
}

function cuisineOf(feature: GeoFeature): string | null {
  const raw = feature.properties?.datasource?.raw?.cuisine
  if (typeof raw !== 'string' || !raw) return null
  return raw.split(';')[0].replace(/_/g, ' ').trim() || null
}

function matchesKeywords(feature: GeoFeature, keywords: string[]) {
  const p = feature.properties || {}
  const raw = p.datasource?.raw || {}
  const hay = [
    (p.categories || []).join(' '),
    String(raw.cuisine ?? ''),
    p.name ?? '',
    String(raw['name:en'] ?? ''),
    String(raw.brand ?? ''),
  ]
    .join(' ')
    .toLowerCase()
  return keywords.some((k) => hay.includes(k))
}

function pickActiveOffer(offers: OfferRow[] | null): ActiveOffer | null {
  const now = Date.now()
  const live = (offers || [])
    .filter(
      (o) =>
        o.approval_status &&
        o.is_redeemable &&
        !o.is_bumper &&
        o.status === 'active' &&
        new Date(o.valid_from).getTime() <= now &&
        new Date(o.valid_till).getTime() >= now
    )
    .map((o) => {
      const original = Number(o.original_price) || 0
      const discounted = Number(o.discounted_price) || 0
      return {
        id: o.id,
        name: o.name,
        description: o.description,
        original_price: original,
        discounted_price: discounted,
        discount_pct: original > 0 ? Math.round(100 - (discounted / original) * 100) : 0,
        image_url: o.image_url,
        valid_from: o.valid_from,
        valid_till: o.valid_till,
        minimum_bill: o.minimum_bill,
        maximum_saving: o.maximum_saving,
        created_at: o.created_at,
        updated_at: o.updated_at,
      } satisfies ActiveOffer
    })
    .sort((a, b) => b.discount_pct - a.discount_pct)
  return live[0] ?? null
}

/** Returns null when our own database could not be read (so the caller knows the data is incomplete). */
async function loadCatalog(
  lat: number,
  lng: number,
  radiusM: number,
  cityName: string | null
): Promise<CatalogRow[] | null> {
  try {
    const box = boundingBox(lat, lng, radiusM)
    const supabase = createServiceClient()
    let query = supabase
      .from('restaurants')
      .select(
        'id, name, address, city, area, category_names, lat, lng, geoapify_place_id, cover_url, tags, offers(id, name, description, original_price, discounted_price, image_url, valid_from, valid_till, minimum_bill, maximum_saving, approval_status, is_redeemable, is_bumper, status, created_at, updated_at)'
      )
      .eq('is_active', true)
      .or('needs_review.is.null,needs_review.eq.false')
    if (cityName) {
      query = query.ilike('city', cityName)
    } else {
      query = query
        .not('lat', 'is', null)
        .not('lng', 'is', null)
        .gte('lat', box.minLat)
        .lte('lat', box.maxLat)
        .gte('lng', box.minLng)
        .lte('lng', box.maxLng)
    }
    const { data, error } = await query.limit(2000)
    if (error) {
      console.error('search: catalog lookup failed', error.message)
      return null
    }
    return (data || []) as unknown as CatalogRow[]
  } catch (err) {
    // Search must keep working even if our own DB is unreachable.
    console.error('search: catalog lookup failed', err)
    return null
  }
}

function matchCatalog(id: string, name: string, lat: number, lng: number, catalog: CatalogRow[]) {
  const byPlaceId = catalog.find(
    (r) => r.geoapify_place_id === id || (r.tags || []).includes(placeIdTag(id))
  )
  if (byPlaceId) return byPlaceId
  const target = normalizeRestaurantName(name)
  return catalog.find(
    (r) =>
      r.lat != null &&
      r.lng != null &&
      normalizeRestaurantName(r.name) === target &&
      distanceMeters(lat, lng, r.lat, r.lng) <= MATCH_RADIUS_M
  )
}

function matchesCatalogFilter(restaurant: CatalogRow, query: string, category: ReturnType<typeof getCategory>) {
  const hay = [
    restaurant.name,
    restaurant.address || '',
    restaurant.city || '',
    restaurant.area || '',
    ...(restaurant.category_names || []),
    ...(restaurant.tags || []),
  ]
    .join(' ')
    .toLowerCase()

  if (query) return hay.includes(query)
  if (category?.keywords) return category.keywords.some((keyword) => hay.includes(keyword))
  if (category?.slug === 'cafe') return hay.includes('cafe') || hay.includes('coffee')
  if (category?.slug === 'fast-food') return hay.includes('fast food') || hay.includes('fast_food')
  return true
}

/**
 * Fetches Geoapify pages starting at `startOffset`. With a keyword filter several pages are
 * requested AT THE SAME TIME (each page keeps only a few matches); without one a single page
 * is enough. Pages are merged in order and merging stops at the first failed or short page.
 */
async function fetchKept(
  key: string,
  categories: string[],
  centre: { lat: number; lng: number },
  radiusM: number,
  startOffset: number,
  keywords?: string[],
  fetchAllNearby = false
): Promise<{ kept: GeoFeature[]; nextOffset: number | null } | { error: number }> {
  const urlFor = (offset: number) =>
    `https://api.geoapify.com/v2/places` +
    `?categories=${categories.join(',')}` +
    `&filter=circle:${centre.lng},${centre.lat},${radiusM}` +
    `&bias=proximity:${centre.lng},${centre.lat}` +
    `&limit=${PAGE_SIZE}&offset=${offset}&lang=en` +
    `&apiKey=${encodeURIComponent(key)}`

  const fetchPage = async (offset: number) => {
    try {
      const res = await fetch(urlFor(offset), { signal: AbortSignal.timeout(GEO_TIMEOUT_MS) })
      if (!res.ok) {
        const detail = await res.text().catch(() => '')
        console.error('Geoapify places failed', res.status, detail.slice(0, 300))
        return { offset, status: res.status, features: null as GeoFeature[] | null }
      }
      const features = ((await res.json()) as { features?: GeoFeature[] }).features || []
      return { offset, status: 200, features }
    } catch {
      return { offset, status: 502, features: null as GeoFeature[] | null }
    }
  }

  // In near-me mode from offset 0, fetch page 0 first; only request extra pages if page 0 is full.
  if (fetchAllNearby && startOffset === 0) {
    const first = await fetchPage(0)
    if (!first.features) return { error: first.status }
    const kept: GeoFeature[] = [
      ...(keywords ? first.features.filter((f) => matchesKeywords(f, keywords)) : first.features),
    ]
    if (first.features.length < PAGE_SIZE) {
      return { kept, nextOffset: null }
    }

    const extraOffsets: number[] = []
    for (let i = 1, o = PAGE_SIZE; i < MAX_NEARBY_PAGES && o <= MAX_OFFSET; i++, o += PAGE_SIZE) {
      extraOffsets.push(o)
    }
    const extraSettled = await Promise.all(extraOffsets.map((o) => fetchPage(o)))
    let nextOffset: number | null = PAGE_SIZE
    for (const s of extraSettled) {
      if (!s.features) {
        nextOffset = s.offset
        break
      }
      kept.push(...(keywords ? s.features.filter((f) => matchesKeywords(f, keywords)) : s.features))
      if (s.features.length < PAGE_SIZE) {
        nextOffset = null
        break
      }
      nextOffset = s.offset + PAGE_SIZE
    }
    if (nextOffset !== null && nextOffset > MAX_OFFSET) nextOffset = null
    return { kept, nextOffset }
  }

  const pages = keywords ? MAX_PAGES : 1
  const offsets: number[] = []
  for (let i = 0, o = startOffset; i < pages && o <= MAX_OFFSET; i++, o += PAGE_SIZE) offsets.push(o)

  const settled = await Promise.all(offsets.map((o) => fetchPage(o)))

  const kept: GeoFeature[] = []
  let nextOffset: number | null = null
  for (let i = 0; i < settled.length; i++) {
    const s = settled[i]
    if (!s.features) {
      if (i === 0) return { error: s.status } // nothing usable at all
      nextOffset = s.offset // "Load more" will retry from here
      break
    }
    kept.push(...(keywords ? s.features.filter((f) => matchesKeywords(f, keywords)) : s.features))
    if (s.features.length < PAGE_SIZE) {
      nextOffset = null // ran out of places
      break
    }
    nextOffset = s.offset + PAGE_SIZE
  }
  if (nextOffset !== null && nextOffset > MAX_OFFSET) nextOffset = null
  return { kept, nextOffset }
}

export async function GET(request: NextRequest) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) {
return NextResponse.json({ error: 'GEOAPIFY_API_KEY is not configured' }, { status: 503 })
  }

  const sp = request.nextUrl.searchParams
  const latParam = sp.get('lat')
  const lngParam = sp.get('lng')
  const hasCoords = latParam !== null && lngParam !== null && latParam !== '' && lngParam !== ''

  let centre: { lat: number; lng: number }
  let radiusM: number
  let citySlug: string | null = null
  let cityName: string | null = null
  let area = ''
  let areaResolved: boolean | null = null

  if (hasCoords) {
    // Near-me mode.
    const lat = Number(latParam)
    const lng = Number(lngParam)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
  return NextResponse.json({ error: 'Invalid latitude or longitude' }, { status: 400 })
    }
    const radiusParam = Number(sp.get('radius') || DEFAULT_NEAR_RADIUS_M)
    radiusM = Number.isFinite(radiusParam)
      ? Math.min(5000, Math.max(100, Math.round(radiusParam)))
      : DEFAULT_NEAR_RADIUS_M
    centre = { lat, lng }
  } else {
    // City mode.
    const city = getCity(sp.get('city'))
    if (!city) {
  return NextResponse.json({ error: 'Unknown or missing city' }, { status: 400 })
    }
    citySlug = city.slug
    cityName = city.name
    area = (sp.get('area') || '').trim().slice(0, 60)
    centre = { lat: city.lat, lng: city.lng }
    radiusM = city.radiusM
    if (area) {
      const known = getAreaGeo(city.slug, area)
      const hit = known ?? (await geocodeArea(key, area, city))
      areaResolved = Boolean(hit)
      if (hit) {
        centre = { lat: hit.lat, lng: hit.lng }
        radiusM = known?.radiusM ?? AREA_RADIUS_M
      }
    }
  }

  const q = (sp.get('q') || '').trim().slice(0, 60)
  const category = getCategory(sp.get('category'))
  const offset = Math.min(MAX_OFFSET, Math.max(0, parseInt(sp.get('pageToken') || '0', 10) || 0))

  const geoCategories = q ? ALL_FOOD : category?.geo ?? ALL_FOOD
  const keywords = q ? [q.toLowerCase()] : category?.keywords
  const fast = !q && category ? FAST_GEO[category.slug] : undefined

  const t0 = Date.now()
  let geoMs = 0
  let catalogMs = 0

  const runGeo = async () => {
    if (fast) {
      const r = await fetchKept(key, fast, centre, radiusM, offset, undefined, hasCoords)
      // Only a rejected category list (400) falls through to the slower broad search.
      if (!('error' in r && r.error === 400)) return r
    }
    return fetchKept(key, geoCategories, centre, radiusM, offset, keywords, hasCoords)
  }

  const [out, catalogOrNull] = await Promise.all([
    runGeo().then((r) => {
      geoMs = Date.now() - t0
      return r
    }),
    withTimeout(loadCatalog(centre.lat, centre.lng, radiusM, hasCoords ? null : cityName), CATALOG_TIMEOUT_MS, null).then((r) => {
      catalogMs = Date.now() - t0
      return r
    }),
  ])

  if ('error' in out) {
return NextResponse.json(
      { error: 'Restaurant search is unavailable right now' },
      { status: out.error === 429 ? 429 : 502 }
    )
  }
  const { kept, nextOffset } = out
  const degraded = catalogOrNull === null
  const catalog = catalogOrNull ?? []

  const seen = new Set<string>()
  const matchedCatalogIds = new Set<string>()
  const results: SearchResult[] = kept.flatMap((f) => {
    const p = f.properties || {}
    const lat = p.lat
    const lng = p.lon
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return []
    }

    const rawName = p.datasource?.raw?.['name:en']
    const rawBrand = p.datasource?.raw?.brand
    const name =
      (typeof rawName === 'string' && rawName.trim()) ||
      (typeof p.name === 'string' && p.name.trim()) ||
      (typeof rawBrand === 'string' && rawBrand.trim()) ||
      (typeof p.address_line1 === 'string' && p.address_line1.trim()) ||
      (typeof p.address_line2 === 'string' && p.address_line2.trim()) ||
      'Restaurant'

    const exactDistanceM = hasCoords ? distanceMeters(centre.lat, centre.lng, lat, lng) : undefined
    if (exactDistanceM !== undefined && exactDistanceM > radiusM) return []
    const distanceM = exactDistanceM === undefined ? undefined : Math.round(exactDistanceM)

    const id = p.place_id || `${normalizeRestaurantName(name)}-${lat.toFixed(5)}-${lng.toFixed(5)}`
    if (seen.has(id)) return []
    seen.add(id)

    const match = matchCatalog(id, name, lat, lng, catalog)
    if (match) matchedCatalogIds.add(match.id)
    return [
      {
        id,
        name,
        address: p.formatted || p.address_line2 || p.address_line1 || '',
        city: match?.city ?? cityName ?? p.city ?? null,
        area: match?.area ?? p.suburb ?? null,
        lat,
        lng,
        distanceM,
        rating: null as number | null,
        ratingCount: null as number | null,
        category: displayCategory(p.categories || []),
        cuisine: cuisineOf(f),
        photoUrl: match?.cover_url ?? null,
        restaurantId: match?.id ?? null,
        offer: match ? pickActiveOffer(match.offers) : null,
      },
    ]
  })

  if (hasCoords || citySlug) {
    for (const restaurant of catalog) {
      if (
        matchedCatalogIds.has(restaurant.id) ||
        !matchesCatalogFilter(restaurant, q.toLowerCase(), category)
      ) {
        continue
      }

      let exactDistanceM: number | undefined
      if (hasCoords) {
        if (restaurant.lat == null || restaurant.lng == null) continue
        exactDistanceM = distanceMeters(centre.lat, centre.lng, restaurant.lat, restaurant.lng)
        if (exactDistanceM > radiusM) continue
      } else if (area) {
        const areaMatches = `${restaurant.area || ''} ${restaurant.address || ''}`
          .toLowerCase()
          .includes(area.toLowerCase())
        const withinArea = restaurant.lat != null && restaurant.lng != null &&
          distanceMeters(centre.lat, centre.lng, restaurant.lat, restaurant.lng) <= radiusM
        if (!areaMatches && !withinArea) continue
      }

      const id = `catalog-${restaurant.id}`
      if (seen.has(id)) continue
      seen.add(id)
      results.push({
        id,
        name: restaurant.name,
        address: restaurant.address || restaurant.city || '',
        city: restaurant.city,
        area: restaurant.area,
        lat: restaurant.lat,
        lng: restaurant.lng,
        distanceM: exactDistanceM === undefined ? undefined : Math.round(exactDistanceM),
        rating: null,
        ratingCount: null,
        category: 'restaurant',
        cuisine: restaurant.category_names?.[0] ?? null,
        photoUrl: restaurant.cover_url,
        restaurantId: restaurant.id,
        offer: pickActiveOffer(restaurant.offers),
      })
    }
  }

  // In near-me mode sort strictly ascending by distance; in city mode keep partner offers first.
  results.sort((a, b) =>
    hasCoords
      ? (a.distanceM ?? 0) - (b.distanceM ?? 0)
      : Number(Boolean(b.offer)) - Number(Boolean(a.offer)) ||
        Number(Boolean(b.restaurantId)) - Number(Boolean(a.restaurantId)) ||
        (a.distanceM ?? 0) - (b.distanceM ?? 0)
  )

  return NextResponse.json(
    {
      query: {
        city: citySlug,
        area: area || null,
        areaResolved,
        category: category?.slug ?? null,
        q: q || null,
        near: hasCoords,
        radiusM: hasCoords ? radiusM : null,
      },
      results,
      nextPageToken: nextOffset === null ? null : String(nextOffset),
      catalogAvailable: catalogOrNull !== null,
      attribution: ATTRIBUTION,
    },
    {
      headers: {
        // Near-me responses depend on one person's position: never cache them.
        // City responses are cached at Vercel's edge (saves daily credits), but only briefly
        // if our own database was unreachable, so a bad response doesn't stick for an hour.
        'Cache-Control': hasCoords
          ? 'private, no-store'
          : degraded
            ? 'public, s-maxage=60'
            : 'public, s-maxage=3600, stale-while-revalidate=86400',
        'Server-Timing': `geo;dur=${geoMs}, catalog;dur=${catalogMs}`,
      },
    }
  )
}