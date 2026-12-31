// Only the coordinator selects evolutionary challengers. Every shard
// scores a range of the same frozen generation.
import { hash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { fightSettings } from '../match-rules.js'
import { db as roster } from '../qa/fight-fixture.js'
import { evolve } from '../tournament-candidates.js'
import { sharedSeconds } from '../tournament-checkpoint.js'
import { extensionDepths, previousDepth, releaseLimits, sharedRounds } from '../tournament-depths.js'
import { fightsPerPair } from '../tournament-engine.js'
import { decodeScores, roundOffset, roundRange, scoreByte } from '../tournament-ranges.js'
import { makeResults, maxBuilds, maxPairs, PackedPairs, readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'
import { previous, stacking } from '../tournament-update.js'
import { fightPool } from './fight-pool.mjs'
import { originalDigests, originalOpening, originalRelease } from './original-rounds.mjs'
import { rulesVersion } from './tournament-version.mjs'

const { maxBytes } = releaseLimits
const root = resolve(import.meta.dirname, '..')
const digest = (data) => hash('sha256', JSON.stringify(data))
const filename = (index) => `extension-${index}.json`
const encode = (bytes) => Buffer.from(bytes).toString('base64')

function read(path, requireDigest = true) {
  if (statSync(path).size > maxBytes) throw new Error('Tournament file exceeds the size limit.')
  const raw = readFileSync(path)
  const { digest: key, ...data } = JSON.parse(raw)
  if (requireDigest ? key !== digest(data) : key !== undefined) throw new Error('Invalid tournament digest.')
  return { data, key: hash('sha256', raw) }
}

function write(path, data) {
  const json = JSON.stringify({ ...data, digest: digest(data) })
  if (Buffer.byteLength(json) > maxBytes) throw new Error('Tournament file exceeds the size limit.')
  writeFileSync(path, json, { flag: 'wx' })
}

const pairCount = (heroes, depth) => ((heroes * (heroes - 1)) / 2) * depth ** 2

export function supportsExtension(heroes, through) {
  return (
    extensionDepths.includes(through) &&
    Number.isSafeInteger(heroes) &&
    heroes >= 2 &&
    // Every extension must have a supported parent, including the
    // portable prefix through round 100.
    Math.min(through, 100) * heroes <= maxBuilds &&
    pairCount(heroes, Math.min(through, 100)) <= maxPairs &&
    through * heroes <= releaseLimits.maxBuilds &&
    pairCount(heroes, through) <= releaseLimits.maxPairs
  )
}

async function settings(db, through) {
  const heroes = db.heroes.size
  if (!supportsExtension(heroes, through)) throw new Error('Unsupported tournament extension.')
  const balance = await balanceKey(db, rulesVersion(root))
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  const depth = previousDepth(through)
  return {
    heroes,
    depth,
    through,
    start: pairCount(heroes, depth),
    end: pairCount(heroes, through),
    config: { balance, fight, mode: 'all' },
  }
}

// Replaying packed scores never simulates a duel. Check the original stream's
// directed pair order independently of the direct schedule used by shards.
function replay(engine, state, pairs, depth, heroes, training) {
  const stop = Number(engine.through(BigInt(depth)))
  const earlier = state.rows.length
  if (stop > pairs.length) throw new Error('Missing tournament scores.')
  for (let from = Number(state.done); from < stop; from += 16384) {
    const bytes = pairs.subarray(from, Math.min(from + 16384, stop))
    const scores = Array.from(bytes, (n) => ({ wins: n >> 3, draws: n & 7 }))
    engine.batch(
      state,
      bytes.length,
      (i, j, { wins, draws }) => {
        if (roundOffset(heroes, i, j) !== Number(state.done)) throw new Error('Unexpected tournament order.')
        if (training && j < earlier) training[i] += 2 * wins + draws
      },
      scores,
    )
  }
  engine.validate(state)
  if (state.depth !== BigInt(depth) || state.done !== BigInt(stop)) throw new Error('Incomplete tournament.')
}

function challengers(db, groups, state, extensionVotes, frozen) {
  const votes = state.rows.map(([wins, draws]) => [wins, draws])
  extensionVotes.push(votes)
  // Check generations 3 and 4 against their original parent votes and draw.
  return evolve(db, groups, votes, !frozen || groups[0].length >= 60)
}

function portable(config, engine, state, pairs) {
  // Always use v3, even for small rosters below the automatic packing threshold.
  const result = makeResults(config, engine, state, new PackedPairs(engine, [pairs]), releaseLimits)
  if (result.version === 3) return result
  const { pairs: _, ...header } = result
  return { ...header, version: 3, count: pairs.length, scores: encode(pairs) }
}

async function prepare(db, through, prior, workers) {
  const stage = await settings(db, through)
  const { config, start, heroes, depth } = stage
  const legacy = depth === sharedRounds
  const { key: parent, data: file } = read(prior, !legacy)
  const original = originalRelease(file, parent, depth, config.balance)
  if (
    (!original && file.balance !== config.balance) ||
    file.seconds !== sharedSeconds ||
    file.version !== (legacy ? 1 : 3) ||
    file.mode !== 'all' ||
    file.complete !== false ||
    !Array.isArray(file.builds) ||
    file.builds.length !== depth * heroes ||
    (legacy
      ? !Array.isArray(file.pairs) || file.pairs.length !== start
      : file.count !== start || !/^[a-f0-9]{64}$/.test(file.parent))
  )
    throw new Error('Invalid preceding tournament release.')
  const pairs = legacy ? new Uint8Array(start) : decodeScores(file.scores, start)
  if (legacy) {
    for (const [k, pair] of file.pairs.entries()) {
      if (!Array.isArray(pair) || pair.length !== 4 || roundOffset(heroes, pair[0], pair[1]) !== k)
        throw new Error('Invalid published pairing order.')
      pairs[k] = scoreByte(pair[2], pair[3])
    }
  }
  // Generation 5 already has the new balance key. Verify its inherited
  // 60-round prefix before trusting the old opening to prepare generation 6.
  const inherited = config.balance === stacking && file.parent === originalDigests[60]
  if (inherited) {
    const count = pairCount(heroes, 60)
    const prefix = {
      ...file,
      balance: previous,
      builds: file.builds.slice(0, heroes * 60),
      count,
      scores: encode(pairs.subarray(0, count)),
      parent: originalDigests[50],
    }
    if (digest({ ...prefix, digest: digest(prefix) }) !== originalDigests[60])
      throw new Error('The original 60-round checkpoint changed.')
  }
  const frozen = original || inherited
  if (frozen) config.groups = originalOpening(db, file)
  else {
    const pool = workers(db, Math.min(availableParallelism(), heroes))
    try {
      config.groups = await pool.prepare('profiles', [...db.heroes.keys()])
    } finally {
      await pool.close()
    }
  }
  let engine = createRun(db, config)
  const state = engine.start()
  const extensionVotes = []
  replay(engine, state, pairs, sharedRounds, heroes)
  config.groups = engine.frozen()
  for (const boundary of extensionDepths) {
    if (boundary > depth) break
    config.groups = challengers(db, config.groups, state, extensionVotes, frozen)
    engine = createRun(db, config)
    replay(engine, state, pairs, boundary, heroes)
  }
  const expected = legacy
    ? makeResults(config, engine, state, file.pairs)
    : { ...portable(config, engine, state, pairs), parent: file.parent }
  if (original) expected.balance = previous
  if (!isDeepStrictEqual(expected, file)) throw new Error('Unexpected preceding tournament builds.')
  config.groups = challengers(db, config.groups, state, extensionVotes, frozen)
  return { ...stage, state, extensionVotes, pairs, parent }
}

// Only the coordinator needs the accumulated scores. Bind every shard
// to the same parent and exact entrants without copying the full history.
function scoringInputs({ version, parent, through, balance, seconds, groups }) {
  return { version, parent, through, balance, seconds, groups }
}

export async function prepareExtension(prior, out, through, db = roster, workers = fightPool, shard) {
  const { config, state, extensionVotes, pairs, parent } = await prepare(db, through, prior, workers)
  const { rows, parents, improvements } = state
  const data = {
    version: 1,
    parent,
    through,
    balance: config.balance,
    seconds: sharedSeconds,
    groups: config.groups,
    parents,
    extensionVotes,
    improvements,
    rows,
    scores: encode(pairs),
  }
  write(out, data)
  if (shard) write(shard, scoringInputs(data))
}

async function manifest(db, through, prepared, count) {
  const stage = await settings(db, through)
  const { start, end, config } = stage
  const { data } = read(prepared)
  const key = digest(scoringInputs(data))
  const { groups } = data
  const ids = [...db.heroes.keys()]
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > end - start ||
    data.version !== 1 ||
    data.through !== through ||
    data.balance !== config.balance ||
    data.seconds !== sharedSeconds ||
    !/^[a-f0-9]{64}$/.test(data.parent) ||
    !Array.isArray(groups) ||
    groups.length !== ids.length ||
    groups.some(
      (group, h) =>
        !Array.isArray(group) ||
        group.length !== through ||
        group.some((entry) => entry?.player?.hero !== ids[h]),
    )
  )
    throw new Error('Invalid tournament extension manifest.')
  config.groups = groups
  const boundary = (index) => start + Math.floor(((end - start) * index) / count)
  const range = (index) => ({ key, count, index, start: boundary(index), end: boundary(index + 1) })
  return { ...stage, data, range }
}

export async function runExtension(index, count, dir, through, prepared, db = roster, workers = fightPool) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= count) throw new Error('Invalid partition index.')
  const { config, heroes, range } = await manifest(db, through, prepared, count)
  const part = range(index)
  const pool = workers(db, Math.min(availableParallelism(), heroes))
  try {
    await pool.configure(config)
    const bytes = new Uint8Array(part.end - part.start)
    let offset = 0
    for (let from = part.start; from < part.end; from += 4096) {
      const tasks = [...roundRange(heroes, from, Math.min(from + 4096, part.end))]
      for (const [k, [i, j]] of tasks.entries())
        if (roundOffset(heroes, i, j) !== from + k) throw new Error('Unexpected tournament range order.')
      const scores = await pool.score(tasks)
      if (scores.length !== tasks.length) throw new Error('Incomplete tournament scores.')
      for (const { wins, draws } of scores) bytes[offset++] = scoreByte(wins, draws)
    }
    if (offset !== bytes.length) throw new Error('Incomplete tournament shard.')
    mkdirSync(dir, { recursive: true })
    write(join(dir, filename(index)), { ...part, scores: encode(bytes) })
    console.log(`Part ${index + 1}/${count} · ${bytes.length} new pairings`)
  } finally {
    await pool.close()
  }
}

