/** Validation of the offer fields an owner sends to /api/workspace/offers. */
export type OfferInput = {
  name: string
  description: string
  discount_percent: number
  minimum_bill: number
  maximum_saving: number | null
  valid_from: string
  valid_till: string
  status: 'active' | 'paused'
}

function amount(value: unknown): number | null | 'invalid' {
  if (value === '' || value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : 'invalid'
}

function instant(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

export function parseOfferInput(body: unknown): { offer: OfferInput } | { error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Invalid offer details.' }
  const data = body as Record<string, unknown>

  const name = typeof data.name === 'string' ? data.name.trim() : ''
  if (!name || name.length > 120) return { error: 'Enter an offer name up to 120 characters.' }
  const description = typeof data.description === 'string' ? data.description.trim() : ''
  if (description.length > 2000) return { error: 'Terms can be up to 2,000 characters.' }

  const percent = amount(data.discount_percent)
  if (percent === null || percent === 'invalid' || percent <= 0 || percent > 100) return { error: 'Enter a discount between 1 and 100%.' }
  const minimum = amount(data.minimum_bill)
  if (minimum === 'invalid' || (minimum !== null && (minimum < 0 || minimum > 10_000_000))) return { error: 'Enter a valid minimum bill in PKR.' }
  const maximum = amount(data.maximum_saving)
  if (maximum === 'invalid' || (maximum !== null && (maximum < 0 || maximum > 10_000_000))) return { error: 'Enter a valid maximum saving in PKR.' }

  const validFrom = instant(data.valid_from)
  const validTill = instant(data.valid_till)
  if (!validFrom || !validTill) return { error: 'Choose when the offer starts and ends.' }
  if (validFrom >= validTill) return { error: 'The offer must end after it starts.' }

  return {
    offer: {
      name,
      description,
      discount_percent: percent,
      minimum_bill: minimum ?? 0,
      maximum_saving: maximum,
      valid_from: validFrom,
      valid_till: validTill,
      status: data.status === 'paused' ? 'paused' : 'active',
    },
  }
}

/** Legacy price columns kept in step with the discount (read by older clients). */
export function derivedPrices(offer: Pick<OfferInput, 'minimum_bill' | 'discount_percent'>) {
  return {
    original_price: offer.minimum_bill,
    discounted_price: Math.max(0, offer.minimum_bill * (1 - offer.discount_percent / 100)),
  }
}
