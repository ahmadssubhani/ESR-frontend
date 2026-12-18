/**
 * Fills accurate venue coordinates, address, geoapify_place_id, phone_number,
 * website and opening_hours for restaurants in Supabase using Geoapify.
 *
 * Unlike plain address geocoding, this script ONLY stores lat/lng when Geoapify
 * returns a verified venue POI matching the restaurant name — never a street,
 * neighbourhood or city centroid (which otherwise causes restaurants kilometres
 * apart to share the exact same lat/lng inside the 500 m nearby filter).
 *
 * Run (server-side only):
 *   npx tsx scripts/enrich-restaurants-geoapify.ts                 # enrich rows missing lat/lng
 *   npx tsx scripts/enrich-restaurants-geoapify.ts --reset-review  # clear imprecise needs_review coords & re-enrich
 *   npx tsx scripts/enrich-restaurants-geoapify.ts --all           # re-enrich every row
 */
import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'
import { getCity } from '../src/lib/cities'
import { normalizeRestaurantName } from '../src/lib/geo'

const GEO = process.env.GEOAPIFY_API_KEY
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!GEO || !SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing GEOAPIFY_API_KEY, NEXT_PUBLIC_SUPABASE_URL, or SUPABASE_SERVICE_ROLE_KEY in .env.local')
  process.exit(1)
}

const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const redoAll = process.argv.includes('--all')
const resetReview = process.argv.includes('--reset-review')

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const clean = (s?: string | null) =>
  (s ?? '')
    .replace(/\s*\(.*?\)/g, '')
    .split(/[\/,]/)[0]
    .trim()

type GeoFeature = {
  properties?: {
    name?: string
    formatted?: string
    address_line1?: string
    suburb?: string
    district?: string
    lat?: number
    lon?: number
    place_id?: string
    result_type?: string
    rank?: { confidence?: number }
    datasource?: { raw?: Record<string, unknown> }
  }
}

function namesMatch(expectedName: string, candidateName: string | null | undefined) {
  const expected = normalizeRestaurantName(expectedName)
  const candidate = normalizeRestaurantName(candidateName || '')
  if (!expected || !candidate) return false
  if (expected === candidate) return true

  const expectedWords = expected.split(' ').filter(Boolean)
  const candidateWords = candidate.split(' ').filter(Boolean)
  if (expectedWords.length === 0 || candidateWords.length === 0) return false

  // Require full token containment (never partial mid-word matches like "yani" in "biryani")
  const candidateSet = new Set(candidateWords)
  const expectedSet = new Set(expectedWords)
  const allExpectedInCandidate = expectedWords.every((w) => candidateSet.has(w))
  const allCandidateInExpected = candidateWords.every((w) => expectedSet.has(w))

  if (expectedWords.length >= 2 && allExpectedInCandidate) return true
  if (candidateWords.length >= 2 && allCandidateInExpected) return true
  return false
}

function candidateNameOf(p: GeoFeature['properties']) {
  const rawName = p?.datasource?.raw?.['name:en']
  return (
    (typeof rawName === 'string' && rawName.trim()) ||
    p?.name ||
    p?.address_line1 ||
    ''
  )
}

async function findViaPlaces(name: string, area: string | null, city: string | null) {
  const cityInfo = getCity(city)
  if (!cityInfo) return null

  const url =
    `https://api.geoapify.com/v2/places` +
    `?categories=catering,commercial.food_and_drink` +
    `&name=${encodeURIComponent(clean(name))}` +
    `&filter=circle:${cityInfo.lng},${cityInfo.lat},${cityInfo.radiusM}` +
    `&limit=5&lang=en&apiKey=${encodeURIComponent(GEO!)}`

  const res = await fetch(url)
  if (!res.ok) return null
  const json = (await res.json()) as { features?: GeoFeature[] }
  const features = (json.features || []).filter((f) => {
    const p = f.properties
    return p && typeof p.lat === 'number' && typeof p.lon === 'number' && namesMatch(name, candidateNameOf(p))
  })
  if (features.length === 0) return null

  const areaClean = clean(area).toLowerCase()
  if (areaClean) {
    const areaMatch = features.find((f) =>
      `${f.properties?.formatted || ''} ${f.properties?.suburb || ''} ${f.properties?.district || ''}`
        .toLowerCase()
        .includes(areaClean)
    )
    if (areaMatch) return areaMatch
  }
  return features[0]
}

