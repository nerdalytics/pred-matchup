import assert from 'node:assert/strict'
import test from 'node:test'
import { assignLink, changeGroup, normalizeGroup } from '../lineup.js'
import { boardContents, fighterReport, lineup, targetLines } from '../lineup-view.js'
import { newMatch, player } from '../match.js'

const ids = ['murdock', 'crunch', 'gadget', 'eden', 'zinx', 'akeron', 'grux', 'gideon', 'skylar', 'adele']
const db = { heroes: new Map(ids.map((id) => [id, { id, name: id, image: '' }])) }
const pair = [0, 5]
function setup() {
  const m = newMatch()
  m.players = ids.map((id) => player(id))
  return m
}

test('one drag includes both heroes and updates only the chosen preference', () => {
  const m = setup()
  assert.deepEqual(assignLink(m, pair, 4, 9, true), { key: 'target', clear: false })
  assert.deepEqual(m.fight.group, { seats: [0, 4, 5, 9], edit: 4, plans: { 4: { target: 9 } } })
  changeGroup(m, pair, 'at', 3)
  changeGroup(m, pair, 'style', 'pressure')
  assert.deepEqual(assignLink(m, pair, 4, 0, true), { key: 'aid', clear: false })
  assignLink(m, pair, 9, 0, false)
  assignLink(m, pair, 4, 5, true)
  assert.deepEqual(m.fight.group.plans, {
    4: { at: 3, style: 'pressure', aid: 0, target: 5 },
    9: { target: 0 },
  })
  assert.deepEqual(assignLink(m, pair, 4, 0, true), { key: 'aid', clear: true })
  assert.deepEqual(m.fight.group.plans[4], { at: 3, style: 'pressure', target: 5 })
  assert.deepEqual(assignLink(m, pair, 4, 5, true), { key: 'target', clear: true })
  assert.deepEqual(m.fight.group.plans[4], { at: 3, style: 'pressure' })
  assert.deepEqual(m.fight.group.seats, [0, 4, 5, 9])
})

test('invalid drops leave the automatic duel untouched and saved aid can only name a teammate', () => {
  const m = setup()
  m.players[8] = player()
  const original = structuredClone(m)
  for (const [from, to, allowed] of [
    [0, 0, true],
    [1, 2, false],
    [0, 8, false],
    [8, 0, true],
    [0, '6', true],
    [0, 11, false],
    [-1, 0, true],
  ]) {
    assert.equal(assignLink(m, pair, from, to, allowed), undefined)
  }
  assert.deepEqual(m, original)
  const group = normalizeGroup({
    seats: [0, 4, 5, 9],
    plans: { 4: { aid: 0 }, 0: { aid: 0 }, 5: { aid: 4 }, 9: { aid: '5' } },
  })
  assert.deepEqual(group.plans, { 4: { aid: 0 } })
  m.fight.group = group
  changeGroup(m, pair, 'edit', 4)
  for (const seat of [4, 5, 9, 2]) assert.equal(changeGroup(m, pair, 'aid', seat), false)
  assert.equal(changeGroup(m, pair, 'aid', 'auto'), true)
  assert.deepEqual(m.fight.group.plans, {})
})

test('preferences render before the worker replies and each simulated teammate has a separate green link', () => {
  const m = setup()
  assignLink(m, pair, 4, 9, true)
  assignLink(m, pair, 4, 0, true)
  const html = lineup(db, m)
  assert.match(html, /class="preferred from-ally" data-from="4" data-to="9"/)
  assert.match(html, /class="preferred aid" data-from="4" data-to="0"/)
  assert.match(html, /data-plan="aid"/)
  assert.doesNotMatch(html, /class="simulated /)
  const actors = [
    {
      seat: 4,
      joined: 1,
      survived: 1,
      target: 5,
      disabled: 0,
      longest: 0,
      damage: 50,
      healing: 15,
      aid: [
        { seat: 0, healing: 42, shielding: 30 },
        { seat: 2, healing: 0, shielding: 0.2 },
      ],
    },
  ]
  const arrows = targetLines(actors)
  assert.match(arrows, /class="simulated from-ally" data-from="4" data-to="5"/)
  assert.equal(arrows.match(/class="simulated aid"/g).length, 2)
  assert.doesNotMatch(arrows, /preferred/)
  const report = fighterReport(db, m, actors)
  assert.match(report, /murdock · 42 healed · 30 shield granted/)
  assert.match(report, /gadget · &lt;1 shield granted/)
  assert.equal(targetLines(), '')
  assert.equal(fighterReport(db, m), '')
  changeGroup(m, pair, 'toggle', 0)
  assert.doesNotMatch(boardContents(db, m), /preferred aid/)
  assert.equal(assignLink(m, pair, 4, 0, true).clear, false)
})

test('combat reports translate event IDs without rewriting stored interaction frequencies', () => {
  const events = Object.freeze({ 'Divine Potion': 0.75, 'Refillable Potion': 0.5, 'Unknown <event>': 0.25 })
  const html = fighterReport(db, setup(), [
    { seat: 0, target: -1, survived: 1, disabled: 0, longest: 0, damage: 0, healing: 0, interactions: events },
  ])
  assert.match(html, /Used Divine Potion · 75%/)
  assert.match(html, /Used Refillable Potion · 50%/)
  assert.match(html, /Unknown &lt;event&gt; · 25%/)
})
