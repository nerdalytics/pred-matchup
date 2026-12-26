import assert from 'node:assert/strict'
import test from 'node:test'
import heroes from '../data/heroes.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import eternals from '../data/eternals.json' with { type: 'json' }
import recipes from '../data/recipes.json' with { type: 'json' }
import crestPaths from '../data/crest-paths.json' with { type: 'json' }
import { catalog, newMatch, player, restore } from '../match.js'
import { reviewChanges, scanOptions, selection } from '../scan-input.js'
import { scanPlan } from '../scan-match.js'

const db = { ...catalog(heroes, items, eternals, {}), recipes, crestPaths }
const icon = (id) => (id ? { id, accepted: true } : { empty: true, accepted: false })
function photo(
  ids,
  { side = 0, hero = 'kira', crest = '', level, lane = '', eternal = '', complete = true } = {},
) {
  const slots = Array.from({ length: 6 }, (_, i) => (typeof ids[i] === 'object' ? ids[i] : icon(ids[i])))
  return scanOptions(
    db,
    {
      side,
      hero: icon(hero),
      eternal: icon(eternal),
      slots: [icon(crest), ...slots],
      inventoryComplete: complete,
    },
    lane,
    level,
  )
}
function equipped(...ids) {
  const m = newMatch()
  m.players[0] = player('kira')
  m.players[0].items.splice(0, ids.length, ...ids)
  return m
}
const apply = (m, rows) => scanPlan(db, m, selection(rows), m.players[0].hero)

test('every complete purchase survives slot one, separate from the crest, on import and rescan', () => {
  for (const { id } of items.filter((item) => item.tier === 'complete')) {
    const hit = photo([id, 'shortsword', 'crossbow'], { crest: 'ortus' })
    const purchases = hit.fields.filter((f) => f.key === 'item')
    assert.deepEqual(
      purchases.map((f) => [f.slot, f.id, f.selected]),
      [[1, id, true]],
    )
    for (const match of [newMatch(), equipped()]) {
      const { rows } = reviewChanges(db, match, [hit])
      const plan = scanPlan(db, match, selection(rows), 'kira')
      assert.deepEqual(plan.skipped, [])
      const saved = restore(db, plan.next)
      assert.equal(saved.players[0].crest, 'ortus')
      assert.deepEqual(saved.players[0].items, [id, '', '', '', '', ''])
      assert.deepEqual(reviewChanges(db, saved, [hit]).rows, [])
    }
  }
})

test('an unreadable crest cannot shift or drop any of the six purchases', () => {
  const ids = ['solaris', 'sky-splitter', 'imperator', 'dust-devil', 'terminus', 'tainted-rounds']
  const hit = photo(ids, { crest: 'unreadable' })
  assert.deepEqual(
    hit.fields.map((f) => f.slot),
    [1, 2, 3, 4, 5, 6],
  )
  const p = apply(equipped(), [hit]).next.players[0]
  assert.equal(p.crest, '')
  assert.deepEqual(p.items, ids)
})

test('evolved purchases upgrade in place, never regress and can be sold on a clear scan', () => {
  for (const { id, evolvesFrom } of items.filter((item) => item.evolvesFrom)) {
    const m = equipped(evolvesFrom, 'solaris')
    const hit = photo([id, 'solaris'])
    const { rows } = reviewChanges(db, m, [hit])
    assert.equal(rows[0].fields.length, 1)
    assert.equal(rows[0].fields[0].from, evolvesFrom)
    const { next } = apply(m, rows)
    assert.deepEqual(next.players[0].items, [id, 'solaris', '', '', '', ''])
    assert.deepEqual(reviewChanges(db, next, [hit]).rows, [])
    assert.deepEqual(reviewChanges(db, next, [photo([evolvesFrom])]).rows, [])
    const stale = { hero: 'kira', side: 0, trades: [{ from: id, to: evolvesFrom }] }
    assert.deepEqual(scanPlan(db, next, [stale]).next, next)
    const sale = reviewChanges(db, next, [photo(['solaris'])])
    assert.deepEqual(apply(next, sale.rows).next.players[0].items, ['', 'solaris', '', '', '', ''])
  }
})

