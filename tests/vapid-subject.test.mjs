import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vapidSubject } from '../src/lib/push/vapid-subject.ts'

test('VAPID subject: plain email is prefixed, mailto/https kept, junk refused', () => {
  assert.equal(vapidSubject('team@esr.pk'), 'mailto:team@esr.pk')
  assert.equal(vapidSubject('  team@esr.pk '), 'mailto:team@esr.pk')
  assert.equal(vapidSubject('mailto:team@esr.pk'), 'mailto:team@esr.pk')
  assert.equal(vapidSubject('https://esr.pk'), 'https://esr.pk')
  assert.equal(vapidSubject(''), null)
  assert.equal(vapidSubject(undefined), null)
  assert.equal(vapidSubject('not an email'), null)
})
