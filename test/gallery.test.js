import assert from 'node:assert/strict'
import test from 'node:test'
import { findIcons, galleryEntries, iconDetails } from '../gallery.js'
import { db } from '../qa/fight-fixture.js'

const catalog = galleryEntries(db)
const names = (kind, query = '') => findIcons(catalog, kind, query).map((row) => row.entry.name)

test('each gallery entry has artwork and a readable detail page, including shared artwork', () => {
  const groups = Object.groupBy(catalog, (row) => row.kind)
  assert.deepEqual(Object.fromEntries(Object.entries(groups).map(([k, rows]) => [k, rows.length])), {
    item: 219,
    crest: 48,
    hero: 57,
    ability: 342,
    augment: 171,
    eternal: 16,
    minor: 96,
  })
  for (const row of catalog) {
    const html = iconDetails(row)
    assert.match(html, /<img [^>]+src="[^"]+"/, row.entry.name)
    assert.doesNotMatch(html, /undefined|\bNaN\b/, row.entry.name)
  }
})

test('icon search includes the owner, effect, recipe, stat and item tier', () => {
  assert.equal(names('ability', 'Kira').length, 6)
  assert.equal(names('augment', 'kira').length, 3)
  assert.deepEqual(names('minor', 'collector xyris'), ['Bone Collector'])
  assert.deepEqual(names('item', '1450 farseer'), ['Soulbinder'])
  assert.deepEqual(names('growth', 'Wand soulbinder tier 3'), ['Soulbinder'])
  assert.deepEqual(names('item', 'Scythe attack speed manta'), ['Manta Scythe'])
  assert.deepEqual(names('hero', 'soulbinder'), [])
  assert.deepEqual(names('growth'), [
    'Alchemical Rod',
    'Alternator',
    'Azure Core',
    'Catalytic Drive',
    'Luxforge Lantern',
    'Malady',
    'Manta Scythe',
    'Orb Of Growth',
    'Overlord',
    'Resolution',
    'Soul Chalice',
    'Soulbinder',
  ])
})

test('stacking includes hero and crest mechanics and distinguishes camp buffs from unconfirmed Seedlings', () => {
  const results = findIcons(catalog, 'stacks', '')
  assert.deepEqual(
    results.filter((row) => row.kind === 'crest').map((row) => row.entry.name),
    ['Obelisk', 'Ortus', "Saphir's Mantle"],
  )
  assert.deepEqual(names('stacks', 'gadget fda'), ['Field Data Accumulation'])
  assert.deepEqual(names('stacks', 'Xyris bone'), ['Bone Collector'])
  assert.deepEqual(names('stacks', 'cyan'), ['Manta Scythe'])
  assert.deepEqual(names('stacks', 'net stasis'), ["Nothin' But Net"])
  assert.deepEqual(names('stacks', 'kira dusk'), [])
  assert.match(iconDetails(findIcons(catalog, 'stacks', 'manta')[0]), /Seedlings and Shaper are unconfirmed/)
})

test('recipes link each component in order, preserving repeated icons, prices and combine fees', () => {
  for (const row of catalog.filter((r) => r.kind === 'item')) {
    const { id, evolvesFrom } = row.entry
    const recipe = db.recipes[id]
    const parts = evolvesFrom ? [evolvesFrom] : recipe.parts
    const html = iconDetails(row)
    const buttons = [...html.matchAll(/<button [^>]*data-recipe-item="([^"]+)"[^>]*>(.*?)<\/button>/gs)]
    assert.deepEqual(
      buttons.map((match) => match[1]),
      parts,
      id,
    )
    for (const [, part, markup] of buttons) {
      const component = db.items.get(part)
      assert.ok(markup.includes(`src="${component.image}"`), part)
      assert.ok(markup.includes(component.name), part)
      assert.ok(markup.includes(component.cost.toLocaleString('en')), part)
    }
    if (evolvesFrom) {
      assert.match(html, /Evolves from/)
    } else if (parts.length) {
      assert.ok(html.includes(`${recipe.fee.toLocaleString('en')} gold`), id)
    } else assert.doesNotMatch(html, /icon-recipe/)
  }
  assert.deepEqual(names('item', 'Malady Honed Kris Pendant 550'), ['Malady'])
  assert.deepEqual(names('item', 'evolves from Orb of Growth'), ['Orb Of Enlightenment'])
})