async function findViaGeocode(name: string, area: string | null, city: string | null) {
  const knownCity = city && !['Unknown', 'Pakistan'].includes(city) ? city : ''
  const text = [clean(name), clean(area), knownCity, 'Pakistan'].filter(Boolean).join(', ')
  const url =
    `https://api.geoapify.com/v1/geocode/search` +
    `?text=${encodeURIComponent(text)}` +
    `&filter=countrycode:pk&type=amenity&limit=3&lang=en&apiKey=${encodeURIComponent(GEO!)}`
  const res = await fetch(url)
  if (!res.ok) return null
  const json = (await res.json()) as { features?: GeoFeature[] }
  for (const f of json.features || []) {
    const p = f.properties
    if (!p || typeof p.lat !== 'number' || typeof p.lon !== 'number') continue
    const confidence = p.rank?.confidence ?? 0
    const goodType = ['amenity', 'building'].includes(p.result_type || '')
    if (goodType && confidence >= 0.8 && namesMatch(name, candidateNameOf(p))) {
      return f
    }
  }
  return null
}

async function details(placeId: string) {
  try {
    const res = await fetch(
      `https://api.geoapify.com/v2/place-details?id=${encodeURIComponent(placeId)}&features=details&apiKey=${encodeURIComponent(GEO!)}`
    )
    if (!res.ok) return {}
    const data = (await res.json()) as { features?: Array<{ properties?: Record<string, unknown> }> }
    const props = (data.features?.find((f) => f.properties?.feature_type === 'details')?.properties ?? {}) as {
      phone?: string
      website?: string
      opening_hours?: string
      contact?: { phone?: string; website?: string }
    }
    return {
      phone: props.contact?.phone ?? props.phone ?? null,
      website: props.website ?? props.contact?.website ?? null,
      hours: props.opening_hours ?? null,
    }
  } catch {
    return {}
  }
}

async function main() {
  if (resetReview) {
    const { data: badRows, error: clearErr } = await sb
      .from('restaurants')
      .update({
        lat: null,
        lng: null,
        geoapify_place_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq('needs_review', true)
      .not('lat', 'is', null)
      .select('id, name')

    if (clearErr) throw clearErr
    console.log(`Cleared imprecise centroid lat/lng on ${badRows?.length ?? 0} unverified row(s).`)
  }

  let q = sb
    .from('restaurants')
    .select('id,name,city,area,address,lat,lng,needs_review')
    .eq('is_active', true)
  if (!redoAll) {
    q = q.or('lat.is.null,lng.is.null')
  }
  const { data: rows, error } = await q.limit(500)
  if (error) throw error
  console.log(`${rows?.length ?? 0} restaurants to enrich`)

  let matched = 0
  let missed = 0
  for (const r of rows || []) {
    try {
      const f =
        (await findViaPlaces(r.name, r.area, r.city)) ??
        (await findViaGeocode(r.name, r.area, r.city))

      if (!f?.properties?.lat || !f.properties.lon) {
        missed++
        continue
      }

      const p = f.properties
      const d = p.place_id ? await details(p.place_id) : {}

      const { error: upErr } = await sb
        .from('restaurants')
        .update({
          address: p.formatted || r.address,
          lat: p.lat,
          lng: p.lon,
          geoapify_place_id: p.place_id ?? null,
          phone_number: d.phone ?? undefined,
          website: d.website ?? undefined,
          opening_hours: d.hours ?? undefined,
          needs_review: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', r.id)

      if (upErr) throw upErr
      matched++
      console.log(`OK   ${r.name} (${r.city}) -> ${p.formatted} [${p.lat}, ${p.lon}]`)
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      console.log('ERROR:', r.name, msg)
    }
    await sleep(200)
  }

  console.log(`Done. matched=${matched} unlocated=${missed}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
