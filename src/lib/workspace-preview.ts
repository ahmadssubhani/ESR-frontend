export type WorkspacePreviewRole = 'admin' | 'restaurant'

export const WORKSPACE_PREVIEW_COOKIE = 'esr_workspace_preview'
export const WORKSPACE_PREVIEW_EVENT = 'esr-workspace-preview-updated'

export function getClientPreviewRole(): WorkspacePreviewRole | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(/(?:^|;\s*)esr_workspace_preview=([^;]+)/)
  const value = match?.[1] ? decodeURIComponent(match[1]) : null
  return value === 'admin' || value === 'restaurant' ? value : null
}

export function setClientPreviewRole(role: WorkspacePreviewRole | null) {
  if (typeof document === 'undefined') return
  if (role) {
    document.cookie = `${WORKSPACE_PREVIEW_COOKIE}=${role}; path=/; max-age=86400; SameSite=Lax`
  } else {
    document.cookie = `${WORKSPACE_PREVIEW_COOKIE}=; path=/; max-age=0; SameSite=Lax`
  }
  window.dispatchEvent(new Event(WORKSPACE_PREVIEW_EVENT))
}

export const PREVIEW_RESTAURANT = {
  id: 'preview-karachi-karahi',
  name: 'Karachi Karahi House',
  city: 'Karachi',
  area: 'Clifton',
  address: 'Clifton, Karachi, Pakistan',
  category_names: ['Pakistani'],
  lat: 24.8138,
  lng: 67.0305,
  phone_number: '+92 300 1234567',
  email: 'hello@restaurant.example',
  average_spend: 1500,
  opening_hours: '12:00–00:00',
  is_active: true,
  amenities: ['Family seating', 'Halal', 'Parking', 'Air conditioning'],
  description: 'Gather around the table for fresh local flavours, generous portions and a warm Pakistani welcome.',
  image_url: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1000&q=85',
}

export const PREVIEW_RESTAURANTS = [
  PREVIEW_RESTAURANT,
  {
    id: 'preview-bun-kabab',
    name: 'Bun Kabab Social',
    city: 'Karachi',
    area: 'DHA Phase 6',
    address: 'DHA Phase 6, Karachi, Pakistan',
    category_names: ['Burgers'],
    lat: 24.8012,
    lng: 67.0631,
    phone_number: '+92 300 2345678',
    email: 'hello@bunkababsocial.example',
    average_spend: 1200,
    opening_hours: '12:00–01:00',
    is_active: true,
    amenities: ['Family seating', 'Halal', 'Takeaway'],
    description: 'Charcoal-grilled patties on toasted buns with house chutneys.',
    image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1000&q=85',
  },
  {
    id: 'preview-lahori-dastarkhwan',
    name: 'Lahori Dastarkhwan',
    city: 'Lahore',
    area: 'Gulberg III',
    address: 'Gulberg III, Lahore, Pakistan',
    category_names: ['Pakistani', 'BBQ'],
    lat: 31.5143,
    lng: 74.3544,
    phone_number: '+92 321 3456789',
    email: 'hello@lahoridastarkhwan.example',
    average_spend: 1800,
    opening_hours: '13:00–00:00',
    is_active: true,
    amenities: ['Family seating', 'Halal', 'Parking'],
    description: 'Traditional Lahori handi, seekh kebabs and fresh tandoori naan.',
    image_url: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=85',
  },
  {
    id: 'preview-margalla-table',
    name: 'Margalla Table',
    city: 'Islamabad',
    area: 'F-6 Markaz',
    address: 'F-6 Markaz, Islamabad, Pakistan',
    category_names: ['Continental'],
    lat: 33.7294,
    lng: 73.0766,
    phone_number: '+92 333 4567890',
    email: 'hello@margallatable.example',
    average_spend: 2200,
    opening_hours: '12:00–23:30',
    is_active: true,
    amenities: ['Outdoor seating', 'Halal', 'Wi-Fi'],
    description: 'Seasonal continental plates with views of the Margalla Hills.',
    image_url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1000&q=85',
  },
]

export const PREVIEW_OFFERS = [
  {
    id: 'preview-offer-1',
    name: 'Karahi night, sorted',
    restaurant_id: 'preview-karachi-karahi',
    restaurant_name: 'Karachi Karahi House',
    discount_percent: 25,
    minimum_bill: 1000,
    maximum_saving: 2500,
    valid_from: '2026-01-01T00:00:00.000Z',
    valid_till: '2027-12-31T23:59:00.000Z',
    description: 'Dine-in only. Not combinable with other offers.',
    status: 'active',
    approval_status: true,
    expired: false,
  },
  {
    id: 'preview-offer-2',
    name: 'Bun Kabab Combo 20% Off',
    restaurant_id: 'preview-bun-kabab',
    restaurant_name: 'Bun Kabab Social',
    discount_percent: 20,
    minimum_bill: 800,
    maximum_saving: 1500,
    valid_from: '2026-01-01T00:00:00.000Z',
    valid_till: '2027-12-31T23:59:00.000Z',
    description: 'Valid on dine-in orders.',
    status: 'active',
    approval_status: true,
    expired: false,
  },
  {
    id: 'preview-offer-3',
    name: 'Lahori Family Platter',
    restaurant_id: 'preview-lahori-dastarkhwan',
    restaurant_name: 'Lahori Dastarkhwan',
    discount_percent: 30,
    minimum_bill: 2000,
    maximum_saving: 3000,
    valid_from: '2026-01-01T00:00:00.000Z',
    valid_till: '2027-12-31T23:59:00.000Z',
    description: 'Valid Monday to Thursday.',
    status: 'active',
    approval_status: true,
    expired: false,
  },
  {
    id: 'preview-offer-4',
    name: 'Weekday Lunch Table',
    restaurant_id: 'preview-margalla-table',
    restaurant_name: 'Margalla Table',
    discount_percent: 15,
    minimum_bill: 1500,
    maximum_saving: 2000,
    valid_from: '2026-01-01T00:00:00.000Z',
    valid_till: '2027-12-31T23:59:00.000Z',
    description: 'Valid 12 pm – 4 pm.',
    status: 'active',
    approval_status: true,
    expired: false,
  },
]

