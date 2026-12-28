import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { basicHit } from '../fight-profile.js'
import { transfer } from '../hero-events.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const noCrit = () => 0.99
function target() {
  const b = fighter(5, 200, 'murdock')
  b.stats.physicalArmor = 0
  return b
}

test('Refibrillator shows the same three-second damage in the preview and the fight at every level', () => {
  // Full burn totals in the 1.19.1 export, before magical power.
  const bases = [
    12, 13.8, 15.6, 17.4, 19.2, 21, 22.8, 24.6, 26.4, 28.2, 30, 31.8, 33.6, 35.4, 37.2, 39, 40.8, 42.6,
  ]
  for (const [i, base] of bases.entries()) {
    const a = fighter(0, 0, 'zinx', { level: i + 1, items: ['codex'] })
    const b = target()
    const total = base + 0.12 * 12
    const burn = a.basics.find((row) => row.kind === 'magical')
    close(burn.value, total)
    assert.equal(burn.partial, false)
    basic(a, b, 0, noCrit)
    const after = b.hp
    close(b.max - after, basicHit(a, b))
    advance(b, 0, 3)
    close(after - b.hp, total)
    assert.equal(b.burns.length, 0)
    assert.equal(a.triage.length, 1)
  }
})

test('successive Refibrillator hits stack independently with a separate expiry and power per hit', () => {
  for (const hits of [1, 2, 4, 6, 8]) {
    const a = fighter(0, 0, 'zinx')
    const b = target()
    let expected = 0
    for (let i = 0; i < hits; i++) {
      const time = i * 0.375
      if (i) advance(b, time - 0.375, time)
      a.itemMagic = i * 10
      basic(a, b, time, noCrit)
      expected += basicHit(a, b) + 42.6 + 0.12 * i * 10
      assert.equal(b.burns.length, i + 1)
    }
    advance(b, (hits - 1) * 0.375, 3)
    assert.equal(b.burns.length, hits - 1)
    advance(b, 3, 6)
    close(b.max - b.hp, expected)
    assert.equal(b.burns.length, 0)
    assert.equal(!!a.triageUntil, hits >= 5)
  }
})

test('Triage Protocol’s displayed Infuse bonus matches the active healing modifier', () => {
  const a = fighter(0, 0, 'zinx')
  const b = target()
  const ally = fighter(1, 0, 'murdock')
  ally.hp = ally.max / 2
  close(a.passive.value, 75)
  a.triageUntil = 5
  fire(a, b, 'alternative', 1, [a, ally])
  close(ally.healing, 210 * 1.25 * 1.75)
})

test('Bad Medicine lists both stages and checks the pool again before applying the eruption', () => {
  for (const escaped of [false, true]) {
    const a = fighter(0, 0, 'zinx', { items: ['codex'] })
    const b = target()
    const [impact, eruption] = spell(a, 'secondary').rows
    close(impact.value, 125 + 0.4 * 12)
    close(eruption.value, 175 + 0.45 * 12)
    fire(a, b, 'secondary', 0)
    advance(a, 0, 0.625)
    close(b.max - b.hp, impact.value)
    if (escaped) b.x += 281
    transfer(a, b, 0.625, 0, 100, 2)
    advance(a, 0.625, 1)
    close(b.max - b.hp, impact.value + (escaped ? 0 : eruption.value + 45))
  }
})
