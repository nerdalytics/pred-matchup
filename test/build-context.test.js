import assert from 'node:assert/strict'
import test from 'node:test'
import {
  adviceSeat,
  buildContext,
  fillBuild,
  mergeScan,
  planningContext,
  recorded,
  scanBase,
} from '../build-context.js'
import { planButton, previewPlan } from '../build-view.js'
import { changeChoice } from '../loadout.js'
import { newMatch, player, restore } from '../match.js'
import { buildKeys, draftKeys, itemKeys, pickValue, syncPlanned } from '../planned.js'
import { db } from '../qa/fight-fixture.js'
import { scanPlan } from '../scan-match.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { art } from '../ui.js'

function proposal() {
  return {
    ...player('wraith'),
    eternal: 'xyris',
    minors: ['furor', 'bone-collector'],
    augment: 'mystic-marksman',
    crest: 'liberator',
    items: ['stonewall', 'sky-splitter', 'orion', 'plasma-blade', 'solaris', 'vanquisher'],
  }
}

test('recommendations follow the selected draft or scoreboard hero and isolate a test hero', () => {
  const m = newMatch()
  m.players[0] = player('legion')
  m.players[1] = player('grux')
  m.players[6] = player('khaimera')
  m.active = 6
  m.draftSeat = 1
  assert.equal(adviceSeat(m), 1)
  assert.equal(buildContext(db, m).match.players[6].role, '')
  m.draftSeat = 2
  assert.equal(adviceSeat(m), 0)
  m.view = 'In game'
  assert.equal(adviceSeat(m), 6)
  assert.equal(buildContext(db, m).match.players[6].role, 'Jungle')
  m.active = 9
  assert.equal(adviceSeat(m), 0)
  m.view = 'Heroes'
  m.active = 6
  assert.equal(adviceSeat(m), 6)
  assert.equal(buildContext(db, m).match.players[6].role, 'Jungle')
  m.trying = true
  m.trial = fillBuild(db, player('wraith'), proposal())
  m.role = 'Offlane'
  const original = structuredClone(m)
  assert.equal(adviceSeat(m), 'trial')
  const preview = planningContext(db, m)
  assert.equal(preview.seat, 0)
  assert.equal(preview.match.role, 'Carry')
  assert.deepEqual(preview.match.players[0], player('wraith'))
  assert.deepEqual(preview.match.players.slice(1), m.players.slice(1))
  assert.deepEqual(m, original)
  m.role = 'Midlane'
  assert.equal(buildContext(db, m).match.role, 'Midlane')
})

test('apply and clear each subset independently while keeping real picks, level and progress', () => {
  const p = {
    ...player('wraith'),
    role: 'Support',
    level: 14,
    conditions: { unitKills: 133 },
    crest: 'marksman-crest',
  }
  p.items[0] = 'tunic'
  const draft = fillBuild(db, p, proposal(), draftKeys)
  assert.deepEqual(draft.items, p.items)
  assert.equal(draft.crest, p.crest)
  assert.deepEqual(Object.keys(draft.planned), draftKeys)
  const filled = fillBuild(db, draft, proposal(), itemKeys)
  assert.equal(filled.items[0], 'tunic')
  assert.equal(filled.planned[0], undefined)
  assert.equal(filled.planned[1], 'sky-splitter')
  assert.deepEqual(recorded(db, filled, itemKeys), draft)
  assert.deepEqual(recorded(db, filled), p)
  assert.deepEqual(recorded(db, filled, draftKeys), fillBuild(db, p, proposal(), itemKeys))
  assert.deepEqual(fillBuild(db, filled, proposal()), filled)
  assert.deepEqual(fillBuild(db, p, player('legion')), p)
  assert.deepEqual(fillBuild(db, p, null), p)
})