export const PREVIEW_RESTAURANT_USERS = [
  {
    id: 'preview-user-1',
    full_name: 'Hamza Tariq',
    email: 'manager@karachikarahi.example',
    restaurant_id: 'preview-karachi-karahi',
    restaurant_name: 'Karachi Karahi House',
    status: 'active',
  },
  {
    id: 'preview-user-2',
    full_name: 'Zainab Ali',
    email: 'team@bunkababsocial.example',
    restaurant_id: 'preview-bun-kabab',
    restaurant_name: 'Bun Kabab Social',
    status: 'active',
  },
]

export function getPreviewClaims(now = Date.now()) {
  const daysAgo = (days: number, hours = 0) => new Date(now - (days * 24 + hours) * 3600 * 1000).toISOString()
  return [
    {
      id: 'preview-claim-1',
      diner: 'Sana Siddiqui',
      code: 'ESR-READY123',
      restaurant_id: 'preview-karachi-karahi',
      restaurant: 'Karachi Karahi House',
      offer_name: 'Karahi night, sorted',
      status: 'Awaiting verification',
      rawStatus: 'issued',
      bill: null,
      saving: null,
      issued: daysAgo(1, 2),
    },
    {
      id: 'preview-claim-2',
      diner: 'Usman Raza',
      code: 'ESR-48392011',
      restaurant_id: 'preview-bun-kabab',
      restaurant: 'Bun Kabab Social',
      offer_name: 'Bun Kabab Combo 20% Off',
      status: 'Verified',
      rawStatus: 'verified',
      bill: 3050,
      saving: 610,
      issued: daysAgo(2, 4),
    },
    {
      id: 'preview-claim-3',
      diner: 'Sara Malik',
      code: 'ESR-48392012',
      restaurant_id: 'preview-lahori-dastarkhwan',
      restaurant: 'Lahori Dastarkhwan',
      offer_name: 'Lahori Family Platter',
      status: 'Verified',
      rawStatus: 'verified',
      bill: 3700,
      saving: 1110,
      issued: daysAgo(4, 1),
    },
    {
      id: 'preview-claim-4',
      diner: 'Hira Ali',
      code: 'ESR-48392014',
      restaurant_id: 'preview-karachi-karahi',
      restaurant: 'Karachi Karahi House',
      offer_name: 'Karahi night, sorted',
      status: 'Verified',
      rawStatus: 'verified',
      bill: 5000,
      saving: 1250,
      issued: daysAgo(5, 3),
    },
    {
      id: 'preview-claim-5',
      diner: 'Omar Farooq',
      code: 'ESR-48392015',
      restaurant_id: 'preview-margalla-table',
      restaurant: 'Margalla Table',
      offer_name: 'Weekday Lunch Table',
      status: 'Verified',
      rawStatus: 'verified',
      bill: 4350,
      saving: 653,
      issued: daysAgo(12, 2),
    },
    {
      id: 'preview-claim-6',
      diner: 'Mariam Tariq',
      code: 'ESR-48392016',
      restaurant_id: 'preview-karachi-karahi',
      restaurant: 'Karachi Karahi House',
      offer_name: 'Karahi night, sorted',
      status: 'Expired',
      rawStatus: 'expired',
      bill: null,
      saving: null,
      issued: daysAgo(20, 6),
    },
  ]
}

export const PREVIEW_REVIEWS = [
  {
    id: 'preview-review-1',
    restaurant_id: 'preview-karachi-karahi',
    restaurant_name: 'Karachi Karahi House',
    reviewer: 'Sana Siddiqui',
    rating: 5.0,
    text: 'Excellent flavour and generous portions. The staff made our family dinner feel special.',
    response: 'Thank you for dining with us. We look forward to welcoming you again!',
    active: true,
    created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    id: 'preview-review-2',
    restaurant_id: 'preview-karachi-karahi',
    restaurant_name: 'Karachi Karahi House',
    reviewer: 'Hira Ali',
    rating: 5.0,
    text: 'Freshly cooked karahi and crisp garlic naan. Quick service even on a weekend evening.',
    response: null,
    active: true,
    created_at: new Date(Date.now() - 6 * 86400000).toISOString(),
  },
  {
    id: 'preview-review-3',
    restaurant_id: 'preview-bun-kabab',
    restaurant_name: 'Bun Kabab Social',
    reviewer: 'Usman Raza',
    rating: 4.8,
    text: 'A lovely spot for lunch. Fresh food, quick service and great value with the offer.',
    response: null,
    active: true,
    created_at: new Date(Date.now() - 10 * 86400000).toISOString(),
  },
]
