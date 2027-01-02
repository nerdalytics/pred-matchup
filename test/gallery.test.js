import assert from 'node:assert/strict'
import test from 'node:test'
import { findIcons, galleryEntries, iconDetails } from '../gallery.js'
import { galleryGroups, sectionMarkup } from '../gallery-groups.js'
import { sortOptions } from '../gallery-sort.js'
import { growthFirst, isGrowthItem } from '../item-growth.js'
import { db } from '../qa/fight-fixture.js'
import { art } from '../ui.js'

const catalog = galleryEntries(db)
const names = (kind, query = '') => findIcons(catalog, kind, query).map((row) => row.entry.name)

test('each gallery entry has artwork and a readable detail page, including shared artwork', () => {
  const groups = Object.groupBy(catalog, (row) => row.kind)
  assert.deepEqual(Object.fromEntries(Object.entries(groups).map(([k, rows]) => [k, rows.length])), {
    item: 233,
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
  assert.equal(names('item', 'Tier 1').length, 19)
  assert.equal(names('item', 'tier 2').length, 57)
  assert.equal(names('item', 'tier 3').length, 140)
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

test('permanent growth badges show mana and XP counters instead of estimated kills', () => {
  const badges = {}
  for (const { entry, kind, note } of catalog) {
    const markup = art(entry, kind)
    const badge = markup.match(/class="stack-limit">(\d+)<\/span>/)
    assert.equal(!!badge, !!note && ['item', 'crest'].includes(kind), entry.name)
    if (!badge) continue
    badges[entry.id] = Number(badge[1])
    if (badge[1] === '999') assert.match(markup, /Unlimited stacks/)
  }
  assert.deepEqual(badges, {
    'alchemical-rod': 400,
    'azure-core': 400,
    'soul-chalice': 400,
    resolution: 400,
    'orb-of-growth': 500,
    'catalytic-drive': 20,
    'luxforge-lantern': 15,
    alternator: 15,
    hunt: 40,
    malady: 999,
    'manta-scythe': 999,
    overlord: 999,
    soulbinder: 999,
    obelisk: 999,
    ortus: 999,
    'saphirs-mantle': 999,
  })
})

test('charge and combat counters cover equipment, utility items and crests without early-buy priority', () => {
  const charges = findIcons(catalog, 'charges', '')
  const combat = findIcons(catalog, 'combat', '')
  const counts = (kind, rows) => rows.filter((row) => row.kind === kind).length
  assert.equal(counts('item', charges), 17)
  assert.equal(counts('crest', charges), 4)
  assert.equal(counts('item', combat), 29)
  assert.equal(counts('crest', combat), 1)
  assert.equal(counts('item', catalog.filter((row) => row.counter)), 59)
  for (const row of [...charges, ...combat]) {
    const { entry, counter } = row
    assert.ok(!row.note && !isGrowthItem(entry.id), entry.name)
    const markup = art(entry, row.kind)
    assert.ok(markup.includes(`class="stack-limit ${counter.type}"`), entry.name)
    assert.ok(markup.includes(`</svg>${counter.value}</span>`), entry.name)
    assert.ok(iconDetails(row).includes(`</svg>${counter.label}</span>`), entry.name)
  }
  const ids = ['tainted-scepter', 'lightning-hawk', 'viper', 'manta-scythe']
  assert.deepEqual(growthFirst(ids), ['manta-scythe', 'tainted-scepter', 'lightning-hawk', 'viper'])
})

test('charge details distinguish fight estimates from the item text', () => {
  const entry = (id) => iconDetails(catalog.find((row) => row.entry.id === id))
  assert.match(entry('lightning-hawk'), /Fight model · Partial.*12 per full hit.*estimated 1 per 10 units/)
  assert.match(entry('tainted-scepter'), /Starts with 15 Malice.*spends charges/)
  assert.doesNotMatch(entry('stealth-ward'), /Fight model/)
})

test('counter labels distinguish charge pools, temporary stacks, hit triggers and damage caps', () => {
  const limit = (id) => catalog.find((row) => row.entry.id === id).counter
  assert.deepEqual(names('charges', '15 charges scepter'), ['Tainted Scepter'])
  assert.deepEqual(names('combat', 'typhoon'), ['Typhoon'])
  assert.deepEqual(names('growth', 'malice'), [])
  assert.equal(limit('tainted-scepter').value, 15)
  assert.equal(limit('storm-breaker').value, 100)
  assert.equal(limit('refillable-potion').value, 2)
  assert.equal(limit('guardian-crest').value, 3)
  assert.equal(limit('typhoon').value, 4)
  assert.equal(limit('golems-gift').value, 5)
  assert.equal(limit('fire-blossom').value, '40%')
  assert.equal(limit('kingsbane').value, '+80')
  assert.match(limit('forticus').label, /Resets after 3s out of combat/)
  assert.match(limit('lunaria').label, /100–250 charges by level/)
  assert.match(limit('spectra').label, /3 hits at full on-hit effectiveness/)
})

test('recipes link each component in order, preserving repeated icons, prices and combine fees', () => {
  const equipment = catalog.filter((r) => r.kind === 'item' && !r.utility)
  assert.equal(equipment.length, 219)
  for (const row of equipment) {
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

test('grouping keeps each owner, role, crest path and Eternal family together', () => {
  const groups = Object.fromEntries(galleryGroups(catalog).map(({ kind, groups }) => [kind, groups]))
  assert.deepEqual(
    groups.item.map((g) => [g.name, g.rows.length]),
    [
      ['Tier 3', 140],
      ['Tier 2', 57],
      ['Tier 1', 19],
      ['Evolved', 3],
      ['Potions', 2],
      ['Vision', 6],
      ['Jungle', 2],
      ['Tonics', 4],
    ],
  )
  assert.equal(groups.hero.length, 5)
  for (const hero of db.heroes.values()) {
    const roles = groups.hero.filter((g) => g.rows.some((row) => row.entry === hero)).map((g) => g.name)
    assert.deepEqual(roles.sort(), hero.roles.toSorted())
  }
  for (const [kind, count, perOwner] of [
    ['augment', 57, 3],
    ['ability', 57, 6],
    ['minor', 16, 6],
  ]) {
    assert.equal(groups[kind].length, count)
    for (const { name, rows } of groups[kind]) {
      assert.equal(rows.length, perOwner)
      assert.ok(rows.every((r) => r.owner.name === name))
    }
  }
  assert.equal(groups.eternal.length, 6)
  assert.equal(groups.crest.length, db.crestPaths.length)
  for (const { start, middle, finals } of db.crestPaths) {
    const path = groups.crest.find((g) => g.name === db.items.get(start).name)
    assert.deepEqual(path.rows.map((r) => r.entry.id).sort(), [start, middle, ...finals].sort())
  }
})

test('the displayed grids and detail navigation share the same order and skip hidden groups', () => {
  const matches = findIcons(catalog, 'item', '')
  const [section] = galleryGroups(matches, { item: { key: 'cost', reverse: true } })
  const visible = []
  const markup = sectionMarkup(
    section,
    'Items',
    sortOptions(matches),
    ['item:Tier 1', 'item:Tier 2'],
    visible,
  )
  assert.equal(visible.length, 233 - 19 - 57)
  assert.ok(!visible.some((r) => ['Tier 1', 'Tier 2'].includes(r.group)))
  assert.equal(visible[0].entry.id, 'oblivion-crown')
  assert.deepEqual(
    [...markup.matchAll(/data-index="(\d+)"/g)].map((m) => Number(m[1])),
    visible.map((_, i) => i),
  )
  assert.equal((markup.match(/<summary>/g) ?? []).length, 8)
  assert.match(markup, /title="Luxforge Lantern"[^>]+aria-description="Maximum 15 stacks for 30 physical power"/)
  assert.match(markup, /title="Tainted Scepter"[^>]+aria-description="Maximum 15 charges"/)
  assert.match(markup, /title="Viper"[^>]+aria-description="Maximum 6 temporary stacks"/)
  for (const group of galleryGroups(catalog)) {
    const rendered = sectionMarkup(
      group,
      group.kind,
      sortOptions(catalog.filter((r) => r.kind === group.kind)),
      [],
      [],
    )
    assert.doesNotMatch(rendered, /undefined|\bNaN\b|\[object Object\]/)
  }
})

test('jungle gear can be found as smite and Hunt is a stacking opportunity outside the six slots', () => {
  assert.deepEqual(names('item', 'smite'), ['Hunt', 'Wild Hunt'])
  assert.deepEqual(names('stacks', 'smite'), ['Hunt'])
  assert.deepEqual(names('growth', 'smite'), [])
  assert.match(iconDetails(findIcons(catalog, 'item', 'evolved smite')[0]), /1,200 true damage/)
  for (const row of catalog.filter((r) => r.utility))
    assert.doesNotMatch(iconDetails(row), /data-recipe-item/)
})

test('shop class groups every finished item once without hiding components and supplies', () => {
  const items = findIcons(catalog, 'item', '')
  const [section] = galleryGroups(items, {}, 'class')
  const rows = section.groups.flatMap((group) => group.rows)
  assert.equal(new Set(rows).size, items.length)
  assert.equal(rows.length, items.length)
  assert.deepEqual(
    section.groups.slice(0, 6).map((group) => [group.name, group.rows.length]),
    [
      ['Sharpshooter', 23],
      ['Mage', 32],
      ['Assassin', 21],
      ['Fighter', 23],
      ['Tank', 21],
      ['Support', 23],
    ],
  )
  assert.ok(rows.every((row) => Boolean(row.itemClass) === (row.entry.tier === 'complete')))
  assert.ok(names('item', 'marksman').includes('Lightning Hawk'))
  const filter = (mode) =>
    findIcons(items, 'item', '', { selectedFilters: ['class:Sharpshooter', 'tier:Tier 3'], mode })
  assert.ok(filter('and').every((r) => r.group === 'Tier 3' && r.itemClass === 'Sharpshooter'))
  assert.ok(filter('and').length > 0 && filter('or').length >= 140)
  const [gear] = galleryGroups(findIcons(items, 'item', 'Manta Scythe'), {}, 'class')
  assert.ok(gear.groups.find((g) => g.name === 'Assassin').rows.some((r) => r.entry.id === 'manta-scythe'))
  const html = sectionMarkup(section, 'Items', {}, [], [])
  assert.match(html, /data-item-grouping="class" aria-pressed="true"/)
})
