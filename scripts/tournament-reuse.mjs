// This is an optional scoring cache for the shared 1v1 schedule. Never copy
// standings, candidates or ranking scores into a new tournament.
import { hash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { profileFor } from '../fight-profile.js'
import { catalog, fightSettings, player } from '../match-rules.js'
import { endMinute, scenarioFactors } from '../progress-timeline.js'
import { projectBuild } from '../progression-rules.js'
import { db as roster } from '../qa/fight-fixture.js'
import { previousDepth, restoreRounds, sharedRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { decodeScores, roundOffset } from '../tournament-ranges.js'
import { releaseLimits } from '../tournament-depths.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'
import { runExtension, validateExtension } from './extend-rounds.mjs'
import { fightPool } from './fight-pool.mjs'
import { stageRounds } from './publish-rounds.mjs'
import { runRounds } from './shared-rounds.mjs'
import { rulesVersion } from './tournament-version.mjs'

const { maxBuilds, maxBytes, maxPairs } = releaseLimits
const root = resolve(import.meta.dirname, '..')
const digest = (bytes) => hash('sha256', bytes)
const sha = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
// Review the projection adapter and the inputs consumed by skirmish before
// updating these pins. The cache also requires an unchanged full rule graph.
const audited = {
  'tournament-engine.js': '0990bef647e63c9b4359c826ec122c0cad007d0a1a8f7f0b003041cd73b74eb2',
  'fight.js': 'a07f89bea8e55dd4bda72f5c6fa503edd83fee22cffda95a7bbf239834a05879',
}

export function contract(db, rounds) {
  if (rounds !== sharedRounds && !previousDepth(rounds)) throw new Error('Unsupported cache depth.')
  for (const [file, expected] of Object.entries(audited))
    if (digest(readFileSync(join(root, file))) !== expected)
      throw new Error(`Review duel inputs after changing ${file}.`)
  const evaluator = join(root, 'tournament-evaluator.js')
  return {
    version: 1,
    rules: rulesVersion(root),
    worker: digest(readFileSync(join(root, 'scripts', 'fight-worker.mjs'))),
    evaluator: existsSync(evaluator) ? digest(readFileSync(evaluator)) : null,
    schedule: digest(readFileSync(join(root, 'tournament-ranges.js'))),
    runtime: [process.version, process.versions.v8, process.platform, process.arch],
    heroes: [...db.heroes.keys()],
    rounds,
    fight: fightSettings({ seconds: sharedSeconds, minute: 30, peak: true }),
    scenarios: scenarioFactors.map((factor, pace) => [factor, Math.imul(pace + 1, 2654435761) >>> 0]),
  }
}

function verified(path, expected) {
  const info = statSync(path)
  if (!sha(expected) || !info.isFile() || !info.size || info.size > maxBytes)
    throw new Error('Missing or oversized tournament input.')
  const bytes = readFileSync(path)
  if (digest(bytes) !== expected) throw new Error('Unexpected tournament input digest.')
  return bytes
}

// Tag containers and references explicitly. Ordinary JSON would collapse
// undefined, missing keys and signed zero. Object layout and V8 array
// storage must not affect comparisons across workers or structured clones.
function encode(value, seen) {
  if (value === undefined) return ['undefined']
  if (Object.is(value, -0)) return ['-0']
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value))
    return value
  if (seen.has(value)) return ['reference', seen.get(value)]
  const array = Array.isArray(value)
  if (
    typeof value !== 'object' ||
    !Object.isExtensible(value) ||
    Object.getPrototypeOf(value) !== (array ? Array.prototype : Object.prototype)
  )
    throw new Error('Unsupported duel input.')
  seen.set(value, seen.size)
  const data = array ? ['array', value.length] : ['object']
  for (const key of Reflect.ownKeys(value)) {
    if (array && key === 'length') continue
    const property = Object.getOwnPropertyDescriptor(value, key)
    if (typeof key !== 'string' || !property.enumerable || !property.configurable || !property.writable)
      throw new Error('Unsupported duel property.')
    data.push(key, encode(property.value, seen))
  }
  return data
}

