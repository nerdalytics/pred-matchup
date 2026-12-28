import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, upkeep } from '../combat-effects.js'
import { close, fighter, fire, spell } from '../qa/fight-fixture.js'

test('Ancestral Fury shows the level base per Rage without requiring magical power', () => {
  const amounts = [
    0.1, 0.14, 0.18, 0.2, 0.26, 0.32, 0.38, 0.44, 0.5, 0.56, 0.66, 0.76, 0.86, 0.96, 1.06, 1.22, 1.38, 1.54,
  ]
  for (const [index, amount] of amounts.entries()) {
    const { passive } = fighter(0, 0, 'khaimera', { level: index + 1 })
    assert.equal(passive.partial, false)
    close(passive.value, amount)
  }
})

test('Rage ticks and Invigorate use the preview once across Lane Lurker level breaks', () => {
  for (const [level, base, factor] of [
    [5, 0.26, 0.75],
    [6, 0.32, 0.85],
    [10, 0.56, 0.85],
    [11, 0.66, 0.95],
    [15, 1.06, 0.95],
    [16, 1.22, 1],
  ]) {
    for (const augment of ['', 'lane-lurker']) {
      const a = fighter(0, 0, 'khaimera', { level, augment, ranks: { secondary: 1 }, items: ['codex'] })
      const b = fighter(5, 100, 'grux')
      const perRage = (base + 0.003 * a.stats.magicalPower) * (augment ? factor : 1)
      close(a.passive.value, perRage)
      a.hp = 1
      basic(a, b, 0, () => 1, [b])
      assert.equal(a.rage, 4)
      upkeep(a, 1, 1)
      close(a.healing, 4 * perRage)
      fire(a, b, 'secondary', 1)
      close(a.healing, 4 * perRage + spell(a, 'secondary').rows[0].value + 4 * 4 * perRage)
    }
  }
})