// Pick each hero's best old and expanded candidate on old opponents only.
// The new opponents form a retrospective comparison, not live win rates.
export function heldOut(rows, training, heroes) {
  const through = rows.length / heroes
  const depth = previousDepth(through)
  if (!depth) throw new Error('Unsupported held-out comparison.')
  const points = (i) => 2 * rows[i][0] + rows[i][1] - training[i]
  let better = 0,
    worse = 0,
    gain = 0
  for (let h = 0; h < heroes; h++) {
    let best = h
    let previous
    for (let i = h; i < rows.length; i += heroes) {
      if (i === depth * heroes + h) previous = best
      if (training[i] > training[best]) best = i
    }
    const change = points(best) - points(previous)
    if (change > 0) better++
    if (change < 0) worse++
    gain += change
  }
  const mean = (100 * gain) / (heroes * 2 * fightsPerPair * (through - depth) * (heroes - 1))
  return { better, equal: heroes - better - worse, worse, mean }
}

function checkStandings(db, file, config, state) {
  const report = readResults(db, file, config.balance, releaseLimits)
  if (
    report.rows.length !== state.rows.length ||
    report.rows.some(({ wins, draws }, i) => wins !== state.rows[i][0] || draws !== state.rows[i][1]) ||
    !isDeepStrictEqual(report.improvements, state.improvements)
  )
    throw new Error('Inconsistent extension standings or improvements.')
}

