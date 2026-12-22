/** Shared parsing helpers for public list endpoints. */

/** Reads `limit` / `offset` safely: bad or missing values fall back to defaults, limit is capped. */
export function parsePaging(searchParams: URLSearchParams, defaultLimit = 20, maxLimit = 100) {
  const rawLimit = Number.parseInt(searchParams.get('limit') || '', 10)
  const rawOffset = Number.parseInt(searchParams.get('offset') || '', 10)
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? rawOffset : 0
  return { limit, offset }
}

/**
 * Makes free text safe to embed in a PostgREST `.or()` / `ilike` filter.
 * Commas, parentheses, wildcards and backslashes would otherwise change the filter itself.
 */
export function sanitizeSearchTerm(value: string | null, maxLength = 60) {
  if (!value) return ''
  return value
    .replace(/[^\p{L}\p{N}\s'&.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}
