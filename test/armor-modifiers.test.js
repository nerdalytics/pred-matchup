import assert from 'node:assert/strict'
import test from 'node:test'
import { armorModifiers, effectiveArmor, penetratedArmor } from '../targets.js'

test('fixed reductions retain their exact order and use live armor and penetration on every hit', () => {
  const player = {
    level: 18,
    eternal: 'knell',
    minors: ['breach'],
    items: ['citadel', 'viper', 'the-perforator', 'demolisher', 'magnify', 'caustica'],
    conditions: { breach: 1, intimidation: 1, corrode: 5, magnify: 4, rust: 2 },
  }
  const build = {
    total: { physicalPenetration: 12, magicalPenetration: 16, hybridPenetration: 5 },
    effects: [
      { scope: 'self', stat: 'physicalArmor', multiplier: 2 },
      { scope: 'target', stat: 'physicalArmor', multiplier: 0.92 },
      { scope: 'target', stat: 'magicalArmor', multiplier: 0.88 },
    ],
  }
  const modifiers = armorModifiers(player, build)
  const rust = 1 - (0.02 + 0.002 * player.level) * 2
  for (const armor of [190.7, 133.6, 0, -23.6]) {
    const physical = armor * 0.92 * rust * 0.65 * 0.8 * (1 - 0.045 * 5) * 0.7 * 0.75
    const magical = armor * 0.88 * rust * (1 - 0.06 * 4) * 0.65
    for (const [kind, expected] of [
      ['physical', physical - (build.total.physicalPenetration + 5)],
      ['magical', magical - 21],
    ]) {
      assert.equal(penetratedArmor(player, build, kind, armor, modifiers), expected)
      assert.equal(effectiveArmor(player, build, kind, 'basic', { [`${kind}Armor`]: armor }), expected)
    }
    // Endless Hunt changes flat penetration between takedowns.
    build.total.physicalPenetration++
  }
})
