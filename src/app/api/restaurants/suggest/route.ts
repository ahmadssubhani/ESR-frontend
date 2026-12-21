import { NextRequest, NextResponse } from 'next/server'
import { getCity } from '@/lib/cities'
import { getRestaurantFinderKey, primaryFsqCategoryLabel, searchFoursquarePlaces } from '@/lib/foursquare'
import { createServiceClient } from '@/lib/supabase/server'
import { WEBSITE_NEARBY_RADIUS_M, distanceMeters } from '@/lib/geo'

type Suggestion = {
  id: string
  kind: 'restaurant' | 'dish' | 'category'
  name: string
  subtitle: string
  term: string
  restaurantId?: string
  restaurant?: { name: string; city: string | null; area: string | null; address: string | null; category_names: string[] | null; lat: number | null; lng: number | null }
}

const cache = new Map<string, { expires: number; results: Suggestion[] }>()
const TTL_MS = 45_000

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const q = (params.get('q') || '').trim().slice(0, 60)
  if (q.length < 1) return NextResponse.json({ suggestions: [] })
  const citySlug = params.get('city') || ''
  const city = citySlug ? getCity(citySlug) : null
  const lat = Number(params.get('lat'))
  const lng = Number(params.get('lng'))
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && params.has('lat') && params.has('lng')
  if (citySlug && !city) return NextResponse.json({ error: 'Unknown city.' }, { status: 400 })
  const key = `${q.toLowerCase()}|${citySlug}|${hasCoords ? `${lat.toFixed(3)},${lng.toFixed(3)}` : ''}`
  const hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return NextResponse.json({ suggestions: hit.results }, { headers: { 'Cache-Control': 'public, s-maxage=45' } })

  const supabase = createServiceClient()
  let restaurantQuery = supabase.from('restaurants')
    .select('id, name, city, area, address, category_names, cuisine, lat, lng')
    .eq('is_active', true).limit(300)
  if (city) restaurantQuery = restaurantQuery.ilike('city', city.name)
  const [restaurantsResult, dishesResult] = await Promise.all([
    restaurantQuery,
    supabase.from('menu_items').select('id, name, restaurant_id').eq('available', true).ilike('name', `%${q}%`).limit(8),
  ])
  if (restaurantsResult.error) return NextResponse.json({ error: restaurantsResult.error.message }, { status: 500 })
  if (dishesResult.error) console.error('Restaurant suggestions: menu lookup failed:', dishesResult.error.message)

  const inLocation = (row: { lat: number | null; lng: number | null; city: string | null }) => {
    if (city) return (row.city || '').toLowerCase() === city.name.toLowerCase()
    if (!hasCoords) return true
    return row.lat != null && row.lng != null && distanceMeters(lat, lng, row.lat, row.lng) <= WEBSITE_NEARBY_RADIUS_M
  }
  const restaurants = (restaurantsResult.data || []).filter(inLocation)
  const suggestions: Suggestion[] = []
  const qLower = q.toLowerCase()
  for (const row of restaurants) {
    if (!row.name.toLowerCase().includes(qLower)) continue
    suggestions.push({
      id: `restaurant:${row.id}`, kind: 'restaurant', name: row.name,
      subtitle: [row.area, row.city, row.category_names?.[0]].filter(Boolean).join(' · ') || 'Restaurant',
      term: row.name, restaurantId: row.id,
      restaurant: { name: row.name, city: row.city, area: row.area, address: row.address, category_names: row.category_names, lat: row.lat, lng: row.lng },
    })
  }
  const restaurantMap = new Map(restaurants.map((row) => [row.id, row]))
  for (const row of dishesResult.data || []) {
    const restaurant = restaurantMap.get(row.restaurant_id)
    if (!restaurant) continue
    suggestions.push({ id: `dish:${row.id}`, kind: 'dish', name: row.name, subtitle: restaurant.area || restaurant.city || restaurant.name, term: row.name, restaurantId: restaurant.id })
  }
  const categoryNames = new Set<string>()
  for (const row of restaurants) {
    for (const name of [...(row.category_names || []), row.cuisine || '']) {
      if (name && name.toLowerCase().includes(qLower)) categoryNames.add(name)
    }
  }
  for (const name of categoryNames) suggestions.push({ id: `category:${name}`, kind: 'category', name, subtitle: 'Cuisine or category', term: name })

  if (suggestions.length < 4) {
    const apiKey = getRestaurantFinderKey()
    if (apiKey) {
      const fsq = await searchFoursquarePlaces({
        apiKey, query: q, limit: Math.min(8, 8 - suggestions.length),
        ...(city
          ? { lat: city.lat, lng: city.lng, radiusM: city.radiusM }
          : hasCoords
            ? { lat, lng, radiusM: WEBSITE_NEARBY_RADIUS_M }
            : {}),
        timeoutMs: 3500,
      })
      if (fsq.ok) {
        for (const place of fsq.results) {
          if (!place.fsq_place_id || suggestions.some((item) => item.id === `restaurant:${place.fsq_place_id}`)) continue
          const category = primaryFsqCategoryLabel(place.categories)
          const placeName = place.name?.trim()
          if (!placeName) continue
          suggestions.push({
            id: `restaurant:${place.fsq_place_id}`, kind: 'restaurant', name: placeName,
            subtitle: [place.location?.locality, category].filter(Boolean).join(' · ') || category,
            term: placeName, restaurantId: place.fsq_place_id,
            restaurant: { name: placeName, city: place.location?.locality || city?.name || null, area: null, address: place.location?.formatted_address || place.location?.address || null, category_names: [category], lat: place.latitude ?? null, lng: place.longitude ?? null },
          })
        }
      }
    }
  }
  const results = suggestions.slice(0, 8)
  cache.set(key, { expires: Date.now() + TTL_MS, results })
  return NextResponse.json({ suggestions: results }, { headers: { 'Cache-Control': 'public, s-maxage=45' } })
}
