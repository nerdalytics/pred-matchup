import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, newMatch } from '../match.js'
import { currentForm, winBonus, suggestedBans, fetchForm } from '../ranked-form.js'
import { deriveForm, collect } from '../scripts/ranked-form.mjs'
import { suggestHeroes } from '../advice.js'
import { heroPicks, rankedSuggestions } from '../counter-picks.js'
import { results } from '../view.js'
import heroes from '../data/heroes.json' with { type: 'json' }
import strategy from '../data/strategy.json' with { type: 'json' }

const db = catalog(heroes, [], [], strategy)
const asOf = new Date().toISOString()
const patches = ['2.1', '2.1.1']
const rows = [
  { id: 'renna', matches: 1500, win: 58, pick: 18, ban: 28 },
  { id: 'skylar', matches: 1500, win: 58, pick: 18, ban: 0 },
  { id: 'kira', matches: 500, win: 58, pick: 8, ban: 20 },
  { id: 'murdock', matches: 500, win: 46, pick: 30, ban: 10 },
  { id: 'sparrow', matches: 99, win: 86, pick: 1, ban: 1 },
]
const form = deriveForm({ patches, rows }, asOf)
const ranked = { ...db, form }
const ids = (list) => list.map((s) => s.entry.id)

test('only derived values go into the snapshot, small samples shrink or drop out', () => {
  assert.deepEqual(form.heroes.renna, { win: 56, priority: 3 })
  assert.equal(form.heroes.skylar.win, 56)
  assert.equal(form.heroes.kira.win, 54)
  assert.equal(form.heroes.murdock.win, 48)
  assert.equal(form.heroes.murdock.priority, 0)
  assert.equal(form.heroes.sparrow, undefined)
  assert.equal(winBonus(form, 'sparrow'), 0)
  assert.equal(winBonus(form, 'renna'), 0.75)
  assert.equal(winBonus(form, 'murdock'), -0.4)
  const extremes = deriveForm({ patches, rows: [{ ...rows[0], ban: 100, win: 10 }] }, asOf)
  assert.equal(extremes.heroes.renna.priority, 0)
  assert.equal(winBonus(extremes, 'renna'), -0.75)
})

test('bans reward win rate and frequency when available, never repeat a ban or a locked hero', () => {
  const match = newMatch()
  const bans = () => ids(suggestedBans(ranked, match))
  assert.deepEqual(bans(), ['renna', 'skylar', 'kira'])
  const render = (seat, query = '', filter = 'All') =>
    results(ranked, match, { type: 'ban', seat }, query, filter)
  for (const seat of [0, 1, 2, 3]) {
    const picker = render(seat)
    assert.match(picker, /Suggested bans/)
    assert.match(picker, /2.1 \+ 2.1.1/)
    assert.equal(picker.match(/data-value="renna"/g).length, 1)
  }
  assert.doesNotMatch(render(1, 'ren'), /Suggested bans/)
  assert.doesNotMatch(render(1, '', 'Carry'), /Suggested bans/)
  match.bans[2] = 'renna'
  match.players[0].hero = 'skylar'
  assert.deepEqual(bans(), ['kira'])
  match.players[9].hero = 'kira'
  assert.deepEqual(bans(), [])
  assert.doesNotMatch(render(2), /quick-picks/)
})

test('Ranked form moves eligible picks, leaving other modes and tactical counters intact', () => {
  const match = newMatch()
  assert.equal(ids(suggestHeroes(db, match))[0], 'murdock')
  assert.equal(ids(rankedSuggestions(ranked, match))[0], 'kira')
  assert.ok(!ids(rankedSuggestions(ranked, match)).includes('renna'))
  assert.match(heroPicks(ranked, match), /Adjusted win rate 54.0%/)
  const personal = results(ranked, match, { type: 'hero', seat: 0 }, '', 'All')
  assert.match(personal, /quick-picks[\s\S]*?data-value="kira"/)
  match.players[5].hero = 'gideon'
  assert.equal(ids(rankedSuggestions(ranked, match))[0], 'murdock')
  match.bans[1] = 'murdock'
  assert.ok(!ids(rankedSuggestions(ranked, match)).includes('murdock'))
  for (const mode of ['Standard', 'Other']) {
    match.mode = mode
    assert.deepEqual(suggestHeroes(ranked, match), suggestHeroes(db, match))
    assert.deepEqual(suggestedBans(ranked, match), [])
    assert.doesNotMatch(heroPicks(ranked, match), /ranked-rate|ranked-source/)
  }
})