export function fingerprint(value) {
  try {
    return digest(JSON.stringify(encode(value, new Map())))
  } catch {
    return null
  }
}

// Match tournament-engine.js exactly. Standard duels have no objectives,
// so profile construction is independent of seat. Every database read for
// combat occurs before skirmish, including the complete projection per pace.
export function identity(db, engine, index, fight) {
  const { player: p, futureCrest } = engine.entrant(index)
  const options = { saved: player(p.hero), role: p.role, minute: 0, futureCrest }
  const profiles = scenarioFactors.map((factor) => {
    const { player: projected } = projectBuild(db, p, options, factor)
    return profileFor(db, projected, fight.objectives, 0, endMinute(fight.minute))
  })
  return fingerprint([p, futureCrest, profiles])
}

const pairCount = (heroes, rounds) => ((heroes * (heroes - 1)) / 2) * rounds ** 2
const startOffset = ({ heroes, rounds }) => pairCount(heroes.length, previousDepth(rounds) ?? 0)

function opening(input, expected, db, balance) {
  const site = mkdtempSync(join(tmpdir(), 'pred-reuse-source-'))
  try {
    const { files } = stageRounds(verified(input, expected), site, db, balance)
    const raw = readFileSync(join(site, 'data', 'rounds', `${files.all}.bin`))
    const file = JSON.parse(gunzipSync(raw, { maxOutputLength: maxBytes }))
    const { ready, state, pairs } = restoreRounds(db, file, balance, 'all')
    return { config: ready, state, pairs }
  } finally {
    rmSync(site, { recursive: true, force: true })
  }
}

// Reconstruct the frozen builds using the source catalogue and verified
// scores. Send each extension only its new scores, plus identities for both
// old and new entrants since the new challengers face the entire field.
export async function createCache(input, expected, out, db = roster, extension) {
  const metadata = contract(db, extension?.through ?? sharedRounds)
  const balance = await balanceKey(db, metadata.rules)
  let source
  if (extension) {
    const { prior, parent, through } = extension
    verified(prior, parent)
    verified(input, expected)
    // The historical comparison is not part of this job's publication summary.
    source = await validateExtension(prior, input, through, db, fightPool, () => {})
  } else source = opening(input, expected, db, balance)
  const { config, state, pairs } = source
  const engine = createRun(db, config)
  engine.validate(state)
  const builds = state.rows.map((_, i) => identity(db, engine, i, config.fight))
  const scores = Buffer.from(pairs.subarray(startOffset(metadata))).toString('base64')
  const json = JSON.stringify({ ...metadata, source: expected, balance, builds, scores })
  if (Buffer.byteLength(json) > maxBytes) throw new Error('Tournament cache exceeds the size limit.')
  writeFileSync(out, json, { flag: 'wx' })
  return digest(json)
}

// This runs once per shard on the new generation, after the coordinator
// freezes the next builds. Compare only the indices the shard visits.
export function openCache(db, config, cache, rounds = sharedRounds) {
  if (!cache) return
  try {
    const metadata = contract(db, rounds)
    const { builds, scores, balance, source, ...actual } = JSON.parse(verified(cache.path, cache.sha256))
    const n = metadata.heroes.length
    const count = pairCount(n, rounds)
    if (
      config.mode !== 'all' ||
      !isDeepStrictEqual(config.fight, metadata.fight) ||
      !isDeepStrictEqual(actual, metadata) ||
      !sha(source) ||
      !sha(balance) ||
      count > maxPairs ||
      !Array.isArray(builds) ||
      builds.length !== n * metadata.rounds ||
      builds.length > maxBuilds ||
      builds.some((key) => key !== null && !sha(key))
    )
      throw new Error('Incompatible shared score cache.')
    const start = startOffset(metadata)
    const first = n * (previousDepth(rounds) ?? 0)
    const bytes = decodeScores(scores, count - start)
    const engine = createRun(db, config)
    const matches = []
    function unchanged(i) {
      if (matches[i] === undefined) {
        try {
          matches[i] = Boolean(builds[i]) && builds[i] === identity(db, engine, i, config.fight)
        } catch {
          matches[i] = false
        }
      }
      return matches[i]
    }
    return (i, j) => {
      if (i < first || i >= builds.length || i <= j || i % n === j % n) return
      if (unchanged(i) && unchanged(j)) return bytes[roundOffset(n, i, j) - start]
    }
  } catch (error) {
    console.warn(`Ignoring shared score cache. ${error.message}`)
  }
}

