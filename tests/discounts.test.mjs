import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  rulesFromSettings, randomDiscountPercent, mintShortCode, percentRangeLabel,
  hasNoExpiry, cooldownFromError, parseDiscountReview, FALLBACK_RULES, RATING_OPTIONS,
} from '../src/lib/discounts.ts'

test('rules: settings row is read, broken values fall back, min/max kept in order', () => {
  assert.deepEqual(rulesFromSettings(null), FALLBACK_RULES)
  assert.deepEqual(
    rulesFromSettings({ default_min_percent: '10', default_max_percent: 20 }),
    { min_percent: 10, max_percent: 20 },
  )
  assert.equal(rulesFromSettings({ default_min_percent: 30, default_max_percent: 10 }).min_percent, 10)
  assert.equal(rulesFromSettings({ default_min_percent: -5 }).min_percent, 5)
})

test('random percent covers the whole range and nothing outside it', () => {
  const rules = { min_percent: 5, max_percent: 25 }
  assert.equal(randomDiscountPercent(rules, () => 0), 5)
  assert.equal(randomDiscountPercent(rules, () => 0.999999), 25)
  for (let i = 0; i < 500; i += 1) {
    const value = randomDiscountPercent(rules, Math.random)
    assert.ok(Number.isInteger(value) && value >= 5 && value <= 25)
  }
  assert.equal(randomDiscountPercent({ min_percent: 10, max_percent: 10 }, Math.random), 10)
})

test('short code is ESR- plus five digits', () => {
  assert.equal(mintShortCode(() => 0), 'ESR-10000')
  assert.equal(mintShortCode(() => 0.999999), 'ESR-99999')
  assert.match(mintShortCode(Math.random), /^ESR-\d{5}$/)
})

test('range label', () => {
  assert.equal(percentRangeLabel({ min_percent: 5, max_percent: 25 }), '5–25%')
  assert.equal(percentRangeLabel({ min_percent: 10, max_percent: 10 }), '10%')
})

test('no expiry: missing date or the default offer end (2099)', () => {
  assert.equal(hasNoExpiry(null), true)
  assert.equal(hasNoExpiry('2099-12-31T23:59:59Z'), true)
  assert.equal(hasNoExpiry('2027-01-31T23:59:59Z'), false)
})

test('rating choices run from 5 Excellent to 1 Poor', () => {
  assert.deepEqual(RATING_OPTIONS.map((o) => o.value), [5, 4, 3, 2, 1])
  assert.equal(RATING_OPTIONS[3].label, 'Below expectations')
})

test('database waiting-time errors are recognised', () => {
  assert.deepEqual(cooldownFromError({ message: 'ESR_CLAIM_COOLDOWN', details: '2026-12-24T10:00:00Z' }), { kind: 'claim', until: '2026-12-24T10:00:00.000Z' })
  assert.deepEqual(cooldownFromError({ message: 'ESR_REVIEW_COOLDOWN', details: null }), { kind: 'review', until: null })
  assert.equal(cooldownFromError({ message: 'duplicate key' }), null)
})

test('review for a discount needs a rating and a real sentence', () => {
  assert.ok('error' in parseDiscountReview(null))
  assert.ok('error' in parseDiscountReview({ rating_overall: 0, comment: 'Lovely biryani and fast service' }))
  assert.ok('error' in parseDiscountReview({ rating_overall: 4.5, comment: 'Lovely biryani and fast service' }))
  assert.ok('error' in parseDiscountReview({ rating_overall: 5, comment: '  good  ' }))
  assert.deepEqual(parseDiscountReview({ rating_overall: 5, comment: ' Lovely biryani and fast service ' }), { rating: 5, comment: 'Lovely biryani and fast service' })
})
