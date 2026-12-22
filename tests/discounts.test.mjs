import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  rulesFromSettings, randomDiscountPercent, mintShortCode, percentRangeLabel,
  nextAvailableAt, cooldownFromError, parseDiscountReview, FALLBACK_RULES,
} from '../src/lib/discounts.ts'

test('rules: settings row is read, broken values fall back, min/max kept in order', () => {
  assert.deepEqual(rulesFromSettings(null), FALLBACK_RULES)
  assert.deepEqual(
    rulesFromSettings({ default_min_percent: '10', default_max_percent: 20, default_coupon_minutes: 30, claim_cooldown_hours: 12 }),
    { min_percent: 10, max_percent: 20, coupon_minutes: 30, cooldown_hours: 12 },
  )
  assert.equal(rulesFromSettings({ default_min_percent: 30, default_max_percent: 10 }).min_percent, 10)
  assert.equal(rulesFromSettings({ default_coupon_minutes: -5 }).coupon_minutes, 60)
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

test('next coupon time: 24 h after the last claim, null once passed', () => {
  const now = Date.parse('2026-12-23T12:00:00Z')
  assert.equal(nextAvailableAt('2026-12-23T10:00:00Z', 24, now), '2026-12-24T10:00:00.000Z')
  assert.equal(nextAvailableAt('2026-12-22T11:00:00Z', 24, now), null)
  assert.equal(nextAvailableAt(null, 24, now), null)
})

test('database waiting-time errors are recognised', () => {
  assert.deepEqual(cooldownFromError({ message: 'ESR_CLAIM_COOLDOWN', details: '2026-12-24T10:00:00Z' }), { kind: 'claim', until: '2026-12-24T10:00:00.000Z' })
  assert.deepEqual(cooldownFromError({ message: 'ESR_REVIEW_COOLDOWN', details: null }), { kind: 'review', until: null })
  assert.equal(cooldownFromError({ message: 'duplicate key' }), null)
})

test('review for a discount needs stars and a real sentence', () => {
  assert.ok('error' in parseDiscountReview(null))
  assert.ok('error' in parseDiscountReview({ rating_overall: 0, comment: 'Lovely biryani and fast service' }))
  assert.ok('error' in parseDiscountReview({ rating_overall: 4.5, comment: 'Lovely biryani and fast service' }))
  assert.ok('error' in parseDiscountReview({ rating_overall: 5, comment: '  good  ' }))
  assert.deepEqual(parseDiscountReview({ rating_overall: 5, comment: ' Lovely biryani and fast service ' }), { rating: 5, comment: 'Lovely biryani and fast service' })
})
