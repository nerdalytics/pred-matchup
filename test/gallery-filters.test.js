import assert from 'node:assert/strict'
import test from 'node:test'
import { activeFilters, filterGroups } from '../gallery-filters.js'
import { findIcons, galleryEntries, iconDetails } from '../gallery.js'
import { damageScales, damageTriggers, damageTypes, itemDamage } from '../item-damage.js'
import { db } from '../qa/fight-fixture.js'

const catalog = galleryEntries(db)
const gear = catalog.filter((row) => row.kind === 'item' || row.kind === 'crest')
const ids = (selectedFilters, mode = 'and', category = 'all', query = '') =>
  findIcons(catalog, category, query, { selectedFilters, mode }).map((row) => row.entry.id)

test('every damage entry resolves to gear, a trigger, a damage type and usable filters', () => {
  assert.equal(gear.length, 281)
  const indexed = gear.filter((row) => row.damage)
  assert.deepEqual(new Set(indexed.map((row) => row.entry.id)), new Set(Object.keys(itemDamage)))
  assert.equal(indexed.filter((row) => row.damage.some((effect) => effect.type !== 'modifier')).length, 78)
  for (const { entry, damage } of indexed) {
    for (const effect of damage) {
      assert.ok(damageTypes[effect.type], entry.id)
      assert.ok(effect.triggers.length && effect.triggers.every((key) => damageTriggers[key]), entry.id)
      assert.ok(
        effect.scales.every((key) => damageScales[key]),
        entry.id,
      )
      assert.ok(effect.text.length, entry.id)
    }
  }
  for (const kind of ['hero', 'minor', 'ability', 'augment', 'eternal'])
    assert.ok(catalog.filter((row) => row.kind === kind).every((row) => !row.damage))
})

test('filters separate the attacking stat, scaling input, trigger and resulting damage', () => {
  assert.deepEqual(ids(['stat:physicalPower', 'stat:critChance', 'damage:magical']), [
    'lightning-hawk',
    'tainted-rounds',
  ])
  assert.deepEqual(ids(['damage:magical', 'scale:physicalPower', 'trigger:basic'], 'and', 'item'), [
    'lightning-hawk',
    'storm-breaker',
    'tainted-rounds',
  ])
  assert.deepEqual(ids(['scale:critChance']), ['nuclear-rounds', 'tainted-rounds'])
  assert.deepEqual(ids(['scale:critChance', 'damage:modifier']), ['nuclear-rounds'])
  assert.deepEqual(ids(['damage:true', 'damage:physical']), ['abyssal-dart'])
  assert.deepEqual(ids(['damage:magical', 'scale:physicalArmor']), ['tainted-guard'])
  assert.deepEqual(ids(['damage:true', 'scale:targetMana']), ['claw-of-hermes', 'ruination'])
  assert.deepEqual(ids(['tier:Tier 3', 'counter:charges', 'damage:magical', 'scale:physicalPower']), [
    'lightning-hawk',
    'storm-breaker',
  ])
  assert.deepEqual(ids(['stat:physicalPower', 'stat:critChance', 'damage:magical'], 'and', 'hero'), [])
  assert.match(
    iconDetails(gear.find((r) => r.entry.id === 'tainted-rounds')),
    /Magical damage[\s\S]*Basic attack[\s\S]*0.2 per crit chance point/,
  )
})

test('OR returns a deduplicated union within the search and quick category', () => {
  const keys = ['stat:physicalPower', 'stat:critChance']
  const union = new Set(keys.flatMap((key) => ids([key], 'and', 'item')))
  const matches = ids(keys, 'or', 'item')
  assert.deepEqual(new Set(matches), union)
  assert.equal(matches.length, union.size)
  assert.deepEqual(ids(['kind:item', 'kind:crest'], 'or', 'all', 'lightning hawk OR abyssal dart'), [
    'lightning-hawk',
    'abyssal-dart',
  ])
  assert.deepEqual(
    ids(['counter:charges', 'scale:critChance'], 'or', 'item', 'tainted AND rounds OR lightning hawk'),
    ['lightning-hawk', 'tainted-rounds'],
  )
  assert.deepEqual(ids([], 'or', 'item', 'Tier 3 AND tainted AND guard'), ['tainted-guard'])
  assert.deepEqual(ids(['tier:Tier 1', 'tier:Tier 2']), [])
  const groups = filterGroups(catalog, { item: 'Items' })
  assert.equal(activeFilters(groups, { selectedFilters: [] }), '')
  assert.match(
    activeFilters(groups, { selectedFilters: ['stat:physicalPower', 'scale:physicalPower'], mode: 'or' }),
    /Remove Physical power.*OR.*Remove Scales with Physical power/s,
  )
})
