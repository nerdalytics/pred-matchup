import { strict as assert } from 'node:assert'
import test from 'node:test'
import { suggestItems } from '../advice.js'
import { planBuild } from '../build-plan.js'
import { purchaseOrder } from '../item-growth.js'
import { itemGoal } from '../item-goals.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { results } from '../view.js'

function matchup(id) {
  const match = newMatch()
  match.players[0] = player(id)
  match.role = db.heroes.get(id).roles[0]
  return match
}

const top = (match) =>
  suggestItems(db, match)
    .slice(0, 6)
    .map((row) => row.entry.id)
function listed(match, shop = {}, fast = false, slot = 0, tier = 'Tier 3') {
  const html = results(db, match, { seat: 0, slot, fast, type: 'item' }, '', tier, shop)
  return [...html.matchAll(/data-value="([^"]+)"/g)].map((m) => m[1])
}

test('a fresh inventory promotes relevant stacks in Hero fit, suggestions and quick planning', () => {
  for (const [id, early] of [
    ['kira', 'manta-scythe'],
    ['argus', 'soulbinder'],
    ['kallari', 'malady'],
    ['grux', 'overlord'],
  ]) {
    const m = matchup(id)
    assert.ok(top(m).includes(early), id)
    assert.ok(listed(m).slice(0, 6).includes(early), id)
    assert.equal(planBuild(db, m, 0, 'fit').player.items[0], early, id)
    assert.deepEqual(m, matchup(id))
  }
})

test('priorities respect inventory, input filters, game time and hero resources', () => {
  const m = matchup('kira')
  const filter = { bonus: 'physicalPenetration' }
  const short = listed(m, filter).slice(0, 6)
  assert.deepEqual(listed(m, filter, true).slice(0, 6), short)
  for (const name of ['manta-scythe', 'malady', 'resolution']) assert.ok(short.includes(name), name)
  const price = listed(m, { order: 'low' })
  const start = top(m)
  m.fight.minute = 30
  assert.ok(!top(m).includes('manta-scythe'))
  assert.ok(!listed(m).slice(0, 6).includes('manta-scythe'))
  assert.deepEqual(listed(m, { order: 'low' }), price)
  m.fight.minute = 0
  assert.deepEqual(top(m), start)
  m.players[0].items = ['terminus', 'imperator', 'sky-splitter', '', '', '']
  assert.ok(!listed(m, {}, false, 3).slice(0, 6).includes('manta-scythe'))
  const eden = matchup('eden')
  assert.ok(!listed(eden).slice(0, 6).includes('resolution'))
  assert.ok(listed(eden).includes('resolution'))
  assert.ok(listed(matchup('argus'), {}, false, 0, 'Tier 2').slice(0, 3).includes('alchemical-rod'))
  assert.ok(listed(matchup('kira'), {}, false, 0, 'Tier 2').slice(0, 3).includes('soul-chalice'))
})

test('stacking order is stable, skips recorded slots and respects the selected role', () => {
  const m = matchup('wraith')
  m.role = 'Midlane'
  m.players[0].items[1] = 'imperator'
  const items = ['alternator', 'imperator', 'orb-of-growth', 'azure-core', 'malady', 'soulbinder']
  const plan = { player: { ...m.players[0], items }, reasons: { ...items } }
  const original = structuredClone(plan)
  const sorted = purchaseOrder(db, m, 0, plan)
  assert.deepEqual(sorted.player.items, [
    'malady',
    'imperator',
    'soulbinder',
    'azure-core',
    'orb-of-growth',
    'alternator',
  ])
  assert.deepEqual(Object.values(sorted.reasons), sorted.player.items)
  assert.deepEqual(plan, original)
  m.fight.minute = 30
  assert.equal(purchaseOrder(db, m, 0, plan), plan)
  const support = matchup('dekker')
  support.role = 'Support'
  const early = planBuild(db, support, 0, 'sustain')
  support.fight.minute = 30
  assert.deepEqual(early.player.items, planBuild(db, support, 0, 'sustain').player.items)
})

test('reordered Anti-tank gains are measured against the actual earlier purchases', () => {
  const m = matchup('wraith')
  m.role = 'Carry'
  const plan = planBuild(db, m, 0, 'tank')
  assert.equal(plan.player.items[0], 'resolution')
  const buyer = { ...plan.player, items: m.players[0].items.slice() }
  m.players[0] = buyer
  m.fight.peak = true
  for (const [slot, id] of plan.player.items.entries()) {
    const gain = itemGoal(db, m, 0, 'tank').evaluate(slot, db.items.get(id))
    assert.equal(plan.reasons[slot], `${gain.label} · ${gain.context}`)
    buyer.items[slot] = id
  }
})

test('swaps protect earned progress, allow a Font upgrade and retain its shared mana pool', () => {
  const m = matchup('kira')
  const p = m.players[0]
  p.items = ['soul-chalice', 'manta-scythe', 'malady', 'soulbinder', 'terminus', 'draconum']
  p.conditions = { potentUnits: 93, mantaSiege: 2, demise: 3, farseer: 5 }
  const swaps = (id) =>
    suggestItems(db, m, 0, 'tank')
      .find((x) => x.entry.id === id)
      .swaps.toSorted((a, b) => a.slot - b.slot)
  assert.deepEqual(
    swaps('demolisher').map((x) => x.protectedItem),
    [true, true, true, true, false, false],
  )
  assert.equal(swaps('resolution')[0].protectedItem, false)
  p.items[5] = 'resolution'
  assert.deepEqual(
    swaps('demolisher').map((x) => x.protectedItem),
    [false, true, true, true, false, false],
  )
})

test('an Occult route highlights Obelisk for mages and hybrids without changing the recorded crest', () => {
  for (const hero of ['gadget', 'gideon', 'wraith', 'twinblast']) {
    const m = matchup(hero)
    m.players[0].crest = 'occult-crest'
    const plan = planBuild(db, m, 0, 'fit')
    assert.equal(plan.futureCrest.id, 'obelisk', hero)
    assert.equal(plan.player.crest, 'occult-crest')
    assert.match(plan.futureCrest.reason, /12s/)
    if (hero === 'twinblast') {
      const html = results(db, m, { seat: 0, type: 'crest' }, 'stacking', 'All', {})
      assert.match(html, /Vaporize 130%/)
      assert.doesNotMatch(html, /Vortex Grenade [\d.]+%/)
    }
  }
})
