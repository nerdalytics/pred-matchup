import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, crest } from '../combat-effects.js'
import { crestAction } from '../crest-combat.js'
import { basicHit } from '../fight-profile.js'
import { magic } from '../item-helpers.js'
import { conditions } from '../loadout-view.js'
import { prune } from '../loadout.js'
import { newMatch, player, restore } from '../match.js'
import { close, db, fighter } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { buildStats, replaced } from '../stats.js'
import { preview } from '../stats-view.js'

test('Obelisk souls survive sharing and clear independently from Sevarog souls', async () => {
  const m = newMatch()
  const p = player('sevarog')
  m.players[0] = p
  p.crest = 'obelisk'
  p.conditions = { souls: 80, obeliskSouls: 17 }
  assert.match(conditions(db, p), /Starting Obelisk souls/)
  assert.deepEqual(await decodeMatch(db, await encodeMatch(m)), m)

  const delta = preview(db, p, 'crest', '').find((change) => change.key === 'magicalPower')
  close(delta.from - delta.to, db.itemStats.obelisk.magicalPower + 17)
  const sold = replaced(p, 'crest', '')
  prune(db, sold)
  assert.deepEqual(sold.conditions, { souls: 80 })
  assert.doesNotMatch(conditions(db, sold), /Obelisk/)
  const rebought = replaced(sold, 'crest', 'obelisk')
  close(buildStats(db, rebought).total.magicalPower, db.itemStats.obelisk.magicalPower)
  close(buildStats(db, rebought).total.health, buildStats(db, p).total.health)
  p.conditions.obeliskSouls = -1
  assert.deepEqual(restore(db, m).players[0].conditions, { souls: 80 })
})

test('Condemn uses saved souls and adds only new gains to future casts', () => {
  for (const crown of [false, true]) {
    const setup = {
      crest: 'obelisk',
      conditions: Object.freeze({ obeliskSouls: 15 }),
      items: crown ? ['oblivion-crown'] : [],
    }
    const a = fighter(0, 0, 'murdock', setup)
    const b = fighter(5, 200, 'riktor')
    b.stats.physicalArmor = 0
    const rate = crown ? 1.25 : 1
    const initial =
      (db.itemStats.obelisk.magicalPower + (crown ? db.itemStats['oblivion-crown'].magicalPower : 0) + 15) *
      rate
    close(magic(a), initial)
    const first = 50 + 0.15 * initial + 6 * 15
    crest(a, b, 0, [a])
    close(a.crestReady, 12)
    basic(a, b, 1, () => 1)
    close(a.damage, basicHit(a, b) + first)
    close(magic(a), initial)

    const ally = fighter(1, 0, 'murdock')
    const other = fighter(6, 200, 'grux')
    other.hp = 1
    basic(a, other, 2, () => 1)
    close(magic(a), initial)
    b.hp = 1
    basic(ally, b, 3.875, () => 1)
    close(magic(a), initial + rate)
    const next = fighter(7, 200, 'grux')
    assert.equal(crestAction(a, next, 11.875), null)
    close(crestAction(a, next, 12).damage, 50 + 0.15 * (initial + rate) + 6 * 16)
    crest(a, next, 12, [a])
    next.hp = 1
    basic(a, next, 12, () => 1)
    close(magic(a), initial + 2 * rate)
    close(magic(fighter(0, 0, 'murdock', setup)), initial)
  }
})

test('Ortus records only takedowns in the active window and clears the count on a crest change', () => {
  const p = player('kira')
  p.crest = 'ortus'
  const start = buildStats(db, p).total.physicalPower
  p.conditions.ortusTakedowns = 3
  close(buildStats(db, p).total.physicalPower, start + 9)
  p.crest = 'obelisk'
  prune(db, p)
  assert.equal(p.conditions.ortusTakedowns, undefined)
})

test('the editor lists the triggers belonging to the current build', () => {
  const p = player('gadget')
  p.crest = 'obelisk'
  p.items[0] = 'soulbinder'
  const html = conditions(db, p)
  assert.match(html, /Stacking opportunities · 3/)
  for (const source of [db.abilities.gadget.passive, db.items.get('obelisk'), db.items.get('soulbinder')]) {
    assert.ok(html.includes(`src="${source.image}"`), source.name)
  }
  assert.match(html, /FDA stack/)
  assert.match(html, /12s.*3s/)
  assert.match(html, /1,450\+ units/)
  assert.doesNotMatch(html, /Ortus/)
})