test('absent, expired, malformed or future data leaves the ordinary shortlist and search usable', () => {
  const match = newMatch()
  const now = Date.parse(asOf)
  const hour = 3600000
  assert.equal(currentForm(ranked, match, now + 48 * hour - 1), form)
  assert.equal(currentForm(ranked, match, now + 48 * hour), undefined)
  assert.equal(currentForm(ranked, match, now - hour), undefined)
  for (const bad of [
    null,
    {},
    { ...form, asOf: 'bad' },
    { ...form, patches: ['<svg>'] },
    { ...form, heroes: [] },
    { ...form, heroes: { x: { win: 105, priority: 1 } } },
    { ...form, heroes: { x: { win: 51, priority: -1 } } },
  ]) {
    const broken = { ...db, form: bad }
    assert.deepEqual(suggestHeroes(broken, match), suggestHeroes(db, match))
    assert.deepEqual(suggestedBans(broken, match), [])
    assert.equal(heroPicks(broken, match), heroPicks(db, match))
  }
})

test('browser loads same-origin data and tolerates missing or broken files', async () => {
  let path
  const actual = await fetchForm(async (url, options) => {
    path = [url, options.cache]
    return Response.json(form)
  })
  assert.deepEqual(path, ['./data/ranked-form.json', 'no-cache'])
  assert.deepEqual(actual, form)
  assert.equal(await fetchForm(async () => new Response('', { status: 404 })), undefined)
  assert.equal(await fetchForm(async () => new Response('{')), undefined)
  assert.equal(
    await fetchForm(async () => {
      throw new Error('offline')
    }),
    undefined,
  )
})

test('build uses only version metadata and the public leaderboard, checking freshness and patch order', async () => {
  const version = { id: '2', name: '2.1' }
  const data = { version, versions: [version] }
  const html = `<div><input type=hidden value=2>Current Version (2.1)</div>
    <div><input type=hidden value=RANKED>Ranked</div>
    <div><input type=hidden value="">All Ranks</div>
    <input type=hidden name=role value="">
    <div><input type=hidden value="">No minimum matches</div>
    <table><tr><th>Hero</th><th>Winrate</th><th>Banrate</th><th>Pickrate</th><th>Matches</th></tr>
    <tr><td><a href="/heroes/renna">Renna</a></td><td>58%</td><td>28%</td><td>18%</td><td>1500</td></tr></table>`
  const roster = [heroes.find((h) => h.id === 'renna')]
  const calls = []
  const request = async (url, options) => {
    calls.push(url)
    assert.equal(options.redirect, 'error')
    if (url.endsWith('gql')) {
      assert.equal(options.method, 'POST')
      assert.doesNotMatch(options.body, /hero|statistic/i)
      assert.deepEqual(options.headers, { 'content-type': 'application/json' })
      return Response.json({ data })
    }
    return new Response(html)
  }
  const collected = await collect(request, roster, '1.19')
  assert.deepEqual(calls, ['https://pred.gg/gql', 'https://pred.gg/heroes'])
  assert.deepEqual(collected.patches, ['2.1'])
  assert.deepEqual(collected.heroes.renna, form.heroes.renna)
  await assert.rejects(collect(request, roster, '2.10'), /behind/)
  await assert.rejects(
    collect(async () => new Response('', { status: 403 })),
    /HTTP 403/,
  )
  await assert.rejects(
    collect(async () => Response.json({ errors: [{}], data })),
    /Missing/,
  )
  await assert.rejects(
    collect(async () => new Response('', { headers: { age: 5000 } })),
    /Stale/,
  )
  await assert.rejects(
    collect(async () => new Response('', { headers: { date: new Date(0).toUTCString() } })),
    /Stale/,
  )
})