test('manual minor locks its parent Eternal and survives clearing or rebuilding the other choices', () => {
  const p = fillBuild(db, player('wraith'), proposal())
  changeChoice(db, p, 'first', 'iron-will')
  p.items[1] = 'tainted-rounds'
  syncPlanned(p)
  assert.equal(p.planned.eternal, undefined)
  assert.equal(p.planned.first, undefined)
  assert.equal(p.planned.second, 'bone-collector')
  const expected = player('wraith')
  expected.eternal = 'xyris'
  expected.minors[0] = 'iron-will'
  expected.items[1] = 'tainted-rounds'
  assert.deepEqual(recorded(db, p), expected)
  const other = { ...proposal(), eternal: 'krix', minors: ['bulk', 'thick-hide'] }
  assert.deepEqual(fillBuild(db, p, other).minors, ['iron-will', ''])
  assert.deepEqual(recorded(db, fillBuild(db, p, other)), expected)
})

test('old, invalid or conflicting choices do not create markers or erase a replacement', () => {
  const p = player('wraith')
  p.items[4] = 'cursed-ring'
  const invalid = {
    ...player('wraith'),
    crest: 'stonewall',
    augment: 'red-mist',
    items: ['tunic', 'alternata', 'cursed-scroll', 'missing', '', 'liberator'],
  }
  assert.deepEqual(fillBuild(db, p, invalid), p)
  const filled = fillBuild(db, p, proposal())
  filled.items[0] = 'demon-edge'
  filled.planned.unknown = 'anything'
  assert.equal(recorded(db, filled).items[0], 'demon-edge')
  const m = newMatch()
  m.players[0] = filled
  const loaded = restore(db, m).players[0]
  assert.equal(loaded.planned[0], undefined)
  assert.equal(loaded.planned.unknown, undefined)
  assert.equal(recorded(db, loaded).items[0], 'demon-edge')
  assert.equal(recorded(db, loaded).items[4], 'cursed-ring')
})

test('a shared match retains compact mode and valid markers on both teams and the test hero', async () => {
  const m = newMatch()
  assert.equal(restore(db, {}).explain, true)
  m.explain = false
  m.view = 'In game'
  m.players[0] = fillBuild(
    db,
    player('legion'),
    { ...proposal(), hero: 'legion', augment: 'scorched-earth' },
    itemKeys,
  )
  m.players[5] = fillBuild(db, player('wraith'), proposal())
  m.trial = fillBuild(db, player('wraith'), proposal(), draftKeys)
  const saved = await decodeMatch(db, await encodeMatch(m))
  assert.deepEqual(saved, m)
  for (const key of buildKeys) assert.equal(saved.players[5].planned[key], pickValue(proposal(), key))
})

test('a rescan records purchases, replaces conflicting suggestions, and preserves unrelated plans', () => {
  const m = newMatch()
  m.players[5] = fillBuild(db, player('wraith'), proposal())
  m.players[6] = fillBuild(db, player('legion'), { ...proposal(), hero: 'legion' }, itemKeys)
  const before = structuredClone(m)
  const base = scanBase(db, m)
  assert.deepEqual(base.players[5], player('wraith'))
  const scan = scanPlan(db, base, [
    {
      side: 1,
      hero: 'wraith',
      items: ['stonewall', 'demon-edge'],
      crest: 'marksman-crest',
      eternal: 'krix',
      level: 12,
    },
  ])
  assert.deepEqual(scan.skipped, [])
  const next = mergeScan(db, m, scan.next)
  assert.deepEqual(m, before)
  assert.deepEqual(next.players[6], m.players[6])
  const p = next.players[5]
  assert.deepEqual(p.items, ['stonewall', 'demon-edge', ...proposal().items.slice(2)])
  assert.equal(p.crest, 'marksman-crest')
  assert.equal(p.eternal, 'krix')
  assert.deepEqual(p.minors, ['', ''])
  assert.equal(p.level, 12)
  assert.deepEqual(Object.keys(p.planned), ['2', '3', '4', '5', 'augment'])
  assert.deepEqual(recorded(db, p), scan.next.players[5])
  const swap = scanPlan(db, scanBase(db, next), [
    { side: 1, hero: 'wraith', trades: [{ from: 'stonewall', to: 'orion' }], crest: 'liberator' },
  ])
  const replaced = mergeScan(db, next, swap.next)
  assert.equal(replaced.players[5].items[0], 'orion')
  assert.equal(replaced.players[5].items[2], '')
  assert.equal(replaced.players[5].planned[2], undefined)
  assert.equal(replaced.players[5].crest, 'liberator')
  swap.next.players[5] = player('grux')
  assert.deepEqual(mergeScan(db, next, swap.next).players[5], player('grux'))
})

