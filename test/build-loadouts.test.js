import assert from 'node:assert/strict'
import test from 'node:test'
import { interactions, pairOptions } from '../build-combinations.js'
import { fillBuild } from '../build-context.js'
import { refineLoadouts } from '../build-loadouts.js'
import { planBuild } from '../build-plan.js'
import { searchBuild } from '../build-search.js'
import { previewPlan } from '../build-view.js'
import { progress } from '../loadout.js'
import { player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { laneMatch } from '../qa/lane-match.js'

function matchup() {
  const match = laneMatch()
  match.active = 4
  match.players[4] = { ...player('grim-exe'), role: 'Carry' }
  match.players[3].role = 'Support'
  match.players[9].role = 'Carry'
  match.fight.seconds = 20
  return match
}

test('Grim vs Adele compares Plasma with full drafts and shows what was tested', () => {
  const match = matchup()
  const original = structuredClone(match)
  const plan = planBuild(db, match, 4, 'fit')
  const result = searchBuild(db, match, 4, plan)
  const { comparisons, loadouts, focusSeats, tested, trials } = result.search
  const p = match.players[4]
  assert.deepEqual(focusSeats, [4, 9])
  assert.equal(loadouts.eternal, db.eternals.size)
  assert.equal(loadouts.augment, db.augments[p.hero].length)
  assert.equal(
    loadouts.crest,
    db.crestPaths
      .filter((path) => !['consort-crest', 'guardian-crest'].includes(path.start))
      .flatMap((path) => path.finals).length,
  )
  assert.ok(loadouts.blessings >= loadouts.eternal + 16)
  assert.ok(tested <= 115)
  assert.equal(trials, 16)
  const plasma = comparisons.filter((row) => row.player.items.includes('plasma-blade'))
  assert.ok(plasma.some((row) => row.player.items.includes('imperator')))
  assert.ok(plasma.some((row) => row.community && row.player.items.includes('lightning-hawk')))
  assert.ok(comparisons.some(({ player }) => player.augment !== plan.player.augment))
  assert.ok(comparisons.some(({ player }) => player.crest !== plan.player.crest))
  assert.ok(comparisons.some(({ player }) => player.eternal !== plan.player.eternal))
  for (const row of comparisons) {
    assert.equal(progress(db, row.player), 4)
    const preview = previewPlan(db, { match, seat: 4 }, result, p, false, 'fit', row)
    assert.match(preview, /16 Eternals · \d+ blessing pairs · 3 augments · 24 crests/)
    assert.ok(preview.includes(db.eternals.get(row.player.eternal).name))
    const { items, crest, eternal, minors, augment } = fillBuild(db, p, row.player)
    assert.deepEqual({ ...p, items, crest, eternal, minors, augment }, row.player)
  }
  assert.deepEqual(match, original)
})

test('crosses two winning blessings with a new Eternal, augment and crest across inventories', () => {
  const match = matchup()
  const quick = planBuild(db, match, 4, 'fit')
  const candidate = {
    ...quick,
    player: { ...quick.player, items: quick.player.items.with(0, 'plasma-blade') },
  }
  const combined = []
  function probe(plan) {
    const { eternal, minors, augment, crest, items } = plan.player
    const hits = [
      eternal === 'thraex',
      augment === 'reboot-exe',
      crest === 'typhoon',
      minors[0] === 'the-king' && minors[1] === 'ferocity',
    ].filter(Boolean).length
    if (hits === 4) combined.push(items)
    return { plan, hits }
  }
  refineLoadouts(
    db,
    match,
    4,
    [quick, candidate],
    probe,
    (a, b) => b.hits - a.hits,
    () => {},
  )
  assert.ok(combined.some((items) => items.includes('plasma-blade')))
  assert.ok(combined.some((items) => !items.includes('plasma-blade')))
})

test('an augment without the heal trigger gets its own compatible purchases', () => {
  const match = matchup()
  const p = { ...player('dekker'), role: 'Support' }
  match.players[3] = p
  const base = planBuild(db, match, 3)
  base.player.augment = 'polarity-strike'
  base.player.items[0] = 'lunaria'
  const seen = new Set()
  refineLoadouts(
    db,
    match,
    3,
    [base],
    (plan) => {
      const { augment, items } = plan.player
      if (augment !== 'polarity-strike') assert.ok(!items.includes('lunaria'))
      seen.add(augment)
      return { plan }
    },
    () => 0,
    () => {},
  )
  assert.deepEqual(seen, new Set(db.augments.dekker.map((entry) => entry.id)))
})

test('one slot can add Plasma to Imperator, without claiming crit benefits for converted chance', () => {
  const match = matchup()
  const p = match.players[4]
  p.items = ['imperator', 'terminus', 'sky-splitter', 'tainted-rounds', 'equinox', '']
  const plan = planBuild(db, match, 4, 'fit')
  const { candidates } = pairOptions(db, p, plan)
  const blade = candidates.find(({ player }) => player.items[5] === 'plasma-blade')
  assert.ok(blade)
  assert.deepEqual(blade.player.items.slice(0, 5), p.items.slice(0, 5))
  assert.match(interactions(db, blade.player).join(' '), /Plasma Blade.*Assault/)
  const converted = { ...blade.player, eternal: 'demiurge', minors: ['tri-core', 'cursed-corrupted'] }
  assert.doesNotMatch(interactions(db, converted).join(' '), /Plasma Blade|Imperator/)
})

test('a recorded crest in progress still offers a search for the final upgrade', () => {
  const match = matchup()
  const p = planBuild(db, match, 4, 'fit').player
  p.crest = 'sharpshooter-crest'
  match.players[4] = p
  const plan = planBuild(db, match, 4, 'fit')
  const html = previewPlan(db, { match, seat: 4 }, plan, p)
  assert.match(html, /Find best build/)
  assert.doesNotMatch(html, /All picks are recorded|Fill gaps/)
})
