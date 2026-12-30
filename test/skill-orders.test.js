import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { kit } from '../ability-view.js'
import { fightRanks, profileFor, sampleTeams } from '../fight-profile.js'
import { fightResults } from '../fight-view.js'
import { simulate } from '../fight.js'
import { orders } from '../leveling-charts.js'
import { patch, sources } from '../leveling-sources.js'
import { lanes } from '../lanes.js'
import { placeInLane } from '../lane-edit.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { calculate } from '../scaling.js'
import { chooseOrder, legalOrder, readOrder, renderOrders } from '../scripts/skill-orders.mjs'
import { decodeMatch, encodeMatch } from '../share.js'
import { against } from '../targets-view.js'
import supplement from '../scripts/skill-tabs.json' with { type: 'json' }
import archive from '../data/archive.json' with { type: 'json' }
import { orderFor } from '../skill-order-view.js'

test('every hero and role has a legal point at every level, including six-rank Wukong', () => {
  assert.equal(patch, archive[0].version.split('.').slice(0, 2).join('.'))
  assert.equal(patch, supplement.patch)
  assert.deepEqual(Object.keys(orders).sort(), [...db.heroes.keys()].sort())
  const missing = []
  const reviewed = []
  for (const [hero, charts] of Object.entries(orders)) {
    assert.ok(charts[charts.defaultRole])
    for (const role of lanes) {
      const current = { ...player(hero), role }
      const { source, steps } = orderFor(current)
      if (source !== role) missing.push([hero, role, source])
      const { original, tab, rate, matches } = sources[hero][source]
      const order = original ?? charts[source]
      if (tab > 1 && source === role) reviewed.push({ hero, role, tab, order, rate, matches })
      assert.equal(charts[source], legalOrder(hero, order))
      assert.deepEqual(orderFor(current), { source, patch, tab, rate, matches, adjusted: !!original, steps })
      assert.equal(steps.length, 18)
      let previous = hero === 'eden' ? { ultimate: 1 } : {}
      for (let level = 1; level <= 18; level++) {
        const ranks = fightRanks({ ...current, level })
        const slot = steps[level - 1]
        assert.deepEqual(ranks, { ...previous, [slot]: (previous[slot] ?? 0) + 1 })
        for (const key of ['primary', 'secondary', 'alternative']) {
          const limit = hero === 'wukong' && level >= 10 ? 6 : Math.min(5, Math.ceil(level / 2))
          assert.ok((ranks[key] ?? 0) <= limit)
        }
        assert.ok(
          (ranks.ultimate ?? 0) <=
            (hero === 'wukong' ? 0 : Math.floor((level - 1) / 5) + Number(hero === 'eden')),
        )
        previous = ranks
      }
      assert.deepEqual(
        previous,
        hero === 'wukong'
          ? { primary: 6, secondary: 6, alternative: 6 }
          : { primary: 5, secondary: 5, alternative: 5, ultimate: hero === 'eden' ? 4 : 3 },
      )
      assert.deepEqual(current.ranks, {})
    }
  }
  assert.deepEqual(missing, [['kira', 'Jungle', 'Carry']])
  assert.deepEqual(
    reviewed.sort((a, b) => a.hero.localeCompare(b.hero) || a.role.localeCompare(b.role)),
    supplement.selections,
  )
  assert.match(kit(db, { ...player('kira'), role: 'Jungle' }), /No Jungle chart/)
})

test('the importer reproduces both snapshots and keeps build statistics out of combat', async () => {
  const entries = {}
  for (const [hero, { defaultRole, ...roles }] of Object.entries(orders)) {
    const entry = { defaultRole }
    for (const [role, legal] of Object.entries(roles)) {
      const { original, ...stats } = sources[hero][role]
      entry[role] = original ? { order: original, adjusted: legal, ...stats } : { order: legal, ...stats }
    }
    entries[hero] = entry
  }
  const snapshot = renderOrders(entries)
  for (const [name, content] of Object.entries(snapshot))
    assert.equal(content, await readFile(new URL(`../${name}`, import.meta.url), 'utf8'))
  entries.wraith.Midlane.matches++
  const updated = renderOrders(entries)
  assert.equal(updated['leveling-charts.js'], snapshot['leveling-charts.js'])
  assert.notEqual(updated['leveling-sources.js'], snapshot['leveling-sources.js'])
})

test('rank locks spend the budget first and survive role changes, level 18, and a shared URL', async () => {
  const m = newMatch()
  m.role = 'Midlane'
  const w = player('wraith')
  m.players[0] = w
  const profile = () => profileFor(db, against(db, m, 0))
  assert.deepEqual(profile().p.ranks, { alternative: 1 })
  assert.deepEqual(
    profile().spells.map((s) => s.slot),
    ['alternative'],
  )
  w.ranks.primary = 1
  assert.deepEqual(profile().p.ranks, { primary: 1 })
  w.level = 5
  w.ranks.primary = 3
  assert.deepEqual(profile().p.ranks, { primary: 3, alternative: 1, secondary: 1 })
  assert.match(kit(db, against(db, m, 0)), /Auto · 1/)
  assert.equal(fightRanks(w, true).primary, 3)
  w.ranks.alternative = 1
  w.level = 9
  assert.equal(profile().p.ranks.alternative, 1)
  assert.equal(profile().p.ranks.ultimate, 1)
  assert.equal(profile().spells.find((s) => s.slot === 'alternative').cooldown, 11)
  assert.equal(fightRanks({ ...w, ranks: { ultimate: 0 } }, true).ultimate, 0)
  assert.ok(placeInLane(m, 0, 'Carry', db))
  const copy = await decodeMatch(db, await encodeMatch(m))
  assert.deepEqual(copy.players[0].ranks, { primary: 3, alternative: 1 })
  assert.equal(fightRanks(copy.players[0], true).alternative, 1)
  w.ranks = {}
  assert.equal(profile().p.ranks.alternative, 5)
  assert.equal(profile().spells.find((s) => s.slot === 'alternative').cooldown, 6)
  const mark = (p) => calculate(db, p).find((r) => r.label === 'Mark detonation').value
  assert.equal(mark(against(db, m, 0)), mark(profile().p))
  assert.deepEqual(w.ranks, {})
})