test('plan previews use the Eternal banner crop for every emblem', () => {
  const m = newMatch()
  m.players[0] = player('legion')
  const context = planningContext(db, m)
  for (const eternal of db.eternals.values()) {
    const plan = { player: { ...m.players[0], eternal: eternal.id }, reasons: {} }
    const preview = previewPlan(db, context, plan, m.players[0])
    assert.ok(preview.includes(art(eternal, 'eternal')), eternal.name)
  }
})

test('preview distinguishes recorded gear, cost of open slots, simulation scores and read-only comparisons', () => {
  const m = newMatch()
  m.players[0] = player('wraith')
  m.players[0].items[0] = 'stonewall'
  const context = planningContext(db, m)
  const plan = {
    player: proposal(),
    reasons: { 1: 'Counter <healing>' },
    futureCrest: { id: 'liberator', reason: 'Cleanse' },
  }
  const preview = previewPlan(db, context, plan, m.players[0])
  assert.match(preview, /Counter &lt;healing&gt;/)
  assert.match(preview, /Recorded/)
  const outstanding = plan.player.items.slice(1).reduce((sum, id) => sum + db.items.get(id).cost, 0)
  assert.ok(preview.includes(`${outstanding.toLocaleString('en')} gold`))
  assert.match(preview, /Stat changes/)
  assert.match(preview, /Simulate builds/)
  for (const scope of ['draft', 'items', 'all']) assert.ok(preview.includes(`data-apply="${scope}"`))
  const planned = fillBuild(db, m.players[0], proposal())
  assert.match(planButton(db, planned), /Review plan/)
  assert.match(planButton(db, m.players[0]), /Plan build/)
  assert.equal(planButton(db, player()), '')
  plan.search = {
    tested: 8,
    itemSets: 5,
    goalFloor: 0.8,
    trials: 12,
    before: { team: 45, focus: 55, wins: 5, draws: 1 },
    after: { team: 51, focus: 60, wins: 7, draws: 0 },
    pairTests: [
      {
        items: ['solaris', 'ashbringer'],
        reason: 'Extra <hits>',
        wins: 3,
        draws: 1,
        trials: 4,
        selected: false,
      },
    ],
    focusSeats: [0, 5],
    sampled: 9,
    filled: 9,
    changed: true,
    original: { ...proposal(), items: proposal().items.with(1, 'mutilator'), crest: 'pacifier' },
  }
  plan.goal = 'overpower'
  plan.synergies = ['Cool down <skills>']
  const reviewed = previewPlan(db, context, plan, planned)
  assert.match(reviewed, /Build profile/)
  assert.match(reviewed, /value="overpower"/)
  assert.match(reviewed, /Cool down &lt;skills&gt;/)
  assert.match(reviewed, /5\/12 → 7\/12/)
  assert.match(reviewed, /5v5 draws/)
  assert.match(reviewed, /5 item sets tested/)
  assert.match(reviewed, /80%/)
  assert.doesNotMatch(reviewed, /Same items/)
  plan.search.original.items = plan.player.items.slice()
  assert.match(previewPlan(db, context, plan, planned), /Same items. The crest changed/)
  assert.match(reviewed, /Solaris \+ Ashbringer/)
  assert.match(reviewed, /3\/4 wins/)
  assert.match(reviewed, /Extra &lt;hits&gt;/)
  assert.match(reviewed, /Revised build/)
  assert.match(reviewed, /Was Mutilator/)
  assert.match(reviewed, /Was Pacifier/)
  assert.doesNotMatch(reviewed, /Was Stonewall/)
  assert.match(reviewed, /45 → 51/)
  assert.match(reviewed, /data-apply="record"/)
  assert.match(reviewed, /data-apply="clear"/)
  assert.match(reviewed, /Evolve toward/)
  assert.doesNotMatch(reviewed, /Simulate builds/)
  const fresh = previewPlan(db, context, plan, planned, true)
  assert.match(fresh, /Preview only/)
  assert.doesNotMatch(fresh, /data-apply=/)
})
