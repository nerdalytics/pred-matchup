import { strict as assert } from 'node:assert'
import test from 'node:test'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'

function duel(seed, { kite = true, stationary = false, secondary = 5, mana } = {}) {
  const a = fighter(0, 0, 'gideon', { ranks: { primary: 5, alternative: 5, secondary, ultimate: 3 } })
  const b = fighter(5, 0, 'murdock')
  b.spells = []
  if (stationary) {
    a.stats.movementSpeed = b.stats.movementSpeed = 0
    a.spells = a.spells.filter((s) => s.slot === 'secondary' || s.slot === 'ultimate')
  }
  if (mana != null) a.stats.mana = mana
  const profiles = [a]
  profiles[5] = b
  const side = { kite, blink: 'off', aim: 100 }
  const settings = fightSettings({ seconds: 6, sides: [side, side] })
  const [gideon] = skirmish(profiles, settings, seed, { seats: [0, 5], plans: {} }).fighters
  return { casts: gideon.openingCasts.map((cast) => cast.slot), events: gideon.interactions }
}

test('Gideon closes for Torn Space and Black Hole with either kiting setting', () => {
  // Start about 1,160 units apart, beyond both abilities.
  for (const kite of [true, false]) {
    const { casts, events } = duel(2, { kite })
    assert.deepEqual(casts, ['primary', 'alternative', 'secondary', 'ultimate'])
    assert.ok(events.includes('Black Hole pulled a hero'))
  }
})

test('Gideon needs a portal with sufficient reach and enough mana for both casts', () => {
  // At 1,064 units only the rank-five portal can bring the target into range.
  assert.deepEqual(duel(401, { stationary: true, secondary: 4 }).casts, [])
  assert.deepEqual(duel(401, { stationary: true }).casts, ['secondary', 'ultimate'])
  // At 918 units the target is already inside Black Hole. Reserve its 200 mana.
  assert.deepEqual(duel(1010, { stationary: true, mana: 400 }).casts, ['ultimate'])
  assert.deepEqual(duel(1010, { stationary: true, mana: 500 }).casts, ['secondary', 'ultimate'])
})

test('Black Hole checks the 950-unit damage radius again on every pulse', () => {
  const a = fighter(0, 0, 'gideon')
  const b = fighter(5, 950, 'murdock')
  fire(a, b, 'ultimate', 0)
  advance(a, 0, 0.25)
  assert.ok(b.hp < b.max)
  close(b.x, 880)
  const hp = b.hp
  b.x = 951
  advance(a, 0.25, 0.5)
  close(b.hp, hp)
  close(b.x, 951)
})
