import assert from 'node:assert/strict'
import test from 'node:test'
import { contribution } from '../attack-chains.js'
import { basic } from '../combat-effects.js'
import { close, fighter } from '../qa/fight-fixture.js'

const noCrit = () => 0.99

test('Endless Hunt resets running basics once before gear can claim the same time', () => {
  const a = fighter(0, 0, 'sparrow', {
    augment: 'endless-hunt',
    items: ['ashbringer', 'amulet-of-chaos', 'astral-catalyst'],
  })
  const b = fighter(5, 100, 'murdock')
  a.cd = { primary: 11, secondary: 12, alternative: 13, ultimate: 25 }
  b.hp = 1
  basic(a, b, 1, noCrit)
  // Only Astral Catalyst earns gear credit. The lethal shot cannot refund ready basics.
  assert.deepEqual(a.cd, { primary: 1, secondary: 1, alternative: 1, ultimate: 19 })
  assert.deepEqual(a.itemRefunds, { ultimate: 6 })
  assert.equal(a.resets, 1)
  assert.equal(a.stats.physicalPenetration, 1)
  contribution(a, b, 1)
  assert.equal(a.earnedTakedowns, 1)
  assert.equal(a.stats.physicalPenetration, 1)
})

test('Endless Hunt credits damage assists through five seconds and leaves the ultimate alone', () => {
  for (const at of [5, 5.125]) {
    const a = fighter(0, 0, 'sparrow', { augment: 'endless-hunt' })
    const b = fighter(5, 100, 'murdock')
    a.cd = { secondary: 12, alternative: 0, ultimate: 25 }
    basic(a, b, 0, noCrit)
    assert.equal(a.resets, 0)
    b.hp = 1
    basic(fighter(1, 0, 'kira'), b, at, noCrit)
    const credited = at === 5
    assert.deepEqual(a.cd, { secondary: credited ? at : 12, alternative: 0, ultimate: 25 })
    assert.equal(a.resets, Number(credited))
    assert.equal(a.stats.physicalPenetration ?? 0, Number(credited))
    assert.equal(a.itemRefunds, undefined)
  }
})

test('New takedowns add to entered penetration for this fight even when all basics are ready', () => {
  const conditions = Object.freeze({ 'augment-sparrow-endless-hunt': 3 })
  const a = fighter(0, 0, 'sparrow', { augment: 'endless-hunt', conditions })
  const initial = Object.freeze(a.build)
  Object.freeze(initial.total)
  for (const index of [5, 6]) {
    const target = fighter(index, 100, 'murdock')
    target.hp = 1
    basic(a, target, index, noCrit)
  }
  assert.equal(a.resets, 0)
  assert.equal(initial.total.physicalPenetration, 3)
  assert.equal(a.stats.physicalPenetration, 5)
  const reference = fighter(0, 0, 'sparrow', {
    augment: 'endless-hunt',
    conditions: { 'augment-sparrow-endless-hunt': 5 },
  })
  const hit = (source) => {
    const b = fighter(7, 100, 'murdock')
    basic(source, b, 7, noCrit)
    return b.max - b.hp
  }
  close(hit(a), hit(reference))
})
