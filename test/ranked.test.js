import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, newMatch, restore, roles } from '../match.js'
import { draftTurn, faction, swapPicks } from '../ranked.js'
import { rankedOrder } from '../ranked-view.js'
import { heroPicks, rankedSuggestions } from '../counter-picks.js'
import { suggestHeroes } from '../advice.js'
import { encodeMatch, decodeMatch } from '../share.js'
import { render, results } from '../view.js'
import heroes from '../data/heroes.json' with { type: 'json' }
import strategy from '../data/strategy.json' with { type: 'json' }

const db = catalog(heroes, [], [], strategy)
const fullBans = ['kallari', 'gadget', 'steel', 'greystone']
const order = ['us', 'them', 'them', 'us', 'us', 'them', 'them', 'us', 'us', 'them']
const group = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5]

test('all ten personal pick positions map to Dawn or Dusk and either member of a pair may go first', () => {
  for (const [firstPick, positions, replies] of [
    ['us', [1, 4, 5, 8, 9], [5, 3, 3, 1, 1]],
    ['them', [2, 3, 6, 7, 10], [4, 4, 2, 2, 0]],
  ]) {
    for (const [teamIndex, overall] of positions.entries()) {
      const m = { ...newMatch(), firstPick, bans: fullBans }
      swapPicks(m, 0, teamIndex)
      assert.equal(draftTurn(m).overall, overall)
      assert.equal(draftTurn(m).laterEnemies, replies[teamIndex])
      assert.match(rankedOrder(m), new RegExp(`Your pick · #${overall}<`))
      const team = m.pickOrder.slice(0, 5)
      const opponent = m.pickOrder.slice(5)
      // Have the partner go first, regardless of which number was selected.
      if (group[overall - 1] === group[overall])
        [team[teamIndex], team[teamIndex + 1]] = [team[teamIndex + 1], team[teamIndex]]
      for (const [i, side] of order.entries()) {
        const state = draftTurn(m)
        assert.equal(state.next, group[i])
        assert.equal(state.ourTurn, side === firstPick)
        assert.equal(state.yourTurn, group[i] === group[overall - 1])
        assert.equal(rankedOrder(m).includes('Your turn to pick'), state.yourTurn)
        const seat = side === firstPick ? team.shift() : opponent.shift()
        m.players[seat].hero = heroes[i].id
      }
      assert.equal(draftTurn(m).next, undefined)
      assert.equal(draftTurn(m).laterEnemies, 0)
      assert.equal(heroPicks(db, m), '')
    }
  }
})

test('bans have no required start side, and gaps suspend the next turn without disabling suggestions', () => {
  const m = newMatch()
  m.bans[3] = 'kira'
  assert.equal(faction(m, 1), '')
  assert.equal(draftTurn(m).overall, null)
  m.firstPick = 'them'
  assert.equal(faction(m, 0), 'Dusk')
  assert.equal(faction(m, 1), 'Dawn')
  assert.equal(draftTurn(m).next, undefined)
  assert.match(rankedOrder(m), /1\/4 bans/)
  m.players[5].hero = 'gideon'
  assert.equal(draftTurn(m).next, 1)
  m.players[8].hero = 'grux'
  assert.equal(draftTurn(m).next, undefined)
  assert.match(rankedOrder(m), /Check for missing picks/)
  assert.match(heroPicks(db, m), /Buckshot/)
  m.firstPick = 'us'
  assert.equal(faction(m, 0), 'Dawn')
  assert.equal(faction(m, 1), 'Dusk')
  assert.deepEqual(m.bans, ['', '', '', 'kira'])
})

