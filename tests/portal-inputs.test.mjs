// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseOfferInput, derivedPrices } from '../src/lib/offer-input.ts'
import { parseRestaurantDetails, cleanLabels, DETAIL_LIMITS } from '../src/lib/restaurant-details.ts'
import { detectImageType, imageFileProblem, MAX_IMAGE_BYTES } from '../src/lib/image-files.ts'
import { isPubliclyVisible, hiddenReason } from '../src/lib/restaurant-visibility.ts'
import { canUseWorkspace } from '../src/lib/workspace-roles.ts'

const offer = {
  name: '  Family Feast ',
  description: 'Dine-in only.',
  discount_percent: '20',
  minimum_bill: '3000',
  maximum_saving: '',
  valid_from: '2026-12-22T10:00:00+05:00',
  valid_till: '2027-01-31T23:59:00+05:00',
  status: 'active',
}

test('offer input: valid input is normalised; Pakistan time is stored as the right instant', () => {
  const result = parseOfferInput(offer)
  assert.ok('offer' in result)
  assert.equal(result.offer.name, 'Family Feast')
  assert.equal(result.offer.discount_percent, 20)
  assert.equal(result.offer.maximum_saving, null)
  assert.equal(result.offer.valid_from, '2026-12-22T05:00:00.000Z')
  assert.deepEqual(derivedPrices(result.offer), { original_price: 3000, discounted_price: 2400 })
})

test('offer input: rejects bad discounts, invalid or reversed dates, long text', () => {
  for (const change of [
    { discount_percent: '0' }, { discount_percent: '101' }, { discount_percent: 'abc' }, { discount_percent: '' },
    { minimum_bill: '-1' }, { maximum_saving: 'x' },
    { valid_from: 'not a date' }, { valid_till: '' },
    { valid_till: '2026-12-22T10:00:00+05:00' },
    { name: '' }, { name: 'x'.repeat(121) }, { description: 'x'.repeat(2001) },
  ]) {
    assert.ok('error' in parseOfferInput({ ...offer, ...change }), JSON.stringify(change))
  }
  assert.ok('error' in parseOfferInput(null))
  assert.equal(parseOfferInput({ ...offer, status: 'anything' }).offer.status, 'active')
  assert.equal(parseOfferInput({ ...offer, status: 'paused' }).offer.status, 'paused')
})

const details = {
  name: ' Ahmed Kitchen ',
  city: 'Lahore',
  area: 'Wapda Town',
  address: '12 Main Boulevard',
  category_names: ['BBQ', ' bbq ', 'Desi', ''],
  lat: '31.43',
  lng: '74.26',
  phone_number: '+92 42 1234567',
  email: '',
  website: '',
  average_spend: '1500',
  opening_hours: '12 pm – 11 pm',
  is_active: false,
  amenities: ['Parking', 'parking', 'Wi-Fi'],
  description: '  Charcoal grill.  ',
}

test('restaurant details: saves description, amenities, status; de-duplicates labels', () => {
  const result = parseRestaurantDetails(details)
  assert.ok('details' in result, JSON.stringify(result))
  const d = result.details
  assert.equal(d.name, 'Ahmed Kitchen')
  assert.equal(d.description, 'Charcoal grill.')
  assert.deepEqual(d.amenities, ['Parking', 'Wi-Fi'])
  assert.deepEqual(d.category_names, ['BBQ', 'Desi'])
  assert.equal(d.is_active, false)
  assert.equal(d.lat, 31.43)
  assert.equal(d.average_spend, 1500)
  assert.equal(d.email, null)
  assert.equal('tags' in d, false, 'tags must never be written from this form')
  assert.equal('needs_review' in d, false, 'owners cannot change needs_review')
})

test('restaurant details: field errors for each invalid field', () => {
  const cases = {
    name: { name: '' },
    city: { city: '  ' },
    phone_number: { phone_number: 'call me' },
    email: { email: 'nope' },
    website: { website: 'javascript:alert(1)' },
    lat: { lat: '95' },
    lng: { lng: '' },
    average_spend: { average_spend: '-5' },
    description: { description: 'x'.repeat(DETAIL_LIMITS.description + 1) },
    amenities: { amenities: Array.from({ length: 21 }, (_, i) => `A${i}`) },
    is_active: { is_active: 'yes' },
  }
  for (const [field, change] of Object.entries(cases)) {
    const result = parseRestaurantDetails({ ...details, ...change })
    assert.ok('errors' in result && result.errors[field], `${field}: ${JSON.stringify(result)}`)
  }
  assert.ok('details' in parseRestaurantDetails({ ...details, lat: '', lng: '' }))
  assert.ok('details' in parseRestaurantDetails({ ...details, website: 'https://example.pk' }))
})

test('cleanLabels trims, collapses spaces and drops duplicates and non-strings', () => {
  assert.deepEqual(cleanLabels([' Free  Wi-Fi ', 'free wi-fi', 3, null, 'Parking']), ['Free Wi-Fi', 'Parking'])
  assert.deepEqual(cleanLabels('Parking'), [])
})

test('image check uses the file bytes, not the name or browser type', () => {
  assert.equal(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assert.equal(detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png')
  assert.equal(detectImageType(new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')), 'image/webp')
  assert.equal(detectImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">')), null)
  assert.equal(detectImageType(new TextEncoder().encode('GIF89a......')), null)
  assert.equal(detectImageType(new Uint8Array([])), null)
})

test('browser-side image check: type and 1 MB limit', () => {
  assert.equal(imageFileProblem({ type: 'image/png', size: MAX_IMAGE_BYTES }), null)
  assert.match(imageFileProblem({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 }), /1 MB/)
  assert.match(imageFileProblem({ type: 'image/gif', size: 10 }), /JPG, PNG or WebP/)
  assert.match(imageFileProblem({ type: 'image/jpeg', size: 0 }), /empty/)
})

test('public visibility: owner pause and admin review both hide the restaurant', () => {
  assert.equal(isPubliclyVisible({ is_active: true, needs_review: false }), true)
  assert.equal(isPubliclyVisible({ is_active: true, needs_review: null }), true)
  assert.equal(isPubliclyVisible({ is_active: false, needs_review: false }), false)
  assert.equal(isPubliclyVisible({ is_active: true, needs_review: true }), false)
  assert.equal(isPubliclyVisible(null), false)
  assert.match(hiddenReason({ is_active: true, needs_review: true }), /reviewing/)
  assert.match(hiddenReason({ is_active: false, needs_review: false }), /paused/)
  assert.equal(hiddenReason({ is_active: true, needs_review: false }), null)
})

test('workspace access needs a restaurant role, a linked restaurant and an active account', () => {
  assert.equal(canUseWorkspace({ role: 'restaurant', restaurant_id: 'r1', status: 'active' }), true)
  assert.equal(canUseWorkspace({ role: 'owner', restaurant_id: 'r1', status: null }), true)
  assert.equal(canUseWorkspace({ role: 'restaurant', restaurant_id: 'r1', status: 'suspended' }), false)
  assert.equal(canUseWorkspace({ role: 'restaurant', restaurant_id: null, status: 'active' }), false)
  assert.equal(canUseWorkspace({ role: 'customer', restaurant_id: 'r1', status: 'active' }), false)
  assert.equal(canUseWorkspace({ role: 'admin', restaurant_id: 'r1', status: 'active' }), false)
  assert.equal(canUseWorkspace(null), false)
})