test('a repeat scan shows only the changed value, even if items and rows have moved', () => {
  const m = equipped('solaris', 'sky-splitter')
  Object.assign(m.players[0], { level: 10, crest: 'liberator', eternal: 'vesh' })
  m.players[7] = { ...player('grux'), role: 'Jungle', level: 11 }
  const mine = photo(['sky-splitter', 'crossbow', 'solaris'], {
    lane: 'Carry',
    level: 10,
    crest: 'liberator',
    eternal: 'vesh',
  })
  const enemy = photo([], { side: 1, hero: 'grux', lane: 'Jungle', level: 11 })
  assert.deepEqual(reviewChanges(db, m, [enemy, mine]).rows, [])
  const upgrade = photo([], { side: 1, hero: 'grux', lane: 'Jungle', level: 12 })
  const { rows } = reviewChanges(db, m, [upgrade, mine])
  assert.deepEqual(
    rows.map((r) => r.hero),
    ['grux'],
  )
  assert.deepEqual(
    rows[0].fields.map((f) => f.label),
    ['Lv. 11 → 12'],
  )
  const expected = structuredClone(m)
  expected.players[7].level = 12
  assert.deepEqual(apply(m, rows).next, expected)
  assert.deepEqual(reviewChanges(db, expected, [upgrade, mine]).rows, [])
})

test('crests progress through each family or skip the middle, keeping only relevant counters', () => {
  for (const path of crestPaths) {
    for (const [from, to] of [
      [path.start, path.middle],
      [path.middle, path.finals[0]],
      [path.start, path.finals[3]],
    ]) {
      const m = equipped()
      Object.assign(m.players[0], { crest: from, conditions: { unitKills: 90, [`${from}Hits`]: 7 } })
      const { rows } = reviewChanges(db, m, [photo([], { crest: to })])
      assert.equal(rows[0].fields.length, 1)
      assert.ok(rows[0].fields[0].label.includes(db.items.get(from).name))
      const next = apply(m, rows).next
      assert.equal(next.players[0].crest, to)
      assert.deepEqual(next.players[0].conditions, { unitKills: 90 })
      assert.equal(m.players[0].crest, from)
    }
  }
  const m = equipped()
  Object.assign(m.players[0], { level: 10, crest: 'liberator', eternal: 'vesh' })
  for (const crest of ['marksman-crest', 'sharpshooter-crest', 'pacifier', 'ortus']) {
    const hit = photo([], { crest, eternal: 'krix', level: 9, lane: 'Jungle' })
    assert.deepEqual(reviewChanges(db, m, [hit]).rows, [])
    assert.deepEqual(scanPlan(db, m, [{ hero: 'kira', side: 0, crest }]).next, m)
  }
})

test('a full build can replace an item in place, sell another, or keep either independently', () => {
  const m = equipped('manta-scythe', 'imperator', 'sky-splitter', 'solaris', 'terminus', 'dust-devil')
  m.players[0].conditions = { unitKills: 90, mantaSiege: 6 }
  const hit = photo(['imperator', 'sky-splitter', 'storm-breaker', 'terminus', 'solaris'])
  const { rows } = reviewChanges(db, m, [hit])
  const [swap, sale] = rows[0].fields
  assert.equal(rows[0].fields.length, 2)
  assert.match(swap.label, /Manta Scythe → Storm Breaker/)
  assert.match(sale.label, /Sold Dust Devil/)
  swap.selected = false
  const sold = apply(m, rows).next.players[0]
  assert.equal(sold.items[0], 'manta-scythe')
  assert.equal(sold.items[5], '')
  assert.equal(sold.conditions.mantaSiege, 6)
  swap.selected = true
  sale.selected = false
  const replaced = apply(m, rows).next.players[0]
  assert.equal(replaced.items[0], 'storm-breaker')
  assert.equal(replaced.items[5], 'dust-devil')
  assert.deepEqual(replaced.conditions, { unitKills: 90 })
  sale.selected = true
  const { next } = apply(m, rows)
  assert.deepEqual(next.players[0].items, [
    'storm-breaker',
    'imperator',
    'sky-splitter',
    'solaris',
    'terminus',
    '',
  ])
  assert.deepEqual(restore(db, next).players[0], next.players[0])
  assert.deepEqual(reviewChanges(db, next, [hit]).rows, [])
  assert.equal(m.players[0].conditions.mantaSiege, 6)
})