test('role-specific openers are shared by the ability reference and the trial roster', () => {
  const m = newMatch()
  m.view = 'In game'
  m.players[5] = { ...player('grux'), role: 'Jungle', level: 2 }
  const ranks = () => fightRanks(sampleTeams(db, m, () => 0.5)[5])
  assert.deepEqual(ranks(), { alternative: 1, secondary: 1 })
  assert.deepEqual(fightRanks(against(db, m, 5)), ranks())
  placeInLane(m, 5, 'Offlane', db)
  assert.deepEqual(ranks(), { alternative: 1, primary: 1 })
  assert.deepEqual(fightRanks(against(db, m, 5)), ranks())
  assert.match(kit(db, against(db, m, 5)), /Auto order · Offlane/)
})

test('a lone Wraith exposes nine sampled heroes and does not imply a known duel', () => {
  const m = newMatch()
  m.view = 'In game'
  m.explain = false
  m.role = 'Midlane'
  assert.equal(fightResults(db, m, null).lowConfidence, false)
  m.players[0] = player('wraith')
  const run = () => fightResults(db, m, simulate(db, m, 2))
  const first = run()
  assert.match(first.note, /Low confidence · 9 heroes sampled/)
  assert.match(first.summary, /4 allies and 5 enemies/)
  assert.match(first.duel, /1 of 2 sampled/)
  assert.doesNotMatch(first.team, /1v1/)
  m.players[5] = { ...player('gideon'), role: 'Midlane' }
  const pair = run()
  assert.match(pair.note, /8 heroes sampled/)
  assert.doesNotMatch(pair.duel, /sampled/)
  assert.match(pair.team, /Wraith.*1v1.*Gideon/)
  m.players = sampleTeams(db, m, () => 0.2)
  assert.equal(run().lowConfidence, false)
  m.players[9] = player()
  assert.match(run().note, /1 hero sampled/)
})

function page(order = 'apsaauapapuppssuss') {
  const skillRows = ['primary', 'alternative', 'secondary', 'ultimate'].map((slot) => {
    const cells = [...order].map((s, i) => `<div class="skill-upgrade">${slot[0] === s ? i + 1 : ''}</div>`)
    return `<div class="skill-order-row"><img alt="${db.abilities.wraith[slot].name}">${cells.join('')}</div>`
  })
  return `<input value="RANKED"><input name="role" value="MIDLANE"><button>Current Version (${patch})</button>
    <button role="tab">Core 49.2% 1,023 Matches</button>${skillRows.join('')}`
}

test('extractors refuse mismatched roles, malformed grids and unsupported win claims', () => {
  const read = (html) => readOrder(html, 'wraith', 'Midlane')
  const html = page()
  const { chart } = read(html)
  assert.deepEqual(chart, { tab: 1, order: 'apsaauapapuppssuss', rate: 49.2, matches: 1023 })
  assert.throws(() => read(html.replace('MIDLANE', 'CARRY')), /role/)
  assert.throws(() => read(html.replace('RANKED', 'OTHER')), /queue/)
  assert.throws(() => read(html.replace('Current Version', 'Previous Version')), /patch/)
  assert.throws(() => read(html.replace('Peekaboo!', 'Invalid')), /skill/)
  assert.throws(() => read(page('aps')), /row/)
  assert.throws(() => read(html.replace('>2<', '>4<')), /level/)
  assert.throws(() => read(html.replace('>2<', '><')), /Incomplete order/)
  assert.throws(() => read(html.replace('49.2%', '101%')), /Invalid core/)
  assert.deepEqual(
    read(
      '<input value="RANKED"><input name="role" value="MIDLANE"><button>Current Version (1.19)</button>No builds found',
    ),
    { role: 'Midlane' },
  )
  const selected = { tab: 2, rate: 52, matches: 80, order: 'apsaauapapuppssusp' }
  const tabs = [chart, selected]
  assert.throws(() => chooseOrder('wraith', chart.order, tabs), /higher-rated/)
  assert.throws(() => chooseOrder('wraith', chart.order, tabs, { ...selected, matches: 2 }), /Review/)
  assert.throws(
    () => chooseOrder('wraith', chart.order, [...tabs, { rate: 65, matches: 60 }], selected),
    /Review/,
  )
  assert.equal(chooseOrder('wraith', chart.order, tabs, selected).adjusted, chart.order)
  assert.equal(chooseOrder('wraith', chart.order, [chart, { rate: 98, matches: 3 }]).tab, 1)
})
