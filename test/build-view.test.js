import assert from 'node:assert/strict'
import test from 'node:test'
import { planBuild } from '../build-plan.js'
import { previewPlan } from '../build-view.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'

test('the preview shows the selected purchase order and its forecasts without changing real counters', () => {
  const match = newMatch()
  match.role = 'Midlane'
  const original = player('gadget')
  match.players[0] = original
  original.crest = 'obelisk'
  original.conditions.obeliskSouls = 0
  const recorded = structuredClone(original)
  const context = { match, seat: 0 }
  const plan = planBuild(db, match, 0, 'fit')
  assert.doesNotMatch(previewPlan(db, context, plan, original), /plan-progression/)
  const after = { wins: 9, draws: 0, team: 58, focus: 52 }
  const before = { wins: 8, draws: 0, team: 53, focus: 49 }
  const best = {
    ...plan,
    ...after,
    recommended: true,
    eligible: true,
    pairs: [],
    progression: {
      duration: 30,
      rows: [
        { name: 'Obelisk', source: 'recorded', values: ['0 souls', '0 souls', '0 souls'] },
        { name: 'Gadget', source: 'estimated', values: ['60 FDA', '90 FDA', '120 FDA'] },
        { name: 'Test <mixed>', source: 'mixed', values: ['3', '4', '5 <max>'] },
      ],
    },
  }
  const quick = {
    ...best,
    ...before,
    initial: true,
    recommended: false,
    player: { ...plan.player, items: plan.player.items.toReversed() },
    progression: {
      duration: 30,
      rows: [{ name: 'Soulbinder', source: 'estimated', values: ['1 stack', '2 stacks', '3 stacks'] }],
    },
  }
  plan.search = {
    tested: 2,
    itemSets: 1,
    trials: 16,
    before,
    after,
    changed: true,
    comparisons: [best, quick],
    focusSeats: [0, 5],
    filled: 0,
    sampled: 9,
  }

  const html = previewPlan(db, context, plan, original)
  assert.match(html, /Change purchase order/)
  assert.doesNotMatch(html, /data-fight-counts|Tournament/)
  assert.match(html, /<summary>Progression · 30 min<\/summary>/)
  assert.match(html, /Both teams/)
  assert.match(html, /Conservative.*Typical.*Strong/s)
  assert.match(html, /Obelisk.*Recorded.*0 souls/s)
  assert.match(html, /Gadget.*Estimated.*60 FDA.*90 FDA.*120 FDA/s)
  assert.match(html, /Test &lt;mixed&gt;.*Recorded \+ estimated.*5 &lt;max&gt;/s)
  assert.doesNotMatch(html, /3 stacks/)
  const preview = previewPlan(db, context, plan, original, false, plan.goal, quick)
  assert.match(preview, /Soulbinder.*1 stack.*2 stacks.*3 stacks/s)
  assert.doesNotMatch(preview, /120 FDA/)
  assert.deepEqual(original, recorded)
})

test('the comparison distinguishes tournament sources from the results of this search', () => {
  const match = newMatch()
  match.role = 'Carry'
  const original = player('kira')
  match.players[0] = original
  const plan = planBuild(db, match, 0)
  const scores = { wins: 9, draws: 0, team: 58, focus: 52 }
  const candidate = {
    ...plan,
    ...scores,
    pairs: [],
    recommended: true,
    eligible: true,
    tournament: { goal: 'opponent', label: 'Counter', opponent: 'steel' },
  }
  const initial = {
    ...candidate,
    initial: true,
    recommended: false,
    tournament: { goal: 'tank-mixed', label: 'Tank 2v2' },
  }
  plan.search = {
    tested: 3,
    itemSets: 2,
    trials: 16,
    before: scores,
    after: scores,
    comparisons: [candidate, initial],
    focusSeats: [0, 5],
    filled: 0,
    sampled: 9,
    tournament: 2,
    fights: { simulated: 0, reused: 100 },
  }
  const render = (preview) => previewPlan(db, { match, seat: 0 }, plan, original, false, plan.goal, preview)
  const first = render()
  assert.match(first, /Tested 2 builds based on tournament finalists/)
  assert.match(first, /0 simulated · 100 reused/)
  assert.match(first, /published scores carry no weight/)
  assert.match(first, /data-preview="0".*?Tournament<\/span> Counter vs Steel/s)
  assert.match(first, /data-preview="1".*?Tournament<\/span> Tank 2v2/s)
  assert.match(first, /plan-showing.*?Counter vs Steel/s)
  assert.match(render(initial), /plan-showing.*?Tank 2v2/s)
  plan.search.tournament = 1
  plan.search.fights = { simulated: 75, reused: 25 }
  assert.match(render(), /Tested 1 build based on tournament finalists/)
  assert.match(render(), /75 simulated · 25 reused/)
})
