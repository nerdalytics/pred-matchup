import assert from 'node:assert/strict'
import test from 'node:test'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'
import { fighter, spell } from '../qa/fight-fixture.js'

// A group formation can start beyond 2,100 units. Keep the fighters still
// so every cast in the opening uses the same range and the real readiness check.
function spearFight(seed, augment) {
  const zarus = fighter(0, 0, 'zarus', { augment })
  const profiles = [zarus, fighter(1, 0, 'steel')]
  profiles[5] = fighter(5, 0, 'grux')
  const seats = [0, 1, 5]
  for (const seat of seats) {
    profiles[seat].stats.movementSpeed = 0
    profiles[seat].spells = seat === 0 ? [spell(zarus, 'alternative')] : []
  }
  const side = { aim: 100, blink: 'off' }
  const settings = fightSettings({ seconds: 11, sides: [side, side] })
  return skirmish(profiles, settings, seed, { seats, plans: {} }).fighters[0]
}

for (const augment of ['', 'master-of-spears']) {
  test(`Spear of Nyr uses the thrust and throw ranges in a timed fight with ${augment || 'no augment'}`, () => {
    // Seeded starting distances are 549.19, 550.21, 2099.73 and 2100.38 units.
    const thrown = augment ? 6 : 10
    for (const [seed, interval] of [[5048, 4], [215, thrown], [19902, thrown]]) {
      const { openingCasts, damage } = spearFight(seed, augment)
      assert.ok(damage > 0, `seed ${seed} should land a spear`)
      const times = openingCasts.map((cast) => cast.time - openingCasts[0].time)
      assert.deepEqual(times, interval === 4 ? [0, 4, 8] : [0, interval])
    }
    const outside = spearFight(27085, augment)
    assert.deepEqual(outside.openingCasts, [])
    assert.equal(outside.damage, 0)
  })
}
