export const MENU_ITEM_FIELDS = 'id, restaurant_id, name, description, price, category, photo_url, available, created_at, updated_at'

export type MenuItemInput = {
  name?: string
  description?: string | null
  price?: number
  category?: string | null
  photo_url?: string | null
  available?: boolean
}

/**
 * Validates menu item fields. With `partial`, only fields present are checked and returned;
 * otherwise name and price are required.
 */
export function parseMenuItem(body: unknown, partial: boolean): { error: string } | { item: MenuItemInput } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Invalid dish details.' }
  const details = body as Record<string, unknown>
  const item: MenuItemInput = {}

  if ('name' in details || !partial) {
    if (typeof details.name !== 'string' || !details.name.trim() || details.name.trim().length > 100) {
      return { error: 'Enter a dish name up to 100 characters.' }
    }
    item.name = details.name.trim()
  }
  if ('price' in details || !partial) {
    const price = Number(details.price)
    if (details.price === '' || details.price == null || !Number.isFinite(price) || price < 0 || price > 1_000_000) {
      return { error: 'Enter a valid price in PKR.' }
    }
    item.price = price
  }
  for (const [field, max] of [['description', 400], ['category', 60]] as const) {
    if (!(field in details)) continue
    const value = details[field]
    if (value != null && typeof value !== 'string') return { error: `${field} must be text.` }
    const text = typeof value === 'string' ? value.trim() : ''
    if (text.length > max) return { error: `${field} can be up to ${max} characters.` }
    item[field] = text || null
  }
  if ('photo_url' in details) {
    const url = details.photo_url
    if (url != null && url !== '' && (typeof url !== 'string' || !/^https:\/\//i.test(url) || url.length > 2048)) {
      return { error: 'photo_url must be an https URL.' }
    }
    item.photo_url = typeof url === 'string' && url ? url : null
  }
  if ('available' in details) {
    if (typeof details.available !== 'boolean') return { error: 'available must be true or false.' }
    item.available = details.available
  }
  return { item }
}
