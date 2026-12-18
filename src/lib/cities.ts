/**
 * Cities, areas and food categories offered in the UI.
 * Coordinates are approximate city centres. Add a city = add one object here.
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
    areas: ['DHA', 'Gulberg', 'Johar Town', 'Model Town', 'Bahria Town', 'Liberty Market', 'Emporium Mall'],
  },
  {
    slug: 'karachi',
    name: 'Karachi',
    lat: 24.8607,
    lng: 67.0011,
    radiusM: 35000,
    areas: ['Clifton', 'DHA', 'Gulshan-e-Iqbal', 'Bahadurabad', 'North Nazimabad', 'Saddar'],
  },
  {
    slug: 'islamabad',
    name: 'Islamabad',
    lat: 33.6844,
    lng: 73.0479,
    radiusM: 25000,
    areas: ['F-6', 'F-7', 'F-10', 'G-11', 'Blue Area', 'E-11', 'Bahria Town'],
  },
  { slug: 'rawalpindi', name: 'Rawalpindi', lat: 33.5651, lng: 73.0169, radiusM: 20000, areas: ['Saddar', 'Bahria Town', 'Satellite Town'] },
  { slug: 'faisalabad', name: 'Faisalabad', lat: 31.4504, lng: 73.135, radiusM: 20000, areas: ['D Ground', 'Peoples Colony', 'Millat Chowk'] },
  { slug: 'multan', name: 'Multan', lat: 30.1575, lng: 71.5249, radiusM: 20000, areas: [] },
  { slug: 'gujranwala', name: 'Gujranwala', lat: 32.1877, lng: 74.1945, radiusM: 20000, areas: [] },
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

  'karachi:clifton': { lat: 24.8138, lng: 67.03, radiusM: 4000 },
  'karachi:dha': { lat: 24.8, lng: 67.07, radiusM: 6000 },
  'karachi:gulshan-e-iqbal': { lat: 24.9215, lng: 67.0924, radiusM: 4000 },
  'karachi:bahadurabad': { lat: 24.8828, lng: 67.0695, radiusM: 1500 },
  'karachi:north nazimabad': { lat: 24.939, lng: 67.04, radiusM: 3000 },
  'karachi:saddar': { lat: 24.856, lng: 67.0135, radiusM: 2000 },

  'islamabad:f-6': { lat: 33.7294, lng: 73.076, radiusM: 1200 },
  'islamabad:f-7': { lat: 33.7216, lng: 73.0553, radiusM: 1200 },
  'islamabad:f-10': { lat: 33.695, lng: 73.013, radiusM: 1200 },
  'islamabad:g-11': { lat: 33.668, lng: 72.983, radiusM: 1500 },
  'islamabad:blue area': { lat: 33.71, lng: 73.06, radiusM: 1500 },
  'islamabad:e-11': { lat: 33.7, lng: 72.978, radiusM: 1500 },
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