// Leave generation, range ownership and ordered checkpoint commits to the
// existing scheduler. Only send misses to workers, restoring their original
// positions before the scheduler validates and stores the complete block.
export async function runCached(
  index,
  count,
  dir,
  db = roster,
  workers = fightPool,
  through = 20,
  prior,
  cache,
) {
  const stats = { reused: 0, simulated: 0 }
  function cachedPool(db, size) {
    let lookup, settings, pool
    return {
      configure(config) {
        settings = config
        lookup = openCache(db, config, cache, Math.max(sharedRounds, through))
      },
      async score(tasks) {
        const results = new Array(tasks.length)
        const missing = [],
          positions = []
        for (const [k, task] of tasks.entries()) {
          const value = lookup?.(...task)
          if (value === undefined) {
            if (cache?.requireAll) throw new Error('Shared replay expected every score in the cache.')
            positions.push(k)
            missing.push(task)
          } else {
            results[k] = { wins: value >> 3, draws: value & 7 }
            stats.reused++
          }
        }
        if (!missing.length) return results
        if (!pool) {
          pool = workers(db, size)
          await pool.configure(settings)
        }
        const scores = await pool.score(missing)
        if (scores.length !== missing.length) throw new Error('Missing tournament scores.')
        for (const [k, score] of scores.entries()) results[positions[k]] = score
        stats.simulated += scores.length
        return results
      },
      close: () => pool?.close(),
    }
  }
  if (through > sharedRounds) await runExtension(index, count, dir, through, prior, db, cachedPool)
  else await runRounds(index, count, dir, db, cachedPool, through, prior)
  console.log(`${stats.reused} prior pairings reused · ${stats.simulated} simulated`)
  return stats
}

// Load historical data only. Do not execute code from the earlier checkout.
export const catalogInputs = [
  'heroes',
  'items',
  'eternals',
  'strategy',
  'hero-stats',
  'item-stats',
  'abilities',
  'scaling',
  'modifiers',
  'timings',
  'blessings',
  'augments',
  'bat',
  'movement',
  'mobility',
  'recipes',
  'crest-paths',
  'combat',
].map((name) => `${name}.json`)

export function priorCatalog(directory, read = readFileSync) {
  return catalog(...catalogInputs.map((name) => JSON.parse(read(join(directory, name)))))
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'create' && [3, 4].includes(args.length)) {
    const [input, expected, out, directory] = args
    console.log(await createCache(input, expected, out, directory ? priorCatalog(directory) : roster))
  } else if (command === 'run' && (args.length === 7 || (args.length === 8 && args[7] === '--require-all'))) {
    const [index, count, dir, through, prior, path, sha256] = args
    await runCached(Number(index), Number(count), dir, roster, fightPool, Number(through), prior, {
      path,
      sha256,
      requireAll: args.length === 8,
    })
  } else
    throw new Error(
      'Use create SHARED.json EXPECTED_SHA256 OUTPUT.json [PRIOR_DATA_DIR] or run INDEX COUNT OUTPUT_DIR THROUGH PRIOR.json CACHE.json CACHE_SHA256 [--require-all].',
    )
}
