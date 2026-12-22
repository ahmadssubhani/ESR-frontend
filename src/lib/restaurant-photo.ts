/**
 * Restaurant photos.
 *
 * Most restaurants have no uploaded cover image. Every restaurant still gets a photo URL that points at
 * /api/restaurants/photo, which returns the real Google photo when a Google Places key is configured and
 * otherwise redirects to a stock food photo that matches the cuisine. Pages and the mobile app can therefore
 * always show a picture.
 */

type PhotoSource = {
  cover_url?: string | null
  image_url?: string | null
  logo_url?: string | null
  google_place_id?: string | null
  name?: string | null
  lat?: number | null
  lng?: number | null
  city?: string | null
  category?: string | null
  category_names?: string[] | null
}

const STOCK = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=80`

/** Stock photos by cuisine keyword, first match wins. Several per cuisine so neighbouring cards differ. */
const STOCK_PHOTOS: [RegExp, string[]][] = [
  [/biryani|pulao/i, ['photo-1631515243349-e0cb75fb8d3a']],
  [/pizza|italian/i, ['photo-1513104890138-7c749659a591', 'photo-1565299624946-b28f40a0ae38']],
  [/burger|fast.?food|sandwich|shawarma/i, ['photo-1568901346375-23c9450c58cd', 'photo-1550547660-d9450f859349']],
  [/bbq|barbecue|grill|tikka|kabab|kebab|steak|sajji/i, ['photo-1555939594-58d7cb561ad1', 'photo-1599487488170-d11ec9c172f0']],
  [/karahi|pakistani|desi|curry|indian|nihari|haleem|handi/i, ['photo-1585937421612-70a008356fbe', 'photo-1631515243349-e0cb75fb8d3a']],
  [/chinese|asian|wok|thai|japanese|sushi|korean/i, ['photo-1563245372-f21724e3856d', 'photo-1512058564366-18510be2db19']],
  [/street|chaat|samosa|snack|bhall|pakora/i, ['photo-1601050690597-df0568f70950']],
  [/dessert|bakery|sweet|ice.?cream|cake|mithai|bakers/i, ['photo-1488477181946-6428a0291777', 'photo-1565958011703-44f9829ba187']],
  [/cafe|caf\u00e9|coffee|tea|chai/i, ['photo-1501339847302-ac426a4a7cbb']],
  [/breakfast|brunch|paratha/i, ['photo-1533089860892-a7c6f0a88666']],
  [/fish|seafood/i, ['photo-1559847844-5315695dadae']],
  [/salad|healthy|vegan|vegetarian/i, ['photo-1540189549336-e6e99c3679fe', 'photo-1546069901-ba9599a7e63c']],
]
const DEFAULT_PHOTOS = [
  'photo-1517248135467-4c7edcad34c4',
  'photo-1504674900247-0877df9cc836',
  'photo-1414235077428-338989a2e8c0',
  'photo-1552566626-52f8b828add9',
  'photo-1555396273-367ea4eb4db5',
]

function pick(pool: string[], seed: string) {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return STOCK(pool[Math.abs(hash) % pool.length])
}

/** A food photo matching the cuisine; `seed` (e.g. the restaurant name) picks a stable variant. */
export function stockPhotoFor(category: string | null | undefined, seed = ''): string {
  const pool = (category && STOCK_PHOTOS.find(([pattern]) => pattern.test(category))?.[1]) || DEFAULT_PHOTOS
  return pick(pool, seed || category || '')
}

/** Our `google_place_id` column also holds Foursquare ids (24 hex characters); only real Google ids go to Google. */
function isGooglePlaceId(id: string | null | undefined): id is string {
  return Boolean(id) && !/^[0-9a-f]{24}$/i.test(id as string)
}

/** Best photo URL for a restaurant: its own image, else the photo service (Google photo or stock fallback). */
export function restaurantPhotoUrl(restaurant: PhotoSource): string {
  const own = restaurant.cover_url || restaurant.image_url || restaurant.logo_url
  if (own) return own
  const category = restaurant.category || restaurant.category_names?.[0] || restaurant.name || ''
  const params = new URLSearchParams()
  if (isGooglePlaceId(restaurant.google_place_id)) {
    params.set('place', restaurant.google_place_id)
    if (restaurant.name) params.set('name', restaurant.name)
  } else if (restaurant.name) {
    params.set('name', restaurant.name)
    if (restaurant.lat != null && restaurant.lng != null) {
      params.set('lat', String(restaurant.lat))
      params.set('lng', String(restaurant.lng))
    } else if (restaurant.city) {
      params.set('city', restaurant.city)
    }
  } else {
    return stockPhotoFor(category, restaurant.name || '')
  }
  if (category) params.set('c', category)
  return `/api/restaurants/photo?${params.toString()}`
}

type RestaurantLike = PhotoSource & { categories?: { name?: string | null } | { name?: string | null }[] | null }

function categoryOf(restaurant: RestaurantLike): string | null {
  const categories = restaurant.categories
  const fromJoin = Array.isArray(categories) ? categories[0]?.name : categories?.name
  return restaurant.category || fromJoin || restaurant.category_names?.[0] || null
}

/** Adds `photo_url` (always set) to a restaurant row. */
export function withPhoto<T extends object>(restaurant: T): T & { photo_url: string } {
  const row = restaurant as RestaurantLike
  return { ...restaurant, photo_url: restaurantPhotoUrl({ ...row, category: categoryOf(row) }) }
}

/** Adds `photo_url` to the `restaurants` object embedded in an offer, voucher or saved row. */
export function withEmbeddedRestaurantPhoto<T extends object>(row: T): T {
  const embedded = (row as { restaurants?: unknown }).restaurants
  if (!embedded || typeof embedded !== 'object') return row
  return {
    ...row,
    restaurants: Array.isArray(embedded) ? embedded.map((item) => withPhoto(item as object)) : withPhoto(embedded),
  }
}
