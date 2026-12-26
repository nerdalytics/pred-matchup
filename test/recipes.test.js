import assert from 'node:assert/strict'
import test from 'node:test'
import items from '../data/items.json' with { type: 'json' }
import recipes from '../data/recipes.json' with { type: 'json' }
import { catalog, player } from '../match.js'
import { assembly } from '../recipes.js'

const db = { ...catalog([], items, [], {}), recipes }

function holding(...ids) {
  const p = player('murdock')
  p.items.splice(0, ids.length, ...ids)
  return p
}

test('recipes cover every purchasable item once and all components belong to lower tiers', () => {
  const purchases = items.filter((item) => item.tier !== 'crest' && !item.evolvesFrom)
  assert.deepEqual(Object.keys(recipes).sort(), purchases.map((item) => item.id).sort())
  assert.equal(new Set(Object.values(recipes).map((r) => r.gameId)).size, purchases.length)
  for (const item of purchases) {
    const { tier, parts, fee, gameId } = recipes[item.id]
    assert.ok(Number.isInteger(gameId) && gameId > 0, item.id)
    assert.ok(Number.isInteger(fee) && fee >= 0, item.id)
    assert.equal(tier, item.tier === 'complete' ? 3 : parts.length ? 2 : 1, item.id)
    if (tier === 1) {
      assert.equal(fee, 0, item.id)
      continue
    }
    assert.ok(parts.length > 0 && parts.length <= 6, item.id)
    let total = fee
    for (const part of parts) {
      assert.ok(recipes[part]?.tier < tier, `${item.id} requires ${part}`)
      total += db.items.get(part).cost
    }
    assert.equal(total, item.cost, item.id)
    const plan = assembly(db, holding(...parts), item.id)
    assert.equal(plan.remaining, fee, item.id)
    assert.deepEqual(plan.consumed, [...parts.keys()], item.id)
  }
  assert.equal(recipes['lucky-feather'].tier, 1)
})

test('an upgrade consumes only direct components when available, even in a full inventory', () => {
  const p = holding('longbow', 'shortsword', 'wraps', 'heroic-guard', 'ironwood-warbow', 'imperator')
  const before = structuredClone(p)
  assert.deepEqual(assembly(db, p, 'absolution'), { slot: 4, consumed: [4, 0, 3], remaining: 500 })
  assert.equal(assembly(db, p, 'absolution', 1), null)
  assert.deepEqual(p, before)
})

test('missing components accept partial inputs without counting a shared ingredient twice', () => {
  const p = holding('codex', 'spirit-beads')
  assert.deepEqual(assembly(db, p, 'azure-core', 5), { slot: 5, consumed: [1, 0], remaining: 2300 })
  const mixed = holding('alchemical-rod', 'codex', 'pendant', 'spirit-beads', 'codex')
  assert.deepEqual(assembly(db, mixed, 'azure-core', 4), { slot: 4, consumed: [0, 3, 4, 2], remaining: 750 })
})

test('duplicate inputs consume only the requested quantity and prefer the selected copy', () => {
  const p = holding('tunic', 'tunic', 'tunic')
  assert.deepEqual(assembly(db, p, 'steel-mail', 2), { slot: 2, consumed: [2, 0], remaining: 300 })
  assert.deepEqual(assembly(db, holding('tunic'), 'steel-mail'), { slot: 0, consumed: [0], remaining: 650 })
  const mixed = holding('nullifying-mask', 'wraps', 'wraps', 'banded-emerald')
  assert.deepEqual(assembly(db, mixed, 'crystalline-cuirass'), {
    slot: 0,
    consumed: [0, 3, 1],
    remaining: 1200,
  })
})

test('only actual upgrades into a valid empty or consumed slot qualify', () => {
  const p = holding('tunic', 'imperator')
  for (const slot of [1, -1, 6, 0.5, null, '0']) assert.equal(assembly(db, p, 'steel-mail', slot), null)
  for (const id of ['unknown', 'tunic', 'alternata', 'absolution', 'liberator'])
    assert.equal(assembly(db, p, id), null)
  assert.equal(assembly(db, player(), 'steel-mail'), null)
})

test('assembly respects Phase, duplicate items, evolutions and the cursed item limit', () => {
  const p = holding('violet-brooch')
  assert.ok(assembly(db, p, 'warp-stream'))
  p.hero = 'phase'
  assert.equal(assembly(db, p, 'warp-stream'), null)
  assert.equal(assembly(db, holding('absolution', 'longbow'), 'absolution'), null)
  assert.equal(assembly(db, holding('alternata', 'pendant'), 'alternator'), null)
  assert.equal(assembly(db, holding('cursed-scroll', 'rune-bow'), 'cursed-ring'), null)
})
