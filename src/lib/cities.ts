/**
 * Cities, areas and food categories offered in the UI.
 * ESR covers Lahore only for now. Coordinates are approximate city centres.
 * Add a city = add one object here (and its areas below).
 */
export type City = {
  slug: string
  name: string
  lat: number
  lng: number
  /** Search radius in metres when no area is chosen. */
  radiusM: number
  /** Suggested areas for the dropdown. Free-text areas also work. */
  areas: string[]
}

export const CITIES: City[] = [
  {
    slug: 'lahore',
    name: 'Lahore',
    lat: 31.5204,
    lng: 74.3587,
    radiusM: 30000,
    areas: ['DHA', 'Gulberg', 'Johar Town', 'Model Town', 'Bahria Town', 'Wapda Town', 'Liberty Market', 'Emporium Mall'],
  },
]

/**
 * Fixed centre + radius for known areas, so we don't depend on geocoding.
 * Key = `${citySlug}:${area in lowercase}`. Coordinates are approximate:
 * check them on a map and adjust the radius if an area looks cut off.
 * Areas not listed here still work through geocoding.
 */
export type AreaGeo = { lat: number; lng: number; radiusM: number }

const AREA_GEO: Record<string, AreaGeo> = {
  'lahore:dha': { lat: 31.475, lng: 74.42, radiusM: 7000 },
  'lahore:gulberg': { lat: 31.512, lng: 74.347, radiusM: 3500 },
  'lahore:johar town': { lat: 31.469, lng: 74.272, radiusM: 4000 },
  'lahore:model town': { lat: 31.483, lng: 74.326, radiusM: 2500 },
  'lahore:bahria town': { lat: 31.3667, lng: 74.1833, radiusM: 7000 },
  'lahore:liberty market': { lat: 31.5119, lng: 74.3448, radiusM: 800 },
  'lahore:emporium mall': { lat: 31.4676, lng: 74.2655, radiusM: 500 },
  'lahore:wapda town': { lat: 31.4325, lng: 74.2675, radiusM: 2500 },
}

export function getAreaGeo(citySlug: string, area: string): AreaGeo | undefined {
  return AREA_GEO[`${citySlug}:${area.trim().toLowerCase()}`]
}

export type Category = {
  slug: string
  label: string
  /** Geoapify place categories to fetch. */
  geo: string[]
  /**
   * If set, a place must mention one of these words in its category tags,
   * its cuisine tag or its name to be kept. Lowercase.
   */
  keywords?: string[]
}

const FOOD = [
  'catering',
  'commercial.food_and_drink.bakery',
  'commercial.food_and_drink.ice_cream',
  'commercial.food_and_drink.coffee_and_tea',
]

export const CATEGORIES: Category[] = [
  { slug: 'burger', label: 'Burgers', geo: FOOD, keywords: ['burger'] },
  { slug: 'pizza', label: 'Pizza', geo: FOOD, keywords: ['pizza'] },
  { slug: 'bbq', label: 'BBQ', geo: FOOD, keywords: ['bbq', 'barbecue', 'bar_b_q', 'bar b q', 'grill', 'tikka'] },
  { slug: 'biryani', label: 'Biryani', geo: FOOD, keywords: ['biryani', 'biriyani', 'pulao'] },
  { slug: 'karahi', label: 'Karahi', geo: FOOD, keywords: ['karahi', 'karai', 'handi'] },
  { slug: 'chinese', label: 'Chinese', geo: FOOD, keywords: ['chinese'] },
  { slug: 'fast-food', label: 'Fast food', geo: ['catering.fast_food'] },
  { slug: 'cafe', label: 'Cafés', geo: ['catering.cafe'] },
  { slug: 'desserts', label: 'Desserts', geo: FOOD, keywords: ['ice_cream', 'ice cream', 'dessert', 'bakery', 'sweet', 'cake', 'waffle', 'gelato'] },
  { slug: 'breakfast', label: 'Breakfast', geo: FOOD, keywords: ['breakfast', 'brunch', 'halwa', 'nashta', 'paratha'] },
]

export const ALL_FOOD = FOOD

export function getCity(slug: string | null | undefined): City | undefined {
  return CITIES.find((c) => c.slug === (slug || '').toLowerCase())
}

export function getCategory(slug: string | null | undefined): Category | undefined {
  return CATEGORIES.find((c) => c.slug === (slug || '').toLowerCase())
}