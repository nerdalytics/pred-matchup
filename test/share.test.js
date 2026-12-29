import assert from 'node:assert/strict'
import test from 'node:test'
import { deflateSync } from 'node:zlib'
import { catalog, newMatch, player } from '../match.js'
import { encodeMatch, decodeMatch } from '../share.js'
import heroes from '../data/heroes.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import eternals from '../data/eternals.json' with { type: 'json' }
import strategy from '../data/strategy.json' with { type: 'json' }
import itemStats from '../data/item-stats.json' with { type: 'json' }
import blessings from '../data/blessings.json' with { type: 'json' }
import augments from '../data/augments.json' with { type: 'json' }

const db = { ...catalog(heroes, items, eternals, strategy), blessings, augments, itemStats }

function scoreboard() {
  const match = newMatch()
  match.bans = ['kallari', 'shinbi', 'lt-belica', 'yurei']
  match.view = 'Heroes'
  match.active = 7
  match.draftSeat = 8
  match.trying = true
  match.showAll = true
  match.firstPick = 'them'
  match.fight = {
    seconds: 37,
    ally: 2,
    enemy: 8,
    terrain: 'cliffs',
    peak: true,
    minute: 25,
    sides: [
      { aim: 86, blink: 'engage', jumps: true, kite: false },
      { aim: 70, blink: 'escape', jumps: false, kite: true },
    ],
    expanded: true,
  }
  const lanes = ['Carry', 'Jungle', 'Offlane', 'Midlane', 'Support']
  match.trial = {
    ...player('eden'),
    level: 18,
    conditions: { melee: 1 },
    items: ['tunic', '', '', 'tunic', '', ''],
  }
  const picks = [
    'murdock',
    'khaimera',
    'grux',
    'gadget',
    'steel',
    'kira',
    'aurora',
    'zarus',
    'wraith',
    'narbash',
  ]
  const crests = [
    'liberator',
    'iceskorn-talons',
    'judgement',
    'epoch',
    'razorback',
    'pacifier',
    'saphirs-mantle',
    'ortus',
    'eviscerator',
    'tranquility',
  ]
  for (const [i, p] of match.players.entries()) {
    p.hero = picks[i]
    p.role = lanes[i % 5]
    p.level = 18 - (i % 3)
    p.crest = crests[i]
    p.items = [...strategy.core[db.heroes.get(p.hero).build]]
    p.ranks = { primary: 5, secondary: 4, alternative: 4, ultimate: 3 }
    p.hp = 80 + i
    p.targetHp = 75
    p.targetMax = 3120
    p.peak = i === 3
    p.opponent = i === 1 ? 'manual' : picks[(i + 5) % 10]
    p.conditions = { extraHealth: 12 + i }
    p.eternal = eternals[i].id
    p.minors = blessings.eternals[p.eternal].minor.map((group) => group[i % group.length].id)
    p.augment = augments[p.hero][0].id
    match.shops[`Ranked:${p.hero}:item`] = {
      query: i === 3 ? 'zażółć 👋 + & # ? = /' : '',
      tier: 'Tier 3',
      order: 'high',
      bonus: 'health',
      build: db.heroes.get(p.hero).build,
    }
  }
  match.shops['Standard:wraith:crest'] = { order: 'za', build: 'marksman' }
  match.shops['Ranked:murdock:suggested'] = { kind: 'Counter', order: 'best' }
  return match
}

test('a ten-hero link restores six items per player, draft picks, filters, trial build and targets', async (t) => {
  const match = scoreboard()
  const encoded = await encodeMatch(match)
  assert.match(encoded, /^1d\.[\w-]+$/)
  const url = new URL('https://example.test/pred-matchup/')
  url.searchParams.set('m', encoded)
  t.diagnostic(`Ten-hero share URL length: ${url.href.length} characters`)
  assert.ok(url.href.length < 2500)
  assert.deepEqual(await decodeMatch(db, new URL(url.href).searchParams.get('m')), match)
})

test('the snapshot is immutable across asynchronous compression and catalogue reordering', async () => {
  const match = newMatch()
  match.players[0].hero = 'murdock'
  match.players[0].items[5] = 'imperator'
  const original = structuredClone(match)
  const encoding = encodeMatch(match)
  match.players[0].items[5] = ''
  const shuffled = catalog(heroes.toReversed(), items.toReversed(), eternals, {})
  assert.deepEqual(await decodeMatch(shuffled, await encoding), original)
})

test('an earlier version-one match gains defaults for settings absent from its link', async () => {
  const seat = { items: Array(6).fill('') }
  const old = {
    mode: 'Standard',
    view: 'In game',
    active: 3,
    trial: { ...seat, hero: 'kira' },
    players: Array.from({ length: 10 }, () => ({ ...seat })),
    bans: ['', '', '', ''],
  }
  old.players[3].hero = 'grux'
  const encoded = `1d.${deflateSync(JSON.stringify(old)).toString('base64url')}`
  const match = await decodeMatch(db, encoded)
  assert.equal(match.trial.hero, 'kira')
  assert.equal(match.players[match.active].hero, 'grux')
  assert.equal(match.mode, 'Standard')
  assert.deepEqual(match.fight, newMatch().fight)
})

test('stale or invalid IDs are dropped by the same restore rules used for local matches', async () => {
  const match = newMatch()
  match.players[0].hero = 'gone'
  match.players[1].items[2] = 'gone'
  match.players[2].level = -1
  match.players[3].conditions = { extraHealth: 'not a number' }
  match.shops['Other:gone:item'] = { tier: 'Tier 3' }
  assert.deepEqual(await decodeMatch(db, await encodeMatch(match)), newMatch())
})

test('rejects broken envelopes, invalid UTF-8, damaged streams, and future versions', async () => {
  const valid = await encodeMatch(newMatch())
  const invalid = [
    null,
    123,
    '',
    '2d.abc',
    '1d.x=',
    '1j._w',
    '1j.Zh',
    '1j.e30',
    '1j.Zm9v',
    '1d.anything',
    valid.slice(0, -4),
    `1j.${'a'.repeat(8000)}`,
  ]
  for (const text of invalid) await assert.rejects(decodeMatch(db, text))
  await assert.rejects(encodeMatch({ ...newMatch(), players: [] }), TypeError)
})

test('enforces input, output and expansion limits without trimming match settings', async () => {
  const payload = 'x'.repeat(512 * 1024 + 1)
  await assert.rejects(encodeMatch({ ...newMatch(), payload }), RangeError)
  await assert.rejects(decodeMatch(db, `1d.${deflateSync(payload).toString('base64url')}`), RangeError)
  const manyValues = Array.from({ length: 9000 }, (_, i) => i)
  await assert.rejects(encodeMatch({ ...newMatch(), manyValues }), RangeError)
})

test('a browser without compression can make and read a plain match link', async (t) => {
  const normal = await encodeMatch(newMatch())
  const previous = globalThis.DecompressionStream
  t.after(() => {
    globalThis.DecompressionStream = previous
  })
  globalThis.DecompressionStream = undefined
  const match = newMatch()
  const encoded = await encodeMatch(match)
  assert.match(encoded, /^1j\./)
  assert.deepEqual(await decodeMatch(db, encoded), match)
  await assert.rejects(decodeMatch(db, normal), /compressed matches/)
  await assert.rejects(encodeMatch({ ...match, long: 'y'.repeat(6000) }), RangeError)
})
