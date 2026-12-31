import assert from 'node:assert/strict'
import test from 'node:test'
import { cast } from '../combat-effects.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

function target(index, x, ward = false) {
  const b = fighter(index, x, 'murdock', { items: ward ? ['mesmer'] : [] })
  b.stats.physicalArmor = 0
  return b
}

function zeroAim(a, b, slot, enemies = [b]) {
  cast(a, b, spell(a, slot), 0, () => 0.99, 0, [a], 0, enemies)
}

test('Shadow Dance and Ambush jump to the selected enemy even at zero aim', () => {
  for (const [hero, slot, distance, damage] of [
    ['kallari', 'secondary', 900, 115],
    ['khaimera', 'alternative', 1150, 195],
  ]) {
    for (const ward of [false, true]) {
      const a = fighter(0, 0, hero)
      const b = target(5, distance, ward)
      zeroAim(a, b, slot)
      close(a.x, b.x)
      close(b.max - b.hp, ward ? 0 : damage)
      if (ward) close(b.veilReady, 60)
    }
  }
})

test('Mark heals and selects the Curse victim, while Reckoning steals power unless a ward blocks it', () => {
  const a = fighter(0, 0, 'morigesh')
  const b = target(5, 1220)
  a.hp -= 500
  zeroAim(a, b, 'alternative')
  assert.equal(a.doll, b)
  close(a.healing, 48)
  close(b.max - b.hp, 140)
  for (const ward of [false, true]) {
    const rev = fighter(0, 0, 'revenant')
    const enemy = target(5, 600, ward)
    zeroAim(rev, enemy, 'ultimate')
    const taken = ward ? 0 : enemy.stats.physicalPower * 0.08
    close(rev.heroPower ?? 0, taken)
    close(enemy.heroPower ?? 0, -taken)
    close(enemy.slow ?? 0, ward ? 0 : 0.8)
  }
})

for (const [hero, slot, radius, until] of [
  ['kira', 'ultimate', 800, 2.5],
  ['kwang', 'ultimate', 550, 0.5],
  ['morigesh', 'secondary', 100, 0],
  ['narbash', 'ultimate', 550, 3],
  ['phase', 'primary', 400, 0],
  ['rampage', 'secondary', 500, 0.5],
  ['renna', 'ultimate', 900, 2],
]) {
  test(`${hero} ${slot} uses distance and defenses at zero aim`, () => {
    const a = fighter(0, 0, hero)
    const center = target(5, 0)
    const edge = target(6, radius)
    const outside = target(7, radius + 1)
    const warded = target(8, 100, true)
    const hidden = target(9, 100)
    hidden.hidden = 10
    zeroAim(a, center, slot, [center, edge, outside, warded, hidden])
    advance(a, 0, until)
    assert.ok(center.hp < center.max)
    close(center.max - center.hp, edge.max - edge.hp)
    for (const x of [outside, warded, hidden]) close(x.hp, x.max)
    assert.ok(warded.veilReady >= 60)
    if (hero === 'kira') close(edge.blight, 4.5)
    if (hero === 'narbash') close(edge.ccUntil, 4)
  })
}

test('Surge needs aim for the dash but a blade retrieval strikes nearby enemies automatically', () => {
  for (const retrieve of [false, true]) {
    const a = fighter(0, 0, 'kwang')
    const b = target(5, 800)
    const edge = target(6, 1150)
    if (retrieve) a.blade = { x: 800, y: 0 }
    zeroAim(a, b, 'secondary', [b, edge])
    for (const x of [b, edge]) {
      close(x.max - x.hp, retrieve ? 195 : 0)
      close(x.ccUntil, retrieve ? 0.5 : 0)
    }
  }
})

test('a misplaced sword stays off target for the retrieval', () => {
  const a = fighter(0, 0, 'kwang')
  const b = target(5, 500)
  zeroAim(a, b, 'primary')
  zeroAim(a, b, 'secondary')
  close(b.hp, b.max)
  close(b.ccUntil, 0)
  assert.equal(a.blade, null)
})

test('one aim roll determines a blade throw, mine payload or Data Burst for the whole group', () => {
  for (const [hero, slot] of [
    ['kwang', 'primary'],
    ['legion', 'primary'],
    ['neon', 'secondary'],
  ]) {
    const a = fighter(0, 0, hero)
    const b = target(5, 500)
    const c = target(6, 500)
    let rolls = 0
    fire(a, b, slot, 0, [a], [b, c], () => (rolls++ === 0 ? 0 : 0.99))
    advance(a, 0, 1.25)
    assert.ok(b.hp < b.max)
    close(b.hp, c.hp)
    // Legion also randomizes the orientation of the ten-mine spread.
    assert.equal(rolls, hero === 'legion' ? 2 : 1)
    const missed = fighter(0, 0, hero)
    zeroAim(missed, b, slot, [b, c])
    advance(missed, 0, 1.25)
    close(missed.damage, 0)
  }
})
