import { NextRequest, NextResponse } from 'next/server'
import { ALL_FOOD, getAreaGeo, getCategory, getCity, type City } from '@/lib/cities'
import { MATCH_RADIUS_M, boundingBox, distanceMeters, normalizeRestaurantName, placeIdTag } from '@/lib/geo'
import { createServiceClient } from '@/lib/supabase/server'

/**
 * GET /api/restaurants/search?city=lahore&area=DHA&category=burger&q=&pageToken=
 *
 * - city      required, slug from src/lib/cities.ts
 * - area      optional ("DHA", "Gulberg", "F-7" ...). Known areas use fixed
 *             coordinates from cities.ts, anything else is geocoded.
 * - category  optional slug from CATEGORIES ("burger", "pizza" ...)
 * - q         optional free text ("biryani", "kababjees"), wins over category
 * - pageToken optional, from the previous response's nextPageToken
 *
 * Live data comes from Geoapify. Places that also exist in our own
 * `restaurants` table get their cover photo and REAL approved offers attached.
 * Everything else has offer: null, so the UI never shows an invented discount.
 *
 * Each request fetches several Geoapify pages server-side until enough places
 * match the chosen category/keyword (or the results run out), so filtering by
 * category no longer leaves only a handful of results.
 */

type GeoFeature = {
  properties?: {
    name?: string
    formatted?: string
    address_line2?: string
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
  original_price: number | string
  discounted_price: number | string
  image_url: string | null
  valid_from: string
  valid_till: string
  approval_status: boolean
  is_redeemable: boolean
  is_bumper: boolean
}

type CatalogRow = {
  id: string
  name: string
  lat: number | null
  lng: number | null
  cover_url: string | null
  tags: string[] | null
  offers: OfferRow[] | null
}

type ActiveOffer = {
  id: string
  name: string
  original_price: number
  discounted_price: number
  discount_pct: number
  image_url: string | null
  valid_till: string
}

const PAGE_SIZE = 100
const MAX_OFFSET = 900 // if Geoapify rejects large offsets, set this back to 400
const AREA_RADIUS_M = 3000 // used only for geocoded (unlisted) areas
const TARGET = 100 // stop fetching once this many matches are collected
const MAX_PAGES = 6 // safety cap on Geoapify requests per call
const ATTRIBUTION = 'Powered by Geoapify · © OpenStreetMap contributors'

async function geocodeArea(key: string, area: string, city: City) {
  const text = `${area}, ${city.name}, Pakistan`
  const url =
    `https://api.geoapify.com/v1/geocode/search` +
    `?text=${encodeURIComponent(text)}` +
    `&filter=countrycode:pk` +
    `&bias=proximity:${city.lng},${city.lat}` +
    `&limit=1&format=json&apiKey=${encodeURIComponent(key)}`
  try {
    const res = await fetch(url)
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
        new Date(o.valid_from).getTime() <= now &&
        new Date(o.valid_till).getTime() >= now
    )
    .map((o) => {
      const original = Number(o.original_price) || 0
      const discounted = Number(o.discounted_price) || 0
      return {
        id: o.id,
        name: o.name,
        original_price: original,
        discounted_price: discounted,
        discount_pct: original > 0 ? Math.round(100 - (discounted / original) * 100) : 0,
        image_url: o.image_url,
        valid_till: o.valid_till,
      } satisfies ActiveOffer
    })
    .sort((a, b) => b.discount_pct - a.discount_pct)
  return live[0] ?? null
}

async function loadCatalog(lat: number, lng: number, radiusM: number): Promise<CatalogRow[]> {
  try {
    const box = boundingBox(lat, lng, radiusM)
    const supabase = createServiceClient()
    const { data } = await supabase
      .from('restaurants')
      .select(
        'id, name, lat, lng, cover_url, tags, offers(id, name, original_price, discounted_price, image_url, valid_from, valid_till, approval_status, is_redeemable, is_bumper)'
      )
      .eq('is_active', true)
      .gte('lat', box.minLat)
      .lte('lat', box.maxLat)
      .gte('lng', box.minLng)
      .lte('lng', box.maxLng)
      .limit(2000)
    return (data || []) as unknown as CatalogRow[]
  } catch (err) {
    // Search must keep working even if our own DB is unreachable.
    console.error('search: catalog lookup failed', err)
    return []
  }
}

function matchCatalog(id: string, name: string, lat: number, lng: number, catalog: CatalogRow[]) {
  const tagged = catalog.find((r) => (r.tags || []).includes(placeIdTag(id)))
  if (tagged) return tagged
  const target = normalizeRestaurantName(name)
  return catalog.find(
    (r) =>
      r.lat != null &&
      r.lng != null &&
      normalizeRestaurantName(r.name) === target &&
      distanceMeters(lat, lng, r.lat, r.lng) <= MATCH_RADIUS_M
  )
}

/**
 * Fetches Geoapify pages starting at `startOffset`, applying the keyword
 * filter to each page, until TARGET matches are collected, the results run
 * out, or MAX_PAGES requests have been made.
 */
async function fetchKept(
  key: string,
  categories: string[],
  centre: { lat: number; lng: number },
  radiusM: number,
  startOffset: number,
  keywords?: string[]
): Promise<{ kept: GeoFeature[]; nextOffset: number | null } | { error: number }> {
  const kept: GeoFeature[] = []
  let offset = startOffset
  let exhausted = false

  for (let page = 0; page < MAX_PAGES && offset <= MAX_OFFSET; page++) {
    const url =
      `https://api.geoapify.com/v2/places` +
      `?categories=${categories.join(',')}` +
      `&conditions=named` +
      `&filter=circle:${centre.lng},${centre.lat},${radiusM}` +
      `&bias=proximity:${centre.lng},${centre.lat}` +
      `&limit=${PAGE_SIZE}&offset=${offset}` +
      `&apiKey=${encodeURIComponent(key)}`

    let res: Response
    try {
      res = await fetch(url)
    } catch {
      return { error: 502 }
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      console.error('Geoapify places failed', res.status, detail.slice(0, 300))
      // If a later page fails but we already have results, return what we have.
      if (kept.length > 0) return { kept, nextOffset: offset }
      return { error: res.status }
    }

    const features = ((await res.json()) as { features?: GeoFeature[] }).features || []
    kept.push(...(keywords ? features.filter((f) => matchesKeywords(f, keywords)) : features))
    offset += PAGE_SIZE

    if (features.length < PAGE_SIZE) {
      exhausted = true
      break
    }
    if (kept.length >= TARGET) break
  }

  return { kept, nextOffset: exhausted || offset > MAX_OFFSET ? null : offset }
}

export async function GET(request: NextRequest) {
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) {
    return NextResponse.json({ error: 'GEOAPIFY_API_KEY is not configured' }, { status: 503 })
  }

  const sp = request.nextUrl.searchParams
  const city = getCity(sp.get('city'))
  if (!city) {
    return NextResponse.json({ error: 'Unknown or missing city' }, { status: 400 })
  }

  const area = (sp.get('area') || '').trim().slice(0, 60)
  const q = (sp.get('q') || '').trim().slice(0, 60)
  const category = getCategory(sp.get('category'))
  const offset = Math.min(MAX_OFFSET, Math.max(0, parseInt(sp.get('pageToken') || '0', 10) || 0))

  // Where to search: the area if we can resolve it, otherwise the whole city.
  let centre = { lat: city.lat, lng: city.lng }
  let radiusM = city.radiusM
  let areaResolved: boolean | null = null
  if (area) {
    const known = getAreaGeo(city.slug, area)
    const hit = known ?? (await geocodeArea(key, area, city))
    areaResolved = Boolean(hit)
    if (hit) {
      centre = { lat: hit.lat, lng: hit.lng }
      radiusM = known?.radiusM ?? AREA_RADIUS_M
    }
  }

  const geoCategories = q ? ALL_FOOD : category?.geo ?? ALL_FOOD
  const keywords = q ? [q.toLowerCase()] : category?.keywords

  const out = await fetchKept(key, geoCategories, centre, radiusM, offset, keywords)
  if ('error' in out) {
    return NextResponse.json(
      { error: 'Restaurant search is unavailable right now' },
      { status: out.error === 429 ? 429 : 502 }
    )
  }
  const { kept, nextOffset } = out

  const catalog = await loadCatalog(centre.lat, centre.lng, radiusM)

  const seen = new Set<string>()
  const results = kept.flatMap((f) => {
    const p = f.properties || {}
    const lat = p.lat
    const lng = p.lon
    const name = (typeof p.datasource?.raw?.['name:en'] === 'string' ? (p.datasource.raw['name:en'] as string) : '') || p.name
    if (!name || typeof lat !== 'number' || typeof lng !== 'number') return []
    const id = p.place_id || `${normalizeRestaurantName(name)}-${lat.toFixed(5)}-${lng.toFixed(5)}`
    if (seen.has(id)) return []
    seen.add(id)
    const match = matchCatalog(id, name, lat, lng, catalog)
    return [
      {
        id,
        name,
        address: p.formatted || p.address_line2 || '',
        lat,
        lng,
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

  // Our partners first (real offers, then other partners). Sort is stable, so
  // everything else keeps Geoapify's proximity order.
  results.sort(
    (a, b) =>
      Number(Boolean(b.offer)) - Number(Boolean(a.offer)) ||
      Number(Boolean(b.restaurantId)) - Number(Boolean(a.restaurantId))
  )

  return NextResponse.json(
    {
      query: {
        city: city.slug,
        area: area || null,
        areaResolved,
        category: category?.slug ?? null,
        q: q || null,
      },
      results,
      nextPageToken: nextOffset === null ? null : String(nextOffset),
      attribution: ATTRIBUTION,
    },
    {
      headers: {
        // Vercel's CDN caches identical searches for an hour: saves daily credits.
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    }
  )
}