test('swaps affect only ranked order, preserving permanent owners and both sides of combat links on reload', async () => {
  const m = { ...newMatch(), firstPick: 'them', draftSeat: 2, active: 5 }
  m.players[2].hero = 'kira'
  m.players[2].role = 'Carry'
  m.players[5].hero = 'gideon'
  m.fight.group = { seats: [0, 2, 5, 9], edit: 5, plans: { 2: { target: 5 }, 5: { target: 2 } } }
  const before = structuredClone(m)
  assert.equal(swapPicks(m, 0, 2), true)
  assert.equal(swapPicks(m, 9, 5), true)
  const expected = [2, 1, 0, 3, 4, 9, 6, 7, 8, 5]
  for (const [a, b] of [
    [0, 0],
    [4, 5],
    [0, 9],
    [0, -1],
    [0, 10],
    ['1', 2],
  ])
    assert.equal(swapPicks(m, a, b), false)
  assert.deepEqual(m, { ...before, pickOrder: expected })
  const copy = await decodeMatch(db, await encodeMatch(m))
  assert.deepEqual(copy, m)
  const seats = () => [...render(db, copy).matchAll(/data-seat="(\d)"/g)].map((v) => Number(v[1]))
  assert.deepEqual(seats(), expected)
  copy.view = 'In game'
  const inGameOrder = seats()
  assert.deepEqual(
    inGameOrder.toSorted((a, b) => a - b),
    before.pickOrder,
  )
  assert.equal(inGameOrder[8], 0) // You occupy Carry, the last row, regardless of draft position.
  assert.equal(inGameOrder[5], 5) // Gideon's suggested Midlane position.
  assert.deepEqual(
    inGameOrder,
    [...render(db, { ...before, view: 'In game' }).matchAll(/data-seat="(\d)"/g)].map((v) => Number(v[1])),
  )
  assert.equal(swapPicks(copy, 0, 1), false)
  copy.view = 'Draft'
  copy.mode = 'Standard'
  assert.equal(swapPicks(copy, 0, 1), false)
  assert.deepEqual(seats(), before.pickOrder)
  assert.doesNotMatch(render(db, copy), /data-order-seat|data-first-pick|data-position|data-ban/)
})

test('old and malformed orders restore safe positions without losing side or bans', () => {
  const m = { ...newMatch(), firstPick: 'us', bans: fullBans }
  for (const input of [
    null,
    undefined,
    'bad',
    [],
    [0, 1, 1, 3, 4, 5, 6, 7, 8, 9],
    [0, 1, 2, 3, 5, 4, 6, 7, 8, 9],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, '9'],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 10],
  ]) {
    assert.deepEqual(restore(db, { ...m, pickOrder: input }), m)
  }
  assert.notEqual(restore(db, m).pickOrder, m.pickOrder)
})

test('early role picks favor control and safety, last pick has no blind bonus', () => {
  const m = newMatch()
  const scores = () => Object.fromEntries(suggestHeroes(db, m).map(({ entry, score }) => [entry.id, score]))
  const base = scores()
  m.firstPick = 'us'
  assert.equal(scores().murdock, base.murdock + 1)
  assert.equal(scores().kira, base.kira + 0.5)
  assert.equal(scores().sparrow, base.sparrow)
  swapPicks(m, 0, 4)
  assert.ok(Math.abs(scores().murdock - base.murdock - 0.2) < 1e-8)
  m.firstPick = 'them'
  assert.deepEqual(scores(), base)
})

test('ranked cards and the personal picker share one legal shortlist updated after bans and enemy locks', () => {
  for (const role of roles) {
    const m = { ...newMatch(), role, firstPick: 'them' }
    const ids = () => rankedSuggestions(db, m).map((s) => s.entry.id)
    m.bans = ids().slice(0, 4)
    m.players[5].hero = 'gideon'
    if (m.bans.includes('gideon')) m.players[5].hero = 'kallari'
    m.players[1].hero = ids()[0]
    const picks = ids()
    assert.equal(new Set(picks).size, picks.length)
    assert.ok(picks.length > 0 && picks.length <= 5)
    assert.ok(
      picks.every(
        (id) =>
          !m.bans.includes(id) &&
          !m.players.some((p) => p.hero === id) &&
          db.heroes.get(id).roles.includes(role),
      ),
    )
    assert.deepEqual(
      [...heroPicks(db, m).matchAll(/data-pick="([^"]+)"/g)].map((v) => v[1]),
      picks,
    )
    const picker = (seat, term = '', filter = 'All') => results(db, m, { type: 'hero', seat }, term, filter)
    const options = [...picker(0).matchAll(/data-value="([^"]+)"/g)].map((v) => v[1])
    assert.equal(new Set(options).size, heroes.length)
    assert.deepEqual(options.slice(0, picks.length), picks)
    for (const html of [picker(1), picker(5), picker(0, 'Gideon'), picker(0, '', role)])
      assert.doesNotMatch(html, /quick-picks/)
    m.players[0].hero = picks[0]
    assert.deepEqual(ids(), [])
    assert.doesNotMatch(picker(0), /quick-picks/)
  }
})
