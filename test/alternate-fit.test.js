import assert from 'node:assert/strict'
import test from 'node:test'
import { suggestItems } from '../advice.js'
import { pairOptions } from '../build-combinations.js'
import { planBuild } from '../build-plan.js'
import { synergyPairs } from '../build-synergies.js'
import { alternateReason } from '../item-reasons.js'
import { alternateFit, itemFit } from '../item-fit.js'
import { newMatch, player } from '../match.js'
import { close, db } from '../qa/fight-fixture.js'

const id = 'alternator'
const entry = db.items.get(id)
const unboosted = { ...db, modifiers: { ...db.modifiers, [id]: [] } }

test('quick recommendations identify Wraith’s boosted shot for both carry and mid', () => {
  for (const role of ['Carry', 'Midlane']) {
    const m = newMatch()
    const p = { ...player('wraith'), role }
    m.players[7] = p
    const list = suggestItems(db, m, 7)
    const pick = list.slice(0, 6).find((x) => x.entry.id === id)
    assert.equal(pick.kind, 'Synergy')
    assert.match(pick.reason, /Alternator.*15%.*Knock, Knock!/)
    assert.ok(pick.score > suggestItems(unboosted, m, 7).find((x) => x.entry.id === id).score)
    const fit = itemFit(db, p)(entry)
    assert.ok(fit > itemFit(unboosted, p)(entry))
    assert.equal(itemFit(db, { ...p, level: 18, items: [id] })(entry), fit)
  }
})

test('only the damage multiplier adds priority, regardless of the damage type', () => {
  // Knock, Knock! deals physical damage. Vortex Grenade deals magical
  // damage but scales off bonus physical power. Both get a single 15%.
  const wraith = player('wraith')
  const snipe = alternateFit(db, wraith, id)
  assert.equal(snipe.kind, 'physical')
  close(snipe.bonus, (85 + 0.95 * (61 + 17 * 3.45 + 50)) * 0.15)
  const grenade = alternateFit(db, player('twinblast'), id)
  assert.equal(grenade.kind, 'magical')
  close(grenade.bonus, (160 + 0.45 * 50) * 0.15)
  assert.match(alternateReason(db,'twinblast',id,grenade), /Vortex Grenade/)
  close(alternateFit(db, wraith, 'alternata').bonus, snipe.bonus)
  const kit = db.scaling.wraith
  const scaling = { ...db.scaling, wraith: { ...kit, alternative: [...kit.alternative, ...kit.alternative] } }
  assert.deepEqual(alternateFit({ ...db, scaling }, wraith, id), snipe)
})

test('a non-damaging or untrained alternate earns no damage priority', () => {
  for (const p of [player('phase'), player('grim-exe'), { ...player('wraith'), ranks: { alternative: 0 } }]) {
    assert.equal(alternateFit(db, p, id), undefined)
    assert.equal(itemFit(db, p)(entry), itemFit(unboosted, p)(entry))
    const m = newMatch()
    m.players[0] = p
    const pick = suggestItems(db, m).find((x) => x.entry.id === id)
    assert.ok(!pick.answers.some((answer) => answer.key === 'alternative'))
    assert.ok(!synergyPairs(db, p).some((pair) => pair.items[0] === id))
  }
})

test('Mystic Marksman keeps the 15% boost but drops physical penetration for the shot', () => {
  const p = { ...player('wraith'), augment: 'mystic-marksman' }
  const shot = alternateFit(db, p, id)
  assert.equal(shot.kind, 'magical')
  close(shot.bonus, alternateFit(db, player('wraith'), id).bonus)
  const pairs = synergyPairs(db, p).filter((x) => x.items[0] === id)
  assert.ok(pairs.some((x) => x.items.includes('soulbinder')))
  assert.ok(!pairs.some((x) => x.items.includes('the-perforator')))
})

test('Wraith’s physical shot scales with magical power and can pair with Soulbinder in search', () => {
  const match = newMatch()
  const p = player('wraith')
  match.players[0] = p
  const plan = planBuild(db, match, 0, 'fit')
  const { pairs, candidates } = pairOptions(db, p, plan, undefined, match, 0)
  const pair = pairs.find((x) => x.items.includes(id) && x.items.includes('soulbinder'))
  assert.match(pair.reason, /Knock, Knock!.*Soulbinder.*1,450/)
  assert.ok(candidates.some((x) => pair.items.every((item) => x.player.items.includes(item))))
  const penetration = (hero) =>
    synergyPairs(db, player(hero)).find((x) => x.items.includes(id) && x.items.includes('the-perforator'))
  assert.match(penetration('wraith').reason, /physical armor/)
  assert.equal(penetration('twinblast'), undefined)
})