function finish(db, stage, pairs, log = console.log, checkReport = true) {
  const { config, state, depth, through, start, end, heroes, parent } = stage
  const engine = createRun(db, config)
  engine.validate(state)
  if (
    state.done !== BigInt(start) ||
    state.depth !== BigInt(depth) ||
    engine.through(BigInt(through)) !== BigInt(end)
  )
    throw new Error('Invalid tournament extension cursor.')
  const training = new Uint32Array(heroes * through)
  for (const [i, [wins, draws]] of state.rows.entries()) training[i] = 2 * wins + draws
  replay(engine, state, pairs, through, heroes, training)
  const file = { ...portable(config, engine, state, pairs), parent }
  if (checkReport) checkStandings(db, file, config, state)
  const { better, equal, worse, mean } = heldOut(state.rows, training, heroes)
  const opponents = `${depth + 1}–${through}`
  log(
    `Through ${through} · ${start} reused · ${end - start} new pairings · ${(end - start) * fightsPerPair} new fights`,
  )
  log(
    `Held-out opponents ${opponents}, selected on 1–${depth} · ${better} better · ${equal} tied · ${worse} worse · mean ${mean.toFixed(3)} percentage points`,
  )
  return file
}

export async function mergeExtension(dir, out, through, prepared, db = roster) {
  const files = readdirSync(dir, { withFileTypes: true })
  const names = new Set(files.filter((file) => file.isFile()).map((file) => file.name))
  if (!files.length || !files.every((_, i) => names.has(filename(i))))
    throw new Error('Expected consecutive extension shards starting at zero.')
  const stage = await manifest(db, through, prepared, files.length)
  const { start, end, data, range } = stage
  const { rows, parents, improvements, parent } = data
  const state = { rows, parents, improvements, depth: BigInt(stage.depth), done: BigInt(start) }
  const pairs = new Uint8Array(end)
  pairs.set(decodeScores(data.scores, start))
  for (let i = 0; i < files.length; i++) {
    const { scores, ...part } = read(join(dir, filename(i))).data
    if (!isDeepStrictEqual(part, range(i))) throw new Error(`Mismatched extension shard ${i}.`)
    pairs.set(decodeScores(scores, part.end - part.start), part.start)
  }
  write(out, finish(db, { ...stage, state, parent }, pairs))
}

