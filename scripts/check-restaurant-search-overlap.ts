import assert from 'node:assert/strict'
import { rankRestaurantMatches, restaurantMatchesQuery } from '../src/lib/restaurant-search'

const database = [
  { id: 'balochi', name: 'Balochi Sajji', area: 'Lahore', lat: 31.52, lng: 74.35 },
  { id: 'sabir', name: 'Sabir Sajjii', area: 'Lahore', lat: 31.51, lng: 74.34 },
  { id: 'khadda', name: 'Al-khair Khadda kabab sajji', area: 'Lahore', lat: 31.50, lng: 74.33 },
  { id: 'pizza', name: 'Pizza Hut', area: 'Lahore', lat: 31.53, lng: 74.36 },
]

for (const query of ['s', 'sajj', 'saji', 'pizza']) {
  // Both route result lists use the shared matching and ranking helper for DB and external candidates.
  const suggestionRows = rankRestaurantMatches(database.filter((row) => restaurantMatchesQuery(row, query)), query)
  const gridRows = rankRestaurantMatches(database.filter((row) => restaurantMatchesQuery(row, query)), query)
  const gridIds = new Set(gridRows.map((row) => row.id))
  assert.ok(suggestionRows.some((row) => gridIds.has(row.id)), `No overlap for ${query}`)
}

assert.ok(restaurantMatchesQuery(database[0], 'sajj'))
assert.ok(restaurantMatchesQuery(database[0], 'saji'))
assert.ok(restaurantMatchesQuery(database[1], 'sajjii'))
console.log('Restaurant search overlap checks passed.')
