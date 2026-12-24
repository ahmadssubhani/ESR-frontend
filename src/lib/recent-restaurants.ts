/**
 * Restaurants this browser opened recently (newest first), for "Recently viewed" in the feed.
 * Kept in localStorage, so it is per device and works without an account.
 */
export const RECENT_RESTAURANTS_KEY = 'esr_recent_restaurants'
export const RECENT_RESTAURANTS_EVENT = 'esr-recent-restaurants-updated'
const MAX_RECENT = 8

export function readRecentRestaurants(raw: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || '[]')
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function rememberRecentRestaurant(restaurantId: string) {
  try {
    const current = readRecentRestaurants(localStorage.getItem(RECENT_RESTAURANTS_KEY))
    localStorage.setItem(
      RECENT_RESTAURANTS_KEY,
      JSON.stringify([restaurantId, ...current.filter((id) => id !== restaurantId)].slice(0, MAX_RECENT))
    )
    window.dispatchEvent(new Event(RECENT_RESTAURANTS_EVENT))
  } catch (error) {
    console.error('Could not update recently viewed restaurants:', error)
  }
}
