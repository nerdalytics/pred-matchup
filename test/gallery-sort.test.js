import assert from 'node:assert/strict'
import test from 'node:test'
import { galleryEntries } from '../gallery.js'
import { ascendingSort, sortIcons, sortOptions, sortValue } from '../gallery-sort.js'
import { db } from '../qa/fight-fixture.js'

const catalog = galleryEntries(db)
const groups = Object.groupBy(catalog, (row) => row.kind)
const ids = (rows) => rows.map((row) => row.entry.id)
const options = (kind) => sortOptions(groups[kind])

test('sort fields come from the selected category and only include its actual stats', () => {
  assert.equal(options('item').cost, 'Price')
  assert.ok(options('item').fee)
  assert.ok(options('item').critChance)
  assert.ok(!options('item').goldPerSecond)
  assert.ok(options('crest').goldPerSecond)
  assert.ok(!options('crest').cost)
  assert.ok(!options('hero').cost)
  assert.match(options('hero').health, /Lv 1/)
  assert.ok(options('ability').slot)
  assert.ok(options('ability').cooldown)
  assert.ok(options('minor').blessingRow)
  for (const kind of ['augment', 'eternal', 'minor']) assert.ok(options(kind).coverage)
  assert.deepEqual(Object.keys(sortOptions(catalog)), ['name', 'stacking'])
  assert.deepEqual(sortOptions([]), { name: 'Name' })
})

test('tier 3 prices, fees and bonuses sort numerically with alphabetical ties', () => {
  const tier = groups.item.filter(({ entry }) => db.recipes[entry.id]?.tier === 3)
  const original = ids(tier)
  const cheap = sortIcons(tier, 'cost')
  assert.equal(cheap[0].entry.id, 'warp-stream')
  assert.equal(cheap.at(-1).entry.id, 'oblivion-crown')
  assert.equal(sortValue(cheap.at(-1), 'cost'), '3,450g')
  assert.equal(sortValue(cheap.at(-1), 'fee'), '1,150g')
  assert.equal(sortIcons(tier, 'cost', true)[0], cheap.at(-1))
  assert.equal(ascendingSort('cost'), true)
  assert.equal(ascendingSort('attackSpeed'), false)
  const fast = sortIcons(tier.toReversed(), 'attackSpeed')
  assert.deepEqual(ids(fast.slice(0, 2)), ['nuclear-rounds', 'onixian-quiver'])
  assert.equal(sortValue(fast[0], 'attackSpeed'), '55%')
  assert.equal(sortValue(fast.at(-1), 'attackSpeed'), '')
  assert.equal(sortValue(sortIcons(tier, 'attackSpeed', true).at(-1), 'attackSpeed'), '')
  assert.deepEqual(ids(tier), original)
  const staff = groups.item.find((row) => row.entry.id === 'potent-staff')
  assert.equal(sortValue(staff, 'fee'), '')
})

test('the first buy and the largest payment use the same recipe analysis as the planner', () => {
  const purchases = groups.item.filter((r) =>
    ['imperator', 'oblivion-crown', 'lightning-hawk'].includes(r.entry.id),
  )
  assert.ok(options('item').first)
  assert.ok(options('item').largest)
  assert.deepEqual(ids(sortIcons(purchases, 'first')), ['imperator', 'lightning-hawk', 'oblivion-crown'])
  const byPeak = sortIcons(purchases, 'largest')
  assert.deepEqual(ids(byPeak), ['lightning-hawk', 'oblivion-crown', 'imperator'])
  assert.deepEqual(
    byPeak.map((r) => sortValue(r, 'largest')),
    ['650g', '1,150g', '1,200g'],
  )
})

test('missing stats and prices trail explicit zeros in either direction', () => {
  const free = { kind: 'item', entry: { name: 'Free', cost: 0 } }
  const unknown = { kind: 'item', entry: { name: 'Absent' } }
  assert.ok(sortOptions([free, unknown]).cost)
  assert.equal(sortValue(free, 'cost'), '0g')
  for (const reverse of [true, false]) {
    assert.deepEqual(sortIcons([unknown, free], 'cost', reverse), [free, unknown])
    const mana = sortIcons(groups.hero, 'mana', reverse)
    assert.equal(mana.at(-1).entry.id, 'eden')
    assert.equal(sortValue(mana.at(-1), 'mana'), '')
    assert.equal(
      sortValue(
        mana.find((r) => r.entry.id === 'akeron'),
        'mana',
      ),
      '0',
    )
    assert.deepEqual(ids(sortIcons(groups.hero, 'attackRange', reverse).slice(-2)), ['adele', 'shinbi'])
  }
})

test('ability slots and rank-one cooldowns sort within a hero, leaving unspecified times blank', () => {
  const kira = groups.ability.filter((r) => r.owner.id === 'kira')
  assert.deepEqual(
    sortIcons(kira, 'slot').map((r) => sortValue(r, 'slot')),
    ['Passive', 'Basic attack', 'Primary', 'Secondary', 'Alternate', 'Ultimate'],
  )
  assert.deepEqual(
    sortIcons(kira, 'cooldown').map((r) => sortValue(r, 'cooldown')),
    ['8.5s', '13s', '20s', '125s', '', ''],
  )
})

test('blessings sort within an Eternal, with coverage and stacking labels from the detail data', () => {
  const aion = groups.minor.filter((r) => r.owner.id === 'aion')
  assert.deepEqual(
    sortIcons(aion, 'blessingRow').map((r) => sortValue(r, 'blessingRow')),
    ['Row 1', 'Row 1', 'Row 1', 'Row 2', 'Row 2', 'Row 2'],
  )
  const reviewed = sortIcons(groups.augment, 'coverage')
  assert.equal(sortValue(reviewed[0], 'coverage'), 'Build stats')
  assert.equal(sortValue(reviewed.at(-1), 'coverage'), 'Partial')
  const stacked = sortIcons(groups.eternal, 'stacking')
  assert.equal(sortValue(stacked[0], 'stacking'), 'Stacks')
  assert.equal(sortValue(stacked.at(-1), 'stacking'), '')
  assert.equal(sortValue(stacked[0], 'name'), '')
  assert.deepEqual(ids(sortIcons(stacked, 'name', true)), ids(groups.eternal).toReversed())
})
