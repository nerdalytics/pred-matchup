// One fixed-size field per generation. Shards get only the current builds.
// The coordinator keeps the tested IDs and last survivor scores off Pages.
import { execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { gzipSync } from 'node:zlib'
import {
  endgameRange,
  generationLimit,
  leaderScores,
  prepareEndgame,
  selectEndgame,
  validateEndgame,
} from '../endgame.js'
import { recoverySeconds } from '../fight.js'
import { decodeEndgameScores, endgameByte } from '../endgame-scores.js'
import { checkEndgame, standingsLimit } from '../published-endgame.js'
import { db as roster } from '../qa/fight-fixture.js'
import { balanceKey } from '../tournament-balance.js'
import { fightsPerPair } from '../tournament-engine.js'
import { roundRange } from '../tournament-ranges.js'
import { scoreMeter, scoreSummary, timer } from './endgame-metrics.mjs'
import { endgamePartitions } from './endgame-partitions.mjs'
import { fightPool } from './fight-pool.mjs'
import { generationLabel, snapshotKey } from './tournament-pages.mjs'
import { published, requireAsset } from './tournament-releases.mjs'
import { rulesVersion } from './tournament-version.mjs'

const asset = 'endgame.json'
const limit = 16 * 1024 * 1024
const sha = (data) => hash('sha256', data)
const read = (path) => {
  if (statSync(path).size > limit) throw new Error('Oversized endgame checkpoint.')
  return JSON.parse(readFileSync(path))
}
const write = (path, data) => {
  const raw = JSON.stringify(data)
  if (Buffer.byteLength(raw) > limit) throw new Error('Oversized endgame checkpoint.')
  writeFileSync(path, raw, { flag: 'wx' })
  return sha(raw)
}

export function downloadParent(balance, generation, dir, exec = execFileSync) {
  if (!Number.isInteger(generation) || generation < 0 || generation > generationLimit)
    throw new Error('Invalid generation.')
  if (!generation) return null
  const file = downloadCheckpoint(balance, generation - 1, dir, exec)
  if (!file) throw new Error('Missing previous endgame generation.')
  return file
}

function downloadCheckpoint(balance, generation, dir, exec = execFileSync) {
  const tag = `${snapshotKey(balance)}-g${generation}`
  const assets = published(tag, exec)
  if (!assets) return null
  requireAsset(assets, asset)
  const { digest } = assets.find((entry) => entry.name === asset)
  const prior = join(dir, `${tag}.json`)
  exec('gh', ['release', 'download', tag, '--pattern', asset, '--output', prior])
  const file = read(prior)
  if (
    digest !== `sha256:${sha(readFileSync(prior))}` ||
    file.generation !== generation ||
    file.balance !== balance
  )
    throw new Error('Unexpected parent generation or digest.')
  return file
}

function schedule(field) {
  const { generation, balance, groups } = field
  const { start, end } = endgameRange(groups.length, generation)
  const input = { balance, generation, groups, reuse: field.reuse }
  const reuse = field.reuse ? Buffer.from(field.reuse, 'base64') : undefined
  if (reuse && reuse.toString('base64') !== field.reuse) throw new Error('Invalid previous balance scores.')
  const { boundaries, simulated } = endgamePartitions(start, end, reuse)
  const count = boundaries.length - 1
  const key = sha(JSON.stringify(input))
  const range = (index) => {
    if (!Number.isInteger(index) || index < 0 || index >= count)
      throw new Error('Invalid endgame partition index.')
    return { key, index, start: boundaries[index], end: boundaries[index + 1] }
  }
  return { input, start, end, count, range, reuse, simulated }
}

export function planEndgame(field, dir) {
  const { input, simulated, count } = schedule(field)
  const digest = write(join(dir, 'prepared.json'), field)
  write(join(dir, 'scoring.json'), input)
  return {
    digest,
    key: snapshotKey(field.balance),
    generation: field.generation,
    label: generationLabel(field.generation),
    shards: JSON.stringify(Array.from({ length: count }, (_, i) => i)),
    fights: simulated * fightsPerPair,
  }
}

export async function scoreEndgame(db, balance, input, index, out, workers = fightPool, measure = false) {
  const field = read(input)
  if (field.balance !== balance || field.groups.length !== db.heroes.size)
    throw new Error('Invalid endgame field.')
  const { range, start, reuse } = schedule(field)
  const part = range(index)
  const count = Math.min(db.heroes.size, availableParallelism())
  const meter = measure && scoreMeter(db.heroes.size, part, count)
  const pool = workers(db, count, measure)
  try {
    await pool.configure({ mode: 'endgame', groups: field.groups })
    const scores = Buffer.alloc(part.end - part.start)
    for (let at = part.start; at < part.end; at += 4096) {
      const tasks = [],
        slots = []
      let pos = at
      for (const pair of roundRange(db.heroes.size, at, Math.min(part.end, at + 4096))) {
        const cached = reuse?.[pos - start] ?? 255
        if (cached === 255) {
          slots.push(pos - part.start)
          tasks.push(pair)
        } else scores[pos - part.start] = cached
        pos++
      }
      if (!tasks.length) continue
      const results = await pool.score(tasks)
      if (results.length !== tasks.length) throw new Error('Incomplete endgame partition.')
      for (const [k, { wins, draws, doubleKOs, cpuMicros }] of results.entries()) {
        if (meter) meter.record(tasks[k], cpuMicros)
        scores[slots[k]] = endgameByte(wins, draws, doubleKOs)
      }
    }
    const block = { ...part, scores: scores.toString('base64') }
    mkdirSync(out, { recursive: true })
    write(join(out, `part-${index}.json`), { ...block, digest: sha(JSON.stringify(block)) })
  } finally {
    await pool.close()
  }
  if (meter) return meter.finish()
}

export async function mergeEndgame(db, balance, dir, expected, workers = fightPool) {
  const path = join(dir, 'prepared.json')
  const field = read(path)
  if (sha(readFileSync(path)) !== expected || field.balance !== balance)
    throw new Error('Endgame field changed.')
  const { start, end, count, range, reuse } = schedule(field)
  const parts = join(dir, 'parts')
  if (readdirSync(parts).length !== count) throw new Error('Missing or extra endgame partitions.')
  const bytes = new Uint8Array(end - start)
  for (let i = 0; i < count; i++) {
    const { digest, ...block } = read(join(parts, `part-${i}.json`))
    const { scores, ...part } = block
    if (!isDeepStrictEqual(part, range(i)) || digest !== sha(JSON.stringify(block)))
      throw new Error('Wrong endgame partition or digest.')
    bytes.set(decodeEndgameScores(scores, part.end - part.start), part.start - start)
  }
  if (reuse?.some((v, i) => v !== 255 && bytes[i] !== v)) throw new Error('Previous balance score changed.')
  const { tasks, finish } = selectEndgame(db, field, bytes)
  let replays = []
  if (tasks.length) {
    const pool = workers(db, Math.min(availableParallelism(), db.heroes.size))
    try {
      await pool.configure({ mode: 'endgame', groups: field.groups })
      replays = await pool.score(tasks)
    } finally {
      await pool.close()
    }
  }
  const result = finish(replays)
  validateEndgame(db, balance, result)
  write(join(dir, asset), result)
  return result
}

export function stageEndgame(db, balance, result, site) {
  validateEndgame(db, balance, result)
  const { generation, groups, rows, history, doubleKOs, validation } = result
  const view = {
    version: 2,
    balance,
    generation,
    groups,
    rows,
    history,
    doubleKOs,
    leaders: leaderScores(result),
    validation,
  }
  const raw = JSON.stringify(view)
  const bytes = gzipSync(raw, { level: 9 })
  if (Buffer.byteLength(raw) > 2 * standingsLimit || bytes.length > standingsLimit)
    throw new Error('Oversized endgame standings.')
  const digest = sha(bytes)
  const index = {
    version: 4,
    mode: 'endgame',
    seconds: 20,
    recoverySeconds,
    generation,
    target: generationLimit,
    balance,
    files: { all: digest },
  }
  checkEndgame(index, view)
  const data = join(site, 'data')
  mkdirSync(join(data, 'rounds'), { recursive: true })
  writeFileSync(join(data, 'rounds', `${digest}.bin`), bytes)
  writeFileSync(join(data, 'tournament-results.json'), `${JSON.stringify(index)}\n`)
  return index
}

// Reports travel alongside the partitions, outside the verified block.
// Losing a diagnostic must not force a generation to be scored again.
export function reportMetrics(dir, field, selection, plan = schedule(field)) {
  const { count, range, simulated } = plan
  try {
    const parts = Array.from({ length: count }, (_, i) => {
      const part = read(join(dir, 'blocks', `block-${i}`, 'metrics.json'))
      const { key, start, end } = range(i)
      if (part.key !== key || part.index !== i || part.fights !== (end - start - part.reused) * fightsPerPair)
        throw new Error('Unmatched metrics.')
      return part
    })
    if (parts.reduce((n, p) => n + p.fights, 0) !== simulated * fightsPerPair)
      throw new Error('Incomplete metrics.')
    return scoreSummary(
      field.groups.map((g) => g[0].player.hero),
      parts,
      selection,
    )
  } catch {
    return '\nPerformance metrics unavailable for this generation.'
  }
}

if (import.meta.main) {
  const [command, dir, arg, option] = process.argv.slice(2)
  const measure = option === '--metrics'
  if (command !== 'merge' && !/^(0|[1-9]\d*)$/.test(arg))
    throw new Error('Expected generation or partition number.')
  const balance = await balanceKey(roster, rulesVersion(resolve(import.meta.dirname, '..')))
  if (command === 'prepare') {
    const prior = downloadParent(balance, Number(arg), dir)
    const field = prepareEndgame(roster, balance, prior)
    const { previousScores } = await import('./endgame-reuse.mjs')
    field.reuse = await previousScores(roster, field, (key, generation) =>
      downloadCheckpoint(key, generation, dir),
    )
    const result = planEndgame(field, dir)
    for (const [key, value] of Object.entries(result)) console.log(`${key}=${value}`)
  } else if (command === 'score') {
    const out = join(dir, 'parts')
    const stats = await scoreEndgame(
      roster,
      balance,
      join(dir, 'scoring.json'),
      Number(arg),
      out,
      fightPool,
      measure,
    )
    if (stats) {
      console.log(
        `Scored ${stats.fights} fights with ${stats.workers} workers in ${stats.seconds.toFixed(2)} s (${stats.cpu.toFixed(2)} CPU s).`,
      )
      try {
        write(join(out, 'metrics.json'), stats)
      } catch {
        console.warn('Could not write runner metrics.')
      }
    }
  } else if (command === 'merge') {
    const stop = measure && timer()
    const result = await mergeEndgame(roster, balance, dir, arg)
    const selection = measure && stop()
    const field = read(join(dir, 'prepared.json'))
    const plan = schedule(field)
    const { end, simulated } = plan
    const challenged = result.validation.filter(Boolean).length
    const replayFights = challenged * 2 * (result.groups.length - 1) * fightsPerPair
    console.log(
      `${generationLabel(result.generation)} · ${end - simulated} pairings reused · ${simulated * fightsPerPair} new fights · ${replayFights} validation fights · ${result.history.at(-1).improved} of ${challenged} new leaders confirmed`,
    )
    if (measure) console.log(reportMetrics(dir, field, { ...selection, fights: replayFights }, plan))
  } else if (command === 'stage') {
    const result = read(join(dir, asset))
    if (result.generation !== Number(arg)) throw new Error('Mismatched endgame generation.')
    stageEndgame(roster, balance, result, join(dir, 'site'))
  } else throw new Error('Expected prepare, score, merge or stage.')
}
