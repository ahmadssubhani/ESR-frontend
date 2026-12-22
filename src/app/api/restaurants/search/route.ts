import { NextRequest, NextResponse } from 'next/server'
import { getAreaGeo, getCategory, getCity } from '@/lib/cities'
import {
  MATCH_RADIUS_M,
  WEBSITE_NEARBY_RADIUS_M,
  boundingBox,
  distanceMeters,
  normalizeRestaurantName,
  placeIdTag,
} from '@/lib/geo'
import {
  FSQ_FOOD_CATEGORY_ID,
  FSQ_MAX_LIMIT,
  formatFsqAddress,
  fsqCategoryFilterForSlug,
  fsqCuisineLabel,
  getRestaurantFinderKey,
  primaryFsqCategoryLabel,
  searchFoursquarePlaces,
  type FsqPlace,
} from '@/lib/foursquare'
import { createServiceClient } from '@/lib/supabase/server'
import { loadRestaurantSearchRows, normalizeRestaurantQuery, rankRestaurantMatches, restaurantMatchesQuery } from '@/lib/restaurant-search'
import { restaurantPhotoUrl } from '@/lib/restaurant-photo'

/**
 * GET /api/restaurants/search
 *
 * City mode:  ?city=lahore&category=burger&q=&area=&pageToken=
 * Near me:    ?lat=24.86&lng=67.00&radius=800&category=&q=&pageToken=
 *
 * - city      required in city mode, slug from src/lib/cities.ts
 * - area      optional (city mode only). Known areas use fixed coordinates; others fall back to `near`.
 * - lat/lng   user position. When both are valid this mode wins over city.
 * - radius    metres, near-me mode only. Default 800, clamped to 100..5000.
 * - category  optional slug from CATEGORIES
 * - q         optional free text, wins over category
 * - pageToken optional cursor from the previous response's nextPageToken
 *
 * Live results come from Foursquare Places API (using `restaurant-finder-key`)
 * combined with active restaurants in our Supabase catalog so partners get
 * their cover photo and REAL approved offers attached.
 */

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
  cuisine?: string | null
  lat: number | null
  lng: number | null
  rating?: number | null
  geoapify_place_id: string | null
  google_place_id?: string | null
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

const MAX_NEARBY_PAGES = 6 // up to 300 places within the 800m circle
const AREA_RADIUS_M = 3000
const DEFAULT_NEAR_RADIUS_M = WEBSITE_NEARBY_RADIUS_M
const SEARCH_TIMEOUT_MS = 8000
const CATALOG_TIMEOUT_MS = 2500
const ATTRIBUTION = 'Powered by Foursquare'

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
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
        'id, name, address, city, area, category_names, lat, lng, geoapify_place_id, google_place_id, cover_url, tags, offers(id, name, description, original_price, discounted_price, image_url, valid_from, valid_till, minimum_bill, maximum_saving, approval_status, is_redeemable, is_bumper, status, created_at, updated_at)'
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
  if (query) return restaurantMatchesQuery(restaurant, query)
  const hay = [restaurant.name, restaurant.address || '', restaurant.city || '', restaurant.area || '', ...(restaurant.category_names || []), ...(restaurant.tags || [])].join(' ').toLowerCase()
  if (category?.keywords) return category.keywords.some((keyword) => hay.includes(keyword))
  if (category?.slug === 'cafe') return hay.includes('cafe') || hay.includes('coffee')
  if (category?.slug === 'fast-food') return hay.includes('fast food') || hay.includes('fast_food')
  return true
}

