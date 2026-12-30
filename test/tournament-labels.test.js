import assert from 'node:assert/strict'
import test from 'node:test'
import { db } from '../qa/fight-fixture.js'
import { buildTitle, isTiming, purchaseOrder } from '../tournament-labels.js'

test('timing labels follow the recorded experiment, including timing that bought the stacking item first', () => {
  const name = 'Round 58 · G4 · Purchase timing'
  const player = { items: ['plasma-blade', 'ashbringer', 'viper', 'sky-splitter', 'manta-scythe', 'equinox'] }
  assert.match(buildTitle(name), /Round 58 · G4 .*Timing experiment/)
  assert.match(purchaseOrder(db, { name, player }), /Tested Manta Scythe in slot 5/)
  player.items.unshift(player.items.splice(4, 1)[0])
  assert.match(purchaseOrder(db, { name, player }), /Tested Manta Scythe in slot 1/)
  assert.ok(isTiming('G5 · Purchase timing'))
  assert.ok(isTiming('Build 500 · Purchase timing'))
  assert.doesNotMatch(buildTitle('<img> · Purchase timing'), /<img>/)
})

test('an older late Manta purchase stays separate from a deliberate timing trial', () => {
  const name = 'Round 54 · G4 · Eternal'
  const player = {
    items: ['scattershot', 'ruination', 'tainted-rounds', 'equinox', 'imperator', 'manta-scythe'],
  }
  assert.equal(isTiming(name), false)
  assert.equal(buildTitle(name), name)
  assert.match(purchaseOrder(db, { name, player }), /Recorded Manta Scythe in slot 6/)
  assert.equal(purchaseOrder(db, { name, player: { items: ['manta-scythe', 'imperator'] } }), '')
})