// A snapshot contains a consecutive chain. Replay the opening once, then
// extend the validated state by just the new scores. Still verify every
// release against its parent, builds, complete score prefix and digest.
// The final independent standings pass covers every score in the chain.
export async function* validateChain(files, db = roster, workers = fightPool, log) {
  let stage
  for (const [index, { prior, path, through }] of files.entries()) {
    if (!stage) stage = await prepare(db, through, prior, workers)
    if (stage.through !== through || (index && files[index - 1].path !== prior))
      throw new Error('Nonconsecutive tournament releases.')
    const { data: file, key } = read(path)
    const original = originalRelease(file, key, through, stage.config.balance)
    if (!original && file.balance !== stage.config.balance) throw new Error('Unexpected extension balance.')
    if (file.parent !== stage.parent || file.count !== stage.end)
      throw new Error('Wrong extension parent or depth.')
    const pairs = decodeScores(file.scores, stage.end)
    if (!isDeepStrictEqual(stage.pairs, pairs.subarray(0, stage.start)))
      throw new Error('The extension changed published scores.')
    const expected = finish(db, stage, pairs, log, index === files.length - 1)
    if (original) expected.balance = previous
    if (!isDeepStrictEqual(expected, file)) throw new Error('Unexpected extension builds or settings.')
    const { config, state, extensionVotes } = stage
    // Match the exact persisted groups, including the absence of undefined
    // profile fields such as futureCrest when comparing to a browser checkpoint.
    config.groups = JSON.parse(JSON.stringify(config.groups))
    yield { config, state, pairs, extensionVotes }
    if (index + 1 === files.length) return
    const next = await settings(db, files[index + 1].through)
    if (next.depth !== through || next.config.balance !== config.balance)
      throw new Error('Nonconsecutive tournament releases.')
    next.config.groups = challengers(db, config.groups, state, extensionVotes, original)
    stage = { ...next, state, extensionVotes, pairs, parent: key }
  }
}

export async function validateExtension(prior, out, through, db = roster, workers = fightPool, log) {
  const chain = validateChain([{ prior, path: out, through }], db, workers, log)
  return (await chain.next()).value
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'prepare' && (args.length === 3 || args.length === 4))
    await prepareExtension(args[0], args[1], Number(args[2]), roster, fightPool, args[3])
  else if (command === 'run' && args.length === 5)
    await runExtension(Number(args[0]), Number(args[1]), args[2], Number(args[3]), args[4])
  else if (command === 'merge' && args.length === 4)
    await mergeExtension(args[0], args[1], Number(args[2]), args[3])
  else if (command === 'validate' && args.length === 3)
    await validateExtension(args[0], args[1], Number(args[2]))
  else
    throw new Error(
      'Use prepare PRIOR OUTPUT THROUGH [SHARD], run INDEX COUNT DIR THROUGH PREPARED, merge DIR OUTPUT THROUGH PREPARED or validate PRIOR OUTPUT THROUGH.',
    )
}
