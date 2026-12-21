/**
 * Fills accurate venue coordinates, address, phone_number and website
 * for restaurants in Supabase using `restaurant-finder-key` (Foursquare Places API).
 *
 * Only stores lat/lng when Foursquare returns a verified venue matching the
 * restaurant name (full token match, never partial substrings or city centroids).
 *
 * Run (server-side only):
 *   npx tsx scripts/enrich-restaurants-geoapify.ts                 # enrich rows missing lat/lng
 *   npx tsx scripts/enrich-restaurants-geoapify.ts --reset-review  # clear imprecise needs_review coords & re-enrich
 *   npx tsx scripts/enrich-restaurants-geoapify.ts --all           # re-enrich every row
 *
 * Env: restaurant-finder-key, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */
import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'
import { getCity } from '../src/lib/cities'
import { normalizeRestaurantName } from '../src/lib/geo'
import {
  FSQ_FOOD_CATEGORY_ID,
  formatFsqAddress,
  getRestaurantFinderKey,
  searchFoursquarePlaces,
  type FsqPlace,
} from '../src/lib/foursquare'

const FINDER_KEY = getRestaurantFinderKey()
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!FINDER_KEY || !SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing restaurant-finder-key, NEXT_PUBLIC_SUPABASE_URL, or SUPABASE_SERVICE_ROLE_KEY in .env.local')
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

function namesMatch(expectedName: string, candidateName: string | null | undefined) {
  const expected = normalizeRestaurantName(expectedName)
  const candidate = normalizeRestaurantName(candidateName || '')
  if (!expected || !candidate) return false
  if (expected === candidate) return true

  const expectedWords = expected.split(' ').filter(Boolean)
  const candidateWords = candidate.split(' ').filter(Boolean)
  if (expectedWords.length === 0 || candidateWords.length === 0) return false

  const candidateSet = new Set(candidateWords)
  const expectedSet = new Set(expectedWords)
  const allExpectedInCandidate = expectedWords.every((w) => candidateSet.has(w))
  const allCandidateInExpected = candidateWords.every((w) => expectedSet.has(w))

  if (expectedWords.length >= 2 && allExpectedInCandidate) return true
  if (candidateWords.length >= 2 && allCandidateInExpected) return true
  return false
}

async function findPlace(name: string, area: string | null, city: string | null): Promise<FsqPlace | null> {
  const cityInfo = getCity(city)
  const near =
    !cityInfo && city && !['Unknown', 'Pakistan'].includes(city)
      ? `${city}, Pakistan`
      : !cityInfo
        ? 'Pakistan'
        : undefined

  const res = await searchFoursquarePlaces({
    apiKey: FINDER_KEY!,
    lat: cityInfo?.lat,
    lng: cityInfo?.lng,
    radiusM: cityInfo?.radiusM,
    near,
    query: clean(name),
    fsqCategoryIds: [FSQ_FOOD_CATEGORY_ID],
    limit: 5,
    sort: 'RELEVANCE',
    timeoutMs: 8000,
  })
  if (!res.ok) return null

  const matches = res.results.filter(
    (p) => typeof p.latitude === 'number' && typeof p.longitude === 'number' && namesMatch(name, p.name)
  )
  if (matches.length === 0) return null

  const areaClean = clean(area).toLowerCase()
  if (areaClean) {
    const areaMatch = matches.find((p) => formatFsqAddress(p.location).toLowerCase().includes(areaClean))
    if (areaMatch) return areaMatch
  }
  return matches[0]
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
      const place = await findPlace(r.name, r.area, r.city)
      if (!place?.latitude || !place.longitude) {
        missed++
        continue
      }

      const address = formatFsqAddress(place.location) || r.address
      const { error: upErr } = await sb
        .from('restaurants')
        .update({
          address,
          lat: place.latitude,
          lng: place.longitude,
          geoapify_place_id: place.fsq_place_id,
          phone_number: place.tel ?? undefined,
          website: place.website ?? undefined,
          needs_review: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', r.id)

      if (upErr) throw upErr
      matched++
      console.log(`OK   ${r.name} (${r.city}) -> ${address} [${place.latitude}, ${place.longitude}]`)
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      console.log('ERROR:', r.name, msg)
    }
    await sleep(150)
  }

  console.log(`Done. matched=${matched} unlocated=${missed}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
