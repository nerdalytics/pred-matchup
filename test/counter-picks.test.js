import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, newMatch, roles } from '../match.js'
import { counterPicks, draftCounters, plays } from '../counter-picks.js'
import heroes from '../data/heroes.json' with { type: 'json' }
import abilities from '../data/abilities.json' with { type: 'json' }
import strategy from '../data/strategy.json' with { type: 'json' }

const db = catalog(heroes, [], [], strategy)

test('ranked tracks the six pick groups from either side without assigning any seat or role', () => {
  for (const firstPick of ['us', 'them']) {
    const m = newMatch()
    m.firstPick = firstPick
    const order = ['us', 'them', 'them', 'us', 'us', 'them', 'them', 'us', 'us', 'them']
    assert.match(draftCounters(db, m), /Alternate bans, two per team/)
    assert.doesNotMatch(draftCounters(db, m), /aria-current/)
    m.bans = heroes.slice(-4).map((h) => h.id)
    const ours = [4, 2, 1, 3, 0]
    const theirs = [9, 7, 5, 8, 6]
    for (const [index, turn] of order.entries()) {
      const html = draftCounters(db, m)
      const ourTurn = firstPick === turn
      assert.match(html, ourTurn ? /Your team picks next/ : /Enemy team picks next/)
      assert.equal(html.match(/aria-current="step"/g).length, 1)
      const seat = ourTurn ? ours.shift() : theirs.shift()
      m.players[seat].hero = heroes[index].id
    }
    const finished = draftCounters(db, m)
    assert.match(finished, /All heroes picked/)
    assert.doesNotMatch(finished, /aria-current|Counter with/)
  }
})

test('incomplete drafts stay editable and other modes omit ranked order', () => {
  const m = newMatch()
  m.players[7].hero = 'kallari'
  assert.match(draftCounters(db, m), /Select the first side/)
  m.firstPick = 'us'
  assert.match(draftCounters(db, m), /Check for missing picks/)
  assert.doesNotMatch(draftCounters(db, m), /aria-current/)
  assert.match(draftCounters(db, m), /Counter with Murdock/)
  for (const mode of ['Standard', 'Other']) {
    m.mode = mode
    const html = draftCounters(db, m)
    assert.doesNotMatch(html, /Ranked draft order|bans|first-pick/)
    assert.match(html, /Knock Kallari away/)
    m.players[0].hero = 'murdock'
    assert.equal(draftCounters(db, m), '')
    m.players[0].hero = ''
  }
})

test('every tactical recommendation references a real ability and a known threat', () => {
  for (const [id, ability, tags] of plays) {
    assert.ok(
      Object.values(abilities[id]).some((info) => info.name === ability),
      ability,
    )
    for (const tag of tags.split(' ')) {
      assert.ok(
        tag.startsWith('#') ? db.heroes.has(tag.slice(1)) : heroes.some((h) => h.tags.includes(tag)),
        tag,
      )
    }
  }
  for (const role of roles) {
    const m = { ...newMatch(), role }
    assert.deepEqual(counterPicks(db, m), [])
    for (const foe of heroes) {
      m.players[7].hero = foe.id
      const picks = counterPicks(db, m)
      assert.ok(picks.length > 0 && picks.length <= 3, `${role} vs ${foe.name}`)
      assert.equal(new Set(picks.map((c) => c.entry.id)).size, picks.length)
      for (const { entry, matches } of picks) {
        assert.ok(entry.roles.includes(role))
        assert.notEqual(entry.id, foe.id)
        assert.equal(matches.length, 1)
        assert.ok(matches[0].reason.includes(foe.name))
        assert.ok(!matches[0].role)
      }
    }
  }
})

test('named counters respect bans, allies and mirror rules', () => {
  const m = { ...newMatch(), role: 'Support' }
  m.players[5].hero = 'twinblast'
  assert.match(draftCounters(db, m), /Force Shield/)
  m.bans[3] = 'steel'
  const first = counterPicks(db, m)[0].entry.id
  m.players[2].hero = first
  assert.ok(counterPicks(db, m).every((c) => !['steel', first].includes(c.entry.id)))
  m.mode = 'Standard'
  m.players[5].hero = 'steel'
  assert.ok(counterPicks(db, m).every((c) => c.entry.id !== 'steel'))
})

test('explicit roles shift priority independently of seat order, with unknown roles left open', () => {
  const m = newMatch()
  m.players[5].hero = 'kallari'
  m.players[9].hero = 'sparrow'
  const original = counterPicks(db, m)
  assert.equal(original[0].matches[0].name, 'Kallari')
  m.players = [...m.players.slice(0, 5), ...m.players.slice(5).reverse()]
  assert.deepEqual(counterPicks(db, m), original)
  m.players[5].role = 'Carry'
  const first = counterPicks(db, m)[0].matches[0]
  assert.equal(first.name, 'Sparrow')
  assert.match(draftCounters(db, m), /Sparrow \(Carry\)/)
  m.players[5].role = 'Support'
  assert.equal(counterPicks(db, m)[0].matches[0].score, first.score * 0.75)
})
