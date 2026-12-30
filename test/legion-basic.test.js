import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { basicHit } from '../fight-profile.js'
import { close, db, fighter } from '../qa/fight-fixture.js'
import { compareSkills } from '../stats-view.js'

test('K-75 uses the exported level base once in the preview and a landed shot', () => {
  const b = fighter(5, 100, 'murdock')
  b.stats.physicalArmor = 0
  for (const [level, base] of [
    [1, 20],
    [2, 21.16],
    [10, 32.62],
    [18, 48.05],
  ]) {
    for (const augment of ['', 'heavy-caliber']) {
      const a = fighter(0, 0, 'legion', { level, augment })
      const shot = a.basics[0]
      const expected = base * (augment ? 3 : 1)
      assert.equal(shot.partial, false)
      close(shot.start, base)
      close(shot.value, expected)
      const before = b.hp
      basic(a, b, 0, () => 0.5, [b])
      close(before - b.hp, expected)
    }
  }
})

test('K-75 penetration scales the whole shot once and still reduces physical armor', () => {
  for (const augment of ['', 'heavy-caliber']) {
    const a = fighter(0, 0, 'legion', { items: ['honed-kris'], augment })
    const b = fighter(5, 100, 'murdock')
    b.stats.physicalArmor = 103
    const factor = (1 + 3 * 0.0135) * (augment ? 3 : 1)
    close(a.basics[0].value, (48.05 + 20 * 0.17) * factor)
    a.heroPower = 12
    const expected = (48.05 + (20 + 12) * 0.17) * factor
    close(basicHit(a, b), expected)
    basic(a, b, 0, () => 0.5, [b])
    close(b.max - b.hp, expected / 2)
  }
})

test('a penetration-only purchase increases the listed K-75 hit', () => {
  const a = fighter(0, 0, 'legion')
  const swap = compareSkills(db, a.p, 0, 'sai').find((row) => row.slot === 'basic')
  assert.ok(swap)
  close(swap.from, 48.05)
  close(swap.to, 48.05 * (1 + 4 * 0.0135))
})
