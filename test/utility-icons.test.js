import assert from 'node:assert/strict'
import test from 'node:test'
import { db } from '../qa/fight-fixture.js'
import { art } from '../ui.js'
import { utilityIcons } from '../utility-icons.js'

test('gallery consumables and vision tools have distinct artwork and stay outside equipment slots', () => {
  const groups = Object.groupBy(utilityIcons, (entry) => entry.group)
  const ids = (group) => group.map((entry) => entry.id).sort()
  assert.deepEqual(ids(groups.Potions), ['divine-potion', 'refillable-potion'])
  assert.deepEqual(ids(groups.Jungle), ['hunt', 'wild-hunt'])
  assert.deepEqual(ids(groups.Vision), [
    'dox',
    'sentry',
    'solstone',
    'solstone-drone',
    'sonar-drone',
    'stealth-ward',
  ])
  assert.deepEqual(ids(groups.Tonics), [
    'intellect-tonic',
    'protection-tonic',
    'stamina-tonic',
    'strength-tonic',
  ])
  assert.equal(new Set(utilityIcons.map((entry) => entry.image)).size, utilityIcons.length)
  for (const entry of utilityIcons) {
    assert.ok(!db.items.has(entry.id), entry.id)
    assert.ok(art(entry, 'item').includes(`src="${entry.image}"`), entry.id)
    assert.equal(entry.cost, entry.group === 'Tonics' ? 500 : entry.id === 'divine-potion' ? 250 : 0)
  }
})