export async function GET(request: NextRequest) {
  const key = getRestaurantFinderKey()
  if (!key) {
    return NextResponse.json({ error: 'restaurant-finder-key is not configured' }, { status: 503 })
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
  let nearText: string | undefined

  if (hasCoords) {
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
      areaResolved = Boolean(known)
      if (known) {
        centre = { lat: known.lat, lng: known.lng }
        radiusM = known.radiusM ?? AREA_RADIUS_M
      } else {
        nearText = `${area}, ${city.name}, Pakistan`
      }
    }
  }

  const q = normalizeRestaurantQuery((sp.get('q') || '').slice(0, 60))
  const category = getCategory(sp.get('category'))
  const cursor = (sp.get('pageToken') || '').trim() || null

  const categoryFilter = !q && category ? fsqCategoryFilterForSlug(category.slug) : { fsqCategoryIds: [FSQ_FOOD_CATEGORY_ID] }
  const fsqQuery = q || categoryFilter.query
  const fsqCategoryIds = q ? [FSQ_FOOD_CATEGORY_ID] : categoryFilter.fsqCategoryIds

  const t0 = Date.now()
  let searchMs = 0
  let catalogMs = 0

  const fetchAllInRadius = async (): Promise<
    { ok: true; results: FsqPlace[]; nextCursor: string | null } | { ok: false; status: number }
  > => {
    const first = await searchFoursquarePlaces({
      apiKey: key,
      lat: nearText ? undefined : centre.lat,
      lng: nearText ? undefined : centre.lng,
      radiusM: nearText ? undefined : radiusM,
      near: nearText,
      query: fsqQuery,
      fsqCategoryIds,
      limit: FSQ_MAX_LIMIT,
      sort: hasCoords ? 'DISTANCE' : 'RELEVANCE',
      cursor,
      timeoutMs: SEARCH_TIMEOUT_MS,
    })
    if (!first.ok) return first

    // In near-me mode from the first page, follow cursors automatically so every venue in 800 m is shown.
    const collected = [...first.results]
    let nextCursor = first.nextCursor
    let page = 1
    while (hasCoords && !cursor && nextCursor && page < MAX_NEARBY_PAGES) {
      const nextPage = await searchFoursquarePlaces({
        apiKey: key,
        lat: centre.lat,
        lng: centre.lng,
        radiusM,
        query: fsqQuery,
        fsqCategoryIds,
        limit: FSQ_MAX_LIMIT,
        sort: 'DISTANCE',
        cursor: nextCursor,
        timeoutMs: SEARCH_TIMEOUT_MS,
      })
      if (!nextPage.ok) break
      collected.push(...nextPage.results)
      nextCursor = nextPage.nextCursor
      page++
    }
    return { ok: true, results: collected, nextCursor }
  }

  const catalogPromise = q
    ? loadRestaurantSearchRows<CatalogRow>(createServiceClient(), 'id, name, address, city, area, category_names, lat, lng, geoapify_place_id, google_place_id, cover_url, tags, offers(id, name, description, original_price, discounted_price, image_url, valid_from, valid_till, minimum_bill, maximum_saving, approval_status, is_redeemable, is_bumper, status, created_at, updated_at)', {
        query: normalizeRestaurantQuery(q), city: hasCoords ? null : cityName, lat: hasCoords ? centre.lat : citySlug ? centre.lat : null,
        lng: hasCoords ? centre.lng : citySlug ? centre.lng : null, radiusM: hasCoords ? radiusM : null, limit: 500,
      }).then(({ rows, error }) => {
        if (error) { console.error('search: shared restaurant lookup failed', error); return null }
        return rows
      })
    : loadCatalog(centre.lat, centre.lng, radiusM, hasCoords ? null : cityName)
  const catalogLoad = q ? catalogPromise : withTimeout(catalogPromise, CATALOG_TIMEOUT_MS, null)

  const [out, catalogOrNull] = await Promise.all([
    fetchAllInRadius().then((r) => {
      searchMs = Date.now() - t0
      return r
    }),
    catalogLoad.then((r) => {
      catalogMs = Date.now() - t0
      return r
    }),
  ])

  if (!out.ok) {
    return NextResponse.json(
      { error: 'Restaurant search is unavailable right now' },
      { status: out.status === 429 ? 429 : 502 }
    )
  }

  const degraded = catalogOrNull === null
  const catalog = catalogOrNull ?? []

  const seen = new Set<string>()
  const matchedCatalogIds = new Set<string>()
  const results: SearchResult[] = out.results.flatMap((place) => {
    const lat = place.latitude
    const lng = place.longitude
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return []
    }

    const name = place.name?.trim() || formatFsqAddress(place.location) || 'Restaurant'
    if (q && !restaurantMatchesQuery({ name, cuisine: fsqCuisineLabel(place.categories), category: primaryFsqCategoryLabel(place.categories) }, q)) return []
    const exactDistanceM = hasCoords ? distanceMeters(centre.lat, centre.lng, lat, lng) : undefined
    if (exactDistanceM !== undefined && exactDistanceM > radiusM) return []
    const distanceM = exactDistanceM === undefined ? undefined : Math.round(exactDistanceM)

    const id = place.fsq_place_id || `${normalizeRestaurantName(name)}-${lat.toFixed(5)}-${lng.toFixed(5)}`
    const identity = `${normalizeRestaurantQuery(name)}|${lat.toFixed(3)}|${lng.toFixed(3)}`
    if (seen.has(id) || seen.has(identity)) return []
    seen.add(id)
    seen.add(identity)

    const match = matchCatalog(id, name, lat, lng, catalog)
    if (match) matchedCatalogIds.add(match.id)
    return [
      {
        id,
        name,
        address: formatFsqAddress(place.location),
        city: match?.city ?? cityName ?? place.location?.locality ?? null,
        area: match?.area ?? null,
        lat,
        lng,
        distanceM,
        rating: match?.rating ?? null,
        ratingCount: null,
        category: primaryFsqCategoryLabel(place.categories),
        cuisine: fsqCuisineLabel(place.categories),
        photoUrl: match
          ? restaurantPhotoUrl({ ...match, category: match.category_names?.[0] })
          : restaurantPhotoUrl({ name, lat, lng, category: fsqCuisineLabel(place.categories) || primaryFsqCategoryLabel(place.categories) }),
        restaurantId: match?.id ?? null,
        offer: match ? pickActiveOffer(match.offers) : null,
      },
    ]
  })

  if ((hasCoords || citySlug) && !cursor) {
    for (const restaurant of catalog) {
      if (
        matchedCatalogIds.has(restaurant.id) ||
        (!q && !matchesCatalogFilter(restaurant, q, category))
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
      const identity = `${normalizeRestaurantQuery(restaurant.name)}|${restaurant.lat?.toFixed(3) || ''}|${restaurant.lng?.toFixed(3) || ''}`
      if (seen.has(id) || seen.has(identity)) continue
      seen.add(id)
      seen.add(identity)
      results.push({
        id,
        name: restaurant.name,
        address: restaurant.address || restaurant.city || '',
        city: restaurant.city,
        area: restaurant.area,
        lat: restaurant.lat,
        lng: restaurant.lng,
        distanceM: exactDistanceM === undefined ? undefined : Math.round(exactDistanceM),
        rating: restaurant.rating ?? null,
        ratingCount: null,
        category: 'restaurant',
        cuisine: restaurant.category_names?.[0] ?? null,
        photoUrl: restaurantPhotoUrl({ ...restaurant, category: restaurant.category_names?.[0] }),
        restaurantId: restaurant.id,
        offer: pickActiveOffer(restaurant.offers),
      })
    }
  }

  // In near-me mode sort strictly ascending by distance; in city mode keep partner offers first.
  if (q) {
    results.splice(0, results.length, ...rankRestaurantMatches(results, q, centre))
  } else {
    results.sort((a, b) =>
      hasCoords
        ? (a.distanceM ?? 0) - (b.distanceM ?? 0)
        : Number(Boolean(b.offer)) - Number(Boolean(a.offer)) ||
          Number(Boolean(b.restaurantId)) - Number(Boolean(a.restaurantId)) ||
          (a.distanceM ?? 0) - (b.distanceM ?? 0)
    )
  }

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
      nextPageToken: out.nextCursor,
      catalogAvailable: catalogOrNull !== null,
      attribution: ATTRIBUTION,
    },
    {
      headers: {
        'Cache-Control': hasCoords
          ? 'private, no-store'
          : degraded
            ? 'public, s-maxage=60'
            : 'public, s-maxage=3600, stale-while-revalidate=86400',
        'Server-Timing': `search;dur=${searchMs}, catalog;dur=${catalogMs}`,
      },
    }
  )
}
