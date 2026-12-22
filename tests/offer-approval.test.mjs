// Run with: npm test   (Node 24 runs the TypeScript module directly)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  approvalForOwnerSave,
  changedTermFields,
  PENDING_APPROVAL,
  REAPPROVAL_FIELDS,
} from '../src/lib/offer-approval.ts'

const base = {
  name: 'Family Feast',
  description: 'Dine-in only. Not valid with other offers.',
  discount_percent: 20,
  minimum_bill: 3000,
  maximum_saving: 1000,
  valid_from: '2026-12-22T00:00:00.000Z',
  valid_till: '2027-01-31T23:59:00.000Z',
}
const approved = { ...base, approval_state: 'approved' }

test('a new owner offer always starts pending', () => {
  assert.deepEqual(approvalForOwnerSave(null, base), PENDING_APPROVAL)
  assert.equal(PENDING_APPROVAL.approval_status, false)
  assert.equal(PENDING_APPROVAL.approval_state, 'pending')
})

test('saving an approved offer without changing its terms keeps it approved', () => {
  assert.equal(approvalForOwnerSave(approved, { ...base }), null)
})

test('formatting differences are not changes (numbers as text, trimmed text, same instant)', () => {
  const sameValues = {
    ...base,
    name: '  Family Feast ',
    discount_percent: '20',
    minimum_bill: '3000.00',
    maximum_saving: 1000,
    valid_from: '2026-12-22T05:00:00+05:00',
  }
  assert.deepEqual(changedTermFields(approved, sameValues), [])
  assert.equal(approvalForOwnerSave(approved, sameValues), null)
})

test('an empty maximum saving equals no maximum saving', () => {
  const noCap = { ...approved, maximum_saving: null }
  assert.equal(approvalForOwnerSave(noCap, { ...base, maximum_saving: '' }), null)
})

const edits = {
  name: 'Family Feast for Six',
  description: 'Dine-in and takeaway.',
  discount_percent: 25,
  minimum_bill: 2500,
  maximum_saving: 1500,
  valid_from: '2026-12-23T00:00:00.000Z',
  valid_till: '2027-02-28T23:59:00.000Z',
}
for (const field of REAPPROVAL_FIELDS) {
  test(`changing ${field} of an approved offer sends it back to pending`, () => {
    const next = { ...base, [field]: edits[field] }
    assert.deepEqual(changedTermFields(approved, next), [field])
    assert.deepEqual(approvalForOwnerSave(approved, next), PENDING_APPROVAL)
  })
}

test('editing a rejected offer resubmits it as pending; saving it unchanged does not', () => {
  const rejected = { ...base, approval_state: 'rejected' }
  assert.deepEqual(approvalForOwnerSave(rejected, { ...base, discount_percent: 15 }), PENDING_APPROVAL)
  assert.equal(approvalForOwnerSave(rejected, { ...base }), null)
})

test('a pending offer stays pending without rewriting approval columns', () => {
  const pending = { ...base, approval_state: 'pending' }
  assert.equal(approvalForOwnerSave(pending, { ...base, name: 'New name' }), null)
})

test('the database trigger checks the same fields as the server (plus derived prices)', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261222120000_portal_hardening_part1.sql', import.meta.url), 'utf8')
  const block = sql.slice(sql.indexOf('Changing name, discount, terms or dates'), sql.indexOf("new.approval_state := 'pending';", sql.indexOf('Changing name, discount, terms or dates')))
  const triggerFields = [...block.matchAll(/new\.([a-z_]+) is distinct from old\./g)].map((m) => m[1])
  for (const field of REAPPROVAL_FIELDS) assert.ok(triggerFields.includes(field), `trigger is missing ${field}`)
  const extras = triggerFields.filter((field) => !REAPPROVAL_FIELDS.includes(field))
  assert.deepEqual(extras.sort(), ['discounted_price', 'original_price'])
})

test('seconds dropped by the minute-precision date inputs do not count as a change', () => {
  const stored = { ...approved, valid_from: '2026-12-22T00:00:42.000Z' }
  assert.equal(approvalForOwnerSave(stored, { ...base, valid_from: '2026-12-22T05:00:00+05:00' }), null)
  assert.deepEqual(approvalForOwnerSave(stored, { ...base, valid_from: '2026-12-22T05:01:00+05:00' }), PENDING_APPROVAL)
})
