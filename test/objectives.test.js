import assert from 'node:assert/strict'
import test from 'node:test'
import heroes from '../data/heroes.json' with { type: 'json' }
import { catalog, newMatch, player } from '../match.js'
import { applyObjectives, hasPrimal, objectiveSettings } from '../objectives.js'
import { changeObjective, objectivePanel } from '../objectives-view.js'
import { decodeMatch, encodeMatch } from '../share.js'

const db = catalog(heroes, [], [], {})
const edit = (match, objective, value, checked) =>
  changeObjective(match, { dataset: { objective }, value, checked })
function stats(objectives, seat = 0, minute) {
  const total = { physicalPower: 100, physicalArmor: 100, magicalArmor: 50 }
  applyObjectives({ total }, objectives, seat, minute)
  return total
}

test('Fangtooth tier three improves team combat stats while earlier tiers and Shaper leave them alone', () => {
  const ordinary = stats()
  for (const us of [1, 2]) assert.deepEqual(stats({ us, shaper: 'us' }), ordinary)
  assert.deepEqual(stats({ us: 3 }, 5), ordinary)
  assert.deepEqual(stats({ them: 3 }, 9), { physicalPower: 108, physicalArmor: 108, magicalArmor: 54 })
  assert.deepEqual(stats({ us: 3 }, 4), stats({ them: 3 }, 8))
})

test('Mini Prime follows its pickup slot and Orb Prime respects losses, minute bounds and Fangtooth', () => {
  const o = { mini: 'p8', prime: 'us', primeLost: [0], them: 1 }
  assert.deepEqual(stats(o, 8), {
    physicalPower: 115,
    magicalPower: 20,
    physicalArmor: 105,
    magicalArmor: 52.5,
  })
  assert.deepEqual(stats(o, 7), stats())
  assert.deepEqual(stats(o, 0), stats())
  assert.deepEqual(stats(o, 1, 20), {
    physicalPower: 115,
    magicalPower: 20,
    physicalArmor: 120,
    magicalArmor: 60,
  })
  assert.deepEqual(stats(o, 1, 28), {
    physicalPower: 125,
    magicalPower: 40,
    physicalArmor: 120,
    magicalArmor: 60,
  })
  assert.deepEqual(stats({ ...o, mini: 'p1' }, 1, 28), stats(o, 1, 28))
  assert.deepEqual(stats(o, 2, 60), stats(o, 2, 36))
  assert.equal(stats(o, 2, 36).magicalPower, 60)
  assert.equal(stats({ ...o, us: 3 }, 2, 36).magicalPower, 60 * 1.08)
})

test('selection, expiry, transfers and clearing tiers preserve only compatible holders', () => {
  const match = newMatch()
  edit(match, 'primal', 'them')
  assert.deepEqual(match.fight.objectives, { primal: 'them', them: 1 })
  edit(match, 'them', '3')
  edit(match, 'primal-p5', null, false)
  assert.ok(hasPrimal(match.fight.objectives, 6))
  assert.equal(hasPrimal(match.fight.objectives, 5), false)
  assert.equal(hasPrimal(match.fight.objectives, 1), false)
  edit(match, 'primal-p5', null, true)
  assert.equal(hasPrimal(match.fight.objectives, 5), true)
  edit(match, 'primal', 'none')
  assert.deepEqual(match.fight.objectives, { them: 3 })
  edit(match, 'prime', 'them')
  edit(match, 'prime-p9', null, false)
  edit(match, 'prime', 'us')
  assert.deepEqual(match.fight.objectives, { them: 3, prime: 'us' })
  edit(match, 'prime', 'none')
  edit(match, 'primal', 'them')
  edit(match, 'them', '0')
  edit(match, 'unknown', 'us')
  assert.deepEqual(match.fight, newMatch().fight)
})

test('shared objectives reject unknown keys, misassigned recipients, duplicates and invalid tiers', () => {
  for (const x of [
    undefined,
    null,
    'us',
    { us: 4, them: -2 },
    { primal: 'x', prime: 'both', primeLost: [6], mini: 'p11' },
    { mini: ['p0'] },
    { shaper: 1 },
  ])
    assert.equal(objectiveSettings(x), undefined)
  assert.deepEqual(objectiveSettings({ primal: 'us', primalLost: [3, '2', -1, 9, 0, 3], unknown: true }), {
    us: 1,
    primal: 'us',
    primalLost: [0, 3],
  })
})

test('objective choices round-trip with the game and show each side’s scoreboard slots', async () => {
  const m = newMatch()
  assert.doesNotMatch(objectivePanel(db, m), /holders<|Seedling/)
  m.players[5] = player('iggy-scorch')
  for (const [key, value] of Object.entries({
    us: '3',
    them: '2',
    prime: 'them',
    mini: 'p1',
    primal: 'us',
    shaper: 'us',
  }))
    edit(m, key, value)
  edit(m, 'prime-p7', null, false)
  const restored = await decodeMatch(db, await encodeMatch(m))
  assert.deepEqual(restored.fight, m.fight)
  const html = objectivePanel(db, restored)
  assert.match(html, /Seedling/)
  assert.match(html, /Enemy 1 · Iggy &amp; Scorch/)
  assert.match(html, /data-objective="prime-p7" >/)
  assert.match(html, /data-objective="primal-p0" checked/)
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 10)
})
