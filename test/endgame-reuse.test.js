import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { endgameByte } from '../endgame-scores.js'
import { finishEndgame, prepareEndgame } from '../endgame.js'
import { db as source } from '../qa/fight-fixture.js'
import { previousScores } from '../scripts/endgame-reuse.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { balanceKey } from '../tournament-balance.js'
import { roundOffset, roundRange, scoreByte } from '../tournament-ranges.js'

const root = resolve(import.meta.dirname, '..')
const rules = rulesVersion(root)
const db = { ...source, heroes: new Map(['kira', 'grux', 'steel'].map((id) => [id, source.heroes.get(id)])) }
const balance = await balanceKey(db, rules)
const prior = structuredClone(db)
prior.heroStats.kira.base.health++
const previous = await balanceKey(prior, rules)
const current = prepareEndgame(db, balance)
const opening = prepareEndgame(prior, previous)
const bytes = new Uint8Array(1200).fill(endgameByte(4, 1, 1))
const saved = finishEndgame(prior, opening, bytes)

// Model first-parent history without executing any old source or contacting GitHub.
function history(catalogue, changed) {
  return (_, args) => {
    if (args[0] === 'rev-list') return ''
    if (args[0] === 'diff') {
      if (args.includes(changed)) throw new Error('Changed scoring inputs.')
      return
    }
    const path = args[1].split(':')[1]
    if (path === 'data/heroes.json') return JSON.stringify([...catalogue.heroes.values()])
    if (path === 'data/hero-stats.json') return JSON.stringify(catalogue.heroStats)
    return readFileSync(resolve(root, path))
  }
}

test('only previous survivors with unchanged projected profiles match, even across reversed seats', async () => {
  const patch = 'a'.repeat(40)
  const requests = []
  function git(program, args) {
    if (args[0] === 'rev-list') return patch
    return history(args[1].startsWith(patch) ? prior : db)(program, args)
  }
  const encoded = await previousScores(
    db,
    current,
    (...args) => {
      requests.push(args)
      return saved
    },
    git,
  )
  assert.deepEqual(requests, [[previous, 0]])
  const cache = Buffer.from(encoded, 'base64')
  assert.equal(cache.length, 1200)
  // Later entrants won more often, so previous rank 19 became survivor slot zero.
  // The compacted Grux-Steel score was stored from Steel's perspective.
  assert.equal(Buffer.from(saved.scores, 'base64')[roundOffset(3, 29, 1)], endgameByte(1, 1, 1))
  assert.equal(cache[roundOffset(3, 58, 32)], endgameByte(4, 1, 1))
  let at = 0
  for (const [i, j] of roundRange(3, 0, 1200)) {
    const hit = j >= 30 && i % 3 !== 0 && j % 3 !== 0
    assert.equal(cache[at++], hit ? endgameByte(4, 1, 1) : 255)
  }
  assert.equal(cache.filter((byte) => byte !== 255).length, 100)
  const zero = roundOffset(3, 58, 32)
  const lost = finishEndgame(prior, opening, bytes.with(zero, 0))
  const alternate = await previousScores(db, current, () => lost, history(prior))
  assert.equal(Buffer.from(alternate, 'base64')[zero], 0)
})

test('later generations cache only the new range and skip matches already carried by this balance', async () => {
  const next = prepareEndgame(db, balance, finishEndgame(db, current, bytes))
  const old = prepareEndgame(prior, previous, saved)
  const result = finishEndgame(prior, old, new Uint8Array(900).fill(scoreByte(6, 0)))
  const encoded = await previousScores(db, next, () => result, history(prior))
  const cache = Buffer.from(encoded, 'base64')
  assert.equal(cache.length, 900)
  let at = 0
  for (const [i, j] of roundRange(3, 300, 1200)) {
    const hit = j >= 30 && i % 3 !== 0 && j % 3 !== 0
    assert.equal(cache[at++], hit ? scoreByte(6, 0) : 255)
  }
  // If every challenger loses, only the previous 10x10 prefix would match.
  const noNew = finishEndgame(prior, old, new Uint8Array(900))
  assert.equal(await previousScores(db, next, () => noNew, history(prior)), undefined)
  assert.equal(await previousScores(db, current, () => noNew, history(prior)), undefined)
})

test('absent, invalid or incompatible sources fall back to fresh scoring', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const miss = async (load, exec = history(prior), field = current) => {
    assert.equal(await previousScores(db, field, load, exec), undefined)
  }
  for (const changed of [
    '.node-version',
    'scripts/endgame-tournament.mjs',
    'scripts/endgame-partitions.mjs',
    'scripts/fight-worker.mjs',
    'fight.js',
    'tournament-evaluator.js',
  ]) {
    await miss(() => saved, history(prior, changed))
  }
  await miss(() => null)
  await miss(() => {
    throw new Error('Download failed.')
  })
  await miss(() => ({ ...saved, scores: '' }))
  await miss(() => ({ ...saved, generation: 1 }))
  await miss(() => ({ ...saved, balance }))
  await miss(() => saved, history(prior), { ...current, generation: -1 })
  await miss(() => saved, history(prior), { ...current, balance: previous })
  await miss(() => saved, history(prior), { ...current, groups: current.groups.toReversed() })
  const other = { ...prior, heroes: new Map([...prior.heroes].reverse()) }
  let requests = 0
  const load = () => {
    requests++
    return saved
  }
  await miss(load, history(other))
  await miss(load, history(db))
  assert.equal(requests, 0)
})
