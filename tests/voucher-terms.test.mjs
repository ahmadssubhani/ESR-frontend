// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkVoucher, offerDiscountPercent, termsFromOffer } from '../src/lib/voucher-terms.ts'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const offer = {
  discount_percent: 20,
  minimum_bill: 2000,
  maximum_saving: 500,
  original_price: 2000,
  discounted_price: 1600,
  valid_till: '2027-01-31T18:59:00Z',
  approval_state: 'approved',
}
const claim = { status: 'issued', ...termsFromOffer(offer) }

test('a new claim saves discount, minimum bill, maximum saving and expiry from the offer', () => {
  assert.deepEqual(termsFromOffer(offer), {
    discount_percent: 20, minimum_bill: 2000, maximum_saving: 500, expires_at: '2027-01-31T18:59:00Z',
  })
  assert.equal(offerDiscountPercent({ discount_percent: null, original_price: 3000, discounted_price: 2250 }), 25)
  assert.equal(offerDiscountPercent({ discount_percent: null, original_price: 0, discounted_price: 0 }), null)
})

test('verify applies the saved terms', () => {
  assert.deepEqual(checkVoucher(claim, offer, 2000, NOW), { ok: true, saving: 400 })
  assert.deepEqual(checkVoucher(claim, offer, 5000, NOW), { ok: true, saving: 500 }, 'capped at maximum saving')
  const low = checkVoucher(claim, offer, 1999, NOW)
  assert.equal(low.ok, false)
  assert.match(low.error, /minimum bill is PKR 2,000/)
})

test('the saved terms win after the offer is edited, paused or sent back for approval', () => {
  const edited = { ...offer, discount_percent: 5, minimum_bill: 9000, maximum_saving: 50, valid_till: '2026-12-01T00:00:00Z' }
  assert.deepEqual(checkVoucher(claim, edited, 2000, NOW), { ok: true, saving: 400 })
  assert.deepEqual(checkVoucher(claim, { ...edited, approval_state: 'pending' }, 2000, NOW), { ok: true, saving: 400 })
  // Pause / is_redeemable are not inputs at all: a paused offer still honours claimed vouchers.
})

test('an ESR rejection blocks claimed vouchers', () => {
  const result = checkVoucher(claim, { ...offer, approval_state: 'rejected' }, 2000, NOW)
  assert.equal(result.ok, false)
  assert.equal(result.status, 409)
  assert.match(result.error, /rejected/)
})

test('the saved expiry is used, not the offer end date', () => {
  const expiredClaim = { ...claim, expires_at: '2026-12-20T00:00:00Z' }
  assert.equal(checkVoucher(expiredClaim, offer, 2000, NOW).status, 410)
})

test('used or expired claims cannot be verified', () => {
  assert.equal(checkVoucher({ ...claim, status: 'verified' }, offer, 2000, NOW).status, 409)
  assert.equal(checkVoucher({ ...claim, status: 'expired' }, offer, 2000, NOW).status, 410)
})

test('claims from before the backfill fall back to the offer terms', () => {
  const old = { status: 'issued', discount_percent: null, minimum_bill: null, maximum_saving: null, expires_at: null }
  assert.deepEqual(checkVoucher(old, offer, 2000, NOW), { ok: true, saving: 400 })
  assert.equal(checkVoucher(old, { ...offer, discount_percent: null, original_price: 0 }, 2000, NOW).status, 422)
})

test('part 1 saves the terms on every claim, backfills, and the undo removes them', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261222120000_portal_hardening_part1.sql', import.meta.url), 'utf8')
  for (const column of ['discount_percent numeric', 'minimum_bill numeric', 'maximum_saving numeric', 'expires_at timestamptz']) {
    assert.ok(sql.includes(`alter table public.user_coupons add column if not exists ${column}`), column)
  }
  assert.match(sql, /create trigger esr_user_coupons_terms\s+before insert on public\.user_coupons/)
  assert.match(sql, /update public\.user_coupons uc\s+set discount_percent = public\.esr_offer_discount_percent\(o\)/)
  assert.match(sql, /round\(\(1 - o\.discounted_price \/ o\.original_price\) \* 100, 2\)/, 'same formula as offerDiscountPercent')
  const undo = readFileSync(new URL('../supabase/rollbacks/20261222120000_portal_hardening_part1.rollback.sql', import.meta.url), 'utf8')
  for (const column of ['discount_percent', 'minimum_bill', 'maximum_saving', 'expires_at']) {
    assert.ok(undo.includes(`alter table public.user_coupons drop column if exists ${column}`), column)
  }
  assert.ok(undo.includes('drop trigger if exists esr_user_coupons_terms on public.user_coupons'))
})
