import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, upkeep } from '../combat-effects.js'
import { basicHit } from '../fight-profile.js'
import { magic } from '../item-helpers.js'
import { conditions } from '../loadout-view.js'
import { prune } from '../loadout.js'
import { newMatch, player, restore } from '../match.js'
import { close, db, fighter, fire } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { buildStats, replaced } from '../stats.js'
import { preview } from '../stats-view.js'

test('Demise and Farseer inputs follow their owners through sharing and sales', async () => {
  const m = newMatch()
  const p = player('argus')
  m.players[0] = p
  p.items[0] = 'soulbinder'
  p.items[1] = 'malady'
  p.conditions = { farseer: 14, demise: 6 }
  m.trial.items[1] = 'malady'
  m.trial.conditions = { demise: 2 }
  assert.match(conditions(db, p), /Starting Farseer stacks/)
  assert.match(conditions(db, p), /Starting Demise stacks/)
  assert.deepEqual(await decodeMatch(db, await encodeMatch(m)), m)

  const sale = preview(db, p, 0, '')
  const power = sale.find((r) => r.key === 'magicalPower')
  close(power.from - power.to, db.itemStats.soulbinder.magicalPower + 14)
  assert.equal(p.conditions.farseer, 14)
  const sold = replaced(p, 0, '')
  prune(db, sold)
  assert.deepEqual(sold.conditions, { demise: 6 })
  assert.doesNotMatch(conditions(db, sold), /Farseer/)
  const rebought = replaced(sold, 0, 'soulbinder')
  close(buildStats(db, rebought).total.magicalPower, db.itemStats.soulbinder.magicalPower)
  p.items[1] = ''
  assert.deepEqual(restore(db, m).players[0].conditions, { farseer: 14 })
  p.conditions = { farseer: -1, demise: 5 }
  assert.deepEqual(restore(db, m).players[0].conditions, {})
})

test('Farseer starts at the entered power and adds new ranged hits once per cooldown', () => {
  const initial = Object.freeze({ farseer: 15 })
  for (const crown of [false, true]) {
    const items = crown ? ['soulbinder', 'oblivion-crown'] : ['soulbinder']
    const setup = { items, conditions: initial }
    const a = fighter(0, 0, 'dekker', setup)
    const rate = crown ? 1.25 : 1
    const start =
      (db.itemStats.soulbinder.magicalPower +
        (crown ? db.itemStats['oblivion-crown'].magicalPower : 0) +
        15) *
      rate
    close(magic(a), start)
    const spell = (t, range, before, after) => {
      const b = fighter(5, range, 'grux')
      fire(a, b, 'primary', t)
      close(b.max - b.hp, (250 + 0.8 * before) * (range >= 1450 ? 1.08 : 1))
      upkeep(a, t + 0.125, 0.125)
      close(magic(a), after)
    }
    spell(0, 1449, start, start)
    spell(1, 1450, start, start + rate)
    spell(8, 1450, start + rate, start + rate)
    spell(9, 1450, start + rate, start + 2 * rate)
    close(a.stats.magicalPower, start)
    close(magic(fighter(0, 0, 'dekker', setup)), start)
  }
})

test('Demise adds prior stacks to the first trigger and only counts the new stack on later triggers', () => {
  const setup = { items: ['malady'], conditions: Object.freeze({ demise: 7 }) }
  const a = fighter(0, 0, 'murdock', setup)
  const b = fighter(5, 400, 'grux')
  b.stats.physicalArmor = 0
  b.max = 10000
  b.hp = 3900
  const shot = (actor, t) => {
    const before = b.hp
    basic(actor, b, t, () => 1)
    return before - b.hp - basicHit(actor, b)
  }
  const first = 20 + 0.15 * db.itemStats.malady.physicalPower + 7 * 4
  close(shot(a, 0), first)
  close(shot(a, 1), 0)
  const other = fighter(6, 300, 'grux')
  other.hp = 1
  basic(a, other, 2, () => 1)
  close(shot(a, 3), first + 4)
  close(shot(fighter(0, 0, 'murdock', setup), 0), first)
})

test('Unequipped items cannot contribute stale stacks to a candidate or trigger in a fight', () => {
  const a = fighter(0, 0, 'dekker', { conditions: { demise: 12, farseer: 30 } })
  const b = fighter(5, 1450, 'grux')
  b.hp = b.max * 0.35
  fire(a, b, 'primary', 0)
  upkeep(a, 0.125, 0.125)
  close(magic(a), 0)
  close(a.damage, 250)
})
