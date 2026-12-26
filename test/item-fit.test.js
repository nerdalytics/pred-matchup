import assert from 'node:assert/strict'
import test from 'node:test'
import heroes from '../data/heroes.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import itemStats from '../data/item-stats.json' with { type: 'json' }
import scaling from '../data/scaling.json' with { type: 'json' }
import strategy from '../data/strategy.json' with { type: 'json' }
import { itemFit } from '../item-fit.js'
import { catalog, player } from '../match.js'

const db = { ...catalog(heroes, items, [], strategy), itemStats, scaling }
const complete = items.filter((item) => item.tier === 'complete' && !item.evolvesFrom)

function firstPage(hero, role, count = 4) {
  const score = itemFit(db, { hero, role })
  return complete
    .toSorted((a, b) => score(b) - score(a) || a.name.localeCompare(b.name, 'en'))
    .slice(0, count)
}

test('offlane marksmen retain physical builds and show sustain purchases in the first row', () => {
  for (const hero of ['kira', 'murdock']) {
    const row = firstPage(hero, 'Offlane')
    assert.ok(row.every((item) => item.builds.includes('marksman') && itemStats[item.id].physicalPower))
    assert.ok(row.some((item) => item.id === 'sky-splitter'))
    assert.ok(row.some((item) => item.id === 'solaris'))
  }
})

test('offlane magic tanks can find armor, fighter gear and magical health items in two rows', () => {
  for (const hero of ['riktor', 'steel']) {
    const rows = firstPage(hero, 'Offlane', 8)
    assert.ok(rows.some((item) => item.id === 'elafrost'))
    assert.ok(rows.some((item) => item.builds.includes('fighter')))
    assert.ok(rows.some(({ id }) => itemStats[id].health && itemStats[id].magicalPower))
  }
  assert.ok(firstPage('riktor', 'Support').some((item) => item.tags.includes('peel')))
  assert.ok(firstPage('adele', 'Offlane').every(({ id }) => !itemStats[id].magicalPower))
})

test('the first few shop choices suit the selected hero, including tanks and supports', () => {
  for (const [hero, role, stat] of [
    ['murdock', 'Carry', 'attackSpeed'],
    ['gideon', 'Midlane', 'magicalPower'],
    ['grux', 'Offlane', 'health'],
    ['steel', 'Offlane', 'health'],
    ['terra', 'Offlane', 'physicalArmor'],
    ['muriel', 'Support', 'healShieldPower'],
    ['zinx', 'Support', 'healShieldPower'],
    ['kallari', 'Jungle', 'physicalPenetration'],
  ]) {
    const matches = firstPage(hero, role).filter(({ id }) => itemStats[id][stat] > 0)
    assert.ok(matches.length >= 3, `${hero} · ${stat}`)
  }
})

test('the same hybrid hero can start with physical, magical or supportive gear', () => {
  const carry = firstPage('wraith', 'Carry')
  const support = firstPage('wraith', 'Support')
  assert.ok(carry.every((item) => item.tags.includes('physical')))
  assert.ok(support.every((item) => item.tags.includes('magical')))
  assert.ok(support.some((item) => item.tags.includes('peel')))
  assert.ok(firstPage('wraith', 'Midlane').every((item) => item.builds.includes('mage')))
  assert.ok(firstPage('steel', 'Support').some((item) => item.tags.includes('peel')))
})

test('the kit distinguishes stats within one class without multiplying variant rows or target health', () => {
  const physical = { id: 'sword', builds: ['fighter'], tags: [] }
  const health = { id: 'vest', builds: ['fighter'], tags: [] }
  const stats = { sword: { physicalPower: 45 }, vest: { health: 350 } }
  function rank(kit) {
    return itemFit({ ...db, itemStats: stats, scaling: { grux: kit } }, { hero: 'grux' })
  }
  const hit = { kind: 'physical', terms: { bonusPower: [40, 100] } }
  const hitByHp = { kind: 'physical', terms: { bonusHealth: 10 } }
  const damage = rank({ primary: [hit], secondary: [hit] })
  const sustain = rank({ primary: [hitByHp], secondary: [{ kind: 'heal', terms: { health: 10 } }] })
  assert.ok(damage(physical) > damage(health))
  assert.ok(sustain(health) > sustain(physical))
  assert.equal(rank({ primary: [hit, hit] })(physical), rank({ primary: [hit] })(physical))
  assert.equal(
    rank({ primary: [{ kind: 'physical', terms: { targetHealth: 25 } }] })(health),
    rank({})(health),
  )
})

test('missing hero information falls back to role or equal scores and unsupported triggers stay low', () => {
  const unknown = itemFit(db, player())
  assert.ok(complete.every((item) => unknown(item) === 0))
  assert.ok(firstPage('', 'Midlane').every((item) => item.builds.includes('mage')))
  const dekker = itemFit(db, player('dekker'))
  assert.ok(dekker(db.items.get('marshal')) > dekker(db.items.get('lunaria')))
  assert.ok(dekker(db.items.get('lunaria')) < dekker(db.items.get('lightning-hawk')))
})

test('all hero and item scores stay finite and stable as the scoreboard fills', () => {
  for (const hero of heroes) {
    const p = player(hero.id)
    const base = itemFit(db, p)
    const filled = itemFit(db, { ...p, level: 18, items: ['plasma-blade', 'fire-blossom'] })
    for (const entry of items) {
      const result = base(entry)
      assert.ok(Number.isFinite(result))
      assert.equal(filled(entry), result)
    }
  }
})
