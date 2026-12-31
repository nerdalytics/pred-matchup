import assert from 'node:assert/strict'
import test from 'node:test'
import { upkeep } from '../combat-effects.js'
import { blessingRegen, tickBlessings } from '../fight-blessings.js'
import { profileFor } from '../fight-profile.js'
import { skirmish } from '../fight.js'
import { tickItems } from '../item-events.js'
import { fightSettings, player } from '../match-rules.js'
import { close, db, fighter } from '../qa/fight-fixture.js'

function actor(index, options) {
  const a = fighter(index, 0, 'gadget', options)
  a.tickItems = tickItems(a.p)
  a.tickBlessings = tickBlessings(a.p)
  a.allies = [a]
  a.foes = []
  return a
}

test('the first arrival gains and loses equipment auras as allies join and move', () => {
  const a = actor(0, { items: ['void-conduit'] })
  const other = actor(1, { items: ['marshal', 'vanguardian'] })
  function check(t, expected) {
    upkeep(a, t, 0.125)
    assert.equal(a.marshalAura, expected)
    assert.equal(a.guardianAura, expected)
    assert.equal(a.conduit, expected)
  }
  check(0, false)
  a.allies.push(other)
  check(0.125, true)
  other.x = 1200
  check(0.25, false)
  other.x = 300
  check(0.375, true)
  other.hp = 0
  check(0.5, false)
})

test('Leech checks range and living opponents in both directions after preparing blessings', () => {
  const a = actor(0, { eternal: 'marrow', minors: ['leech'] })
  const b = actor(5)
  a.foes = [b]
  b.foes = [a]
  b.stats.healthRegen = 5
  const gain = 2 * b.base.healthRegen
  assert.ok(gain > 0)
  close(blessingRegen(a), gain)
  close(blessingRegen(b), -Math.min(5, gain))
  b.x = 551
  close(blessingRegen(a), 0)
  close(blessingRegen(b), 0)
  b.x = 550
  close(blessingRegen(a), gain)
  b.hp = 0
  close(blessingRegen(a), 0)
})

test('editing a reusable profile refreshes item and blessing effects on the next duel', () => {
  const side = { blink: 'off', kite: false, aim: 100 }
  const settings = fightSettings({ seconds: 5, sides: [side, side] })
  function dummy() {
    const profile = profileFor(db, { ...player('gadget'), level: 18 })
    profile.p = { ...player('dummy'), level: 18, hp: 50, potion: 'none', eternal: 'marrow' }
    profile.spells = []
    profile.basics = [{ raw: 0, terms: [], factor: 1 }]
    profile.range = 0
    profile.stats.movementSpeed = profile.stats.healthRegen = 0
    profile.stats.magicalArmor = 0
    return profile
  }
  const a = dummy()
  const b = dummy()
  // The chosen seed opens in range of Brimstone and Leech.
  const fight = () => skirmish([a, b], settings, 1)
  const original = fight()
  close(original.ours.damage, 0)
  close(original.ours.healing, 0)
  a.p.minors[0] = 'leech'
  close(fight().ours.healing, 4.875 * 2 * b.base.healthRegen)
  a.p.items[0] = 'brimstone'
  close(fight().ours.damage, 5 * 10)
  a.p.items[0] = a.p.minors[0] = ''
  assert.deepEqual(fight(), original)
})