test('a missing or ambiguous hero and incomplete inventories never infer sales', () => {
  const m = equipped('solaris', 'sky-splitter')
  m.players[5] = { ...player('riktor'), level: 12, crest: 'nyr-warboots', conditions: { unitKills: 125 } }
  m.players[5].items[0] = 'elafrost'
  const sale = photo([])
  assert.deepEqual(reviewChanges(db, m, [sale, sale]).rows, [])
  for (const hit of [
    photo([], { complete: false }),
    photo([{}]),
    photo(['solaris', 'solaris']),
    photo(['bad-id']),
    photo(['ortus']),
    photo([{ id: 'solaris', accepted: false }]),
    photo([{ id: 'shortsword', accepted: false }]),
  ]) {
    const changes = reviewChanges(db, m, [hit])
    assert.equal(changes.held, 1)
    assert.deepEqual(changes.rows, [])
  }
  const uncertain = photo([{ id: 'alternata', accepted: false }])
  const held = reviewChanges(db, m, [uncertain])
  assert.equal(held.held, 1)
  assert.deepEqual(apply(m, held.rows).next, m)
  const partial = photo(['imperator'], { complete: false, level: 12 })
  const { rows } = reviewChanges(db, m, [partial])
  const { next } = apply(m, rows)
  assert.deepEqual(next.players[0].items, ['solaris', 'sky-splitter', 'imperator', '', '', ''])
  assert.equal(next.players[0].level, 12)
  assert.deepEqual(next.players[5], m.players[5])
})

test('unchecking suggestions cannot cause implicit sales or force a conflicting swap', () => {
  const m = equipped('solaris', 'cursed-ring', 'codex')
  const hit = photo(['cursed-scroll', 'imperator'])
  const { rows } = reviewChanges(db, m, [hit])
  const curse = rows[0].fields.find((f) => f.id === 'cursed-scroll')
  assert.match(curse.label, /Cursed Ring → Cursed Scroll/)
  curse.selected = false
  assert.deepEqual(apply(m, rows).next.players[0].items, ['imperator', 'cursed-ring', 'codex', '', '', ''])
  curse.selected = true
  assert.deepEqual(apply(m, rows).next.players[0].items, ['imperator', 'cursed-scroll', 'codex', '', '', ''])
  rows[0].enabled = false
  assert.deepEqual(apply(m, rows).next, m)
  for (const [from, to] of [
    ['solaris', 'cursed-scroll'],
    ['solaris', 'invalid'],
    ['codex', ''],
    ['not-owned', 'imperator'],
  ]) {
    assert.deepEqual(scanPlan(db, m, [{ hero: 'kira', side: 0, trades: [{ from, to }] }]).next, m)
  }
})

test('a clear sale can empty a build and leaves the mirrored hero on the other team intact', () => {
  const m = equipped('solaris')
  m.mode = 'Standard'
  m.players[5] = player('kira')
  m.players[5].items[0] = 'imperator'
  const hit = photo(['shortsword'], { side: 1 })
  const { rows } = reviewChanges(db, m, [hit])
  const { next } = apply(m, rows)
  assert.deepEqual(next.players[0], m.players[0])
  assert.deepEqual(next.players[5].items, Array(6).fill(''))
})

test('older levels, illegal purchases and conflicting evolutions cannot lead to a sale', () => {
  const m = equipped('solaris')
  m.players[0].level = 10
  assert.deepEqual(reviewChanges(db, m, [photo([], { level: 9 })]).rows, [])
  m.players[0].hero = 'phase'
  const illegal = photo(['warp-stream'], { hero: 'phase' })
  assert.deepEqual(reviewChanges(db, m, [illegal]).rows, [])
  m.players[0].items[1] = 'alternata'
  const evolved = photo(['alternator'], { hero: 'phase' })
  assert.deepEqual(reviewChanges(db, m, [evolved]).rows, [])
})

test('an unchecked crest upgrade preserves the stage and a full build can swap without an empty slot', () => {
  const m = equipped('solaris', 'sky-splitter', 'imperator', 'dust-devil', 'terminus', 'tainted-rounds')
  m.players[0].crest = 'marksman-crest'
  m.players[0].conditions = { 'marksman-crestHits': 14, unitKills: 155 }
  const hit = photo(
    ['dust-devil', 'sky-splitter', 'terminus', 'storm-breaker', 'imperator', 'tainted-rounds'],
    { crest: 'liberator' },
  )
  const { rows } = reviewChanges(db, m, [hit])
  assert.equal(rows[0].fields.length, 2)
  rows[0].fields.find((f) => f.key === 'crest').selected = false
  const p = apply(m, rows).next.players[0]
  assert.deepEqual(p.items, ['storm-breaker', ...m.players[0].items.slice(1)])
  assert.equal(p.crest, m.players[0].crest)
  assert.deepEqual(p.conditions, m.players[0].conditions)
})
