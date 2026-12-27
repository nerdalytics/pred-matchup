import assert from 'node:assert/strict'
import test from 'node:test'
import { db } from '../qa/fight-fixture.js'
import { laneMatch } from '../qa/lane-match.js'
import { createSimulator, simulate } from '../fight.js'
import { duelSeats, sampleTeams } from '../fight-profile.js'
import { placeInLane, scoreboardMatch } from '../lanes.js'
import { boardContents, matchupNames, targetLines } from '../lineup-view.js'
import { player } from '../match.js'
import { scanPlan } from '../scan-match.js'
import { decodeMatch, encodeMatch } from '../share.js'

test('both sides start Auto 1v1 against their scoreboard opponent, independent of pick order', () => {
  const m = laneMatch()
  const before = structuredClone(m)
  const board = scoreboardMatch(db, m)
  assert.deepEqual(board.laneOrder, [0, 1, 2, 4, 3, 6, 5, 7, 9, 8])
  assert.deepEqual(
    sampleTeams(db, m, () => 0.5).map((p) => p.role),
    ['Offlane', 'Jungle', 'Midlane', 'Carry', 'Support', 'Jungle', 'Offlane', 'Midlane', 'Carry', 'Support'],
  )
  assert.doesNotMatch(boardContents(db, m), /Role open|Unknown role/)
  for (const pair of [
    [0, 6],
    [1, 5],
    [2, 7],
    [4, 9],
    [3, 8],
  ]) {
    for (const active of pair) assert.deepEqual(duelSeats({ ...m, active }, db), pair)
  }
  assert.deepEqual(matchupNames(db, m), ['Bayle', 'Akeron'])
  assert.deepEqual(
    simulate(db, { ...m, active: 9 }, 2).duel.fighters.map((f) => f.seat),
    [4, 9],
  )
  const lines = targetLines([{ seat: 5, target: 0, aid: [{ seat: 6 }] }], board.laneOrder)
  assert.match(lines, /data-from="5" data-to="0".*d="M 100 158 .* 0 58"/)
  assert.match(lines, /data-from="5" data-to="6".*d="M 0 138 .* 0 38"/)
  assert.deepEqual(m, before)
})

test('in-game trials use the displayed roles even before confirmation, while draft roles stay open', () => {
  const m = laneMatch()
  const draft = { ...m, view: 'Draft' }
  const run = createSimulator(db, 2)
  assert.equal(scoreboardMatch(db, draft), draft)
  assert.match(boardContents(db, draft), /Role open/)
  const previous = run(draft)
  const current = run(m)
  assert.notEqual(current.team, previous.team)
  assert.deepEqual(current, simulate(db, m, 2))
  const board = scoreboardMatch(db, m)
  for (const [seat, p] of m.players.entries()) if (seat) p.role = board.players[seat].role
  assert.deepEqual(simulate(db, m, 2), current)
  m.fight.ally = 2
  m.fight.enemy = 8
  assert.deepEqual(duelSeats(m, db), [2, 8])
  m.fight.group = { seats: [0, 1, 9], plans: { 1: { target: 9 } }, edit: 1 }
  assert.deepEqual(
    simulate(db, m, 2).duel.fighters.map((f) => f.seat),
    [0, 1, 9],
  )
})

test('bookmarks preserve manual swaps, and scans can still correct automatic lanes', async () => {
  const m = laneMatch()
  const scan = [{ side: 0, hero: 'bayle', lane: 'Support' }]
  const auto = scoreboardMatch(db, m)
  assert.equal(auto.players[1].suggestedLane, true)
  const link = await decodeMatch(db, await encodeMatch(m))
  assert.equal(link.players[1].role, '')
  assert.equal(scoreboardMatch(db, link).players[1].role, 'Jungle')
  assert.deepEqual(scanPlan(db, link, scan).applied, [0])
  assert.ok(placeInLane(m, 1, 'Jungle', db))
  assert.deepEqual(scanPlan(db, m, scan).applied, [])
  assert.ok(placeInLane(m, 4, 'Jungle', db))
  const saved = await decodeMatch(db, await encodeMatch(m))
  assert.equal(saved.players[1].role, 'Support')
  assert.equal(saved.players[4].role, 'Jungle')
  assert.deepEqual(duelSeats(saved, db), [1, 9])
  assert.ok(placeInLane(saved, 1, '', db))
  assert.equal(scoreboardMatch(db, saved).players[1].suggestedLane, true)
  saved.players[1] = player()
  assert.equal(scoreboardMatch(db, saved).players[1].role, '')
})
